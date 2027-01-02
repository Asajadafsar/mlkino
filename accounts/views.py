from accounts.lookup_policy import identity_lookup,resolve_postal,service_error,outage
from rest_framework.exceptions import AuthenticationFailed, ValidationError as ApiValidationError
from .identity_policy import check_national_code

import logging
import os
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth import logout as django_logout
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils.crypto import salted_hmac
from accounts.models import SmsOtpReservation
from django.utils import timezone
from accounts.services.jibit import (
    JibitError,
    shahkar_match,
    postal_lookup,
)

from accounts.serializers import PostalLookupSerializer
from drf_spectacular.utils import OpenApiResponse, extend_schema

from rest_framework.parsers import (
    FormParser,
    JSONParser,
    MultiPartParser,
)
from rest_framework.permissions import (
    AllowAny,
    IsAuthenticated,
)
from rest_framework.views import APIView

from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.cookies import (
    ACCESS_COOKIE,
    REFRESH_COOKIE,
    clear_auth_cookies,
    set_access_cookie,
    set_auth_cookies,
)

from accounts.models import (
    OfficeSubscription,
    OtpToken,
    PasswordResetToken,
)

from accounts.serializers import (
    CompleteRegisterSerializer,
    LoginOtpSerializer,
    PasswordLoginSerializer,
    PasswordResetCompleteSerializer,
    PasswordResetSendOtpSerializer,
    PasswordResetVerifyOtpSerializer,
    ProfileUpdateSerializer,
    SendOtpSerializer,
    UserSerializer,
    VerifyOtpSerializer,
    build_tokens_for_user,
)
from accounts.validators import validate_iranian_national_code

from accounts.services.jibit import JibitError, shahkar_match
from accounts.services.sms import MeliPayamakError, send_otp_sms
from accounts.utils import error_response, success_response


logger = logging.getLogger(__name__)
User = get_user_model()


# ============================================================
# CONSTANTS
# ============================================================

OTP_LENGTH = 5
OTP_EXPIRY_SECONDS = 120
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 60
RESET_TOKEN_EXPIRY_SECONDS = 600


# ============================================================
# HELPERS
# ============================================================

def _generate_otp(length=OTP_LENGTH):
    return "".join(
        str(secrets.randbelow(10))
        for _ in range(length)
    )


def _serializer_errors_to_list(errors):
    result = []

    for field, messages in errors.items():
        if isinstance(messages, (list, tuple)):
            for message in messages:
                result.append({
                    "field": field,
                    "message": str(message),
                })
        else:
            result.append({
                "field": field,
                "message": str(messages),
            })

    return result


def _validation_error(serializer):
    errors = _serializer_errors_to_list(serializer.errors)
    return error_response(
        message="؛ ".join(error["message"] for error in errors) or "اطلاعات ارسالی معتبر نیست.",
        errors=errors,
        status_code=400,
    )


def _user_is_blocked(user):
    return (
        not user.is_active
        or user.account_status == User.AccountStatus.SUSPENDED
    )



def _issue_login_response(user, message="ورود موفق.", request=None):
    tokens = build_tokens_for_user(user, request)

    response = success_response(
        message=message,
        data={
            "is_logged_in": True,
            "is_registered": True,
            "next_step": (
                "dashboard"
                if not user.registration_required
                else "complete_register"
            ),
            "user": UserSerializer(user).data,
        },
    )

    return set_auth_cookies(
        response,
        tokens["access"],
        tokens["refresh"],
    )



def _find_valid_otp(phone, code, purpose=OtpToken.Purpose.LOGIN):
    otp = (
        OtpToken.objects.filter(
            phone=phone,
            purpose=purpose,
            is_used=False,
        )
        .order_by("-created_at")
        .first()
    )

    if not otp:
        return None, error_response(
            message="کد تأیید یافت نشد.",
            status_code=400,
        )

    if otp.is_expired:
        otp.is_used = True
        otp.save(update_fields=["is_used"])

        return None, error_response(
            message="کد تأیید منقضی شده است.",
            status_code=400,
        )

    if otp.attempts >= OTP_MAX_ATTEMPTS:
        otp.is_used = True
        otp.save(update_fields=["is_used"])

        return None, error_response(
            message="تعداد تلاش بیش از حد مجاز است.",
            status_code=429,
        )

    if not secrets.compare_digest(str(otp.code), str(code)):
        otp.attempts += 1

        if otp.attempts >= OTP_MAX_ATTEMPTS:
            otp.is_used = True
            otp.save(update_fields=["attempts", "is_used"])
        else:
            otp.save(update_fields=["attempts"])

        remaining = max(
            0,
            OTP_MAX_ATTEMPTS - otp.attempts,
        )

        return None, error_response(
            message=f"کد اشتباه است. {remaining} تلاش باقی مانده.",
            status_code=400,
        )

    return otp, None


@transaction.atomic
def _reserve_otp(phone, purpose):
    recipient = salted_hmac("mlkino.otp-reservation", phone, algorithm="sha256").hexdigest()
    reservation, _ = SmsOtpReservation.objects.select_for_update().get_or_create(recipient=recipient)
    now = timezone.now()
    recent = OtpToken.objects.filter(phone=phone, purpose=purpose, is_used=False).order_by("-created_at").first()
    deadlines = [reservation.reserved_until]
    if recent:
        deadlines.append(recent.created_at + timedelta(seconds=OTP_RESEND_COOLDOWN_SECONDS))
    wait = max((int((deadline - now).total_seconds()) + 1 for deadline in deadlines if deadline and deadline > now), default=0)
    if wait:
        return recipient, None, wait

    otp = OtpToken.objects.create(phone=phone, code=_generate_otp(), purpose=purpose,
                                  expires_at=now + timedelta(seconds=OTP_EXPIRY_SECONDS))
    reservation.otp_id = otp.pk
    reservation.reserved_until = now + timedelta(seconds=90)
    reservation.save(update_fields=["otp_id", "reserved_until"])
    return recipient, otp, 0


def _send_otp(phone, purpose=OtpToken.Purpose.LOGIN):
    recipient, otp, wait = _reserve_otp(phone, purpose)
    if wait:
        return error_response(
            message=f"لطفاً {wait} ثانیه دیگر تلاش کنید.",
            errors=[{"field": "phone", "code": "otp_resend_cooldown",
                     "message": f"ارسال مجدد تا {wait} ثانیه دیگر امکان‌پذیر نیست."}],
            status_code=429,
        )
    otp_id = otp.pk

    try:
        tracking_id = send_otp_sms(phone, otp.code)

        if not tracking_id:
            raise MeliPayamakError(
                "EMPTY_TRACKING_ID",
                "شناسه پیگیری دریافت نشد.",
            )

        OtpToken.objects.filter(phone=phone, is_used=False, pk__lt=otp_id).update(is_used=True)

    except MeliPayamakError as exc:
        otp.delete()

        logger.error(
            "OTP SMS error: %s",
            exc.code,
        )

        return error_response(
            message="ارسال پیامک ناموفق بود.",
            errors=[{
                "code": str(exc.code),
                "message": exc.message,
            }],
            status_code=503,
        )

    except Exception as exc:
        otp.delete()

        logger.error("Unexpected OTP error: %s", type(exc).__name__)

        return error_response(
            message="خطای داخلی هنگام ارسال پیامک.",
            status_code=500,
        )

    finally:
        SmsOtpReservation.objects.filter(recipient=recipient, otp_id=otp_id).update(otp_id=None, reserved_until=None)

    return success_response(
        message="کد تأیید ارسال شد.",
        data={
            "expires_in": OTP_EXPIRY_SECONDS,
        },
    )


# ============================================================
# 1. SEND OTP
# ============================================================

@extend_schema(
    tags=["احراز هویت"],
    summary="ارسال کد تأیید",
    request=SendOtpSerializer,
    responses={
        200: OpenApiResponse(description="کد ارسال شد"),
        429: OpenApiResponse(description="محدودیت ارسال"),
    },
)
class SendOtpView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = SendOtpSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        phone = serializer.validated_data["phone"]

        return _send_otp(phone)


# ============================================================
# 2. VERIFY OTP / REGISTER
# ============================================================

@extend_schema(
    tags=["احراز هویت"],
    summary="تأیید کد ورود یا ثبت‌نام",
    request=VerifyOtpSerializer,
)
class VerifyOtpView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = VerifyOtpSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        phone = serializer.validated_data["phone"]
        code = serializer.validated_data["code"]

        with transaction.atomic():
            otp, error = _find_valid_otp(phone, code)

            if error is not None:
                return error

            user, created = User.objects.get_or_create(
                phone=phone,
                defaults={
                    "phone_verified": True,
                    "is_active": True,
                },
            )

            if _user_is_blocked(user):
                return error_response(
                    message="حساب کاربری غیرفعال یا تعلیق شده است.",
                    status_code=403,
                )

            otp.is_used = True
            otp.save(update_fields=["is_used"])

            user.phone_verified = True
            user.last_login = timezone.now()

            user.save(
                update_fields=[
                    "phone_verified",
                    "last_login",
                ]
            )

        tokens = build_tokens_for_user(user, request)

        if user.registration_required:
            response = success_response(
                message="کد تأیید شد.",
                data={
                    "next_step": "complete_register",
                },
            )
        else:
            response = success_response(
                message="ورود موفق.",
                data={
                    "next_step": "dashboard",
                    "user": UserSerializer(user).data,
                },
            )

        return set_auth_cookies(
            response,
            tokens["access"],
            tokens["refresh"],
        )


# ============================================================
# 3. COMPLETE REGISTRATION
# ============================================================


@extend_schema(
    tags=["احراز هویت"],
    summary="تکمیل ثبت‌نام",
    request=CompleteRegisterSerializer,
)
class CompleteRegisterView(APIView):
    permission_classes = [IsAuthenticated]

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def post(self, request):
        user = request.user

        if user.has_profile:
            return error_response(
                message="پروفایل شما قبلاً تکمیل شده است.",
                status_code=409,
            )

        serializer = CompleteRegisterSerializer(
            data=request.data,
            context={
                "request": request,
            },
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        national_code = serializer.validated_data[
            "national_code"
        ]

        try:
            identity_lookup(national_code,user.phone,shahkar_match)
        except JibitError as exc:
            return error_response(message=str(exc),errors=[{"field":"national_code","message":str(exc)}],status_code=exc.status_code)
        try:
            postal_address=resolve_postal(serializer.validated_data['postal_code'],{},postal_lookup)
        except JibitError as exc:
            result=error_response(message=str(exc),errors=[{"field":"postal_code","message":str(exc)}],status_code=exc.status_code)
            result.data['manual_address_allowed']=False
            result.data['error_code']=exc.code
            return result
        serializer.context['postal_address']=postal_address
        serializer.context['identity_verified']=True

        new_avatar = serializer.validated_data.get(
            "avatar"
        )

        old_avatar_path = None

        if new_avatar and user.avatar:
            try:
                old_avatar_path = user.avatar.path
            except (ValueError, NotImplementedError):
                pass

        try:
            user = serializer.save()
        except ApiValidationError as exc:
            errors = _serializer_errors_to_list(exc.detail)
            return error_response(message='؛ '.join(item['message'] for item in errors), errors=errors, status_code=400)
        user.refresh_from_db()

        if old_avatar_path:
            try:
                if os.path.isfile(old_avatar_path):
                    os.remove(old_avatar_path)
            except OSError:
                logger.warning(
                    "Could not remove previous avatar"
                )

        return success_response(
            message="ثبت‌نام و استعلام هویت و نشانی تکمیل شد.",
            data={
                "user": UserSerializer(user).data,
                "next_step": "dashboard",
            },
            status_code=201,
        )



# ============================================================
# 4. PASSWORD LOGIN
# ============================================================

@extend_schema(
    tags=["احراز هویت"],
    summary="ورود با رمز عبور",
    request=PasswordLoginSerializer,
)
class PasswordLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordLoginSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            errors = _serializer_errors_to_list(
                serializer.errors
            )

            phone_errors = serializer.errors.get("phone", [])
            password_errors = serializer.errors.get("password", [])

            is_not_registered = any(
                getattr(error, "code", None)
                == "user_not_registered"
                for error in phone_errors
            )

            is_invalid_password = any(
                getattr(error, "code", None)
                == "invalid_password"
                for error in password_errors
            )

            if is_not_registered:
                message = "این شماره موبایل هنوز ثبت‌نام نکرده است."
                status_code = 404
                is_registered = False
                error_code = "user_not_registered"

            elif is_invalid_password:
                message = "رمز عبور اشتباه است."
                status_code = 401
                is_registered = True
                error_code = "invalid_password"

            else:
                message = "اطلاعات ارسالی معتبر نیست."
                status_code = 400
                is_registered = None
                error_code = "validation_error"

            response = error_response(
                message=message,
                errors=errors,
                status_code=status_code,
            )

            response.data["data"] = {
                "is_logged_in": False,
                "is_registered": is_registered,
                "error_code": error_code,
                "next_step": (
                    "register"
                    if is_not_registered
                    else None
                ),
            }

            return response

        user = serializer.validated_data["user"]

        if _user_is_blocked(user):
            response = error_response(
                message="حساب کاربری غیرفعال یا تعلیق شده است.",
                status_code=403,
            )

            response.data["data"] = {
                "is_logged_in": False,
                "is_registered": True,
                "error_code": "account_blocked",
                "next_step": None,
            }

            return response

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])

        return _issue_login_response(user, request=request)




# ============================================================
# 5. CHANGE PASSWORD
# ============================================================

class ChangePasswordView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(
        tags=["احراز هویت"],
        summary="مسدودسازی مسیر قدیمی تغییر رمز با رمز فعلی",
        request=None,
        responses={410: OpenApiResponse(description="تغییر رمز فقط پس از تأیید OTP امکان‌پذیر است.")},
    )
    def post(self, request):
        return error_response(message='تغییر رمز با رمز فعلی غیرفعال است؛ ابتدا کد پیامکی را تأیید کنید و سپس رمز جدید را ثبت کنید.',status_code=410)


class PasswordChangeSendOtpView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if request.data and (not isinstance(request.data, dict) or set(request.data)):
            return error_response(message='درخواست ارسال کد معتبر نیست.',status_code=400)
        user=request.user
        if _user_is_blocked(user):
            return error_response(message='حساب کاربری غیرفعال است.',status_code=403)
        return _send_otp(user.phone,purpose=OtpToken.Purpose.PASSWORD_CHANGE)


class PasswordChangeVerifyOtpView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not isinstance(request.data, dict) or set(request.data) != {'code'}:
            return error_response(message='فقط کد پیامکی لازم است.',status_code=400)
        user=request.user
        serializer=PasswordResetVerifyOtpSerializer(data={'phone':user.phone,'code':request.data.get('code')})
        if not serializer.is_valid():
            return _validation_error(serializer)
        with transaction.atomic():
            otp,error=_find_valid_otp(user.phone,serializer.validated_data['code'],purpose=OtpToken.Purpose.PASSWORD_CHANGE)
            if error is not None:return error
            otp.is_used=True
            otp.save(update_fields=['is_used'])
            PasswordResetToken.objects.filter(user=user,is_used=False).update(is_used=True)
            reset_token=PasswordResetToken.objects.create(user=user,expires_at=timezone.now()+timedelta(seconds=RESET_TOKEN_EXPIRY_SECONDS))
        return success_response(message='کد پیامکی تأیید شد.',data={'reset_token':str(reset_token.token),'expires_in':RESET_TOKEN_EXPIRY_SECONDS,'phone':user.phone})


# ============================================================
# 6. PASSWORD RESET - SEND OTP
# ============================================================

@extend_schema(
    tags=["فراموشی رمز"],
    summary="ارسال کد بازیابی رمز",
    request=PasswordResetSendOtpSerializer,
)
class PasswordResetSendOtpView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordResetSendOtpSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        phone = serializer.validated_data["phone"]

        user = User.objects.filter(
            phone=phone,
            is_active=True,
        ).first()

        if not user:
            return error_response(
                message="کاربری با این شماره یافت نشد.",
                status_code=404,
            )

        return _send_otp(phone,purpose=OtpToken.Purpose.PASSWORD_RESET)


# ============================================================
# 7. PASSWORD RESET - VERIFY OTP
# ============================================================

@extend_schema(
    tags=["فراموشی رمز"],
    summary="تأیید کد بازیابی رمز",
    request=PasswordResetVerifyOtpSerializer,
)
class PasswordResetVerifyOtpView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordResetVerifyOtpSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        phone = serializer.validated_data["phone"]
        code = serializer.validated_data["code"]

        with transaction.atomic():
            otp, error = _find_valid_otp(phone, code,purpose=OtpToken.Purpose.PASSWORD_RESET)

            if error is not None:
                return error

            user = User.objects.filter(
                phone=phone
            ).first()

            if not user:
                return error_response(
                    message="کاربری با این شماره یافت نشد.",
                    status_code=404,
                )

            if _user_is_blocked(user):
                return error_response(
                    message="حساب کاربری غیرفعال است.",
                    status_code=403,
                )

            otp.is_used = True
            otp.save(update_fields=["is_used"])

            PasswordResetToken.objects.filter(
                user=user,
                is_used=False,
            ).update(is_used=True)

            reset_token = PasswordResetToken.objects.create(
                user=user,
                expires_at=timezone.now() + timedelta(
                    seconds=RESET_TOKEN_EXPIRY_SECONDS
                ),
            )

        return success_response(
            message="کد تأیید شد.",
            data={
                "reset_token": str(reset_token.token),
                "expires_in": RESET_TOKEN_EXPIRY_SECONDS,
                "phone": phone,
            },
        )


# ============================================================
# 8. PASSWORD RESET - COMPLETE
# ============================================================

@extend_schema(
    tags=["فراموشی رمز"],
    summary="تنظیم رمز عبور جدید",
    request=PasswordResetCompleteSerializer,
)
class PasswordResetCompleteView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordResetCompleteSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        token_value = serializer.validated_data["token"]
        new_password = serializer.validated_data[
            "new_password"
        ]

        with transaction.atomic():
            try:
                reset_token = (
                    PasswordResetToken.objects
                    .select_for_update()
                    .get(token=token_value)
                )

            except PasswordResetToken.DoesNotExist:
                return error_response(
                    message="توکن بازیابی نامعتبر است.",
                    status_code=400,
                )

            if reset_token.is_used:
                return error_response(
                    message="این توکن قبلاً استفاده شده است.",
                    status_code=400,
                )

            if reset_token.is_expired:
                reset_token.is_used = True
                reset_token.save(
                    update_fields=["is_used"]
                )

                return error_response(
                    message="توکن بازیابی منقضی شده است.",
                    status_code=400,
                )

            user = reset_token.user

            user.set_password(new_password)
            user.save(update_fields=["password"])

            from accounts.models import DeviceSession
            DeviceSession.objects.filter(user=user,revoked_at__isnull=True).update(revoked_at=timezone.now())

            reset_token.is_used = True
            reset_token.save(
                update_fields=["is_used"]
            )

            PasswordResetToken.objects.filter(
                user=user,
                is_used=False,
            ).update(is_used=True)

        response=success_response(message="رمز عبور با موفقیت تغییر کرد. برای امنیت، دوباره وارد حساب شوید.",data={"phone":user.phone})
        return clear_auth_cookies(response)


# ============================================================
# 9. CURRENT USER / ME
# ============================================================

@extend_schema(
    tags=["پروفایل"],
    summary="اطلاعات کاربر جاری",
)
class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        return success_response(
            message="اطلاعات کاربر",
            data={
                "user": UserSerializer(user).data,
                "next_step": (
                    "dashboard"
                    if user.has_profile
                    else "complete_register"
                ),
            },
        )


# ============================================================
# 10. LOGIN WITH OTP
# ============================================================

@extend_schema(
    tags=["احراز هویت"],
    summary="ورود کاربران ثبت‌نام‌شده با OTP",
    request=LoginOtpSerializer,
)
class LoginWithOtpView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = LoginOtpSerializer(
            data=request.data
        )

        if not serializer.is_valid():
            return _validation_error(serializer)

        phone = serializer.validated_data["phone"]
        code = serializer.validated_data["code"]

        with transaction.atomic():
            otp, error = _find_valid_otp(phone, code)

            if error is not None:
                return error

            user = User.objects.filter(
                phone=phone
            ).first()

            if not user:
                return error_response(
                    message="ابتدا ثبت‌نام کنید.",
                    errors=[{
                        "code": "user_not_registered",
                        "message": "کاربری با این شماره وجود ندارد.",
                    }],
                    status_code=400,
                )

            if _user_is_blocked(user):
                return error_response(
                    message="حساب کاربری غیرفعال است.",
                    status_code=403,
                )

            otp.is_used = True
            otp.save(update_fields=["is_used"])

            user.last_login = timezone.now()
            user.save(update_fields=["last_login"])

        return _issue_login_response(user, request=request)


# ============================================================
# 11. LOGOUT
# ============================================================

@extend_schema(
    tags=["احراز هویت"],
    summary="خروج از حساب",
    request=None,
)
class LogoutView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        refresh_value = request.COOKIES.get(
            REFRESH_COOKIE
        )

        if refresh_value:
            try:
                from accounts.models import DeviceSession
                from accounts.sessions import refresh_key
                token = RefreshToken(refresh_value)
                DeviceSession.objects.filter(refresh_key=refresh_key(token)).update(revoked_at=timezone.now())
            except (TokenError, KeyError):
                pass
            try:
                refresh_token = RefreshToken(
                    refresh_value
                )

                refresh_token.blacklist()

            except (TokenError, AttributeError):
                logger.warning(
                    "Refresh token invalid or blacklist unavailable"
                )

            except Exception:
                logger.exception(
                    "Failed to blacklist refresh token"
                )

        django_logout(request)

        response = success_response(
            message="خروج موفق."
        )

        return clear_auth_cookies(response)


# ============================================================
# 12. REFRESH ACCESS TOKEN
# ============================================================

@extend_schema(
    tags=["احراز هویت"],
    summary="تمدید توکن دسترسی",
    request=None,
)
class RefreshTokenView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        refresh_value = request.COOKIES.get(
            REFRESH_COOKIE
        )

        if not refresh_value:
            return error_response(
                message="رفرش توکن یافت نشد.",
                status_code=401,
            )

        try:
            refresh_token = RefreshToken(
                refresh_value
            )

            from accounts.sessions import SessionJWTAuthentication, refresh_key
            from accounts.models import DeviceSession
            user = SessionJWTAuthentication().get_user(refresh_token)
            if DeviceSession.objects.filter(refresh_key=refresh_key(refresh_token), revoked_at__isnull=False).exists():
                return clear_auth_cookies(error_response(message='نشست بسته شده است.', status_code=401))
            access_token = str(refresh_token.access_token)

        except (TokenError, AuthenticationFailed):
            response = error_response(
                message="رفرش توکن نامعتبر یا منقضی است.",
                status_code=401,
            )

            return clear_auth_cookies(response)

        response = success_response(
            message="توکن دسترسی تمدید شد."
        )

        return set_access_cookie(
            response,
            access_token,
        )


# ============================================================
# 13. PROFILE
# ============================================================

# ============================================================
# 13. PROFILE — GET + PUT
# ============================================================

@extend_schema(
    tags=["پروفایل"],
    summary="دریافت و ویرایش اطلاعات پروفایل",
)
class ProfileView(APIView):
    permission_classes = [IsAuthenticated]

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def _get_profile_data(self, request, user):
        from .locality import user_location_defaults

        avatar_url = None

        if user.avatar:
            avatar_url = request.build_absolute_uri(
                user.avatar.url
            )

        from panel.serializers import role_profile_data
        from panel.workflow_services import expert_permissions
        from .office_availability import office_operations_paused
        from .office_profile_assets import dashboard_artwork
        from .private_media import document_url
        permissions=expert_permissions(user) if user.role=='expert' else {}
        permissions['can_finance']=user.is_superuser or user.role in ('superadmin','agency') or user.business_roles.filter(role='finance').exists() and permissions.get('can_manage_finance',True)
        office_data = {}
        managed_session = getattr(request._request, "impersonation_session", None) is not None
        if user.role == user.Role.AGENCY:
            if user.is_active and user.account_status == user.AccountStatus.ACTIVE and not managed_session:
                subscription, _ = OfficeSubscription.objects.get_or_create(office=user)
            else:
                subscription = OfficeSubscription.objects.filter(office=user).first()
            office_data = {
                "office_code": subscription.collaboration_code if subscription else None,
                "office_paused": bool(subscription and subscription.paused_at),
                "office_reopen_requested": bool(subscription and subscription.reopen_requested_at),
            }
        elif user.role == user.Role.EXPERT:
            office_data["office_paused"] = office_operations_paused(user)
        return {
            **role_profile_data(user, {"request": request}),
            **office_data,
            "dashboard_welcome_image": None,
            "dashboard_welcome_logo": None,
            **dashboard_artwork(request, user, paused=office_data.get("office_paused", False)),
            "national_code_image": (document_url(user.pk, 'national-card', request)
                                    if user.role == user.Role.AGENCY and user.national_code_image else None),
            "id": user.id,
            "phone": user.phone,
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "full_name": user.full_name,
            "national_code": user.national_code,
            "birth_date": user.birth_date,
            "avatar": avatar_url,
            "province": user.province,
            "city": user.city,
            "district": user.district,
            "neighborhood": user.neighborhood,
            "location_defaults": user_location_defaults(user),
            "postal_code": user.postal_code,
            "address": user.address,
            "address_source": user.address_source,
            "user_type": user.user_type,
            "user_type_display":
                user.get_user_type_display(),
            "role": user.role,
            "role_display":
                user.get_role_display(),
            "account_status": user.account_status,
            "account_status_display":
                user.get_account_status_display(),
            "verification_status":
                user.verification_status,
            "verification_status_display":
                user.get_verification_status_display(),
            "phone_verified": user.phone_verified,
            "national_code_verified":
                user.national_code_verified,
            "is_active": user.is_active,
            "is_staff": user.is_staff,
            "is_superuser": user.is_superuser,
            "admin_level": user.admin_level,
            "has_profile": user.has_profile,
            "registration_required": user.registration_required,
            "managed_session": managed_session,
            "workspace_roles": list(user.business_roles.values('workspace_id','role')),
            "permissions": permissions,
            "last_login": user.last_login,
            "date_joined": user.date_joined,
            "profile_updated_at": user.profile_updated_at,
        }

    @extend_schema(
        tags=["پروفایل"],
        summary="دریافت اطلاعات کامل پروفایل",
        responses={200: UserSerializer},
    )
    def get(self, request):
        from django.middleware.csrf import get_token
        get_token(request)
        response = success_response(
            message="اطلاعات پروفایل",
            data=self._get_profile_data(
                request,
                request.user,
            ),
        )
        response["Cache-Control"] = "private, no-store"
        return response

    @extend_schema(
        tags=["پروفایل"],
        summary="ویرایش اطلاعات پروفایل",
        request=ProfileUpdateSerializer,
        responses={200: UserSerializer},
    )
    def patch(self, request):
        return self.put(request)

    def put(self, request):
        user = request.user
        unknown = set(request.data) - set(ProfileUpdateSerializer.Meta.fields)
        if unknown:
            return error_response(message='این فیلدها قابل ویرایش نیستند: ' + '، '.join(sorted(unknown)), status_code=400)

        serializer = ProfileUpdateSerializer(
            instance=user,
            data=request.data,
            context={
                "request": request,
            },
        )

        if not serializer.is_valid():
            errors = _serializer_errors_to_list(
                serializer.errors
            )

            message = (
                errors[0]["message"]
                if errors
                else "اطلاعات ارسالی معتبر نیست."
            )

            return error_response(
                message=message,
                errors=errors,
                status_code=400,
            )

        location_fields={'postal_code','province','city','address','postal_manual'}
        code=serializer.validated_data.get('postal_code',user.postal_code)
        if location_fields.intersection(request.data) and code:
            unchanged=(code==user.postal_code and user.address_source=='postal'
                and not serializer.validated_data.get('postal_manual',False)
                and all(serializer.validated_data.get(field,getattr(user,field))==getattr(user,field) for field in ('province','city','address')))
            try:
                serializer.context['postal_address']=({field:getattr(user,field) for field in ('postal_code','province','city','address','address_source')}
                    if unchanged else resolve_postal(code,{**request.data,**serializer.validated_data},postal_lookup))
            except JibitError as exc:
                result=error_response(message=str(exc),errors=[{'field':'postal_code','message':str(exc)}],status_code=exc.status_code)
                result.data['manual_address_allowed']=outage(exc)
                return result

        user = serializer.save()
        user.profile_updated_at = timezone.now()
        user.save(update_fields=['profile_updated_at'])
        user.refresh_from_db()
        from panel.views import record_activity
        record_activity(request, event='profile.update', description='اطلاعات پروفایل به‌روز شد.')

        return success_response(
            message="اطلاعات پروفایل با موفقیت ویرایش شد.",
            data=self._get_profile_data(
                request,
                user,
            ),
        )




@extend_schema(
    tags=["پروفایل"],
    summary="استعلام آدرس با کد پستی از جیبیت",
    parameters=[PostalLookupSerializer],
)
class PostalLookupView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = PostalLookupSerializer(
            data=request.query_params
        )

        if not serializer.is_valid():
            errors = _serializer_errors_to_list(
                serializer.errors
            )

            return error_response(
                message=(
                    errors[0]["message"]
                    if errors
                    else "کد پستی نامعتبر است."
                ),
                errors=errors,
                status_code=400,
            )

        try:
            result = postal_lookup(
                serializer.validated_data["postal_code"]
            )

        except JibitError as exc:
            exc=service_error(exc,"postal")
            result=error_response(
                message=str(exc),
                errors=[{
                    "field": "postal_code",
                    "message": str(exc),
                }],
                status_code=exc.status_code,
            )
            result.data["manual_address_allowed"]=outage(exc)
            result.data["error_code"]=exc.code
            return result

        from .locality import locality_districts
        return success_response(
            message="آدرس کد پستی دریافت شد.",
            data={**result, "districts": [row['name'] for row in locality_districts(
                result.get('province'), result.get('city'),
            )]},
        )





# ============================================================
# BUSINESS AUDIT EVENTS (SERVER-SIDE, AUTHENTICATED)
# ============================================================
class RecordActivityEventView(APIView):
    permission_classes = [IsAuthenticated]
    ALLOWED_EVENTS = {"profile.view", "dashboard.open", "property.view", "property.search", "notification.read"}

    def post(self, request):
        from accounts.models import ActivityLog
        from accounts.client_ip import get_client_ip
        event = request.data.get("event")
        if event not in self.ALLOWED_EVENTS:
            return error_response("رویداد نامعتبر است.", status_code=400)
        ActivityLog.objects.create(
            actor=request.user, event=event, category="business",
            method="EVENT", path=request.path[:500], status_code=200,
            ip_address=get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", "")[:500],
            metadata={},
        )
        return success_response("رویداد ثبت شد.", data={"recorded": True})


class IdentityRetryView(APIView):
    permission_classes=[IsAuthenticated]
    def post(self,request):
        user=request.user
        if not isinstance(request.data, dict) or set(request.data) - {'national_code'}:
            return error_response(message='فقط کد ملی حساب خودتان قابل ثبت و استعلام است.',status_code=400)
        raw_code=request.data.get('national_code',user.national_code)
        try:
            national_code=validate_iranian_national_code(raw_code)
        except (DjangoValidationError, TypeError) as exc:
            message='کد ملی معتبر وارد کنید.'
            if isinstance(exc,DjangoValidationError) and exc.messages:message=exc.messages[0]
            return error_response(message=message,errors=[{'field':'national_code','message':message}],status_code=400)
        changed=national_code != user.national_code
        if user.national_code_verified and changed:
            return error_response(message='کد ملیِ تأییدشده قابل تغییر نیست؛ برای اصلاح آن با پشتیبانی تماس بگیرید.',status_code=403)
        if user.national_code_verified:
            return self.result(user)
        try:
            check_national_code(user.pk, national_code)
            identity_lookup(national_code, user.phone, shahkar_match)
            verified = True
        except JibitError as exc:
            if not outage(exc):
                return error_response(message=str(exc), errors=[{'field': 'national_code', 'message': str(exc)}], status_code=exc.status_code)
            verified = False
        except ApiValidationError as exc:
            return self.duplicate(exc)
        try:
            with transaction.atomic():
                user = User.objects.select_for_update().get(pk=user.pk)
                if user.national_code_verified:
                    if user.national_code != national_code:
                        return error_response(message='کد ملیِ تأییدشده قابل تغییر نیست.', status_code=403)
                    return self.result(user)
                check_national_code(user.pk, national_code, lock=True)
                user.national_code = national_code
                user.national_code_verified = verified
                user.verification_status = User.VerificationStatus.VERIFIED if verified else User.VerificationStatus.PENDING
                user.profile_updated_at = timezone.now()
                user.save(update_fields=['national_code', 'national_code_verified', 'verification_status', 'profile_updated_at'])
        except ApiValidationError as exc:
            return self.duplicate(exc)
        return self.result(user)

    @staticmethod
    def duplicate(error):
        message = str(error.detail['national_code'][0])
        return error_response(message=message, errors=[{'field': 'national_code', 'message': message}], status_code=400)

    @staticmethod
    def result(user):
        message = ('تطبیق هویت با موفقیت انجام شد.' if user.national_code_verified else
                   'کد ملی ثبت شد؛ سرویس احراز هویت موقتاً در دسترس نیست و حساب در انتظار استعلام قرار گرفت.')
        return success_response(message=message, data={'national_code': user.national_code,
            'national_code_verified': user.national_code_verified, 'verification_status': user.verification_status})


class LandingSessionView(APIView):
    """Minimal cookie-authenticated identity for the public landing header."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        avatar = request.build_absolute_uri(user.avatar.url) if user.avatar else None
        response = success_response(data={
            'id': user.pk, 'full_name': user.full_name,
            'avatar': avatar, 'role_display': user.get_role_display(), 'role': user.role,
        }, message='وضعیت ورود دریافت شد.')
        response['Cache-Control'] = 'private, no-store'
        response['Vary'] = 'Cookie, Origin'
        return response
