from django.shortcuts import get_object_or_404
import os
import secrets

import requests
from datetime import timedelta
from uuid import UUID

from django.db import transaction
from django.db.models import Case, Q, Value, When
from django.urls import reverse
from accounts.private_media import PrivateDocumentField, private_file_response
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.middleware import active_impersonation
from accounts.notices import notify
from accounts.office_activation import HandoverConflict, activate_office_role
from accounts.office_availability import office_operations_paused, paused_offices
from accounts.expert_departure import current_office_id, resume_expert_workspace
from accounts.models import AgencyExpert, AgencyProfile, ExpertProfile, ExpertWorkspaceDeparture, OfficePayment, OfficeSubscription, RoleApplication, User
from panel.models import AgencyExpertLink, PropertyRecord
from panel.serializers import AgencyProfileSerializer
from panel.settings_api import is_superadmin
from panel.settings_models import PanelSettings

# Introductory monthly prices in toman.
from .office_transition_rules import transition_rules
from .review_applicant import applicant_for_admin
from .role_application_notices import ADMIN_REVIEWABLE, DECISION_NOTICE, application_link, notify_reviewers
from .zibal import configured_merchant, encrypt, gateway_configuration, gateway_data, valid_merchant
from .models import PaymentGatewayConfiguration, ZibalCheckout
from panel.workflow_services import audit

from .plan_catalog import CatalogPrices, catalog, code_for, plan_by_code, entitlement
from .office_entitlements import effective_plan, require_plan_capacity, require_plan_feature
PLANS = CatalogPrices()
TERMS = "اطلاعات دفتر و مدارک باید صحیح باشند. اشتراک پولی پس از تأیید پرداخت فعال می‌شود. با پایان اعتبار، امکانات پایه باقی می‌ماند و امکانات پولی تا تمدید غیرفعال می‌شود."
DECISION_ACTIONS = {'pending': ('approve', 'reject', 'fix'), 'await_pay': ('confirm_payment', 'reject', 'fix')}
OFFICE_DOCUMENT_FIELDS = {'logo': 'logo', 'license': 'license_image'}


class ResumeSerializer(serializers.Serializer):
    job_title = serializers.CharField(max_length=150)
    specialties = serializers.ListField(child=serializers.CharField(max_length=100), max_length=15, allow_empty=False)
    experience_years = serializers.IntegerField(min_value=0, max_value=80)
    job_details = serializers.CharField(max_length=4000)
    focus_areas = serializers.CharField(max_length=250, required=False, allow_blank=True)
    property_types = serializers.CharField(max_length=250, required=False, allow_blank=True)
    resume = PrivateDocumentField('expert-document', required=False)


class OfficeApplicationSerializer(AgencyProfileSerializer):
    required_office_fields = ('landline', 'logo', 'office_district', 'office_neighborhood')
    license_fields = ('license_number', 'license_expires_at', 'license_image')

    class Meta(AgencyProfileSerializer.Meta):
        fields = ['agency_name', 'occupancy_type', 'lease_end_date', 'logo', 'has_business_license',
                  'license_number', 'license_expires_at', 'license_image', 'landline', 'office_address', 'office_province', 'office_city',
                  'office_district', 'office_neighborhood', 'description']

    def validate(self, attrs):
        attrs = super().validate(attrs)
        for field in self.required_office_fields:
            if not attrs.get(field, getattr(self.instance, field, None)):
                raise ValidationError({field: 'این فیلد الزامی است.'})
        if attrs.get('has_business_license', getattr(self.instance, 'has_business_license', False)):
            for field in self.license_fields:
                if not attrs.get(field, getattr(self.instance, field, None)):
                    raise ValidationError({field: 'اطلاعات پروانه را کامل وارد کنید.'})
        return attrs

    @classmethod
    def completion_percent(cls, profile):
        if profile is None:
            return 0
        fields = ('agency_name', 'occupancy_type', 'office_address', *cls.required_office_fields)
        if profile.occupancy_type == AgencyProfile.Occupancy.TENANT:
            fields += ('lease_end_date',)
        if profile.has_business_license:
            fields += cls.license_fields
        return round(100 * sum(bool(getattr(profile, field)) for field in fields) / len(fields))


def active_offices():
    return User.objects.filter(role=User.Role.AGENCY, is_active=True, account_status=User.AccountStatus.ACTIVE).exclude(
        pk__in=paused_offices().values('office_id'),
    )


def find_office(code):
    value = str(code).strip()
    offices = active_offices().select_related('agency_profile')
    if value.isdecimal() and len(value) <= 19:
        key = int(value)
        if not 0 < key <= 2**63 - 1:
            raise NotFound('کد دفتر معتبر نیست.')
        office = offices.filter(office_subscription__pk=key).first()
    else:
        try:
            key = UUID(value)
        except ValueError:
            raise NotFound('کد دفتر معتبر نیست.')
        office = offices.filter(office_subscription__code=key).first()
    if not office:
        raise NotFound('دفتر فعالی با این کد پیدا نشد.')
    return office


def office_info(office, request):
    from panel.workflow_services import request_expert_links

    profile = getattr(office, 'agency_profile', None)
    experts = request_expert_links().filter(agency=office)
    office_name = (profile.agency_name if profile else None) or office.full_name or 'دفتر املاک'
    from panel.commission_agreements import offer_for
    return {'commission_offer': offer_for(office.pk), 'name': office_name,
            'logo': request.build_absolute_uri(profile.logo.url) if profile and profile.logo else None,
            'address': profile.office_address if profile else '', 'active_experts': experts.count(),
            'province': (profile.office_province if profile else None) or office.province,
            'city': (profile.office_city if profile else None) or office.city,
            'district': profile.office_district if profile else ''}


def can_review_application(row, user, office_active):
    if row.applicant_id == user.pk:
        return False
    if row.kind != 'expert' or row.details.get('office_approved'):
        return is_superadmin(user)
    return row.office_id == user.pk and office_active


def office_submission_data(row):
    snapshot = row.details.get('office_submission')
    if snapshot is not None:
        return snapshot
    profile = getattr(row.applicant, 'agency_profile', None)
    return snapshot_office_submission(profile) if profile else {}


def snapshot_office_submission(profile):
    data = dict(OfficeApplicationSerializer(profile).data)
    for field in OFFICE_DOCUMENT_FIELDS.values():
        file = getattr(profile, field)
        data[field] = file.name if file else None
    return data


def application_data(row, request, *, can_review=False):
    details = {key: value for key, value in row.details.items() if key != 'office_submission'}
    result = {'id': row.id, 'kind': row.kind, 'status': row.status, 'tier': row.tier, 'details': details,
              'created_at': row.created_at, 'reviewed_at': row.reviewed_at, 'terms_accepted_at': row.terms_accepted_at,
              'name': row.applicant.full_name, 'phone': row.applicant.phone,
              'review_actions': DECISION_ACTIONS.get(row.status, ()) if can_review else (),
              'documents': {}}
    owns_application = request.user.pk == row.applicant_id
    if row.kind in ('office', 'upgrade') and row.status == 'await_pay' and (owns_application or can_review):
        checkout = row._recent_checkout if hasattr(row, '_recent_checkout') else row.zibal_checkouts.order_by('-id').first()
        if checkout:
            result['zibal_checkout'] = {
                'review_required': checkout.review_required_at is not None,
                'track_id': str(checkout.track_id) if checkout.track_id else None,
            }
            if owns_application and checkout.track_id and not checkout.verified_at and not checkout.review_required_at:
                callback = reverse('accounts:zibal-callback', args=[checkout.public_id])
                result['zibal_checkout']['retry_verification_url'] = f'{callback}?success=1&trackId={checkout.track_id}'
    if row.resume:
        result['resume_url'] = request.build_absolute_uri(reverse('accounts:application-resume', args=[row.pk]))
        result['documents']['resume'] = result['resume_url']
    if row.office_id and hasattr(row.office, 'agency_profile'):
        result['office_name'] = row.office.agency_profile.agency_name
    if row.kind == 'office':
        profile = getattr(row.applicant, 'agency_profile', None)
        submitted_percent = row.details.get('office_completion_percent')
        result['completion_percent'] = (
            submitted_percent if submitted_percent is not None
            else OfficeApplicationSerializer.completion_percent(profile)
        )
        submitted = office_submission_data(row)
        if submitted:
            result['profile'] = {**submitted}
            for kind, field in OFFICE_DOCUMENT_FIELDS.items():
                url = request.build_absolute_uri(reverse('accounts:application-document', args=[row.pk, kind])) if submitted.get(field) else None
                result['profile'][field] = url
                if url:
                    result['documents'][kind] = url
    return result


class OfficeLookup(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if user.role not in (User.Role.USER, User.Role.AGENCY) and not (
            user.role == User.Role.EXPERT and office_operations_paused(user)
        ):
            raise PermissionDenied()
        return Response(office_info(find_office(request.query_params.get('code')), request))


class OfficeCode(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        if active_impersonation(request._request) or not active_offices().filter(pk=request.user.pk).exists():
            raise PermissionDenied('کد همکاری فقط برای مدیر فعال همان دفتر در دسترس است.')
        sub, _ = OfficeSubscription.objects.get_or_create(office=request.user)
        return Response({'code': sub.collaboration_code})


class OfficeAvailability(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def patch(self, request):
        if getattr(request._request, 'impersonation_session', None) or active_impersonation(request._request):
            raise PermissionDenied('وضعیت دفتر فقط از حساب اصلی مدیر دفتر قابل تغییر است.')
        office = User.objects.select_for_update().get(pk=request.user.pk)
        if office.role != User.Role.AGENCY or not office.is_active or office.account_status != User.AccountStatus.ACTIVE:
            raise PermissionDenied('فقط مدیر دفتر فعال می‌تواند وضعیت دفتر خود را تغییر دهد.')
        paused = request.data.get('paused') if isinstance(request.data, dict) else None
        if type(paused) is not bool:
            raise ValidationError({'paused': 'وضعیت تعطیلی دفتر را مشخص کنید.'})
        sub, _ = OfficeSubscription.objects.select_for_update().get_or_create(office=office)
        if paused and not sub.paused_at:
            sub.paused_at = timezone.now()
            sub.save(update_fields=['paused_at'])
            from panel.views import record_activity
            record_activity(request, event='office.availability.changed', target_type='agency', target_id=office.pk,
                            description='دفتر موقتاً تعطیل شد.',
                            changes={'office_paused': {'before': False, 'after': True}})
        if not paused and sub.paused_at and not sub.reopen_requested_at:
            sub.reopen_requested_at = timezone.now()
            sub.save(update_fields=['reopen_requested_at'])
            name = office_display_name(office)
            admins = User.objects.filter(is_active=True, account_status=User.AccountStatus.ACTIVE).filter(
                Q(is_superuser=True) | Q(role=User.Role.SUPER_ADMIN),
            )
            for admin in admins:
                notify(admin, 'office_reopening', 'درخواست بازگشایی دفتر',
                       f'{name} درخواست بازگشایی دفتر را ثبت کرد.', '/role-applications#office-reopenings', required=True)
        return Response({'office_code': sub.collaboration_code, 'office_paused': bool(sub.paused_at),
                         'office_reopen_requested': bool(sub.reopen_requested_at),
                         'message': 'درخواست بازگشایی برای سوپرادمین ارسال شد.' if sub.reopen_requested_at
                         else 'وضعیت دفتر ثبت شد.'})


def office_display_name(office):
    profile = getattr(office, 'agency_profile', None)
    return profile.agency_name if profile and profile.agency_name else office.full_name or office.phone


class OfficeReopeningDecision(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def patch(self, request, pk):
        if not is_superadmin(request.user) or active_impersonation(request._request):
            raise PermissionDenied('بررسی بازگشایی در اختیار سوپرادمین است.')
        office = User.objects.select_for_update().filter(pk=pk, role=User.Role.AGENCY).first()
        sub = OfficeSubscription.objects.select_for_update().filter(office=office).first() if office else None
        if not sub or not sub.paused_at or not sub.reopen_requested_at:
            raise NotFound('درخواست بازگشایی در انتظار بررسی پیدا نشد.')
        requested_at = serializers.DateTimeField().run_validation(request.data.get('requested_at'))
        if requested_at != sub.reopen_requested_at:
            raise ValidationError('درخواست جدیدی ثبت شده است. فهرست را به‌روز کنید.')
        decision = request.data.get('decision')
        note = request.data.get('note', '')
        if decision not in ('approve', 'reject') or not isinstance(note, str) or len(note) > 500:
            raise ValidationError('نتیجهٔ معتبر را انتخاب کنید.')
        note = note.strip()
        if decision == 'reject' and not note:
            raise ValidationError('علت رد درخواست را بنویسید.')
        accepted = decision == 'approve'
        if accepted and (not office.is_active or office.account_status != User.AccountStatus.ACTIVE):
            raise ValidationError('حساب مدیر دفتر باید فعال باشد.')
        sub.reopen_requested_at = None
        if accepted:
            sub.paused_at = None
        sub.save(update_fields=['paused_at', 'reopen_requested_at'])
        title = 'بازگشایی دفتر تأیید شد' if accepted else 'بازگشایی دفتر رد شد'
        notify(office, 'office_reopening', title, note or 'دفتر و کارشناسان آن دوباره فعال شدند.',
               '/profile', required=True)
        from panel.views import record_activity
        record_activity(request, event='office.reopening.' + decision, target_type='agency', target_id=office.pk,
                        description=title, changes={'review_note': note})
        return Response({'message': title})


class Applications(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
            raise PermissionDenied()
        records = RoleApplication.objects.select_related('applicant__agency_profile', 'office__agency_profile')
        incoming = records.none()
        subscription = None
        from panel.property_promotions import office_featured_ids, weekly_quota, weekly_promotion_limit
        from panel.promotion_policy import featured_policy
        policy = featured_policy()
        plans = catalog()
        admin = is_superadmin(user)
        if admin:
            incoming = records.exclude(applicant=user)
        elif user.role == User.Role.AGENCY:
            incoming = records.filter(kind='expert', office=user)
            sub, _ = OfficeSubscription.objects.get_or_create(office=user)
            profile = getattr(user, 'agency_profile', None)
            plan = effective_plan(sub, plans)
            subscription = {'office_name': profile.agency_name if profile else user.full_name,
                            'logo': request.build_absolute_uri(profile.logo.url) if profile and profile.logo else None,
                            'code': sub.collaboration_code, 'tier': sub.tier, 'active_tier': code_for(plan['id']), 'paid_until': sub.paid_until,
                            'promoted_files': office_featured_ids(user),
                            'promotion_limit': weekly_promotion_limit(plan, plans, policy),
                            **weekly_quota(user, policy), 'promotion_duration_days': policy['duration_days'], 'ai_entitled': bool(entitlement(plan, 'ai_copy', data=plans)),
                            'ai_available': bool(os.environ.get('OPENAI_API_KEY') and os.environ.get('MLKINO_AD_COPY_MODEL'))}
        managed = getattr(request._request, 'impersonation_session', None) is not None
        office_active = user.role == User.Role.AGENCY and active_offices().filter(pk=user.pk).exists()

        def serialize_incoming(row):
            data = application_data(row, request, can_review=not managed and can_review_application(row, user, office_active))
            if admin and row.kind == 'expert' and row.status == 'pending' and not row.details.get('office_approved'):
                data['awaiting_office_review'] = True
            return data

        targeted = request.query_params.get('application', '')
        target_id = int(targeted) if targeted.isascii() and targeted.isdecimal() and len(targeted) <= 19 else None
        if target_id and target_id > 2**63 - 1:
            target_id = None

        def with_target(query, limit):
            rows = list(query[:limit])
            if target_id and all(row.pk != target_id for row in rows):
                row = query.filter(pk=target_id).first()
                if row:
                    rows.append(row)
            return rows

        in_progress = incoming.filter(status__in=['pending', 'await_pay'])
        if admin:
            in_progress = in_progress.alias(
                review_priority=Case(When(ADMIN_REVIEWABLE, status='pending', then=Value(0)), default=Value(1)),
            ).order_by('review_priority', '-pk')
        own_rows = with_target(records.filter(applicant=user), 30)
        incoming_rows = with_target(in_progress, 100)
        reviewed_rows = with_target(incoming.exclude(status__in=['pending', 'await_pay']), 50)
        awaiting = [row for row in own_rows + incoming_rows if row.status == 'await_pay' and row.kind in ('office', 'upgrade')]
        if awaiting:
            latest = {}
            checkouts = ZibalCheckout.objects.filter(application_id__in=[row.pk for row in awaiting]).order_by('application_id', '-pk')
            for checkout in checkouts.only('application', 'track_id', 'public_id', 'verified_at', 'review_required_at'):
                latest.setdefault(checkout.application_id, checkout)
            for row in awaiting:
                row._recent_checkout = latest.get(row.pk)
        return Response({
            'own': [application_data(row, request) for row in own_rows],
            'incoming': [serialize_incoming(row) for row in incoming_rows],
            'reviewed': [serialize_incoming(row) for row in reviewed_rows],
            'subscription': subscription,
            'office_reopenings': [{
                'id': sub.office_id, 'name': office_display_name(sub.office), 'code': sub.collaboration_code,
                'requested_at': sub.reopen_requested_at,
            } for sub in OfficeSubscription.objects.filter(
                paused_at__isnull=False, reopen_requested_at__isnull=False, office__role=User.Role.AGENCY,
            ).select_related('office__agency_profile').order_by('reopen_requested_at')[:100]] if admin and not managed else [],
            'plans': [{
                'id': code_for(plan['id']), 'label': plan['name'], 'price': plan['monthly_price'],
                'promotions': weekly_promotion_limit(plan, plans, policy), 'ai_copy': bool(entitlement(plan, 'ai_copy', data=plans)),
                'color': plan['color'], 'description': plan['description'], 'accesses': plan['accesses'],
                'features': [cap['name'] for cap in plans['capabilities'] if cap['is_active']
                             and entitlement(plan, cap['code'], data=plans)],
            } for plan in plans['plans'] if plan['is_active'] and plan['monthly_price'] is not None],
            'terms': TERMS,
            'can_reuse_expert_profile': bool(
                (user.role == User.Role.EXPERT and office_operations_paused(user)
                 or user.role == User.Role.USER and ExpertWorkspaceDeparture.objects.filter(expert=user).exists())
                and ExpertProfile.objects.filter(user=user).exists()
            ),
            'office_transition': transition_rules() if user.role == User.Role.EXPERT else None,
            'payment_provider': gateway_configuration().provider,
            'demo_gateway': {key: value for key, value in gateway_options().items() if key != 'payment_instructions'
                             or is_superadmin(user) or records.filter(applicant=user, status='await_pay').exists()},
        })

    @transaction.atomic
    def post(self, request):
        if active_impersonation(request):
            raise PermissionDenied()
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if not user.is_active or user.account_status != User.AccountStatus.ACTIVE or user.registration_required:
            raise PermissionDenied('ابتدا پروفایل و احراز هویت خود را کامل کنید.')
        kind = request.data.get('kind')
        allowed_roles = {
            'expert': (User.Role.USER, User.Role.AGENCY, User.Role.EXPERT),
            'office': (User.Role.USER, User.Role.EXPERT),
            'upgrade': (User.Role.AGENCY,),
        }
        if not isinstance(kind, str) or user.role not in allowed_roles.get(kind, ()):
            raise PermissionDenied()
        paused = user.role == User.Role.EXPERT and office_operations_paused(user)
        if user.role == User.Role.EXPERT and ((kind == 'expert') != paused):
            raise PermissionDenied('درخواست جابه‌جایی دفتر فقط در زمان تعلیق دفتر فعلی قابل ثبت است.')
        if RoleApplication.objects.filter(applicant=user, status__in=['pending', 'await_pay']).exists():
            raise ValidationError('درخواست دیگری در انتظار بررسی است.')
        application = RoleApplication(applicant=user, kind=kind)
        if kind == 'expert':
            if request.data.get('confirm_office') not in (True, 'true'):
                raise ValidationError('ابتدا دفتر انتخاب‌شده را تأیید کنید.')
            application.office = find_office(request.data.get('code'))
            User.objects.select_for_update().get(pk=application.office_id)
            from panel.commission_agreements import offer_for
            commission_offer = offer_for(application.office_id)
            if commission_offer['percent'] is not None and (
                not (request.data.get('accept_commission') is True or request.data.get('accept_commission')=='true') or
                request.data.get('commission_version')!=commission_offer['version']
            ):
                raise ValidationError({'commission': 'درصد کمیسیون فعلی دفتر را بازخوانی کنید و صریحاً بپذیرید.'})
            if application.office_id == user.pk:
                raise ValidationError('برای تغییر نقش، دفتر دیگری را انتخاب کنید.')
            reuse = request.data.get('reuse_profile') in (True, 'true')
            if reuse:
                profile = ExpertProfile.objects.filter(user=user).first()
                if not profile or not (paused or user.role == User.Role.USER
                                       and ExpertWorkspaceDeparture.objects.filter(expert=user).exists()):
                    raise ValidationError('رزومهٔ قبلی برای این درخواست قابل استفاده نیست.')
                fields = ('job_title', 'specialties', 'experience_years', 'job_details')
                application.details = {field: getattr(profile, field) for field in fields}
                application.details['reuse_profile'] = True
                previous_resume = RoleApplication.objects.filter(
                    applicant=user, kind='expert', status='approved',
                ).exclude(resume='').values_list('resume', flat=True).first()
                if previous_resume:
                    application.resume = previous_resume
            else:
                data = request.data.copy()
                if isinstance(data.get('specialties'), str):
                    data.setlist('specialties', data['specialties'].split('|')) if hasattr(data, 'setlist') else data.update(specialties=data['specialties'].split('|'))
                resume = ResumeSerializer(data=data)
                resume.is_valid(raise_exception=True)
                application.details = dict(resume.validated_data)
                application.resume = application.details.pop('resume', None)
            if commission_offer['percent'] is not None:
                application.terms_accepted_at = timezone.now()
                application.details['commission_consent'] = {**commission_offer,
                    'accepted_at':application.terms_accepted_at.isoformat(), 'accepted_by':user.pk,
                    'office_id':application.office_id, 'office_name':office_info(application.office,request)['name']}
            if paused:
                source_id = current_office_id(user)
                if not source_id or source_id == application.office_id:
                    raise ValidationError('برای جابه‌جایی کد یک دفتر فعال دیگر را وارد کنید.')
                application.details['paused_source_office'] = source_id
        else:
            tier = request.data.get('tier')
            if not isinstance(tier, str) or tier not in PLANS or PLANS[tier][0] is None or (kind == 'upgrade' and not PLANS[tier][0]):
                raise ValidationError('پلن معتبر انتخاب کنید. ارتقا یا تمدید به پلن پولی نیاز دارد.')
            if request.data.get('accept_terms') not in (True, 'true'):
                raise ValidationError('تأیید قوانین لازم است.')
            application.tier = tier
            application.terms_accepted_at = timezone.now()
            application.details = {'terms': TERMS, 'monthly_price': PLANS[tier][0]}
            if kind == 'office':
                if user.role == User.Role.EXPERT:
                    rules = transition_rules()
                    if (request.data.get('accept_transition_terms') not in (True, 'true')
                            or request.data.get('transition_rules_version') != rules['version']):
                        raise ValidationError({'transition_rules': 'قوانین فعلی تبدیل نقش را بخوانید و تأیید کنید.'})
                    application.details['office_transition_rules'] = rules['rules']
                    application.details['transition_rules_version'] = rules['version']
                profile = AgencyProfile.objects.filter(manager=user).first()
                serializer = OfficeApplicationSerializer(profile, data=request.data)
                serializer.is_valid(raise_exception=True)
                profile = serializer.save(manager=user)
                application.details['office_completion_percent'] = serializer.completion_percent(profile)
                application.details['office_submission'] = snapshot_office_submission(profile)
                if request.data.get('commission_default_percent') not in (None,''):
                    from panel.commission_agreements import percent
                    application.details['commission_default_percent']=str(percent(request.data['commission_default_percent']))
        application.details["applicant_role"] = user.role
        application.save()
        if application.details.get('commission_consent'):
            audit(user,'commission.hiring.accepted','role_application',application.pk,office_id=application.office_id)
        if kind in ('expert', 'office'):
            notify_reviewers(application)
        return Response(application_data(application, request), status=201)


class ApplicationDecision(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        if getattr(request._request, 'impersonation_session', None) or active_impersonation(request):
            raise PermissionDenied()
        row = RoleApplication.objects.filter(pk=pk).first()
        reviewer = request.user
        if not row:
            raise NotFound()
        office_active = reviewer.role == User.Role.AGENCY and active_offices().filter(pk=reviewer.pk).exists()
        if not reviewer.is_active or reviewer.account_status != User.AccountStatus.ACTIVE or not can_review_application(row, reviewer, office_active):
            raise NotFound()
        applicant = User.objects.select_for_update().get(pk=row.applicant_id)
        row = RoleApplication.objects.select_for_update().get(pk=pk)
        if not can_review_application(row, reviewer, office_active):
            raise NotFound()
        decision = request.data.get('decision')
        if decision not in DECISION_ACTIONS.get(row.status, ()):
            raise ValidationError('این اقدام با وضعیت درخواست سازگار نیست.')
        was_awaiting_payment = row.status == 'await_pay'
        now = timezone.now()
        next_status = {'approve':'approved', 'confirm_payment':'approved', 'reject':'rejected', 'fix':'fix'}[decision]
        if decision == 'fix' or (decision == 'reject' and (
            row.kind in ('office', 'expert') or request.data.get('review_note')
        )):
            note_field = serializers.CharField(max_length=1000, error_messages={
                'null': 'علت رد یا توضیح اصلاح را وارد کنید.',
                'blank': 'علت رد یا توضیح اصلاح را وارد کنید.',
                'max_length': 'توضیح باید حداکثر ۱۰۰۰ نویسه باشد.',
            })
            try:
                note = note_field.run_validation(request.data.get('review_note'))
            except ValidationError as exc:
                raise ValidationError({'review_note': exc.detail}) from exc
            row.details = {**row.details, 'review_note': note}
        if decision in ('approve', 'confirm_payment'):
            required_role = row.details.get('applicant_role', User.Role.AGENCY if row.kind == 'upgrade' else User.Role.USER)
            if applicant.role != required_role or not applicant.is_active or applicant.account_status != User.AccountStatus.ACTIVE:
                raise ValidationError('وضعیت حساب متقاضی تغییر کرده است.')
            if row.kind == 'expert':
                if not active_offices().filter(pk=row.office_id).exists():
                    raise ValidationError('دفتر مقصد دیگر فعال نیست.')
                office = User.objects.select_for_update().get(pk=row.office_id)
                if not active_offices().filter(pk=office.pk).exists():
                    raise ValidationError('دفتر مقصد دیگر فعال نیست.')
                require_plan_feature(office, 'experts')
                if applicant.role == User.Role.AGENCY and not row.details.get('office_approved'):
                    row.details = {**row.details, 'office_approved': True}
                    next_status = 'pending'
                else:
                    require_plan_capacity(office.pk, 'experts_limit', AgencyExpert.objects.filter(
                        agency=office, is_active=True,
                    ).exclude(expert=applicant))
                    resume_expert_workspace(applicant, office, row)
                    applicant.role = User.Role.EXPERT
                    applicant.profile_updated_at = now
                    applicant.save(update_fields=['role', 'profile_updated_at'])
                    profile_fields = ('job_title', 'specialties', 'experience_years', 'job_details')
                    profile = {key: row.details[key] for key in profile_fields if key in row.details}
                    if not row.details.get('reuse_profile'):
                        ExpertProfile.objects.update_or_create(user=applicant, defaults=profile)
                    # An old office's profile percentage must not seed new employment terms.
                    ExpertProfile.objects.filter(user=applicant).update(commission_share_rate=None)
                    AgencyExpert.objects.update_or_create(expert=applicant, defaults={'agency_id': row.office_id, 'is_active': True})
                    AgencyExpertLink.objects.filter(expert=applicant).exclude(agency_id=row.office_id).delete()
                    AgencyExpertLink.objects.get_or_create(expert=applicant, agency_id=row.office_id)
                    consent = row.details.get('commission_consent')
                    if consent:
                        from panel.commission_agreements import set_agreement
                        agreement = set_agreement(office,applicant,consent['percent'],reviewer,source='hiring',
                            details={**consent,'application_id':row.pk},force=True)
                        ExpertProfile.objects.filter(user=applicant).update(commission_share_rate=agreement.share_percent)
            elif decision == 'approve' and row.details.get('monthly_price'):
                if row.kind == 'office':
                    OfficeSubscription.objects.get_or_create(office=applicant)
                    try:
                        activate_office_role(applicant, now)
                    except HandoverConflict as exc:
                        raise ValidationError(str(exc)) from exc
                    row.details = {**row.details, 'applicant_role': applicant.role}
                next_status = 'await_pay'
            else:
                subscription, _ = OfficeSubscription.objects.select_for_update().get_or_create(office=applicant)
                if decision == 'approve':
                    selected_plan = plan_by_code(row.tier)
                    if row.kind != 'office' or not selected_plan or selected_plan['monthly_price'] != 0:
                        raise ValidationError('پلن این درخواست معتبر نیست.')
                    subscription.tier = row.tier
                    subscription.paid_until = None
                    subscription.save(update_fields=['tier', 'paid_until'])
                if decision == 'confirm_payment':
                    reference = row.details.get('payment_reference')
                    if not reference:
                        raise ValidationError('متقاضی هنوز شناسه پرداخت ثبت نکرده است.')
                    if request.data.get('payment_reference') != reference:
                        raise ValidationError('شناسه پرداخت تغییر کرده است. صفحه را تازه کنید.')
                    history = catalog()
                    target = plan_by_code(row.tier, history)
                    current_plan = effective_plan(subscription, history)
                    if not target or (target['monthly_price'] or 0) < (current_plan['monthly_price'] or 0):
                        raise ValidationError('در زمان اعتبار اشتراک، پلن فعلی یا پلن بالاتر را انتخاب کنید.')
                    subscription.tier = row.tier
                    subscription.paid_until = max(now, subscription.paid_until or now) + timedelta(days=30)
                    _, created = OfficePayment.objects.get_or_create(reference=reference, defaults={
                        'subscription': subscription, 'application': row, 'paid_until': subscription.paid_until,
                        'amount': row.details['monthly_price'],
                    })
                    if not created:
                        raise ValidationError('این شناسه پرداخت قبلاً ثبت شده است.')
                    subscription.save(update_fields=['tier', 'paid_until'])
                if row.kind == 'office':
                    try:
                        activate_office_role(applicant, now)
                    except HandoverConflict as exc:
                        raise ValidationError(str(exc)) from exc
        if row.kind=='office' and applicant.role==User.Role.AGENCY and row.details.get('commission_default_percent') is not None:
            from panel.commission_agreements import default_for
            from panel.models import OfficeCommissionDefault
            if default_for(applicant.pk) is None:
                default=OfficeCommissionDefault.objects.create(workspace=applicant,created_by=reviewer,
                    share_percent=row.details['commission_default_percent'],reason=f'درصد اولیهٔ فرم دفتر؛ درخواست {row.pk}')
                audit(reviewer,'commission.default.created','office_commission_default',default.pk,office_id=applicant.pk)
        row.status = next_status
        row.reviewer = reviewer
        row.reviewed_at = now
        row.save(update_fields=['status', 'reviewer', 'reviewed_at', 'details'])
        if row.kind == 'office':
            notices = {
                'approved': ('درخواست املاکی تأیید شد', 'نقش املاکی و امکانات پلن شما اکنون فعال است.'),
                'await_pay': ('نقش املاکی فعال شد؛ اشتراک در انتظار پرداخت است', 'کد دفتر در پیشخوان و پروفایل نمایش داده می‌شود. امکانات پلن انتخابی پس از تأیید پرداخت فعال می‌شود.'),
                'rejected': ('درخواست املاکی رد شد', row.details.get('review_note', '')),
                'fix': ('درخواست املاکی نیاز به اصلاح دارد', row.details.get('review_note', '')),
            }
            if was_awaiting_payment and applicant.role == User.Role.AGENCY:
                notices['rejected'] = ('پرداخت اشتراک املاکی رد شد', row.details.get('review_note', ''))
                notices['fix'] = ('پرداخت اشتراک املاکی نیاز به اصلاح دارد', row.details.get('review_note', ''))
        elif row.kind == 'expert':
            notices = {
                'pending': ('درخواست همکاری به تأیید دفتر رسید', 'نتیجهٔ نهایی پس از بررسی مدیر سامانه اعلام می‌شود.'),
                'approved': ('درخواست همکاری تأیید شد', 'نقش کارشناس و دسترسی به پنل کارشناسی شما فعال شد.'),
                'rejected': ('درخواست همکاری رد شد', row.details.get('review_note', '')),
                'fix': ('درخواست همکاری نیاز به اصلاح دارد', row.details.get('review_note', '')),
            }
        else:
            notices = {}
        if row.kind == 'expert' and decision == 'approve' and next_status == 'pending':
            notify_reviewers(row, office_approved=True)
        if next_status in notices:
            title, body = notices[next_status]
            if next_status == 'rejected':
                body = f'علت رد: {body}'
            notify(applicant, DECISION_NOTICE, title, f'درخواست شمارهٔ {row.pk} — {body}',
                   application_link(row), required=True)
        return Response(application_data(row, request))


class AdminApplicationDetail(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        if not is_superadmin(request.user) or active_impersonation(request) or getattr(request._request, 'impersonation_session', None) or (
            request.user.account_status != User.AccountStatus.ACTIVE
        ):
            raise PermissionDenied()
        row = RoleApplication.objects.select_related('applicant__agency_profile', 'office__agency_profile').filter(pk=pk).first()
        if not row:
            raise NotFound()
        response = Response(applicant_for_admin(row.applicant, request))
        response['Cache-Control'] = 'private, no-store'
        return response


class ApplicationDocument(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk, kind='resume'):
        user = request.user
        row = RoleApplication.objects.select_related('applicant__agency_profile').filter(pk=pk).first()
        if not row or not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
            raise NotFound()
        destination_office = row.kind == 'expert' and user.role == User.Role.AGENCY and row.office_id == user.pk
        if row.applicant_id != user.pk and not destination_office and not is_superadmin(user):
            raise NotFound()
        if row.kind == 'expert' and kind == 'resume' and row.resume:
            return private_file_response(row.resume.storage, row.resume.name, 'resume', inline_image=True)
        if row.kind == 'office' and kind in OFFICE_DOCUMENT_FIELDS:
            field = OFFICE_DOCUMENT_FIELDS[kind]
            name = office_submission_data(row).get(field)
            if name:
                storage = AgencyProfile._meta.get_field(field).storage
                return private_file_response(storage, name, kind, inline_image=True)
        raise NotFound('این مدرک در درخواست موجود نیست.')


class ApplicationPayment(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        user = request.user
        if active_impersonation(request) or not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
            raise PermissionDenied()
        row = RoleApplication.objects.select_for_update().filter(pk=pk, applicant=user, status='await_pay').first()
        if not row:
            raise NotFound()
        reference = serializers.CharField(max_length=100).run_validation(request.data.get('payment_reference'))
        if row.details.get('payment_provider') == 'zibal' or row.zibal_checkouts.exists():
            raise ValidationError('شناسهٔ پرداخت این درخواست توسط درگاه ثبت می‌شود.')
        if gateway_configuration().provider == 'zibal':
            raise ValidationError('پرداخت این درخواست از طریق درگاه زیبال انجام می‌شود.')
        if reference.upper().startswith(('DEMO-', 'ZIBAL-')) or OfficePayment.objects.filter(reference=reference).exists():
            raise ValidationError('شناسه پرداخت معتبر و استفاده‌نشده وارد کنید.')
        row.details = {**row.details, 'payment_reference': reference}
        row.save(update_fields=['details'])
        return Response(application_data(row, request))


class OfficePromotions(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not active_offices().filter(pk=request.user.pk).exists():
            raise PermissionDenied()
        files = PropertyRecord.objects.filter(office=request.user, kind='file', publication_state='published', archived_at=None)
        return Response([{'id': row.pk, 'title': row.data.get('title') or str(row.pk)} for row in files[:200]])

    def post(self, request):
        from panel.property_promotions import effective_featured, office_featured_ids, set_featured, weekly_quota
        if active_impersonation(request) or not active_offices().filter(pk=request.user.pk).exists():
            raise PermissionDenied()
        file_id = serializers.IntegerField(min_value=1).run_validation(request.data.get('file_id'))
        row = get_object_or_404(PropertyRecord, pk=file_id, office=request.user, kind='file')
        # The old onboarding endpoint uses exactly the same authorization/ledger.
        set_featured(request.user, file_id, not effective_featured(row))
        return Response({'promoted_files': office_featured_ids(request.user), **weekly_quota(request.user)})


class DiamondCopyThrottle(UserRateThrottle):
    rate = '10/day'
    scope = 'diamond-ad-copy'


class DiamondAdCopy(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [DiamondCopyThrottle]

    def post(self, request):
        if active_impersonation(request):
            raise PermissionDenied()
        subscription = OfficeSubscription.objects.filter(office=request.user).first()
        if (not subscription or not entitlement(effective_plan(subscription, plans := catalog()), 'ai_copy', data=plans)
                or not active_offices().filter(pk=request.user.pk).exists()):
            raise PermissionDenied('پیشنهاد متن آگهی در پلن فعال دفتر در دسترس نیست.')
        key, model = os.environ.get('OPENAI_API_KEY'), os.environ.get('MLKINO_AD_COPY_MODEL')
        if not key or not model:
            return Response({'detail': 'سرویس هوش مصنوعی هنوز پیکربندی نشده است.'}, status=503)
        facts = serializers.CharField(max_length=1500).run_validation(request.data.get('facts'))
        try:
            result = requests.post(
                'https://api.openai.com/v1/chat/completions',
                headers={'Authorization': 'Bearer ' + key},
                json={'model': model, 'max_completion_tokens': 600, 'messages': [
                    {'role': 'system', 'content': 'برای آگهی ملک متن فارسی کوتاه بنویس. فقط از مشخصات داده‌شده استفاده کن و اطلاعات دیگری نساز.'},
                    {'role': 'user', 'content': facts},
                ]},
                timeout=(4, 10),
            )
            result.raise_for_status()
            copy = result.json()['choices'][0]['message']['content']
            if not isinstance(copy, str) or not copy.strip():
                raise ValueError
        except (requests.RequestException, ValueError, IndexError, KeyError, TypeError):
            return Response({'detail': 'متن آگهی آماده نشد. دوباره تلاش کنید.'}, status=502)
        return Response({'copy': copy[:4000]})


class GatewayOptions(serializers.Serializer):
    enabled = serializers.BooleanField()
    title = serializers.CharField(max_length=60)
    payment_instructions = serializers.CharField(max_length=500, required=False, allow_blank=True)
    default_result = serializers.ChoiceField(choices=['success', 'failure', 'cancelled'])
    provider = serializers.ChoiceField(choices=['manual', 'zibal'], required=False, write_only=True)
    merchant = serializers.CharField(max_length=128, required=False, allow_blank=True, write_only=True)


GATEWAY_DEFAULTS = {'enabled': True, 'title': 'درگاه آزمایشی ملکینو', 'default_result': 'success', 'payment_instructions': ''}


def gateway_options():
    stored = PanelSettings.objects.filter(pk=1).values_list('data', flat=True).first() or {}
    return {**GATEWAY_DEFAULTS, **stored.get('demo_gateway', {})}


class GatewaySettings(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_superadmin(request.user) or active_impersonation(request):
            raise PermissionDenied()
        return Response({**gateway_options(), **gateway_data(gateway_configuration())})

    @transaction.atomic
    def put(self, request):
        if not is_superadmin(request.user) or active_impersonation(request):
            raise PermissionDenied()
        serializer = GatewayOptions(data=request.data)
        serializer.is_valid(raise_exception=True)
        obj, _ = PanelSettings.objects.select_for_update().get_or_create(pk=1)
        values = dict(serializer.validated_data)
        config, _ = PaymentGatewayConfiguration.objects.select_for_update().get_or_create(pk=1, defaults={'provider': 'zibal'})
        provider = values.pop('provider', config.provider)
        merchant = values.pop('merchant', '')
        if merchant and not valid_merchant(merchant):
            raise ValidationError({'merchant': 'مرچنت معتبر درگاه زیبال را وارد کنید.'})
        if provider == 'zibal' and not (merchant or configured_merchant(config)):
            raise ValidationError({'merchant': 'برای فعال‌کردن زیبال، ابتدا کد مرچنت را ثبت کنید.'})
        if merchant or provider != config.provider:
            config.provider = provider
            if merchant:
                config.encrypted_merchant = encrypt(merchant)
            config.save(update_fields=['provider', 'encrypted_merchant'])
            audit(request.user, 'payment.gateway.updated', 'payment_gateway', config.pk, status=config.provider)
        obj.data = {**obj.data, 'demo_gateway': values}
        obj.updated_by = request.user
        obj.save(update_fields=['data', 'updated_by', 'updated_at'])
        return Response({**values, **gateway_data(config)})


class DemoCheckout(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        options = gateway_options()
        if not options['enabled'] or active_impersonation(request):
            raise PermissionDenied()
        if request.user.role not in (User.Role.USER, User.Role.AGENCY, User.Role.SUPER_ADMIN):
            raise PermissionDenied()
        tier = serializers.ChoiceField(choices=[key for key in PLANS if key != 'free' and PLANS[key][0] is not None]).run_validation(request.data.get('tier'))
        result = serializers.ChoiceField(choices=['success', 'failure', 'cancelled']).run_validation(
            request.data.get('result', options['default_result']))
        return Response({'demo': True, 'tier': tier, 'amount': PLANS[tier][0], 'result': result,
                         'reference': 'DEMO-' + secrets.token_hex(6).upper() if result == 'success' else None})
