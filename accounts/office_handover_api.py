from django.db import transaction
from django.db.models import Exists, OuterRef
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from panel.models import CRMContact, EstateActivity, PropertyRecord, PropertyVisit, VisitSlot
from panel.workflow_services import audit, request_expert_links
from .middleware import active_impersonation
from .models import ExpertOfficeHandover, User
from .notices import notify
from .office_activation import responsibility


def handover_data(row):
    return {
        'id': row.pk,
        'former_expert': row.former_expert.full_name,
        'successor': row.successor.full_name if row.successor else None,
        'created_at': row.created_at,
        'assigned_at': row.assigned_at,
    }


class OfficeHandovers(APIView):
    permission_classes = [IsAuthenticated]

    def office(self, request):
        user = request.user
        if (user.role != User.Role.AGENCY or not user.is_active
                or user.account_status != User.AccountStatus.ACTIVE or active_impersonation(request)):
            raise PermissionDenied()
        return user

    def get(self, request):
        office = self.office(request)
        rows = ExpertOfficeHandover.objects.filter(office=office).select_related('former_expert', 'successor')
        experts = request_expert_links().filter(agency=office).order_by('expert__first_name', 'expert__last_name', 'expert_id')
        return Response({
            'handovers': [handover_data(row) for row in rows],
            'experts': [{'id': link.expert_id, 'name': link.expert.full_name} for link in experts],
        })

    @transaction.atomic
    def post(self, request, pk):
        office = self.office(request)
        successor_id = serializers.IntegerField(min_value=1).run_validation(request.data.get('expert_id'))
        # Same lock order as expert membership changes: expert, then office.
        successor = get_object_or_404(User.objects.select_for_update(), pk=successor_id)
        User.objects.select_for_update().get(pk=office.pk)
        row = get_object_or_404(ExpertOfficeHandover.objects.select_for_update(), pk=pk, office=office)
        if row.successor_id:
            if row.successor_id == successor_id:
                return Response(handover_data(row))
            raise ValidationError('این پرونده‌ها قبلاً واگذار شده‌اند.')
        if (row.former_expert_id == successor_id
                or not request_expert_links().filter(agency=office, expert=successor).exists()):
            raise ValidationError('یک کارشناس فعال از همین دفتر انتخاب کنید.')

        now = timezone.now()
        former = row.former_expert
        owned = responsibility(former)
        properties = PropertyRecord.objects.filter(office=office).filter(owned)
        slots = VisitSlot.objects.filter(property__office=office, expert=former, ends_at__gt=now)
        conflicts = VisitSlot.objects.filter(
            expert=successor, active=True, starts_at__lt=OuterRef('ends_at'), ends_at__gt=OuterRef('starts_at'),
        )
        if slots.filter(active=True).filter(Exists(conflicts)).exists():
            raise ValidationError('زمان یکی از بازدیدها با برنامهٔ کارشناس جدید تداخل دارد. زمان بازدید را اصلاح کنید.')
        PropertyVisit.objects.filter(
            slot__property__office=office, assigned_expert=former, status__in=('pending', 'confirmed'),
        ).update(assigned_expert=successor)
        slots.update(expert=successor)
        properties.update(assigned_expert=successor)
        activities = EstateActivity.objects.filter(office=office).filter(owned)
        for activity in activities.select_for_update(of=('self',)).iterator():
            # The legacy form stores editable copies of the assignment in its JSON.
            data = {key: value for key, value in activity.data.items() if key not in ('expert_id', 'assignee_id', 'office_id')}
            activity.data = data
            activity.assigned_expert = successor
            activity.save(update_fields=['data', 'assigned_expert'])
        CRMContact.objects.filter(workspace=office, expert=former).update(expert=successor)
        row.successor = successor
        row.assigned_at = now
        row.save(update_fields=['successor', 'assigned_at'])
        audit(office, 'office.handover.assigned', 'expert_handover', row.pk, office_id=office.pk, reference=str(successor_id))
        notify(successor, 'office_handover', 'پرونده‌های دفتر به شما واگذار شد',
               'فایل‌ها و پرونده‌های واگذارشده در پنل کارشناسی شما در دسترس هستند.', '/role-applications', required=True)
        return Response(handover_data(row))
