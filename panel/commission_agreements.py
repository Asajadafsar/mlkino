"""Versioned office terms, hiring consent and commission snapshots."""
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from accounts.audit_context import current_audit_request
from accounts.models import User
from accounts.notices import notify
from .models import ExpertShareAgreement, OfficeCommissionDefault, ExpertCommissionEvidence

BASE_DESCRIPTION = 'درصد از مجموع کمیسیون خریدار و فروشنده، بدون مالیات افزوده؛ مبلغ قابل پرداخت پس از وصول واقعی محاسبه می‌شود.'


def percent(value):
    from rest_framework import serializers
    if isinstance(value, bool):raise ValidationError('درصد معتبر از صفر تا صد وارد کنید.')
    field = serializers.DecimalField(max_digits=7, decimal_places=4, min_value=Decimal(0), max_value=Decimal(100))
    return field.run_validation(value)


def default_for(office_id):
    return OfficeCommissionDefault.objects.filter(workspace_id=office_id).first()


def current_for(office_id, expert_id):
    return ExpertShareAgreement.objects.filter(workspace_id=office_id, expert_id=expert_id, valid_from__lte=timezone.localdate()).first()


def offer_for(office_id, expert_id=None):
    agreement = current_for(office_id, expert_id) if expert_id else None
    default = default_for(office_id)
    row = agreement or default
    return {'version':f'a:{row.pk}' if agreement else f'd:{row.pk}' if default else 'unset',
            'percent':str(row.share_percent) if row else None, 'base':BASE_DESCRIPTION,
            'source':'agreement' if agreement else 'default' if default else 'unset'}


def evidence_data(row):
    evidence = ExpertCommissionEvidence.objects.filter(agreement=row).first()
    return {'id':row.pk,'expert_id':row.expert_id,'percent':str(row.share_percent),'valid_from':row.valid_from.isoformat(),
            'created_at':row.created_at.isoformat(),'source':evidence.source if evidence else 'legacy',
            'recorded_by':evidence.recorded_by_id if evidence else None,
            'details':evidence.details if evidence else {},'base':BASE_DESCRIPTION}


def record_evidence(row, actor=None, *, source='profile', details=None):
    from .workflow_services import audit
    existing = ExpertCommissionEvidence.objects.filter(agreement=row).first()
    if existing:return existing
    evidence = ExpertCommissionEvidence.objects.create(agreement=row,recorded_by=actor,source=source,details=details or {})
    if actor:audit(actor,'commission.agreement.created','expert_share_agreement',row.pk,office_id=row.workspace_id)
    if source != 'hiring':
        notify(row.expert,'commission_agreement','درصد کمیسیون شما ثبت شد',
               f'درصد جدید شما در دفتر شماره {row.workspace_id}: {row.share_percent}٪. سوابق قبلی حفظ شده‌اند.',
               '/commission-agreements',required=True)
    return evidence


@transaction.atomic
def set_agreement(office, expert, value, actor, *, source='office', details=None, force=False):
    User.objects.select_for_update().get(pk=office.pk)
    value=percent(value)
    previous=current_for(office.pk,expert.pk)
    if previous and previous.share_percent==value and not force:return previous
    row=ExpertShareAgreement.objects.create(workspace=office,expert=expert,share_percent=value,valid_from=timezone.localdate())
    from accounts.models import ExpertProfile
    from .models import AgencyExpertLink
    if list(AgencyExpertLink.objects.filter(expert=expert).values_list('agency_id',flat=True))==[office.pk]:
        ExpertProfile.objects.filter(user=expert).update(commission_share_rate=value)
    return record_evidence(row,actor,source=source if actor else 'legacy',details={
        'previous_agreement_id':previous.pk if previous else None,
        'previous_percent':str(previous.share_percent) if previous else None,**(details or {})}).agreement


def capture_profile(profile, office_id):
    """Capture existing admin edit flows with actor evidence, scoped to the actor's office."""
    if profile.commission_share_rate is None:return
    context=current_audit_request();request=context.request if context else None
    actor=request.user if request is not None and request.user.is_authenticated else None
    if actor and actor.role=='agency' and actor.pk!=office_id:return
    if actor and actor.role not in ('agency','superadmin') and not actor.is_superuser:return
    set_agreement(User.objects.get(pk=office_id),profile.user,profile.commission_share_rate,actor,source='profile')
