from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from panel.models import (
    AgencyExpertLink, CRMContact, EstateActivity, ExpertShareAgreement, FinancialDocument, FinancialRateVersion,
    PropertyRecord, PropertyReferral, PropertyVisit,
    UserBusinessRole, VisitAssignment, VisitSlot,
)
from .models import AgencyExpert, ExpertOfficeHandover, ExpertWorkspaceDeparture, User
from .office_availability import office_operations_paused


def current_office_id(expert):
    membership = AgencyExpert.objects.filter(expert=expert).first()
    if membership:
        return membership.agency_id if membership.is_active else None
    ids = list(AgencyExpertLink.objects.filter(expert=expert).values_list('agency_id', flat=True)[:2])
    if len(ids) == 1:
        return ids[0]
    return None


def departure_rows(expert, office):
    responsibility = Q(assigned_expert=expert) | Q(assigned_expert=None, created_by=expert)
    workspace = Q(office=office) | Q(office=None) | Q(office=expert)
    properties = PropertyRecord.objects.filter(workspace, responsibility)
    activities = EstateActivity.objects.filter(workspace, responsibility).filter(
        Q(property__isnull=True) | Q(property_id__in=properties.values('pk')) | Q(property__office=office),
    )
    return properties, activities


def collect_departure(expert, office, *, retain, title=''):
    """Freeze the set of records before removing the old office relationship."""
    properties, activities = departure_rows(expert, office)
    property_ids = list(properties.select_for_update(of=('self',)).values_list('pk', flat=True))
    all_activity_ids = list(activities.select_for_update(of=('self',)).values_list('pk', flat=True))
    activity_ids = all_activity_ids if retain else list(activities.filter(
        Q(property__isnull=True) | Q(property_id__in=property_ids),
    ).values_list('pk', flat=True))
    related_contacts = CRMContact.objects.filter(
        Q(properties__in=property_ids) | Q(estate_activities__in=activity_ids),
    ).values('pk')
    contacts = CRMContact.objects.filter(
        Q(workspace=expert) | (Q(workspace=office) & (Q(expert=expert) | Q(pk__in=related_contacts))),
    )
    contact_ids = list(contacts.select_for_update(of=('self',)).values_list('pk', flat=True))
    handover = ExpertOfficeHandover.objects.create(office=office, former_expert=expert) if retain else None
    now = timezone.now()
    slots = VisitSlot.objects.filter(property_id__in=property_ids, expert=expert, ends_at__gt=now)
    slot_ids = list(slots.values_list('pk', flat=True))
    records = {'properties': property_ids, 'activities': activity_ids, 'contacts': contact_ids, 'slots': slot_ids}
    row = ExpertWorkspaceDeparture.objects.create(
        expert=expert, office=office, handover=handover,
        title=title or f'پرونده‌های {expert.full_name or expert.get_role_display()}', records=records,
    )
    # Hold portable cases outside the old office queue until another office
    # accepts the expert. The old manager remains the assignment marker.
    holding = office if retain else expert
    PropertyRecord.objects.filter(pk__in=property_ids).update(office=holding, assigned_expert=office)
    EstateActivity.objects.filter(pk__in=all_activity_ids).update(office=office, assigned_expert=office)
    if not retain:
        EstateActivity.objects.filter(pk__in=activity_ids).update(office=holding)
    for model in (FinancialDocument, FinancialRateVersion, ExpertShareAgreement):
        model.objects.filter(workspace=expert).update(workspace=office)
    # Standalone legacy contacts may have the expert as workspace owner. Keep
    # their original record until a successor or a destination office is known.
    contacts.filter(workspace=office, expert=expert).update(expert=office)
    PropertyReferral.objects.filter(property_id__in=property_ids, status='pending').update(status='expired', expires_at=now)
    VisitAssignment.objects.filter(
        visit__slot__property_id__in=property_ids, status='pending',
    ).update(status='expired', expires_at=now)
    PropertyReferral.objects.filter(expert=expert, status='pending').update(expires_at=now)
    VisitAssignment.objects.filter(expert=expert, status='pending').update(expires_at=now)
    UserBusinessRole.objects.filter(user=expert, workspace=office).delete()
    AgencyExpert.objects.filter(expert=expert, agency=office).update(is_active=False)
    AgencyExpertLink.objects.filter(expert=expert).delete()
    return row


def transfer_contacts(departure, destination, successor, property_ids, activity_ids):
    contacts = CRMContact.objects.select_for_update().filter(pk__in=departure.records['contacts'])
    for contact in contacts:
        old_workspace = contact.workspace_id
        if old_workspace == destination.pk:
            if contact.expert_id in (departure.office_id, departure.expert_id):
                contact.expert = successor
                contact.save(update_fields=['expert'])
            continue
        if old_workspace not in (departure.office_id, departure.expert_id):
            continue

        properties = list(contact.properties.filter(pk__in=property_ids))
        activities = list(contact.estate_activities.filter(pk__in=activity_ids))
        existing = CRMContact.objects.filter(workspace=destination, phone=contact.phone).first()
        if existing and contact.national_code and existing.national_code and contact.national_code != existing.national_code:
            raise ValidationError('کد ملی طرف‌حساب هم‌شماره در دفتر مقصد متفاوت است.')
        if contact.national_code and CRMContact.objects.filter(
            workspace=destination, national_code=contact.national_code,
        ).exclude(phone=contact.phone).exists():
            raise ValidationError('طرف‌حسابی با همین کد ملی و شمارهٔ متفاوت در دفتر مقصد وجود دارد.')
        if existing:
            target = existing
        else:
            target = CRMContact.objects.create(
                workspace=destination, expert=successor, user=contact.user, name=contact.name,
                phone=contact.phone, national_code=contact.national_code, phone2=contact.phone2,
                job=contact.job, roles=contact.roles, data=contact.data,
            )
        target.properties.add(*properties)
        contact.properties.remove(*properties)
        for activity in activities:
            activity.parties.add(target)
            activity.parties.remove(contact)
        PropertyVisit.objects.filter(slot__property_id__in=property_ids, visitor_contact=contact).update(visitor_contact=target)
        for prop in properties:
            if prop.data.get('partyContactId') == contact.pk:
                prop.data = {**prop.data, 'partyContactId': target.pk}
                prop.save(update_fields=['data'])


def assign_departure(departure, successor, destination):
    old_office = departure.office
    holding = old_office if departure.handover_id else departure.expert
    records = departure.records
    properties = PropertyRecord.objects.select_for_update(of=('self',)).filter(
        pk__in=records['properties'], office=holding, assigned_expert=old_office,
    )
    activities = EstateActivity.objects.select_for_update(of=('self',)).filter(
        pk__in=records['activities'], office=holding, assigned_expert=old_office,
    )
    property_ids = list(properties.values_list('pk', flat=True))
    activity_ids = list(activities.values_list('pk', flat=True))
    slots = VisitSlot.objects.filter(pk__in=records['slots'], property_id__in=property_ids, expert=departure.expert)
    conflicts = VisitSlot.objects.filter(
        expert=successor, active=True, starts_at__lt=OuterRef('ends_at'), ends_at__gt=OuterRef('starts_at'),
    ).exclude(pk__in=records['slots'])
    if slots.filter(active=True, ends_at__gt=timezone.now()).filter(Exists(conflicts)).exists():
        raise ValidationError('زمان یکی از بازدیدها با برنامهٔ کارشناس مقصد تداخل دارد.')
    transfer_contacts(departure, destination, successor, property_ids, activity_ids)
    PropertyVisit.objects.filter(
        slot__property_id__in=property_ids, assigned_expert=departure.expert, status__in=('pending', 'confirmed'),
    ).update(assigned_expert=successor)
    slots.update(expert=successor)
    properties.update(office=destination, assigned_expert=successor)
    for activity in activities:
        activity.data = {key: value for key, value in activity.data.items() if key not in ('expert_id', 'assignee_id', 'office_id')}
        activity.office = destination
        activity.assigned_expert = successor
        activity.save(update_fields=['data', 'office', 'assigned_expert'])
    departure.destination = destination
    departure.save(update_fields=['destination'])


def resume_expert_workspace(applicant, destination, application):
    old_id = application.details.get('paused_source_office')
    if old_id:
        previous = User.objects.select_for_update().filter(pk=old_id).first()
        if not previous or current_office_id(applicant) != previous.pk or not office_operations_paused(applicant):
            raise ValidationError('دفتر فعلی کارشناس فعال شده یا عضویت تغییر کرده است. وضعیت درخواست را دوباره بررسی کنید.')
        departure = collect_departure(applicant, previous, retain=False)
    else:
        departure = ExpertWorkspaceDeparture.objects.select_for_update().filter(
            expert=applicant, handover__isnull=True, destination__isnull=True,
        ).first()
    if departure:
        assign_departure(departure, applicant, destination)
