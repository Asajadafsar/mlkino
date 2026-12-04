import hashlib
import json

from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from panel.settings_api import is_superadmin
from panel.settings_models import PanelSettings
from .middleware import active_impersonation


DEFAULT_RULES = [
    'فایل‌ها، درخواست‌ها و سوابق کاری من در دفتر قبلی باقی می‌ماند.',
    'دفتر قبلی می‌تواند پرونده‌ها را به کارشناس دیگری از همان دفتر واگذار کند.',
    'پس از تأیید، پنل دفتر جدید با پرونده‌های کاری خالی فعال می‌شود.',
]


def transition_rules(stored=None):
    if stored is None:
        stored = PanelSettings.objects.filter(pk=1).values_list('data', flat=True).first() or {}
    rules = stored.get('office_transition_rules', DEFAULT_RULES)
    version = hashlib.sha256(json.dumps(rules, ensure_ascii=False).encode()).hexdigest()
    return {'rules': rules, 'version': version}


class TransitionRulesSettings(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_superadmin(request.user) or active_impersonation(request):
            raise PermissionDenied()
        return Response(transition_rules())

    @transaction.atomic
    def put(self, request):
        if not is_superadmin(request.user) or active_impersonation(request):
            raise PermissionDenied()
        rules = serializers.ListField(
            child=serializers.CharField(max_length=500), min_length=1, max_length=20,
        ).run_validation(request.data.get('rules'))
        obj, _ = PanelSettings.objects.select_for_update().get_or_create(pk=1)
        obj.data = {**obj.data, 'office_transition_rules': rules}
        obj.updated_by = request.user
        obj.save(update_fields=['data', 'updated_by', 'updated_at'])
        return Response(transition_rules(obj.data))
