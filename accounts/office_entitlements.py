"""Resolve operational access from the office's current plan."""
from django.db.models import Count, Exists, OuterRef, Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from .models import OfficeSubscription, User
from .plan_catalog import catalog, code_for, entitlement, plan_by_code

FEATURE_CODES = {
    'files': 'files_manage', 'fileCreation': 'files_create', 'archives': 'files_archive',
    'requests': 'requests_manage', 'assignments': 'requests_manage', 'crm': 'crm_manage',
    'reports': 'reports_access', 'contracts': 'contracts_manage', 'visits': 'visits_manage',
    'visit-slots': 'visits_manage', 'chats': 'chat_access', 'experts': 'experts_manage',
}
LIMIT_CODES = {'files_limit', 'requests_limit', 'experts_limit'}
SUPPORTED_CODES = {*FEATURE_CODES.values(), *LIMIT_CODES, 'featured_limit', 'files_featured', 'ai_copy'}


def effective_plan(subscription, plans):
    if subscription and subscription.paid_until is None:
        free_plan = plan_by_code(subscription.tier, plans)
        if free_plan and free_plan['monthly_price'] == 0:
            return free_plan
    plan = plan_by_code(subscription.active_tier, plans) if subscription else None
    return plan or plan_by_code('free', plans)


def office_id_for(user):
    if user.role == User.Role.AGENCY:
        return user.pk
    if user.role == User.Role.EXPERT:
        from panel.models import AgencyExpertLink
        return AgencyExpertLink.objects.filter(expert=user).order_by('id').values_list('agency_id', flat=True).first()
    return None


def configured(plans, code):
    capability = next((entry for entry in plans['capabilities'] if entry['code'] == code), None)
    if not capability:
        return False
    return any(access['capability'] == capability['id'] for plan in plans['plans'] for access in plan['accesses'])


def office_access(office_id):
    plans = catalog()
    sub = OfficeSubscription.objects.filter(office_id=office_id).first()
    plan = effective_plan(sub, plans)
    features = {key: bool(entitlement(plan, code, data=plans)) for key, code in FEATURE_CODES.items() if configured(plans, code)}
    return features, plan, plans


def user_plan_features(user):
    office_id = office_id_for(user)
    return office_access(office_id)[0] if office_id else {}


def require_plan_feature(user, feature_key, office_id=None):
    if feature_key not in FEATURE_CODES or user.role not in (User.Role.AGENCY, User.Role.EXPERT):
        return
    office_id = office_id or office_id_for(user)
    if office_id and office_access(office_id)[0].get(feature_key) is False:
        raise PermissionDenied('این قابلیت در پلن فعال دفتر در دسترس نیست.')


def require_plan_capacity(office_id, code, records):
    if not office_id:
        return
    _, plan, plans = office_access(office_id)
    if configured(plans, code) and records.count() >= entitlement(plan, code, data=plans):
        raise PermissionDenied('سقف مجاز این قابلیت در پلن فعال دفتر پر شده است.')


def promotion_limit(plan, plans):
    if configured(plans, 'files_featured') and not entitlement(plan, 'files_featured', data=plans):
        return 0
    return int(entitlement(plan, 'featured_limit', data=plans))


def public_promotion_policy(plans):
    """Condition for office subscriptions whose current plan enables promotions."""
    from panel.models import PropertyRecord

    now = timezone.now()
    condition = Q(pk__in=[])
    known = [code_for(plan['id']) for plan in plans['plans']]
    free_codes = [code_for(plan['id']) for plan in plans['plans'] if plan['monthly_price'] == 0]
    for plan in plans['plans']:
        limit = promotion_limit(plan, plans)
        if not limit:
            continue
        code = code_for(plan['id'])
        active = Q(tier=code, paid_until__gt=now)
        if code == 'free':
            active |= (Q(paid_until__isnull=True) & ~Q(tier__in=free_codes)) | Q(paid_until__lte=now) | ~Q(tier__in=known)
        if plan['monthly_price'] == 0:
            active |= Q(tier=code, paid_until__isnull=True)
        earlier_promoted_files = PropertyRecord.objects.filter(
            office_id=OuterRef('office_id'), office_promotions=OuterRef('pk'), kind='file',
            publication_state='published', archived_at=None, pk__lt=OuterRef(OuterRef('pk')),
        ).order_by().values('office_id').annotate(total=Count('pk')).filter(total__gte=limit)
        condition |= active & Q(~Exists(earlier_promoted_files))
    return condition
