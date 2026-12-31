"""Weekly office entitlements and auditable file promotions."""
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.db.migrations.recorder import MigrationRecorder
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import OfficeSubscription, User
from accounts.office_availability import paused_offices
from accounts.office_entitlements import effective_plan, promotion_limit, public_promotion_policy
from accounts.plan_catalog import catalog
from .models import AgencyExpertLink, PropertyPromotion, PropertyRecord
from .settings_api import is_superadmin
from .promotion_policy import featured_policy

# The migration grace period is fixed and must never be extended by policy changes.
LEGACY_DURATION_DAYS = 7
TEHRAN = ZoneInfo('Asia/Tehran')
LEDGER_MIGRATION = '0015_propertypromotionpayment_propertypromotion_and_more'


def week_bounds(now=None):
    local = timezone.localtime(now or timezone.now(), TEHRAN)
    start = local.date() - timedelta(days=(local.weekday() - 5) % 7)
    return start, datetime.combine(start + timedelta(days=7), time.min, tzinfo=TEHRAN)


def owner_price():
    return featured_policy()['owner_price_toman']


def weekly_promotion_limit(plan, plans, policy=None):
    policy = featured_policy() if policy is None else policy
    return max(policy['base_weekly_limit'], promotion_limit(plan, plans))


def weekly_quota(office, policy=None):
    plans = catalog()
    sub = OfficeSubscription.objects.filter(office=office).first()
    limit = weekly_promotion_limit(effective_plan(sub, plans), plans, policy)
    start, reset = week_bounds()
    used = PropertyPromotion.objects.filter(office=office, week_start=start, source='office').count()
    return {'weekly_limit': limit, 'weekly_used': used, 'weekly_remaining': max(0, limit-used),
            'week_resets_at': reset.isoformat()}


def active_grants():
    return PropertyPromotion.objects.filter(revoked_at=None, expires_at__gt=timezone.now()).filter(
        Q(source='admin') | Q(source='owner', payment__verified_at__isnull=False, payment__review_required_at=None) |
        Q(source='office', office__role='agency', office__is_active=True, office__account_status='active')
    ).exclude(office_id__in=paused_offices().values('office_id'))


def with_promotions(rows):
    # Existing paid/manual selections remain readable. Once explicitly managed by
    # the new ledger, legacy M2M flags can never resurrect an expired promotion.
    legacy = OfficeSubscription.objects.filter(
        public_promotion_policy(catalog()), promoted_files=OuterRef('pk'), office_id=OuterRef('office_id'),
        office__role='agency', office__is_active=True, office__account_status='active',
    ).exclude(office_id__in=paused_offices().values('office_id'))
    history = PropertyPromotion.objects.filter(property_id=OuterRef('pk'))
    # Give pre-ledger selections a single seven-day transition window, anchored
    # to this migration's actual installation time. No old flag is deleted and
    # neither subscription renewal nor property edits can restart this window.
    legacy_window = Exists(MigrationRecorder.Migration.objects.filter(
        app='panel', name=LEDGER_MIGRATION, applied__gt=timezone.now()-timedelta(days=LEGACY_DURATION_DAYS)))
    current = Exists(active_grants().filter(property_id=OuterRef('pk')))
    legacy_active = legacy_window & ~Exists(history)
    return rows.annotate(paid_promotion=current | (legacy_active & Exists(legacy)),
                         effective_promotion=current | (legacy_active & (Q(featured=True) | Exists(legacy))))


def effective_featured(row):
    if row.kind != 'file':
        return False
    if hasattr(row, 'effective_promotion'):
        return row.effective_promotion
    return with_promotions(PropertyRecord.objects.filter(pk=row.pk)).filter(effective_promotion=True).exists()


def require_actor(user):
    if not user.is_active or user.account_status != 'active':
        raise PermissionDenied()
    if is_superadmin(user):
        return 'admin'
    if user.role == 'agency' and not paused_offices().filter(office=user).exists():
        return 'office'
    if user.role == 'user':
        return 'owner'
    raise PermissionDenied('فقط مدیر دفتر، مالک با پرداخت هزینه و سوپرادمین می‌توانند فایل را ویژه کنند.')


def owns_file(user, row):
    return (row.created_by_id == user.pk and row.data.get('ownerSubmission') is True) or (
        bool(user.phone) and str(row.data.get('ownerPhone', '')) == user.phone)


def require_property(user, row):
    mode = require_actor(user)
    if row.kind != 'file':
        raise PermissionDenied('ویژه‌کردن فقط برای فایل ملکی امکان‌پذیر است.')
    if mode == 'office':
        own = row.office_id == user.pk or row.office_id is None and (
            row.created_by_id == user.pk or AgencyExpertLink.objects.filter(agency=user, expert_id=row.created_by_id).exists())
        if not own:
            raise PermissionDenied('این فایل متعلق به دفتر شما نیست.')
    elif mode == 'owner' and not owns_file(user, row):
        raise PermissionDenied('فقط مالک همین فایل می‌تواند هزینهٔ ویژه‌کردن آن را پرداخت کند.')
    return mode


def is_publishable(row):
    from .public_api import public_rows
    return row.kind == 'file' and public_rows().filter(pk=row.pk).exists()


def promotion_status(user, row):
    mode = require_property(user, row)
    policy = featured_policy()
    grant = active_grants().filter(property=row).order_by('-expires_at').first()
    featured = effective_featured(row)
    eligible = is_publishable(row)
    legacy_start = None if grant or not featured else MigrationRecorder.Migration.objects.filter(
        app='panel', name=LEDGER_MIGRATION).values_list('applied', flat=True).first()
    expires = grant.expires_at if grant else legacy_start+timedelta(days=LEGACY_DURATION_DAYS) if legacy_start else None
    result = {'mode': mode, 'featured': featured, 'expires_at': expires.isoformat() if expires else None,
              'duration_days': policy['duration_days'], 'eligible': eligible,
              'can_activate': mode == 'admin' or mode == 'office' and eligible,
              'owner_price_toman': None, 'payment_available': False}
    if mode == 'office':
        result.update(weekly_quota(user, policy))
        start, _ = week_bounds()
        previous = PropertyPromotion.objects.filter(office=user, property=row, week_start=start, source='office').first()
        expired = bool(previous and previous.expires_at <= timezone.now())
        result['can_activate'] = eligible and not expired and (bool(previous) or result['weekly_remaining'] > 0)
        result['weekly_file_expired'] = expired
        result['reactivation_expires_at'] = (previous.expires_at.isoformat()
            if previous and not expired and not featured else None)
    if mode == 'owner':
        from accounts.zibal import configured_merchant, gateway_configuration, GatewayUnavailable
        price = policy['owner_price_toman']
        config = gateway_configuration()
        try:
            ready = config.provider == 'zibal' and bool(configured_merchant(config))
        except GatewayUnavailable:
            ready = False
        pending = row.promotion_payments.filter(payer=user, status='pending', track_id__isnull=False).first()
        review = row.promotion_payments.filter(payer=user, review_required_at__isnull=False).exists()
        result.update(duration_days=pending.duration_days if pending else policy['duration_days'],
                      owner_price_toman=pending.amount//10 if pending else price,
                      checkout_pending=bool(pending), payment_review_required=review,
                      payment_available=bool((pending or price and ready) and eligible and not featured and not review))
    return result


def revoke(row, actor):
    PropertyPromotion.objects.filter(property=row, revoked_at=None).update(revoked_at=timezone.now())
    row.featured = False
    row.save(update_fields=['featured'])
    # Explicit removal also removes legacy selections, without refunding weekly history.
    row.office_promotions.clear()
    from .workflow_services import audit
    audit(actor, 'property.featured.removed', 'property', row.pk, property=row)


@transaction.atomic
def set_featured(user, property_id, active):
    # Serialize every allocation for one office (including offices without a subscription).
    user = User.objects.select_for_update().get(pk=user.pk)
    row = PropertyRecord.objects.select_for_update().get(pk=property_id)
    mode = require_property(user, row)
    if mode == 'owner':
        raise PermissionDenied('ویژه‌کردن فایل مالک فقط پس از تأیید پرداخت انجام می‌شود.')
    if not active:
        revoke(row, user)
        return row
    if mode != 'admin' and not is_publishable(row):
        raise ValidationError('فقط فایل منتشرشده و فعال را می‌توان ویژه کرد.')
    # Repeated clicks cannot consume quota or extend the existing expiry.
    if active_grants().filter(property=row).exists():
        return row
    now = timezone.now()
    policy = featured_policy()
    if mode == 'office':
        start, _ = week_bounds(now)
        grant = PropertyPromotion.objects.filter(office=user, property=row, week_start=start, source='office').first()
        if grant:
            if grant.expires_at <= now:
                raise ValidationError('اعتبار ویژهٔ این فایل تمام شده است؛ در هفتهٔ بعد دوباره اقدام کنید.')
            grant.revoked_at = None
            grant.save(update_fields=['revoked_at'])
        else:
            if weekly_quota(user, policy)['weekly_remaining'] <= 0:
                raise ValidationError('سهمیهٔ هفتگی ویژه‌کردن تکمیل شده است. برای افزایش سهمیه، پلن دفتر را ارتقا دهید.')
            PropertyPromotion.objects.create(property=row, actor=user, office=user, source='office', week_start=start,
                                             activated_at=now, expires_at=now+timedelta(days=policy['duration_days']))
    else:
        PropertyPromotion.objects.create(property=row, actor=user, source='admin', activated_at=now,
                                         expires_at=now+timedelta(days=policy['duration_days']))
    row.featured = False
    row.save(update_fields=['featured'])
    from .workflow_services import audit
    audit(user, 'property.featured.activated', 'property', row.pk, property=row)
    return row


def office_featured_ids(office):
    return list(with_promotions(PropertyRecord.objects.filter(kind='file', office=office, publication_state='published',
                archived_at=None)).filter(effective_promotion=True).values_list('pk', flat=True))
