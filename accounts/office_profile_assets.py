from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.urls import reverse
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .expert_departure import current_office_id
from .media_processing import image_derivatives, sanitized_document
from uuid import uuid4
from .models import OfficeDashboardArtwork, User
from .professional_profile_api import require_original


def dashboard_artwork(request, user, *, paused=False):
    if user.role == User.Role.AGENCY:
        office_id = user.pk
    elif user.role == User.Role.EXPERT and not paused:
        office_id = current_office_id(user)
    else:
        return {}
    artwork = OfficeDashboardArtwork.objects.filter(office_id=office_id).first() if office_id else None
    return {f'dashboard_welcome_{key}': request.build_absolute_uri(getattr(artwork, key).url)
            for key in ('image', 'logo') if artwork and getattr(artwork, key)}


class OwnerUpload(serializers.Serializer):
    image = serializers.ImageField(error_messages={'required': 'یک تصویر انتخاب کنید.'})


def office_owner(request):
    require_original(request)
    owner = User.objects.select_for_update().get(pk=request.user.pk)
    if owner.role != User.Role.AGENCY or not owner.is_active or owner.account_status != User.AccountStatus.ACTIVE:
        raise PermissionDenied('این بخش در اختیار مدیر همان دفتر است.')
    return owner


class OfficeDashboardImage(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def put(self, request, asset='image'):
        owner = office_owner(request)
        form = OwnerUpload(data=request.data)
        form.is_valid(raise_exception=True)
        encoded = image_derivatives(form.validated_data['image'], sizes=(384 if asset == 'logo' else 1600,))[0]
        image = SimpleUploadedFile(f'{uuid4().hex}.{encoded.extension}', encoded.content, content_type=encoded.mime)
        artwork, _ = OfficeDashboardArtwork.objects.update_or_create(office=owner, defaults={asset: image})
        from panel.views import record_activity
        record_activity(request, event=f'office.dashboard_{asset}.updated', description='نمای پیشخوان دفتر تغییر کرد.')
        return Response({'image': request.build_absolute_uri(getattr(artwork, asset).url)})

    @transaction.atomic
    def delete(self, request, asset='image'):
        owner = office_owner(request)
        OfficeDashboardArtwork.objects.filter(office=owner).update(**{asset: ''})
        from panel.views import record_activity
        record_activity(request, event=f'office.dashboard_{asset}.reset', description='نمای پیش‌فرض پیشخوان دفتر فعال شد.')
        return Response({'image': None})


class OfficeIdentityCard(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def put(self, request):
        owner = office_owner(request)
        form = OwnerUpload(data=request.data)
        form.is_valid(raise_exception=True)
        owner.national_code_image = sanitized_document(form.validated_data['image'], images_only=True)
        owner.save(update_fields=['national_code_image'])
        from panel.views import record_activity
        record_activity(request, event='office.identity_card.updated', description='مدیر دفتر تصویر کارت ملی خود را بارگذاری کرد.')
        return Response({'image': request.build_absolute_uri(reverse(
            'accounts:private-document', kwargs={'user_id': owner.pk, 'kind': 'national-card'},
        ))})
