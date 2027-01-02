from django.contrib.auth import get_user_model
from django.db import transaction
from .identity_policy import check_national_code
from .locality import registration_locality, user_location_defaults
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken
from accounts.services.jibit import (
    JibitError,
    normalize_postal_code,
)
from accounts.validators import (
    validate_iranian_mobile,
    validate_iranian_national_code,
)

User = get_user_model()


def build_tokens_for_user(user, request=None) -> dict:
    refresh = RefreshToken.for_user(user)
    from accounts.sessions import create_device_session
    create_device_session(user, refresh, request)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


# ==================================================================
# User — خواندن
# ==================================================================
class UserSerializer(serializers.ModelSerializer):
    agency_profile = serializers.SerializerMethodField()
    expert_profile = serializers.SerializerMethodField()
    location_defaults = serializers.SerializerMethodField()

    def get_location_defaults(self, obj):
        return user_location_defaults(obj)

    def get_agency_profile(self, obj):
        from panel.serializers import role_profile_data
        return role_profile_data(obj, self.context).get("agency_profile")

    def get_expert_profile(self, obj):
        from panel.serializers import role_profile_data
        return role_profile_data(obj, self.context).get("expert_profile")
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    account_status_display = serializers.CharField(
        source="get_account_status_display", read_only=True
    )
    verification_status_display = serializers.CharField(
        source="get_verification_status_display", read_only=True
    )
    user_type_display = serializers.CharField(
        source="get_user_type_display", read_only=True
    )
    full_name = serializers.CharField(read_only=True)
    has_profile = serializers.BooleanField(read_only=True)
    registration_required = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "agency_profile", "expert_profile",
            "id", "phone", "email", "first_name", "last_name", "full_name",
            "national_code", "birth_date", "avatar",
            "province", "city", "district", "neighborhood", "location_defaults", "postal_code", "address", "address_source",
            "user_type", "user_type_display",
            "role", "role_display",
            "account_status", "account_status_display",
            "phone_verified", "national_code_verified",
            "verification_status", "verification_status_display",
            "has_profile", "registration_required", "admin_level", "is_active",
            "last_login", "date_joined", "profile_updated_at",
        ]
        read_only_fields = fields


# ==================================================================
# OTP
# ==================================================================
class SendOtpSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=11, validators=[validate_iranian_mobile])

    def validate_phone(self, value):
        return validate_iranian_mobile(value)


class VerifyOtpSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=11, validators=[validate_iranian_mobile])
    code = serializers.CharField(min_length=4, max_length=6)

    def validate_phone(self, value):
        return validate_iranian_mobile(value)




class CompleteRegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_birth_date(self, value):
        from django.utils import timezone
        if value >= timezone.localdate():
            raise serializers.ValidationError('تاریخ تولد باید پیش از امروز باشد.')
        return value
    def validate_avatar(self, value):
        from .media_processing import optimized_avatar
        return optimized_avatar(value)

    postal_manual = serializers.BooleanField(required=False, default=False)
    province = serializers.CharField(required=False,allow_blank=True,max_length=50)
    city = serializers.CharField(required=False,allow_blank=True,max_length=50)
    district = serializers.CharField(required=False, allow_blank=True, max_length=150)
    neighborhood = serializers.CharField(required=False, allow_blank=True, max_length=150)
    address = serializers.CharField(required=False,allow_blank=True,max_length=2000)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)

    national_code = serializers.CharField(
        max_length=10,
        validators=[validate_iranian_national_code],
    )

    birth_date = serializers.DateField(
        required=True,
        allow_null=False,
    )

    avatar = serializers.ImageField(
        required=True,
        allow_null=False,
    )

    postal_code = serializers.CharField(
        max_length=10,
    )

    password = serializers.CharField(
        write_only=True,
        min_length=8,
        trim_whitespace=False,
    )

    password_confirm = serializers.CharField(
        write_only=True,
        min_length=8,
        trim_whitespace=False,
    )

    user_type = serializers.ChoiceField(
        choices=User.UserType.choices,
    )

    def validate_postal_code(self, value):
        try:
            return normalize_postal_code(value)
        except JibitError as exc:
            raise serializers.ValidationError(
                str(exc)
            ) from exc

    def validate_national_code(self, value):
        return validate_iranian_national_code(value)

    def validate(self, attrs):
        user = self.context["request"].user

        if user.has_profile:
            raise serializers.ValidationError(
                "پروفایل شما قبلاً تکمیل شده است."
            )

        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({
                "password_confirm":
                    "رمز عبور و تکرار آن یکسان نیستند."
            })

        check_national_code(user.pk, attrs['national_code'])

        return attrs

    @transaction.atomic
    def save(self, **kwargs):
        user = User.objects.select_for_update().get(pk=self.context['request'].user.pk)
        data = self.validated_data
        if user.has_profile:
            raise serializers.ValidationError({'national_code': 'پروفایل شما قبلاً تکمیل شده است.'})
        check_national_code(user.pk, data['national_code'], lock=True)

        postal = self.context["postal_address"]
        district, neighborhood = registration_locality(postal, data)

        user.first_name = data["first_name"]
        user.last_name = data["last_name"]
        user.email = data["email"]
        user.national_code = data["national_code"]
        user.birth_date = data.get("birth_date")

        if data.get("avatar"):
            user.avatar = data["avatar"]

        user.postal_code = postal["postal_code"]
        user.province = postal["province"]
        user.city = postal["city"]
        user.district = district or None
        user.neighborhood = neighborhood or None
        user.address = postal["address"]
        user.address_source = postal.get("address_source","postal")

        user.user_type = data["user_type"]
        user.set_password(data["password"])

        user.role = User.Role.USER
        user.national_code_verified = self.context.get("identity_verified",True)
        user.verification_status = User.VerificationStatus.VERIFIED if user.national_code_verified else User.VerificationStatus.PENDING

        user.save()

        return user



# ==================================================================
# ورود با رمز
# ==================================================================

class PasswordLoginSerializer(serializers.Serializer):
    phone = serializers.CharField(
        max_length=11,
        validators=[validate_iranian_mobile],
    )

    password = serializers.CharField(
        write_only=True,
        min_length=6,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        phone = validate_iranian_mobile(attrs["phone"])
        password = attrs["password"]

        user = User.objects.filter(phone=phone).first()

        if user is None:
            raise serializers.ValidationError(
                {
                    "phone": [
                        serializers.ErrorDetail(
                            "کاربری با این شماره ثبت‌نام نکرده است.",
                            code="user_not_registered",
                        )
                    ]
                }
            )

        if not user.check_password(password):
            raise serializers.ValidationError(
                {
                    "password": [
                        serializers.ErrorDetail(
                            "رمز عبور اشتباه است.",
                            code="invalid_password",
                        )
                    ]
                }
            )

        attrs["user"] = user
        return attrs



# ==================================================================
# فراموشی رمز — مرحله ۱: ارسال OTP
# ==================================================================
class PasswordResetSendOtpSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=11, validators=[validate_iranian_mobile])

    def validate_phone(self, value):
        value = validate_iranian_mobile(value)
        if not User.objects.filter(phone=value).exists():
            raise serializers.ValidationError("کاربری با این شماره یافت نشد.")
        return value


# ==================================================================
# فراموشی رمز — مرحله ۲: تایید OTP
# ==================================================================
class PasswordResetVerifyOtpSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=11, validators=[validate_iranian_mobile])
    code = serializers.CharField(min_length=4, max_length=6)

    def validate_phone(self, value):
        return validate_iranian_mobile(value)


# ==================================================================
# فراموشی رمز — مرحله ۳: رمز جدید
# ==================================================================
class PasswordResetCompleteSerializer(serializers.Serializer):
    token = serializers.UUIDField()
    new_password = serializers.CharField(write_only=True, min_length=8, trim_whitespace=False)
    new_password_confirm = serializers.CharField(write_only=True, min_length=8, trim_whitespace=False)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError(
                {"new_password_confirm": "رمز جدید و تکرار آن یکسان نیستند."}
            )
        return attrs



# ==================================================================
# لاگین با OTP (فقط برای کاربران ثبت‌نام‌شده)
# ==================================================================
class LoginOtpSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=11, validators=[validate_iranian_mobile])
    code = serializers.CharField(min_length=4, max_length=6)

    def validate_phone(self, value):
        return validate_iranian_mobile(value)




# ==================================================================
# PROFILE UPDATE — PUT
# ==================================================================


class ProfileUpdateSerializer(serializers.ModelSerializer):
    postal_manual = serializers.BooleanField(required=False,write_only=True)
    avatar = serializers.ImageField(
        required=False,
        allow_null=True,
    )

    email = serializers.EmailField(
        required=False,
        allow_blank=True,
        allow_null=True,
    )

    birth_date = serializers.DateField(
        required=False,
        allow_null=True,
    )

    postal_code = serializers.CharField(
        required=False, allow_blank=True, allow_null=True,
        max_length=10,
    )

    class Meta:
        model = User

        fields = [
            "first_name",
            "last_name",
            "email",
            "birth_date",
            "avatar",
            "postal_code", "postal_manual", "province", "city", "address",
        ]

        extra_kwargs = {
            "first_name": {
                "required": False,
                "allow_blank": False,
            },
            "last_name": {
                "required": False,
                "allow_blank": False,
            },
        }

    def validate_avatar(self, value):
        from .media_processing import optimized_avatar
        return optimized_avatar(value)

    def validate_first_name(self, value):
        value = value.strip()

        if len(value) < 2:
            raise serializers.ValidationError(
                "نام باید حداقل ۲ کاراکتر باشد."
            )

        return value

    def validate_last_name(self, value):
        value = value.strip()

        if len(value) < 2:
            raise serializers.ValidationError(
                "نام خانوادگی باید حداقل ۲ کاراکتر باشد."
            )

        return value

    def validate_email(self, value):
        if not value:
            return None

        value = value.strip().lower()

        if User.objects.filter(
            email__iexact=value
        ).exclude(
            pk=self.instance.pk
        ).exists():
            raise serializers.ValidationError(
                "این ایمیل قبلاً ثبت شده است."
            )

        return value

    def validate_postal_code(self, value):
        if not value: return None
        try:
            return normalize_postal_code(value)
        except JibitError as exc:
            raise serializers.ValidationError(
                str(exc)
            ) from exc

    @transaction.atomic
    def update(self, instance, validated_data):
        postal = self.context.get("postal_address")
        validated_data.pop("postal_manual",None)

        if (
            validated_data.get("postal_code") is not None
            and postal is None
        ):
            raise serializers.ValidationError({
                "postal_code":
                    "استعلام کد پستی انجام نشده است."
            })

        for field, value in validated_data.items():
            if field not in ("postal_code","province","city","address"):
                setattr(instance, field, value)

        if 'postal_code' in validated_data and validated_data['postal_code'] is None:
            instance.postal_code = instance.province = instance.city = instance.address = None
            instance.district = instance.neighborhood = None
            instance.address_source = ""
        if postal:
            if any(getattr(instance, key) != postal[key] for key in ('postal_code', 'province', 'city')):
                instance.district = instance.neighborhood = None
            instance.postal_code = postal["postal_code"]
            instance.province = postal["province"]
            instance.city = postal["city"]
            instance.address = postal["address"]
            instance.address_source = postal.get("address_source","postal")

        instance.save()

        return instance


class PostalLookupSerializer(serializers.Serializer):
    postal_code = serializers.CharField(
        max_length=10,
    )

    def validate_postal_code(self, value):
        try:
            return normalize_postal_code(value)
        except JibitError as exc:
            raise serializers.ValidationError(
                str(exc)
            ) from exc
