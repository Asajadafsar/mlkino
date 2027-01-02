
import os
from .resume_storage import PrivateResumeStorage
import uuid

from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import models
from django.db.models import Q, F
from django.utils import timezone

from accounts.validators import (
    validate_iranian_mobile,
    validate_iranian_national_code,
)


# ============================================================
# AVATAR
# ============================================================

def user_avatar_path(instance, filename):
    # Random storage names avoid publishing a user's phone number in URLs.
    ext = os.path.splitext(filename)[1].lower() or ".webp"
    return f"avatars/{uuid.uuid4().hex}{ext}"


# ============================================================
# USER MANAGER
# ============================================================

class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, phone, password, **extra_fields):
        if not phone:
            raise ValueError("شماره موبایل الزامی است.")

        phone = validate_iranian_mobile(phone)

        user = self.model(
            phone=phone,
            **extra_fields,
        )
        user.set_password(password)
        user.save(using=self._db)

        return user

    def create_user(self, phone, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)

        return self._create_user(
            phone,
            password,
            **extra_fields,
        )

    def create_superuser(self, phone, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault(
            "role",
            User.Role.SUPER_ADMIN,
        )

        if extra_fields.get("is_staff") is not True:
            raise ValueError("سوپر یوزر باید is_staff=True باشد.")

        if extra_fields.get("is_superuser") is not True:
            raise ValueError("سوپر یوزر باید is_superuser=True باشد.")

        return self._create_user(
            phone,
            password,
            **extra_fields,
        )


# ============================================================
# USER
# ============================================================

class User(AbstractUser):

    class Role(models.TextChoices):
        SUPER_ADMIN = "superadmin", "سوپر ادمین"
        AGENCY = "agency", "املاکی"
        EXPERT = "expert", "کارشناس املاک"
        USER = "user", "کاربر عادی"

    class AccountStatus(models.TextChoices):
        ACTIVE = "active", "فعال"
        INACTIVE = "inactive", "غیرفعال"
        SUSPENDED = "suspended", "تعلیق‌شده"

    class VerificationStatus(models.TextChoices):
        NOT_STARTED = "not_started", "شروع نشده"
        PENDING = "pending", "در انتظار بررسی"
        VERIFIED = "verified", "تأیید شده"
        REJECTED = "rejected", "رد شده"

    class UserType(models.TextChoices):
        CONSUMER = "consumer", "مصرف‌کننده"
        INVESTOR = "investor", "سرمایه‌گذار"

    username = None

    email = models.EmailField(
        blank=True,
        null=True,
        verbose_name="ایمیل",
    )

    # Personal information

    phone = models.CharField(
        max_length=11,
        unique=True,
        validators=[validate_iranian_mobile],
        verbose_name="شماره موبایل",
    )

    national_code = models.CharField(
        max_length=10,
        db_index=True,
        null=True,
        blank=True,
        validators=[validate_iranian_national_code],
        verbose_name="کد ملی",
    )

    national_code_image = models.ImageField(
        upload_to="identity/national-cards/",
        null=True,
        blank=True,
        verbose_name="تصویر کارت ملی",
    )

    birth_date = models.DateField(
        null=True,
        blank=True,
        verbose_name="تاریخ تولد",
    )

    avatar = models.ImageField(
        upload_to=user_avatar_path,
        null=True,
        blank=True,
        verbose_name="عکس پروفایل",
    )

    # Location
    address_source = models.CharField(max_length=16, blank=True, default="")

    province = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        verbose_name="استان",
    )

    city = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        verbose_name="شهر",
    )
    district = models.CharField(max_length=150, blank=True, null=True, verbose_name="منطقه")
    neighborhood = models.CharField(max_length=150, blank=True, null=True, verbose_name="محله")

    postal_code = models.CharField(
        max_length=10,
        blank=True,
        null=True,
        validators=[
            RegexValidator(
                r"^\d{10}$",
                "کد پستی باید ۱۰ رقم باشد.",
            )
        ],
        verbose_name="کد پستی",
    )

    address = models.TextField(
        blank=True,
        null=True,
        verbose_name="آدرس",
    )

    # User type

    user_type = models.CharField(
        max_length=20,
        choices=UserType.choices,
        default=UserType.CONSUMER,
        verbose_name="نوع کاربر",
    )

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.USER,
        db_index=True,
        verbose_name="نقش",
    )

    # Status

    account_status = models.CharField(
        max_length=20,
        choices=AccountStatus.choices,
        default=AccountStatus.ACTIVE,
        verbose_name="وضعیت حساب",
    )

    phone_verified = models.BooleanField(
        default=False,
        verbose_name="موبایل تایید شده",
    )

    national_code_verified = models.BooleanField(
        default=False,
        verbose_name="کد ملی تایید شده",
    )

    verification_status = models.CharField(
        max_length=20,
        choices=VerificationStatus.choices,
        default=VerificationStatus.NOT_STARTED,
        verbose_name="وضعیت احراز هویت",
    )

    admin_level = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        verbose_name="سطح دسترسی مدیریتی",
    )

    profile_updated_at = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = []

    objects = UserManager()

    class Meta:
        verbose_name = "کاربر"
        verbose_name_plural = "کاربران"
        indexes = [
            models.Index(
                fields=["role", "account_status"],
                name="user_role_status_idx",
            ),
        ]

    def __str__(self):
        return self.phone or f"User #{self.pk}"

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = self.Role.SUPER_ADMIN

            update_fields = kwargs.get("update_fields")
            if update_fields is not None:
                kwargs["update_fields"] = set(
                    update_fields
                ) | {"role"}

        super().save(*args, **kwargs)

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()

    @property
    def has_profile(self):
        return bool(
            self.first_name and self.last_name and self.email and self.birth_date and self.avatar
            and self.national_code
            and self.national_code_verified
            and self.province
            and self.city
            and self.postal_code
            and self.address
            and self.has_usable_password()
        )

    @property
    def registration_required(self):
        return (self.role == self.Role.USER and not self.is_staff
                and not self.is_superuser and not self.has_profile)

    @property
    def is_agency(self):
        return self.role == self.Role.AGENCY

    @property
    def is_expert(self):
        return self.role == self.Role.EXPERT

    @property
    def is_super_admin(self):
        return (
            self.is_superuser
            or self.role == self.Role.SUPER_ADMIN
        )


# ============================================================
# AGENCY EXPERT
# ============================================================

class AgencyExpert(models.Model):
    """
    ارتباط کارشناس با دفتر املاک.

    هر املاکی می‌تواند چند کارشناس داشته باشد.
    هر کارشناس در هر لحظه به یک دفتر متصل است.
    """

    agency = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="agency_experts",
        verbose_name="املاکی",
    )

    expert = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="agency_membership",
        verbose_name="کارشناس",
    )

    is_active = models.BooleanField(
        default=True,
        db_index=True,
        verbose_name="عضویت فعال",
    )

    joined_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="تاریخ عضویت",
    )

    updated_at = models.DateTimeField(
        auto_now=True,
        verbose_name="آخرین تغییر",
    )

    class Meta:
        verbose_name = "کارشناس دفتر املاک"
        verbose_name_plural = "کارشناسان دفاتر املاک"
        ordering = ["-joined_at"]

        constraints = [
            models.CheckConstraint(
                condition=~Q(agency=F("expert")),
                name="agency_expert_not_same",
            ),
        ]

        indexes = [
            models.Index(
                fields=["agency", "is_active"],
                name="agency_expert_active_idx",
            ),
        ]

    def clean(self):
        super().clean()

        errors = {}

        if self.agency_id and self.expert_id:
            if self.agency_id == self.expert_id:
                errors["expert"] = (
                    "املاکی و کارشناس نمی‌توانند یک نفر باشند."
                )

        if self.agency_id:
            if self.agency.role != User.Role.AGENCY:
                errors["agency"] = (
                    "کاربر انتخاب‌شده نقش املاکی ندارد."
                )

        if self.expert_id:
            if self.expert.role != User.Role.EXPERT:
                errors["expert"] = (
                    "کاربر انتخاب‌شده نقش کارشناس ندارد."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return (
            f"{self.expert.full_name or self.expert.phone}"
            f" - "
            f"{self.agency.full_name or self.agency.phone}"
        )


# ============================================================
# OTP TOKEN
# ============================================================

class OtpToken(models.Model):

    class Purpose(models.TextChoices):
        LOGIN = "login", "ورود/ثبت‌نام"
        PHONE_VERIFY = "phone_verify", "تایید شماره موبایل"
        PASSWORD_RESET = "password_reset", "بازیابی رمز عبور"
        PASSWORD_CHANGE = "password_change", "تغییر رمز عبور"

    phone = models.CharField(
        max_length=11,
        validators=[validate_iranian_mobile],
        verbose_name="شماره موبایل",
    )

    code = models.CharField(
        max_length=6,
        verbose_name="کد OTP",
    )

    purpose = models.CharField(
        max_length=20,
        choices=Purpose.choices,
        default=Purpose.LOGIN,
        verbose_name="هدف",
    )

    is_used = models.BooleanField(
        default=False,
    )

    attempts = models.PositiveSmallIntegerField(
        default=0,
    )

    expires_at = models.DateTimeField(
        verbose_name="زمان انقضا",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    class Meta:
        verbose_name = "کد یکبار مصرف"
        verbose_name_plural = "کدهای یکبار مصرف"
        indexes = [
            models.Index(
                fields=["phone", "purpose", "is_used"]
            )
        ]

    def __str__(self):
        return f"{self.phone} - {self.code}"

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at

    @property
    def is_valid(self):
        return not self.is_used and not self.is_expired


# ============================================================
# PASSWORD RESET TOKEN
# ============================================================

class PasswordResetToken(models.Model):
    """
    توکن کوتاه‌مدت بازیابی رمز عبور.
    """

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="password_reset_tokens",
        verbose_name="کاربر",
    )

    token = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
    )

    is_used = models.BooleanField(
        default=False,
        verbose_name="استفاده شده",
    )

    expires_at = models.DateTimeField(
        verbose_name="زمان انقضا",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    class Meta:
        verbose_name = "توکن بازیابی رمز"
        verbose_name_plural = "توکن‌های بازیابی رمز"
        indexes = [
            models.Index(
                fields=["token", "is_used"]
            )
        ]

    def __str__(self):
        return f"{self.user.phone} - {self.token}"

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at

    @property
    def is_valid(self):
        return not self.is_used and not self.is_expired


# ============================================================
# ANNOUNCEMENT
# ============================================================

class Announcement(models.Model):

    class Status(models.TextChoices):
        DRAFT = "draft", "پیش‌نویس"
        PUBLISHED = "published", "منتشر شده"
        ARCHIVED = "archived", "بایگانی"

    title = models.CharField(
        max_length=255,
        verbose_name="عنوان",
    )

    description = models.TextField(
        verbose_name="توضیحات",
    )

    link = models.URLField(
        blank=True,
        null=True,
        verbose_name="لینک",
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
        verbose_name="وضعیت",
    )

    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="announcements_created",
        verbose_name="ایجاد شده توسط",
    )

    updated_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="announcements_updated",
        verbose_name="آخرین ویرایش توسط",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    updated_at = models.DateTimeField(
        auto_now=True,
    )

    class Meta:
        verbose_name = "اطلاعیه"
        verbose_name_plural = "اطلاعیه‌ها"
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["status", "-created_at"]
            )
        ]

    def __str__(self):
        return f"{self.id} - {self.title}"


# ============================================================
# GLOBAL HTTP ACTIVITY AUDIT
# ============================================================
class ActivityLog(models.Model):
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    actor = models.ForeignKey("accounts.User", null=True, blank=True, on_delete=models.SET_NULL, related_name="activity_logs")
    real_actor = models.ForeignKey("accounts.User", null=True, blank=True, on_delete=models.SET_NULL, related_name="activity_logs_as_admin")
    impersonation_session = models.ForeignKey("panel.ImpersonationSession", null=True, blank=True, on_delete=models.SET_NULL, related_name="activity_logs")
    event = models.CharField(max_length=60, default="http.request", db_index=True)
    category = models.CharField(max_length=40, default="http", db_index=True)
    method = models.CharField(max_length=12, blank=True)
    path = models.CharField(max_length=500)
    status_code = models.PositiveSmallIntegerField(null=True, blank=True, db_index=True)
    duration_ms = models.PositiveIntegerField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)
    request_id = models.UUIDField(default=uuid.uuid4, editable=False, db_index=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["category", "created_at"]), models.Index(fields=["actor", "created_at"])]


# Role-specific details: do not duplicate fields already present on User.
class AgencyProfile(models.Model):
    class Occupancy(models.TextChoices):
        OWNER = "owner", "مالک"
        TENANT = "tenant", "مستأجر"

    manager = models.OneToOneField("accounts.User", on_delete=models.CASCADE, related_name="agency_profile")
    agency_name = models.CharField(max_length=200)
    occupancy_type = models.CharField(max_length=10, choices=Occupancy.choices)
    lease_end_date = models.DateField(null=True, blank=True)
    logo = models.ImageField(upload_to="agencies/logos/", null=True, blank=True)
    has_business_license = models.BooleanField(default=False)
    license_number = models.CharField(max_length=100, blank=True)
    license_expires_at = models.DateField(null=True,blank=True)
    license_image = models.ImageField(upload_to="agencies/licenses/", null=True, blank=True)
    class MaritalStatus(models.TextChoices):
        SINGLE = "single", "مجرد"
        MARRIED = "married", "متأهل"
    marital_status = models.CharField(max_length=10, choices=MaritalStatus.choices, blank=True)
    landline = models.CharField(max_length=20, blank=True)
    office_province = models.CharField(max_length=100, blank=True)
    office_city = models.CharField(max_length=100, blank=True)
    office_address = models.TextField()
    office_district = models.CharField(max_length=150, blank=True)
    office_neighborhood = models.CharField(max_length=150, blank=True)
    office_verification_status = models.CharField(max_length=20, choices=User.VerificationStatus.choices, default=User.VerificationStatus.NOT_STARTED)
    latitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.agency_name


class ExpertProfile(models.Model):
    user = models.OneToOneField("accounts.User", on_delete=models.CASCADE, related_name="expert_profile")
    expert_code = models.CharField(max_length=40, unique=True, null=True, blank=True)
    job_title = models.CharField(max_length=150, blank=True)
    specialties = models.JSONField(default=list, blank=True)
    commission_share_rate = models.DecimalField(max_digits=7,decimal_places=4,null=True,blank=True)
    experience_years = models.PositiveSmallIntegerField(default=0)
    professional_document = models.FileField(upload_to="experts/documents/", null=True, blank=True)
    job_details = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.user.full_name or self.user.phone


class AccountPreferences(models.Model):
    user = models.OneToOneField('accounts.User', on_delete=models.CASCADE, related_name='preferences')
    notifications = models.JSONField(default=dict, blank=True)
    privacy = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class DeviceSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey('accounts.User', on_delete=models.CASCADE, related_name='device_sessions')
    refresh_key = models.CharField(max_length=64, unique=True)
    user_agent = models.CharField(max_length=500, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    last_seen = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-last_seen']


class AccountNotification(models.Model):
    user = models.ForeignKey('accounts.User', on_delete=models.CASCADE, related_name='notifications')
    kind = models.CharField(max_length=30)
    title = models.CharField(max_length=200)
    body = models.TextField(blank=True)
    link = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']


class OfficeSubscription(models.Model):
    class Tier(models.TextChoices):
        FREE = "free", "رایگان"
        PRO = "pro", "حرفه‌ای"
        PRO_PLUS = "pro-plus", "حرفه‌ای پلاس"
        PRO_MAX = "pro-max", "حرفه‌ای مکس"
        DIAMOND = "diamond", "الماس"

    office = models.OneToOneField(User, on_delete=models.CASCADE, related_name="office_subscription")
    code = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    tier = models.CharField(max_length=10, choices=Tier.choices, default=Tier.FREE)
    paid_until = models.DateTimeField(null=True, blank=True)
    paused_at = models.DateTimeField(null=True, blank=True)
    reopen_requested_at = models.DateTimeField(null=True, blank=True)
    promoted_files = models.ManyToManyField("panel.PropertyRecord", blank=True, related_name="office_promotions")

    @property
    def collaboration_code(self):
        return f"{self.pk:04d}"

    @property
    def active_tier(self):
        if self.paid_until and self.paid_until > timezone.now():
            return self.tier
        return self.Tier.FREE


class RoleApplication(models.Model):
    class Kind(models.TextChoices):
        EXPERT = "expert", "کارشناس"
        OFFICE = "office", "دفتر املاک"
        UPGRADE = "upgrade", "تمدید یا ارتقا"

    class Status(models.TextChoices):
        PENDING = "pending", "در انتظار"
        AWAIT_PAY = "await_pay", "در انتظار پرداخت"
        FIX = "fix", "نیاز به اصلاح"
        APPROVED = "approved", "تأیید شده"
        REJECTED = "rejected", "رد شده"

    applicant = models.ForeignKey(User, on_delete=models.CASCADE, related_name="role_applications")
    office = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="collaboration_requests")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    details = models.JSONField(default=dict)
    tier = models.CharField(max_length=10, choices=OfficeSubscription.Tier.choices, default=OfficeSubscription.Tier.FREE)
    resume = models.FileField(storage=PrivateResumeStorage(), upload_to="applications/", blank=True)
    terms_accepted_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True)
    reviewer = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="reviewed_role_applications")

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["applicant"], condition=Q(status__in=["pending", "await_pay"]), name="one_pending_role_application")
        ]


class OfficePayment(models.Model):
    subscription = models.ForeignKey(OfficeSubscription, on_delete=models.PROTECT)
    application = models.OneToOneField(RoleApplication, on_delete=models.PROTECT)
    reference = models.CharField(max_length=100, unique=True)
    amount = models.PositiveBigIntegerField()
    paid_until = models.DateTimeField()
    recorded_at = models.DateTimeField(auto_now_add=True)


class SmsProviderState(models.Model):
    provider = models.CharField(max_length=20, primary_key=True)
    consecutive_failures = models.PositiveIntegerField(default=0)
    retry_at = models.DateTimeField(null=True, blank=True)
    probe_until = models.DateTimeField(null=True, blank=True)
    generation = models.PositiveBigIntegerField(default=0)
    last_success = models.DateTimeField(null=True, blank=True)
    last_failure = models.DateTimeField(null=True, blank=True)
    last_error = models.CharField(max_length=40, blank=True)
    encrypted_key = models.TextField(blank=True)
    test_reserved_until = models.DateTimeField(null=True, blank=True)


class SmsDeliveryEvent(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    provider = models.CharField(max_length=20)
    outcome = models.CharField(max_length=24)
    reason = models.CharField(max_length=40, blank=True)
    test = models.BooleanField(default=False)


class SmsOtpReservation(models.Model):
    recipient = models.CharField(max_length=64, primary_key=True)
    otp_id = models.PositiveBigIntegerField(null=True, blank=True)
    reserved_until = models.DateTimeField(null=True, blank=True)


class ExpertOfficeHandover(models.Model):
    office = models.ForeignKey(User, on_delete=models.PROTECT, related_name='expert_handovers')
    former_expert = models.ForeignKey(User, on_delete=models.PROTECT, related_name='+')
    successor = models.ForeignKey(User, on_delete=models.PROTECT, related_name='+', null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    assigned_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ['-id']


class ZibalCheckout(models.Model):
    application = models.ForeignKey(RoleApplication, on_delete=models.PROTECT, related_name='zibal_checkouts')
    public_id = models.UUIDField(unique=True, editable=False)
    # The amount sent to the provider is in rial.
    amount = models.PositiveBigIntegerField()
    encrypted_merchant = models.TextField()
    track_id = models.PositiveBigIntegerField(unique=True, null=True)
    verified_at = models.DateTimeField(null=True)
    review_required_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)


class PaymentGatewayConfiguration(models.Model):
    singleton_id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    provider = models.CharField(max_length=12, default='manual')
    encrypted_merchant = models.TextField(blank=True)


class ProfessionalProfileChange(models.Model):
    applicant = models.ForeignKey(User, on_delete=models.PROTECT, related_name='professional_profile_changes')
    role = models.CharField(max_length=20, choices=User.Role.choices)
    review_office = models.ForeignKey(User, on_delete=models.PROTECT, null=True, related_name='+', db_index=False)
    changes = models.JSONField(default=dict)
    logo = models.FileField(storage=PrivateResumeStorage(), upload_to='profile-edits/logos/', blank=True)
    document = models.FileField(storage=PrivateResumeStorage(), upload_to='profile-edits/documents/', blank=True)
    status = models.CharField(max_length=10, choices=RoleApplication.Status.choices, default=RoleApplication.Status.PENDING)
    reason = models.TextField(blank=True)
    reviewer = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ['-id']
        constraints = [
            models.UniqueConstraint(fields=['applicant'], condition=Q(status='pending'), name='one_pending_professional_edit'),
        ]


class ExpertWorkspaceDeparture(models.Model):
    expert = models.ForeignKey(User, on_delete=models.PROTECT, related_name='workspace_departures')
    office = models.ForeignKey(User, on_delete=models.PROTECT, related_name='departed_experts')
    handover = models.OneToOneField(ExpertOfficeHandover, on_delete=models.PROTECT, null=True, related_name='departure')
    destination = models.ForeignKey(User, on_delete=models.PROTECT, null=True, related_name='+')
    title = models.CharField(max_length=120, blank=True)
    records = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-id']


class OfficeDashboardArtwork(models.Model):
    office = models.OneToOneField(User, on_delete=models.CASCADE, related_name='dashboard_artwork')
    image = models.ImageField(upload_to='agencies/dashboard/')
    logo = models.ImageField(upload_to='agencies/dashboard/', blank=True, null=True)
    updated_at = models.DateTimeField(auto_now=True)
