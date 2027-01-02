import base64
import binascii
import json
import re
import secrets
from datetime import UTC, datetime

from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.middleware import active_impersonation
from accounts.models import ActivityLog, SmsDeliveryEvent, SmsProviderState
from accounts.services import sms, sms_state
from .settings_api import envelope, is_superadmin
from .settings_runtime import system_settings


class MonitoringThrottle(UserRateThrottle):
    rate = "30/min"
    scope = "sms-monitoring"


def token_expiry(key):
    # Expiry is display metadata, never a substitute for provider authentication.
    try:
        if len(key) > 4096:
            return None
        encoded = key.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)))
        if isinstance(claims, dict) and type(claims.get("exp")) is int:
            return datetime.fromtimestamp(claims["exp"], tz=UTC)
    except (IndexError, ValueError, OSError, OverflowError, binascii.Error):
        return None
    return None


def audit(request, event, provider, outcome):
    ActivityLog.objects.create(actor=request.user, real_actor=request.user, event=event,
                               category="security", method=request.method, path=request.path,
                               metadata={"provider": provider, "outcome": outcome})


def verify_signalads_key(key, pattern_id):
    for page in range(1, 6):
        result = sms.signalads_request("GET", "/api_v1/patterns", key=key, params={"page": page})
        rows = result.get("data")
        if result.get("success") is not True or not isinstance(rows, list):
            break
        for row in rows:
            if isinstance(row, dict) and str(row.get("id")) == pattern_id:
                variables = row.get("variables")
                if (row.get("status") == "approved" and isinstance(variables, list) and variables
                        and all(isinstance(value, str) and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", value)
                                for value in variables)):
                    return variables
                raise sms.MeliPayamakError("SIGNALADS_PATTERN_MISMATCH")
        meta = result.get("meta")
        if not isinstance(meta, dict) or type(meta.get("total_pages")) is not int or page >= meta["total_pages"]:
            break
    raise sms.MeliPayamakError("SIGNALADS_PATTERN_UNVERIFIED")


class SmsMonitoringView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MonitoringThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def authorize(self, request):
        if (not is_superadmin(request.user) or request.user.account_status != "active"
                or getattr(request._request, "impersonation_session", None) or active_impersonation(request._request)):
            raise PermissionDenied("این عملیات فقط از نشست اصلی سوپرادمین فعال مجاز است.")
        if system_settings().get("features", {}).get("sms-monitoring") is False:
            raise PermissionDenied("پنل مدیریت پیامک غیرفعال است.")

    def get(self, request):
        self.authorize(request)
        routing = sms_state.routing_options()
        preferred = sms.preferred_provider(routing)
        signal = sms.signalads_options(routing)
        states = SmsProviderState.objects.in_bulk()
        providers = []
        for provider, default in ((sms_state.PRIMARY, sms.MELIPAYAMAK_API_KEY), (sms_state.FALLBACK, sms.SIGNALADS_API_KEY)):
            state = states.get(provider)
            try:
                key = sms_state.provider_key(provider, default)
            except sms_state.SmsCredentialError:
                key = ""
            providers.append({
                "provider": provider, "key_configured": bool(key), "key_expires_at": token_expiry(key),
                "ready": sms.signalads_ready(routing) if provider == sms_state.FALLBACK else sms.melipayamak_ready(key),
                "last_success": state.last_success if state else None,
                "last_failure": state.last_failure if state else None,
                "failures": state.consecutive_failures if state else 0,
                "last_error": state.last_error if state else "",
                "retry_at": state.retry_at if state else None,
            })
        return envelope({
            "primary": preferred,
            "fallback_ready": any(item["ready"] and item["provider"] != preferred for item in providers),
            "signal_ready": sms.signalads_ready(routing), "providers": providers,
            "signalads": {"sender": signal["sender"], "pattern_id": signal["pattern_id"]},
            "history": list(SmsDeliveryEvent.objects.order_by("-id").values(
                "created_at", "provider", "outcome", "reason", "test")[:30]),
        })

    def post(self, request):
        self.authorize(request)
        action = request.data.get("action")
        if action == "balance":
            try:
                result = sms.signalads_request("GET", "/api_v1/user/credit")
            except sms.MeliPayamakError:
                return envelope(message="استعلام اعتبار سیگنال انجام نشد.", code=502)
            detail = result.get("data")
            credit = detail.get("credit") if isinstance(detail, dict) else result.get("credit", detail)
            if type(credit) not in (str, int, float) or not re.fullmatch(r"[0-9]{1,20}(?:\.[0-9]{1,4})?", str(credit)):
                return envelope(message="اعتبار در پاسخ سیگنال قابل شناسایی نبود.", code=502)
            return envelope({"credit": credit})

        if action == "delivery":
            identifier = request.data.get("id")
            if not isinstance(identifier, str) or not re.fullmatch(r"[1-9][0-9]{0,22}", identifier):
                raise ValidationError("شناسهٔ پیگیری معتبر وارد کنید.")
            try:
                result = sms.signalads_request("GET", f"/api_v1/sms/status/{identifier}")
            except sms.MeliPayamakError as error:
                if error.code == "SIGNALADS_HTTP_404":
                    return envelope({"state": "pending_or_unknown"})
                return envelope(message="استعلام تحویل سیگنال انجام نشد.", code=502)
            rows = result.get("receptors")
            if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
                return envelope(message="پاسخ گزارش تحویل قابل شناسایی نبود.", code=502)
            status = rows[0].get("status")
            return envelope({"state": "delivered" if status == 4 else "not_confirmed",
                             "provider_status": status if type(status) is int and 1 <= status <= 10 else None})

        password = request.data.get("password")
        if not isinstance(password, str) or len(password) > 1024 or not request.user.check_password(password):
            raise PermissionDenied("رمز فعلی سوپرادمین صحیح نیست.")
        if action == "primary":
            provider = request.data.get("provider")
            if provider not in sms_state.PROVIDERS:
                raise ValidationError("سامانه پیامکی معتبر انتخاب کنید.")
            if provider == sms_state.FALLBACK and not sms.signalads_ready():
                return envelope(message="ابتدا کلید، شمارهٔ خط و الگوی سیگنال را ذخیره کنید.", code=400)
            if provider == sms_state.PRIMARY:
                try:
                    ready = sms.melipayamak_ready(sms._provider_key(provider, sms.MELIPAYAMAK_API_KEY))
                except sms.MeliPayamakError:
                    ready = False
                if not ready:
                    return envelope(message="ابتدا نام کاربری، کلید و الگوی ملی‌پیامک را تنظیم کنید.", code=400)
            with transaction.atomic():
                sms_state.update_routing(request.user, preferred=provider)
                audit(request, "sms.primary", provider, "updated")
            return envelope(message="فرستندهٔ اصلی ذخیره شد.")

        if action == "credential":
            provider, key = request.data.get("provider"), request.data.get("key")
            if provider not in (sms_state.PRIMARY, sms_state.FALLBACK):
                raise ValidationError("سامانه پیامکی معتبر انتخاب کنید.")
            if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_.+@/-]{8,4096}", key.strip()):
                raise ValidationError("کلید API معتبر وارد کنید.")
            key = key.strip()
            signal = None
            if provider == sms_state.FALLBACK:
                current = sms.signalads_options(sms_state.routing_options())
                sender = request.data.get("sender", current["sender"])
                pattern_id = request.data.get("pattern_id", current["pattern_id"])
                if not isinstance(sender, str) or not re.fullmatch(r"\+?[0-9]{3,20}", sender.strip()):
                    raise ValidationError("شمارهٔ خط ارسال سیگنال را وارد کنید.")
                if not isinstance(pattern_id, str) or not re.fullmatch(r"[1-9][0-9]{0,9}", pattern_id.strip()):
                    raise ValidationError("شناسهٔ الگوی تأییدشدهٔ سیگنال را وارد کنید.")
                pattern_id = pattern_id.strip()
                try:
                    variables = verify_signalads_key(key, pattern_id)
                except sms.MeliPayamakError as error:
                    audit(request, "sms.credential", provider, "failed")
                    messages = {
                        "SIGNALADS_HTTP_401": "کلید سیگنال معتبر نیست یا منقضی شده است.",
                        "SIGNALADS_HTTP_403": "دسترسی کلید یا IP سرور به سیگنال تأیید نشد.",
                        "SIGNALADS_CONNECTION": "ارتباط سرور با سامانهٔ سیگنال برقرار نشد.",
                        "SIGNALADS_PATTERN_MISMATCH": "الگوی سیگنال تأییدشده نیست یا پارامتر معتبر ندارد.",
                        "SIGNALADS_PATTERN_UNVERIFIED": "شناسهٔ الگو در حساب سیگنال پیدا نشد.",
                    }
                    return envelope(message=messages.get(error.code, "سامانهٔ سیگنال اعتبار کلید را تأیید نکرد."), code=502)
                signal = {"pattern_id": pattern_id, "sender": sender.strip(), "parameters": variables}
            with transaction.atomic():
                sms_state.update_key(provider, key)
                if signal:
                    sms_state.update_routing(request.user, signalads=signal)
                audit(request, "sms.credential", provider, "updated")
            return envelope(message="کلید ذخیره شد.", data={"expires_at": token_expiry(key)})

        if action == "test":
            if request.data.get("authorized") is not True:
                raise ValidationError("اجازهٔ ارسال به شمارهٔ آزمایشی را تأیید کنید.")
            try:
                phone = sms._normalize_phone(request.data.get("phone"))
            except sms.MeliPayamakError:
                raise ValidationError("شمارهٔ موبایل آزمایشی معتبر وارد کنید.") from None
            if not sms.signalads_ready():
                return envelope(message="تنظیمات ارسال سیگنال کامل نیست.", code=503)
            if not sms_state.reserve_test():
                return envelope(message="برای آزمون بعدی یک دقیقه صبر کنید.", code=429)
            audit(request, "sms.test", sms_state.FALLBACK, "requested")
            try:
                identifier = sms.send_signalads_tracked(phone, f"{secrets.randbelow(100000):05d}", test=True)
            except sms.MeliPayamakError:
                audit(request, "sms.test", sms_state.FALLBACK, "failed")
                return envelope(message="سیگنال پیامک آزمایشی را نپذیرفت.", code=502)
            audit(request, "sms.test", sms_state.FALLBACK, "accepted")
            return envelope(data={"id": identifier}, message="سیگنال درخواست ارسال را پذیرفت. تحویل را جداگانه بررسی کنید.")

        raise ValidationError("عملیات پیامک معتبر نیست.")
