from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from panel.workflow_services import audit
from .expert_departure import collect_departure, current_office_id
from .models import RoleApplication, User
from .notices import notify
from .professional_profile_api import require_original
from .role_application_notices import DECISION_NOTICE


class ExpertAccess(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        require_original(request)
        if request.user.role != User.Role.AGENCY:
            raise PermissionDenied()
        expert = get_object_or_404(User.objects.select_for_update(), pk=pk, role=User.Role.EXPERT)
        office = User.objects.select_for_update().get(pk=request.user.pk)
        if office.role != User.Role.AGENCY or current_office_id(expert) != office.pk:
            raise PermissionDenied('مدیریت دسترسی فقط برای کارشناسان همین دفتر مجاز است.')
        mode = serializers.ChoiceField(choices=('retain', 'portable')).run_validation(request.data.get('mode'))
        title = serializers.CharField(max_length=120, allow_blank=True).run_validation(request.data.get('title', ''))
        row = collect_departure(expert, office, retain=mode == 'retain', title=title)
        expert.role = User.Role.USER
        expert.profile_updated_at = timezone.now()
        expert.save(update_fields=['role', 'profile_updated_at'])
        unfinished = RoleApplication.objects.select_for_update().filter(applicant=expert, status__in=['pending', 'await_pay'])
        for application in unfinished:
            application.status = RoleApplication.Status.FIX
            application.details = {**application.details, 'review_note': 'با پایان عضویت دفتر، درخواست قبلی نیاز به ثبت مجدد دارد.'}
            application.reviewed_at = timezone.now()
            application.save(update_fields=['status', 'details', 'reviewed_at'])
        audit(office, 'office.expert.access.revoked', 'expert_workspace_departure', row.pk,
              office_id=office.pk, status=mode)
        body = ('پرونده‌ها با تأیید عضویت در دفتر مقصد به پنل شما برمی‌گردند.' if mode == 'portable'
                else 'پرونده‌هایی که به دفتر تعلق داشتند در بایگانی دفتر ذخیره شدند.')
        notify(expert, DECISION_NOTICE, 'دسترسی کارشناسی شما در دفتر پایان یافت',
               f'{body} برای همکاری مجدد کد دفتر را وارد کنید.', '/role-applications?request=expert', required=True)
        return Response({'id': row.pk, 'handover_id': row.handover_id, 'role': expert.role})
