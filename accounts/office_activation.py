from django.db.models import OuterRef, Q, Subquery

from .models import AgencyExpert, ExpertOfficeHandover, User
from .notices import notify


class HandoverConflict(Exception):
    pass


def responsibility(expert):
    return Q(assigned_expert=expert) | Q(assigned_expert=None, created_by=expert)


def prepare_handover(applicant, now):
    from panel.models import (
        AgencyExpertLink, CRMContact, EstateActivity, ExpertShareAgreement, FinancialDocument,
        FinancialRateVersion, PropertyRecord, PropertyReferral, UserBusinessRole, VisitAssignment,
    )

    membership = AgencyExpert.objects.filter(expert=applicant).first()
    legacy_offices = set(AgencyExpertLink.objects.filter(expert=applicant).values_list('agency_id', flat=True))
    office_id = membership.agency_id if membership else next(iter(legacy_offices), None)
    if not membership and len(legacy_offices) > 1:
        raise HandoverConflict('کارشناس به چند دفتر متصل است. ابتدا عضویت دفتر قبلی را مشخص کنید.')

    legacy_scope = Q(office=None) | Q(office=applicant)
    legacy_responsibility = Q(created_by=applicant) | Q(assigned_expert=applicant)
    properties = PropertyRecord.objects.filter(legacy_scope, legacy_responsibility)
    activities = EstateActivity.objects.filter(legacy_scope, legacy_responsibility)
    workspace_models = (CRMContact, FinancialRateVersion, FinancialDocument, ExpertShareAgreement)

    if not office_id:
        if (properties.exists() or activities.exists()
                or any(model.objects.filter(workspace=applicant).exists() for model in workspace_models)):
            raise HandoverConflict('این کارشناس پرونده دارد. پیش از تأیید، دفتر قبلی او را مشخص کنید.')
    else:
        office = User.objects.select_for_update().filter(pk=office_id, role=User.Role.AGENCY).first()
        if office is None:
            raise HandoverConflict('دفتر قبلی کارشناس برای نگهداری پرونده‌ها در دسترس نیست.')
        contacts = CRMContact.objects.filter(workspace=applicant)
        existing = CRMContact.objects.filter(workspace=office)
        if contacts.filter(
            Q(phone__in=Subquery(existing.values('phone')))
            | Q(national_code__in=Subquery(existing.exclude(national_code=None).values('national_code')))
        ).exists():
            raise HandoverConflict('طرف‌حساب‌های تکراری در دفتر قبلی وجود دارند. پیش از تأیید، آن‌ها را در پنل دفتر بررسی کنید.')

        properties.update(office=office)
        # A follow-up linked to another office keeps the property's existing workspace.
        activities.filter(Q(property=None) | Q(property__office=None) | Q(property__office=office)).update(office=office)
        activities.filter(property__office__isnull=False).exclude(property__office=office).update(
            office_id=Subquery(PropertyRecord.objects.filter(pk=OuterRef('property_id')).values('office_id')[:1]),
        )
        for model in workspace_models:
            model.objects.filter(workspace=applicant).update(workspace=office)
        UserBusinessRole.objects.filter(user=applicant, workspace=office).delete()
        ExpertOfficeHandover.objects.create(office=office, former_expert=applicant)
        notify(office, 'office_handover', 'پرونده‌های کارشناس آمادهٔ واگذاری است',
               f'{applicant.full_name} به املاکی تبدیل شد. پرونده‌های او در دفتر باقی ماند.', '/role-applications',
               required=True)

    PropertyReferral.objects.filter(expert=applicant, status='pending').update(expires_at=now)
    VisitAssignment.objects.filter(expert=applicant, status='pending').update(expires_at=now)
    AgencyExpert.objects.filter(expert=applicant).update(is_active=False)
    AgencyExpertLink.objects.filter(expert=applicant).delete()


def activate_office_role(applicant, now):
    """Activate an approved office for a caller holding the applicant's row lock."""
    if applicant.role == User.Role.AGENCY:
        return
    if applicant.role == User.Role.EXPERT:
        prepare_handover(applicant, now)
    applicant.role = User.Role.AGENCY
    applicant.profile_updated_at = now
    applicant.save(update_fields=['role', 'profile_updated_at'])
