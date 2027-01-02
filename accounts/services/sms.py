
import logging
import os
import re

import requests

from . import sms_state
from zeep import Client, Settings
from zeep.transports import Transport

logger = logging.getLogger(__name__)

# ==========================================================
# MeliPayamak configuration
# ==========================================================

MELIPAYAMAK_USERNAME = os.getenv("MELIPAYAMAK_USERNAME", "").strip()
MELIPAYAMAK_API_KEY = os.getenv("MELIPAYAMAK_API_KEY", "").strip()

MELIPAYAMAK_FROM = os.getenv(
    "MELIPAYAMAK_FROM",
    "50002710021717",
).strip()

MELIPAYAMAK_OTP_BODY_ID = os.getenv(
    "MELIPAYAMAK_OTP_BODY_ID",
    "560449",
).strip()

MELIPAYAMAK_WSDL_URL = os.getenv(
    "MELIPAYAMAK_WSDL_URL",
    "https://api.payamak-panel.com/post/Send.asmx?wsdl",
).strip()

SMS_MODE = os.getenv("SMS_MODE", "melipayamak").strip().lower()
SMS_TIMEOUT = int(os.getenv("SMS_TIMEOUT", "20"))
MELIPAYAMAK_REST_URL = "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber"
MELIPAYAMAK_OTP_TRANSPORT = os.getenv("MELIPAYAMAK_OTP_TRANSPORT", "rest").strip().lower()
MELIPAYAMAK_OTP_REPETITIONS = os.getenv("MELIPAYAMAK_OTP_REPETITIONS", "2").strip()
SIGNALADS_HOST = "https://transmitor.signalads.com"
SIGNALADS_API_KEY = os.getenv("SIGNALADS_API_KEY", "").strip()
SIGNALADS_PATTERN_PATH = "/api_v1/patterns/send"
SIGNALADS_OTP_PATH = os.getenv("SIGNALADS_OTP_PATH", SIGNALADS_PATTERN_PATH).strip()
SIGNALADS_OTP_PATTERN_ID = os.getenv("SIGNALADS_OTP_PATTERN_ID", "2706").strip()
SIGNALADS_SENDER = os.getenv("SIGNALADS_SENDER", "").strip()
SIGNALADS_PARAMETERS = tuple(part.strip() for part in os.getenv("SIGNALADS_OTP_PARAMETERS", "").split(",") if part.strip())
SIGNALADS_ENABLED = os.getenv("SMS_FAILOVER_ENABLED", "false").lower() == "true"
BREAKER_SECONDS = int(os.getenv("SMS_PRIMARY_COOLDOWN_SECONDS", "60"))
# Leave time for the alternate provider within the existing client deadline.
FALLBACK_PRIMARY_TIMEOUT = 4
SIGNALADS_TIMEOUT = (2, 4)

ERRORS = {
    "-111": "IP درخواست‌کننده نامعتبر است.",
    "-110": "استفاده از API Key الزامی است.",
    "-109": "IP مجاز برای وب‌سرویس تنظیم نشده است.",
    "-108": "IP به علت تلاش ناموفق مسدود شده است.",
    "-10": "متغیرهای ارسالی شامل لینک هستند.",
    "-7": "شماره فرستنده نامعتبر است.",
    "-6": "خطای داخلی ملی‌پیامک.",
    "-5": "متغیرهای ارسالی با متن الگو مطابقت ندارند.",
    "-4": "شناسه الگو نامعتبر است یا هنوز تأیید نشده است.",
    "-3": "خط ارسال در سامانه تعریف نشده است.",
    "-2": "محدودیت تعداد شماره‌های گیرنده.",
    "-1": "دسترسی وب‌سرویس غیرفعال است.",
    "0": "اطلاعات ورود به سرویس نامعتبر است.",
    "2": "اعتبار حساب کافی نیست.",
    "6": "سامانه در حال به‌روزرسانی است.",
    "7": "متن پیامک دارای کلمه فیلترشده است.",
    "10": "حساب کاربری فعال نیست.",
    "11": "ارسال انجام نشده است.",
    "12": "مدارک حساب کامل نیست.",
    "16": "شماره گیرنده یافت نشد.",
    "17": "متن پیامک خالی است.",
    "18": "شماره گیرنده نامعتبر است.",
    "19": "محدودیت زمانی ارسال رعایت نشده است.",
    "35": "شماره در فهرست سیاه مخابرات است.",
}


class MeliPayamakError(Exception):
    def __init__(self, code, message=None):
        self.code = str(code)
        self.message = message or ERRORS.get(
            self.code,
            f"خطای ملی‌پیامک: {self.code}",
        )
        super().__init__(self.message)


def _validate_mode():
    if SMS_MODE not in sms_state.PROVIDERS:
        raise MeliPayamakError(
            "CONFIG",
            "حالت ارسال واقعی فعال نیست.",
        )

def _validate_config():
    _validate_mode()
    if not MELIPAYAMAK_USERNAME:
        raise MeliPayamakError(
            "CONFIG",
            "نام کاربری یا API Key تنظیم نشده است.",
        )

    if not MELIPAYAMAK_WSDL_URL:
        raise MeliPayamakError(
            "CONFIG",
            "آدرس WSDL تنظیم نشده است.",
        )


def _normalize_phone(phone):
    phone = str(phone).strip().translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
    phone = (
        phone.replace(" ", "")
        .replace("-", "")
        .replace("(", "")
        .replace(")", "")
    )

    if phone.startswith("+98"):
        phone = "0" + phone[3:]
    elif phone.startswith("0098"):
        phone = "0" + phone[4:]

    if (
        len(phone) != 11
        or not phone.isascii()
        or not phone.isdigit()
        or not phone.startswith("09")
    ):
        raise MeliPayamakError(
            "INVALID_PHONE",
            "شماره موبایل باید در قالب 09xxxxxxxxx باشد.",
        )

    return phone


def _get_soap_client(timeout=SMS_TIMEOUT):
    _validate_config()

    session = requests.Session()
    transport = Transport(
        session=session,
        timeout=timeout,
        operation_timeout=timeout,
    )

    settings = Settings(
        strict=False,
        xml_huge_tree=False,
    )

    try:
        return Client(
            wsdl=MELIPAYAMAK_WSDL_URL,
            transport=transport,
            settings=settings,
        )
    except Exception as exc:
        logger.error(
            "Could not initialize MeliPayamak SOAP client: %s",
            type(exc).__name__,
        )
        raise MeliPayamakError(
            "WSDL",
            "اتصال به WSDL ملی‌پیامک برقرار نشد.",
        ) from exc


def _result_value(result, result_name):
    """
    Zeep ممکن است نتیجه را به شکل رشته یا شیء برگرداند.
    این تابع هر دو شکل را مدیریت می‌کند.
    """
    if hasattr(result, result_name):
        result = getattr(result, result_name)

    if isinstance(result, dict):
        result = result.get(result_name, result)

    if result is None:
        raise MeliPayamakError(
            "EMPTY_RESPONSE",
            "نتیجه‌ای از متد ملی‌پیامک دریافت نشد.",
        )

    value = str(result).strip()

    # در بعضی پاسخ‌های SOAP مقدار نتیجه در یک رشته قرار دارد.
    if value.lstrip("-").isdigit():
        return value

    logger.error(
        "Unexpected SOAP result type: %s",
        type(result).__name__,
    )

    raise MeliPayamakError(
        "INVALID_RESPONSE",
        "ساختار پاسخ SOAP قابل تشخیص نیست.",
    )


def _check_send_result(result):
    result = str(result).strip()

    # طبق مستندات، recId بزرگ‌تر از 15 رقم موفقیت است.
    if re.fullmatch(r"[1-9][0-9]{15,39}", result):
        logger.info("MeliPayamak accepted SMS request.")
        return result

    error = result if result in ERRORS else "MELIPAYAMAK_RESPONSE"
    logger.warning("MeliPayamak rejected SMS request: code=%s", error)
    raise MeliPayamakError(error)


# ==========================================================
# OTP: provider routing
# ==========================================================

def send_otp_sms(phone: str, code: str) -> str:
    phone = _normalize_phone(phone)
    code = str(code).strip()

    if not code.isascii() or not code.isdigit():
        raise MeliPayamakError(
            "INVALID_OTP",
            "کد تأیید معتبر نیست.",
        )

    _validate_mode()
    routing = sms_state.routing_options()
    preferred = preferred_provider(routing)
    alternate = next(provider for provider in sms_state.PROVIDERS if provider != preferred)
    signal_ready = signalads_ready(routing)
    reason = "primary_unconfigured"
    for provider in (preferred, alternate):
        if provider == sms_state.FALLBACK and not signal_ready:
            continue
        generation = sms_state.acquire_attempt(provider) if signal_ready else None
        if generation is None and signal_ready:
            reason = "primary_open"
            continue
        if provider != preferred:
            sms_state.SmsDeliveryEvent.objects.create(provider=provider, outcome="failover", reason=reason)
        try:
            if provider == sms_state.PRIMARY:
                timeout = min(SMS_TIMEOUT, FALLBACK_PRIMARY_TIMEOUT) if signal_ready else SMS_TIMEOUT
                tracking_id = _send_melipayamak_otp(phone, code, timeout)
            else:
                tracking_id = _send_signalads_otp(phone, code, routing=routing)
        except MeliPayamakError as error:
            sms_state.record_result(provider, error.code, generation=generation, cooldown=BREAKER_SECONDS)
            reason = "primary_failed"
        else:
            sms_state.record_result(provider, generation=generation)
            return tracking_id

    raise MeliPayamakError("SMS_UNAVAILABLE", "سامانه ارسال کد تأیید موقتاً در دسترس نیست.")


def preferred_provider(routing):
    preferred = routing.get("preferred", SMS_MODE)
    return preferred if preferred in sms_state.PROVIDERS else sms_state.PRIMARY


def _provider_key(provider, default):
    try:
        return sms_state.provider_key(provider, default)
    except sms_state.SmsCredentialError:
        raise MeliPayamakError("KEY_UNAVAILABLE", "کلید ذخیره‌شده قابل خواندن نیست.") from None


def melipayamak_ready(key):
    return bool(
        MELIPAYAMAK_USERNAME and key
        and re.fullmatch(r"[1-9][0-9]{0,9}", MELIPAYAMAK_OTP_BODY_ID)
        and MELIPAYAMAK_OTP_REPETITIONS in {"1", "2", "3", "4", "5"}
        and MELIPAYAMAK_OTP_TRANSPORT in {"rest", "soap"}
    )


def _send_melipayamak_otp(phone, code, timeout):
    key = _provider_key(sms_state.PRIMARY, MELIPAYAMAK_API_KEY)
    if not MELIPAYAMAK_USERNAME or not key:
        raise MeliPayamakError("CONFIG", "نام کاربری یا کلید ملی‌پیامک تنظیم نشده است.")
    if not re.fullmatch(r"[1-9][0-9]{0,9}", MELIPAYAMAK_OTP_BODY_ID) or MELIPAYAMAK_OTP_REPETITIONS not in {"1", "2", "3", "4", "5"}:
        raise MeliPayamakError(
            "CONFIG",
            "شناسه یا تعداد پارامترهای الگوی ملی‌پیامک معتبر نیست.",
        )

    text_values = [code] * int(MELIPAYAMAK_OTP_REPETITIONS)
    if MELIPAYAMAK_OTP_TRANSPORT == "rest":
        return _send_melipayamak_rest(phone, text_values, key, timeout)
    if MELIPAYAMAK_OTP_TRANSPORT != "soap":
        raise MeliPayamakError("CONFIG", "روش ارتباط با ملی‌پیامک معتبر نیست.")
    client = _get_soap_client(timeout)
    try:
        result = client.service.SendByBaseNumber(
            username=MELIPAYAMAK_USERNAME,
            password=key,
            text=text_values,
            to=phone,
            bodyId=int(MELIPAYAMAK_OTP_BODY_ID),
        )

    except Exception as exc:
        logger.error(
            "MeliPayamak SendByBaseNumber SOAP error: %s",
            type(exc).__name__,
        )
        raise MeliPayamakError(
            "SOAP_REQUEST",
            "در اجرای متد SendByBaseNumber خطای SOAP رخ داد.",
        ) from exc

    result = _result_value(
        result,
        "SendByBaseNumberResult",
    )

    return _check_send_result(result)


def _send_melipayamak_rest(phone, values, key, timeout):
    try:
        response = requests.post(
            MELIPAYAMAK_REST_URL,
            data={"username": MELIPAYAMAK_USERNAME, "password": key, "to": phone,
                  "bodyId": int(MELIPAYAMAK_OTP_BODY_ID), "text": ";".join(values)},
            timeout=(2, timeout), allow_redirects=False,
        )
    except requests.RequestException:
        raise MeliPayamakError("MELIPAYAMAK_CONNECTION") from None
    if not 200 <= response.status_code < 300:
        raise MeliPayamakError(f"MELIPAYAMAK_HTTP_{response.status_code}")
    try:
        result = response.json()
    except ValueError:
        raise MeliPayamakError("MELIPAYAMAK_RESPONSE") from None
    if not isinstance(result, dict):
        raise MeliPayamakError("MELIPAYAMAK_RESPONSE")
    value = str(result.get("Value", "")).strip()
    if value in ERRORS:
        raise MeliPayamakError(value)
    if str(result.get("RetStatus")) == "1" and re.fullmatch(r"[1-9][0-9]{2,39}", value):
        return value
    raise MeliPayamakError("MELIPAYAMAK_RESPONSE")


def signalads_options(routing):
    configured = routing.get("signalads")
    if configured:
        return configured
    return {"pattern_id": SIGNALADS_OTP_PATTERN_ID, "sender": SIGNALADS_SENDER,
            "parameters": SIGNALADS_PARAMETERS}


def signalads_ready(routing=None):
    routing = sms_state.routing_options() if routing is None else routing
    options = signalads_options(routing)
    enabled = routing.get("signalads") or (SIGNALADS_ENABLED and SIGNALADS_OTP_PATH == SIGNALADS_PATTERN_PATH)
    if not (enabled and re.fullmatch(r"[1-9][0-9]{0,9}", str(options["pattern_id"]))
            and options["sender"] and options["parameters"]):
        return False
    try:
        return bool(_provider_key(sms_state.FALLBACK, SIGNALADS_API_KEY))
    except MeliPayamakError:
        return False


def signalads_request(method, path, *, payload=None, key=None, params=None):
    key = key if key is not None else _provider_key(sms_state.FALLBACK, SIGNALADS_API_KEY)
    if not key:
        raise MeliPayamakError("SIGNALADS_CONFIG")
    try:
        response = requests.request(
            method, SIGNALADS_HOST + path,
            json=payload, params=params, timeout=SIGNALADS_TIMEOUT, allow_redirects=False,
            headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
        )
    except requests.RequestException:
        raise MeliPayamakError("SIGNALADS_CONNECTION") from None
    if not 200 <= response.status_code < 300:
        raise MeliPayamakError(f"SIGNALADS_HTTP_{response.status_code}")
    try:
        result = response.json()
    except ValueError:
        raise MeliPayamakError("SIGNALADS_RESPONSE") from None
    if not isinstance(result, dict):
        raise MeliPayamakError("SIGNALADS_RESPONSE")
    return result


def _send_signalads_otp(phone, code, *, routing=None):
    routing = sms_state.routing_options() if routing is None else routing
    if not signalads_ready(routing):
        raise MeliPayamakError("SIGNALADS_CONFIG")
    options = signalads_options(routing)
    result = signalads_request("POST", SIGNALADS_PATTERN_PATH, payload={
        "from": options["sender"], "number": "98" + phone[1:], "pattern_id": int(options["pattern_id"]),
        "parameters": {name: code for name in options["parameters"]},
    })
    message_id = result.get("id")
    if result.get("success") is True and type(message_id) is int and message_id > 0:
        return str(message_id)
    raise MeliPayamakError("SIGNALADS_RESPONSE")


def send_signalads_tracked(phone, code, *, test=False):
    try:
        tracking_id = _send_signalads_otp(_normalize_phone(phone), code)
    except MeliPayamakError as error:
        sms_state.record_result(sms_state.FALLBACK, error.code, test=test)
        raise
    sms_state.record_result(sms_state.FALLBACK, test=test)
    return tracking_id


# ==========================================================
# SMS: SOAP SendSimpleSMS2
# ==========================================================

def send_sms(phone: str, message: str) -> str:
    phone = _normalize_phone(phone)
    message = str(message).strip()

    if not message:
        raise MeliPayamakError(
            "EMPTY_MESSAGE",
            "متن پیامک خالی است.",
        )

    if "لغو11" not in message:
        message = f"{message}\nلغو11"

    key = _provider_key(sms_state.PRIMARY, MELIPAYAMAK_API_KEY)
    if not key:
        raise MeliPayamakError("CONFIG", "کلید ملی‌پیامک تنظیم نشده است.")
    client = _get_soap_client()

    try:
        result = client.service.SendSimpleSMS2(
            username=MELIPAYAMAK_USERNAME,
            password=key,
            to=phone,
            from_=MELIPAYAMAK_FROM,
            text=message,
            isflash=False,
        )

    except Exception as exc:
        logger.error(
            "MeliPayamak SendSimpleSMS2 SOAP error: %s",
            type(exc).__name__,
        )
        raise MeliPayamakError(
            "SOAP_REQUEST",
            "در اجرای متد ارسال پیامک خطای SOAP رخ داد.",
        ) from exc

    result = _result_value(
        result,
        "SendSimpleSMS2Result",
    )

    return _check_send_result(result)
