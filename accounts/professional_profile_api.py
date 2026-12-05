import json
from contextlib import ExitStack
from datetime import date

from django.core.files import File
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from panel.serializers import AgencyProfileSerializer, ExpertProfileSerializer
from panel.settings_api import is_superadmin
from .middleware import active_impersonation
from .models import AgencyExpert, AgencyProfile, ExpertProfile, ProfessionalProfileChange, User
from .notices import notify
from .private_media import private_file_response
from .role_application_notices import DECISION_NOTICE, REVIEW_NOTICE
from .review_applicant import applicant_for_admin


class OfficeEditSerializer(AgencyProfileSerializer):
    class Meta(AgencyProfileSerializer.Meta):
        fields = (
            'agency_name', 'occupancy_type', 'lease_end_date', 'logo', 'has_business_license', 'license_number',
            'license_expires_at', 'license_image', 'landline', 'office_address', 'office_province', 'office_city',
            'office_district', 'office_neighborhood', 'description',
        )
        read_only_fields = ()

    def validate(self, attrs):
        if attrs.get('has_business_license') is False:
            if attrs.get('license_image') or attrs.get('license_number'):
                raise ValidationError({'has_business_license': 'برای ثبت پروانه، داشتن پروانه را فعال کنید.'})
            attrs.update(license_number='', license_image=None, license_expires_at=None)
        attrs = super().validate(attrs)
        for field in ('agency_name', 'office_address', 'occupancy_type'):
            if not attrs.get(field, getattr(self.instance, field, None)):
                raise ValidationError({field: 'این فیلد الزامی است.'})
        if attrs.get('has_business_license', getattr(self.instance, 'has_business_license', False)):
            for field in ('license_number', 'license_expires_at', 'license_image'):
                if not attrs.get(field, getattr(self.instance, field, None)):
                    raise ValidationError({field: 'اطلاعات پروانه را کامل وارد کنید.'})
        return attrs


class ExpertEditSerializer(ExpertProfileSerializer):
    specialties = serializers.ListField(child=serializers.CharField(max_length=100), max_length=15, required=False)
    experience_years = serializers.IntegerField(min_value=0, max_value=80, required=False)

    class Meta(ExpertProfileSerializer.Meta):
        fields = ('job_title', 'specialties', 'experience_years', 'job_details', 'professional_document')
        read_only_fields = ()


def editor(user, *, lock=False):
    if user.role == User.Role.AGENCY:
        queryset = AgencyProfile.objects.filter(manager=user)
        return OfficeEditSerializer, queryset.select_for_update().first() if lock else queryset.first(), {'manager': user}
    queryset = ExpertProfile.objects.filter(user=user)
    return ExpertEditSerializer, queryset.select_for_update().first() if lock else queryset.first(), {'user': user}


def reviewable_profile_changes(user):
    rows = ProfessionalProfileChange.objects.exclude(applicant=user)
    if is_superadmin(user):
        return rows.filter(role=User.Role.AGENCY)
    if user.role != User.Role.AGENCY or not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
        return rows.none()
    # Existing requests were submitted before the receiving office was stored.
    active_members = AgencyExpert.objects.filter(agency=user, is_active=True).values('expert_id')
    from panel.models import AgencyExpertLink
    legacy_members = AgencyExpertLink.objects.filter(
        agency=user, expert__agency_membership__isnull=True,
    ).values('expert_id')
    members = Q(applicant_id__in=active_members) | Q(applicant_id__in=legacy_members)
    return rows.filter(
        members, Q(review_office=user) | Q(review_office__isnull=True),
        role=User.Role.EXPERT, applicant__role=User.Role.EXPERT,
    )


def can_browse_reviews(user):
    return is_superadmin(user) or user.role == User.Role.AGENCY


def review_office_for(expert):
    link = AgencyExpert.objects.filter(expert=expert).first()
    if link:
        office_id = link.agency_id if link.is_active else None
    else:
        from panel.models import AgencyExpertLink
        office_id = AgencyExpertLink.objects.filter(expert=expert).order_by('pk').values_list(
            'agency_id', flat=True,
        ).first()
    return User.objects.filter(
        pk=office_id, role=User.Role.AGENCY, is_active=True, account_status=User.AccountStatus.ACTIVE,
    ).first()


def review_detail(row, request):
    profile = applicant_for_admin(row.applicant, request)
    if not is_superadmin(request.user):
        # The office reviews professional information and the submitted documents.
        for key in ('national_code', 'national_card', 'birth_date', 'postal_code', 'address'):
            profile.pop(key, None)
    return {**serialize(row, request), 'applicant_profile': profile}



def link(row):
    return f'/profile?tab=professional&change={row.pk}'


def serialize(row, request):
    files = {}
    for kind in ('logo', 'document'):
        if getattr(row, kind):
            files[kind] = request.build_absolute_uri(reverse('accounts:professional-profile-file', args=[row.pk, kind]))
    return {
        'id': row.pk, 'applicant': row.applicant.full_name, 'role': row.role, 'status': row.status,
        'changes': row.changes, 'files': files, 'reason': row.reason, 'created_at': row.created_at,
    }


def require_original(request):
    if (active_impersonation(request) or getattr(request._request, 'impersonation_session', None)
            or not request.user.is_active or request.user.account_status != User.AccountStatus.ACTIVE):
        raise PermissionDenied('بررسی یا ارسال درخواست از حساب اصلی و فعال امکان‌پذیر است.')


class ProfessionalProfileChanges(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_original(request)
        user = request.user
        rows = ProfessionalProfileChange.objects.select_related('applicant')
        raw_target = request.query_params.get('change', '')
        target = int(raw_target) if raw_target.isascii() and raw_target.isdecimal() and len(raw_target) <= 18 else None

        def serialize_rows(query, limit):
            listed = list(query[:limit])
            if target and all(row.pk != target for row in listed):
                related = query.filter(pk=target).first()
                if related:
                    listed.insert(0, related)
            return [serialize(row, request) for row in listed]

        if is_superadmin(user):
            reviewable = reviewable_profile_changes(user).select_related('applicant')
            pending = reviewable.filter(status='pending')
            history = reviewable.exclude(status='pending')
            return Response({
                'pending': serialize_rows(pending, 100),
                'history': serialize_rows(history, 50),
            })
        if user.role not in (User.Role.AGENCY, User.Role.EXPERT):
            raise PermissionDenied()
        cls, current, _ = editor(user)
        return Response({
            'profile': cls(current, context={'request': request}).data if current else {},
            'history': serialize_rows(rows.filter(applicant=user), 30),
        })

    @transaction.atomic
    def post(self, request):
        require_original(request)
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if user.role not in (User.Role.AGENCY, User.Role.EXPERT):
            raise PermissionDenied()
        office = review_office_for(user) if user.role == User.Role.EXPERT else None
        if user.role == User.Role.EXPERT and office is None:
            raise ValidationError('برای ارسال ویرایش پروفایل، عضویت فعال در یک دفتر املاک لازم است.')
        pending = ProfessionalProfileChange.objects.filter(applicant=user, status='pending')
        obsolete = pending.exclude(role=user.role)
        if office:
            obsolete = pending.exclude(Q(role=user.role) & (Q(review_office=office) | Q(review_office__isnull=True)))
        obsolete.update(status='rejected', reason='نقش یا دفتر محل همکاری از زمان ثبت درخواست تغییر کرده است.',
                        reviewed_at=timezone.now())
        if pending.exists():
            raise ValidationError('یک درخواست ویرایش پروفایل در انتظار بررسی است.')
        serializer_class, current, _ = editor(user, lock=True)
        invalid_fields = set(request.data) - set(serializer_class.Meta.fields)
        if invalid_fields or not len(request.data):
            raise ValidationError('فیلدهای قابل ویرایش پروفایل حرفه‌ای را ارسال کنید.')
        data = dict(request.data.items())
        if isinstance(data.get('specialties'), str):
            try:
                data['specialties'] = json.loads(data['specialties'])
            except (TypeError, ValueError) as exc:
                raise ValidationError({'specialties': 'فهرست تخصص‌ها معتبر نیست.'}) from exc
        serializer = serializer_class(current, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        changes = dict(serializer.validated_data)
        logo = changes.pop('logo', None)
        document = changes.pop('license_image' if user.role == User.Role.AGENCY else 'professional_document', None)
        if not changes and not logo and not document:
            raise ValidationError('تغییری برای بررسی ثبت نشده است.')
        row = ProfessionalProfileChange.objects.create(
            applicant=user, role=user.role, review_office=office, logo=logo or '', document=document or '',
            changes={key: value.isoformat() if isinstance(value, date) else value for key, value in changes.items()},
        )
        admins = User.objects.filter(Q(role=User.Role.SUPER_ADMIN) | Q(is_superuser=True),
                                     is_active=True, account_status=User.AccountStatus.ACTIVE).exclude(pk=user.pk)
        reviewers = [office] if office else admins.iterator()
        for reviewer in reviewers:
            notify(reviewer, REVIEW_NOTICE, 'درخواست ویرایش پروفایل حرفه‌ای',
                   f'درخواست {user.full_name or user.get_role_display()} برای بررسی آماده است.',
                   f'/profile-review?change={row.pk}', required=True)
        return Response(serialize(row, request), status=201)


class ProfessionalProfileDecision(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        require_original(request)
        if not can_browse_reviews(request.user) or ProfessionalProfileChange.objects.filter(pk=pk, applicant=request.user).exists():
            raise PermissionDenied('این درخواست را مدیر مجاز بررسی می‌کند.')
        applicant_id = get_object_or_404(
            reviewable_profile_changes(request.user).only('applicant_id'), pk=pk,
        ).applicant_id
        applicant = User.objects.select_for_update().get(pk=applicant_id)
        row = get_object_or_404(ProfessionalProfileChange.objects.select_for_update(), pk=pk)
        if not is_superadmin(request.user):
            office = review_office_for(applicant)
            if office is None or office.pk != request.user.pk or row.review_office_id not in (None, office.pk):
                raise PermissionDenied('کارشناس عضو فعال این دفتر نیست.')
            row.review_office = office
        if row.status != 'pending' or row.applicant_id == request.user.pk:
            raise ValidationError('این درخواست قابل بررسی نیست.')
        decision = request.data.get('decision')
        if decision not in ('approve', 'reject'):
            raise ValidationError('تأیید یا رد درخواست را انتخاب کنید.')
        now = timezone.now()
        if decision == 'approve':
            if applicant.role != row.role or not applicant.is_active or applicant.account_status != User.AccountStatus.ACTIVE:
                raise ValidationError('وضعیت یا نقش متقاضی از زمان ثبت درخواست تغییر کرده است.')
            cls, profile, owner = editor(applicant, lock=True)
            # Uploads were validated and sanitized at submission time. Revalidate the
            # resulting profile against current data before applying the snapshot.
            with ExitStack() as stack:
                data = dict(row.changes)
                for source, field in ((row.logo, 'logo'), (row.document, 'license_image' if row.role == User.Role.AGENCY else 'professional_document')):
                    if source:
                        handle = stack.enter_context(source.storage.open(source.name, 'rb'))
                        data[field] = File(handle, name=source.name.rsplit('/', 1)[-1])
                serializer = cls(profile, data=data, partial=True)
                serializer.is_valid(raise_exception=True)
                try:
                    serializer.save(**owner)
                except OSError as exc:
                    raise ValidationError('ذخیرهٔ فایل پروفایل انجام نشد.') from exc
            applicant.profile_updated_at = now
            applicant.save(update_fields=['profile_updated_at'])
            row.status = 'approved'
            title = 'ویرایش پروفایل حرفه‌ای تأیید شد'
            body = 'تغییرات تأیید شد و در پروفایل حرفه‌ای شما اعمال شد.'
        else:
            field = serializers.CharField(max_length=1000, error_messages={
                'null': 'علت رد را وارد کنید.', 'blank': 'علت رد را وارد کنید.',
            })
            row.reason = field.run_validation(request.data.get('reason'))
            row.status = 'rejected'
            title = 'ویرایش پروفایل حرفه‌ای رد شد'
            body = f'علت رد: {row.reason}'
        row.reviewer = request.user
        row.reviewed_at = now
        row.save(update_fields=['review_office', 'reviewer', 'reviewed_at', 'status', 'reason'])
        notify(applicant, DECISION_NOTICE, title, body, link(row), required=True)
        return Response(review_detail(row, request))


class ProfessionalProfileFile(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk, kind):
        require_original(request)
        rows = ProfessionalProfileChange.objects.all()
        if not is_superadmin(request.user):
            rows = rows.filter(Q(applicant=request.user) | Q(pk__in=reviewable_profile_changes(request.user).values('pk')))
        row = get_object_or_404(rows, pk=pk)
        if kind not in ('logo', 'document') or not (value := getattr(row, kind)):
            raise PermissionDenied()
        return private_file_response(value.storage, value.name, kind, inline_image=True)



class ProfessionalReviewQueue(APIView):
    permission_classes = [IsAuthenticated]
    page_size = 20

    def get(self, request):
        require_original(request)
        if not can_browse_reviews(request.user):
            raise PermissionDenied()
        state = request.query_params.get('status', 'pending')
        role = request.query_params.get('role', '')
        search = request.query_params.get('search', '').strip()[:100]
        page = serializers.IntegerField(min_value=1, max_value=100000).run_validation(request.query_params.get('page', 1))
        rows = reviewable_profile_changes(request.user)
        if state in ('pending', 'approved', 'rejected'):
            rows = rows.filter(status=state)
        if role in (User.Role.EXPERT, User.Role.AGENCY):
            rows = rows.filter(role=role)
        if search:
            rows = rows.filter(Q(applicant__first_name__icontains=search) |
                               Q(applicant__last_name__icontains=search) | Q(applicant__phone__contains=search))
        start = (page - 1) * self.page_size
        batch = list(rows.values(
            'id', 'applicant__first_name', 'applicant__last_name', 'applicant__phone', 'role', 'status', 'created_at',
        )[start:start + self.page_size + 1])
        results = [{
            'id': row['id'], 'applicant': ' '.join(filter(None, (row['applicant__first_name'], row['applicant__last_name']))),
            'phone': row['applicant__phone'], 'role': row['role'], 'status': row['status'], 'created_at': row['created_at'],
        } for row in batch[:self.page_size]]
        response = Response({'results': results, 'has_next': len(batch) > self.page_size})
        response['Cache-Control'] = 'private, no-store'
        return response


class ProfessionalReviewDetail(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        require_original(request)
        if not can_browse_reviews(request.user):
            raise PermissionDenied()
        row = get_object_or_404(reviewable_profile_changes(request.user).select_related('applicant'), pk=pk)
        response = Response(review_detail(row, request))
        response['Cache-Control'] = 'private, no-store'
        return response
