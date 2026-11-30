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


def verify_signalads_key(key):
    for page in range(1, 6):
        result = sms.signalads_request("GET", "/api_v1/patterns", key=key, params={"page": page, "page_size": 50, "status": "approved"})
        rows = result.get("data")
        if result.get("success") is not True or not isinstance(rows, list):
            break
        for row in rows:
            if isinstance(row, dict) and row.get("id") == 2706:
                variables = row.get("variables")
                if (row.get("status") == "approved" and isinstance(variables, list)
                        and all(isinstance(value, str) for value in variables)
                        and sorted(variables) == sorted(sms.SIGNALADS_PARAMETERS)):
                    return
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
                "last_success": state.last_success if state else None,
                "last_failure": state.last_failure if state else None,
                "failures": state.consecutive_failures if state else 0,
                "last_error": state.last_error if state else "",
                "retry_at": state.retry_at if state else None,
            })
        return envelope({
            "primary": sms_state.PRIMARY, "fallback_ready": sms.signalads_ready(), "providers": providers,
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
        if action == "credential":
            provider, key = request.data.get("provider"), request.data.get("key")
            if provider not in (sms_state.PRIMARY, sms_state.FALLBACK):
                raise ValidationError("سامانه پیامکی معتبر انتخاب کنید.")
            if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_.+@/-]{8,4096}", key.strip()):
                raise ValidationError("کلید API معتبر وارد کنید.")
            key = key.strip()
            if provider == sms_state.FALLBACK:
                try:
                    verify_signalads_key(key)
                except sms.MeliPayamakError:
                    audit(request, "sms.credential", provider, "failed")
                    return envelope(message="اعتبار کلید یا دسترسی آن به الگوی سیگنال تأیید نشد.", code=502)
            with transaction.atomic():
                sms_state.update_key(provider, key)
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
