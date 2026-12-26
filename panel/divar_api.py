"""Tenant-scoped Divarkoob drafts and consented Kenar operations."""
import hashlib
import json
import math
import os
import secrets
import uuid
from datetime import timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.office_availability import office_operations_paused
from accounts.office_entitlements import office_access, office_id_for
from accounts.plan_catalog import entitlement
from accounts.professional_profile_api import require_original
from accounts.validators import validate_iranian_mobile
from . import divar_client as kenar
from .models import DivarConnection, DivarListing
from .property_api import scope
from .settings_api import is_superadmin
from .settings_runtime import system_settings
from .workflow_services import audit, feature, require_expert_permission

ROOT = '/v1/open-platform/'
USER_POSTS = '/experimental/open-platform/user-posts/'
PAGE = '/panel/advertisements'
FACT_FIELDS = {
    'propertyType': 'نوع ملک', 'contractType': 'نوع معامله', 'province': 'استان', 'city': 'شهر',
    'district': 'منطقه', 'neighborhood': 'محله', 'area': 'متراژ', 'roomCount': 'تعداد خواب',
    'buildYear': 'سال ساخت', 'floor': 'طبقه', 'totalPrice': 'قیمت فروش (تومان)',
    'amenities': 'امکانات',
    'mortgagePrice': 'ودیعه (تومان)', 'monthlyRent': 'اجاره (تومان)',
}
REQUEST_RANGES = {
    'areaFrom': 'حداقل متراژ', 'areaTo': 'حداکثر متراژ',
    'totalPriceFrom': 'حداقل بودجه خرید (تومان)', 'totalPriceTo': 'حداکثر بودجه خرید (تومان)',
    'mortgagePriceFrom': 'حداقل ودیعه (تومان)', 'mortgagePriceTo': 'حداکثر ودیعه (تومان)',
    'monthlyRentFrom': 'حداقل اجاره (تومان)', 'monthlyRentTo': 'حداکثر اجاره (تومان)',
}
POST_STATES = {
    'POST_STATE_IN_PUBLISH_QUEUE': 'review', 'POST_STATE_WAITING_FOR_REVIEW': 'review',
    'POST_STATE_WAITING_FOR_PAYMENT': 'payment_due', 'POST_STATE_PUBLISHED': 'published',
    'POST_STATE_WAITING_FOR_EDIT': 'needs_edit', 'POST_STATE_PUBLISHED_AND_EDIT_REJECTED': 'edit_rejected',
    'POST_STATE_REJECTED': 'rejected', 'POST_STATE_DELETED': 'deleted', 'POST_STATE_RETIRED': 'retired',
}


class DivarThrottle(UserRateThrottle):
    rate = '60/min'
    scope = 'divarkoob'


def phone_number(value):
    try:
        return validate_iranian_mobile(value)
    except DjangoValidationError:
        return ''


def connect_token(user):
    with transaction.atomic():
        connection = DivarConnection.objects.select_for_update().filter(user=user).first()
        if connection is None:
            raise kenar.ReconnectRequired()
        credentials = kenar.decrypt(connection.credentials)
        if credentials.get('phone') != user.phone:
            raise kenar.ReconnectRequired()
        if credentials['expires_at'] > timezone.now().timestamp() + 30:
            return credentials['access_token']
        if not credentials['refresh_token']:
            raise kenar.ReconnectRequired()
        try:
            renewed = kenar.token_exchange('refresh_token', credentials['access_token'], credentials['refresh_token'])
        except kenar.DivarError as exc:
            if exc.remote_status in (400, 401):
                raise kenar.ReconnectRequired() from exc
            raise
        renewed['refresh_token'] = renewed['refresh_token'] or credentials['refresh_token']
        renewed['phone'] = credentials['phone']
        connection.credentials = kenar.encrypt(renewed)
        connection.save(update_fields=['credentials'])
        return renewed['access_token']


def can_use(user, record, *, submit=False):
    if not scope(user).filter(pk=record.pk, archived_at=None).exists():
        raise PermissionDenied('این پرونده در دسترس شما نیست.')
    if record.data.get('status') == 'کنسل شد' or record.data.get('requestStatus') == 'کنسل شد':
        raise PermissionDenied('پروندهٔ کنسل‌شده قابل ارسال به دیوار نیست.')
    key = 'files' if record.kind == 'file' else 'requests'
    feature(key, user)
    if user.role in (User.Role.EXPERT, User.Role.AGENCY):
        permitted = (
            user.pk in (record.created_by_id, record.assigned_expert_id)
            or user.role == User.Role.AGENCY and record.office_id == user.pk
        )
        if not permitted or record.referrals.filter(status__in=['pending', 'market']).exists():
            raise PermissionDenied('ابتدا پرونده باید در اختیار شما قرار بگیرد.')
        if user.role == User.Role.EXPERT:
            require_expert_permission(user, 'can_manage_' + key, record.office_id)
            if submit:
                require_expert_permission(user, 'can_publish', record.office_id)


def photos(record):
    values = record.data.get('images')
    return [url for url in values if isinstance(url, str) and kenar.local_photo_name(url)] if isinstance(values, list) else []


def facts(record):
    data = {}
    fields = {**FACT_FIELDS, **REQUEST_RANGES} if record.kind == 'request' else FACT_FIELDS
    for key in fields:
        value = record.data.get(key)
        if isinstance(value, (str, int, float, list)) and not isinstance(value, bool):
            data[key] = value
    return data


TONES = {'professional': 'رسمی و حرفه‌ای', 'friendly': 'صمیمی و روشن', 'concise': 'کوتاه و مستقیم'}


def suggested_copy(record, tone='professional'):
    values = facts(record)
    title = ' '.join(str(value) for value in [
        'درخواست' if record.kind == 'request' else '',
        'خرید' if record.kind == 'request' and values.get('contractType') == 'فروش' else values.get('contractType', 'ملک'),
        values.get('propertyType', ''), values.get('city', ''),
    ] if value)[:100]
    labels = {**FACT_FIELDS, **REQUEST_RANGES}
    description = '\n'.join(f'{labels[key]}: {", ".join(map(str, value)) if isinstance(value, list) else value}'
                            for key, value in values.items() if value not in (None, '', []))
    opening = ('به‌دنبال ملکی با مشخصات زیر هستم.' if record.kind == 'request' else 'این ملک با مشخصات زیر ارائه می‌شود.')
    if tone == 'friendly':
        opening = 'اگر ملکی با این مشخصات دارید، خوشحال می‌شوم گفتگو کنیم.' if record.kind == 'request' else 'برای آشنایی با این ملک، مشخصاتش را اینجا ببینید.'
    if tone != 'concise':
        description = opening + '\n\n' + description
    return {'title': title or 'آگهی ملک', 'description': description[:4000] or 'مشخصات ملک را تکمیل کنید.'}


def dto(row):
    return {
        'id': row.pk, 'record_id': row.record_id, 'kind': row.record.kind, 'draft': row.draft,
        'status': row.status, 'state': row.provider_state, 'reason': row.reject_reason,
        'post_token': row.post_token or None,
        'url': 'https://divar.ir/v/' + row.post_token if row.status in ('published', 'edit_rejected') and row.post_token else None,
        'checked_at': row.checked_at, 'photos': photos(row.record), 'facts': facts(row.record),
        'payment_url': user_payment_url() if row.post_token and row.status == 'payment_due' else None,
    }


def payment_mode():
    # Existing app-wallet publishing is an explicit operator opt-in, never the default.
    return 'provider' if os.environ.get('DIVAR_PAYMENT_MODE') == 'provider' else 'user'


def user_payment_url():
    # Kenar returns a post token, not the private manage token used by Divar's
    # payment URL. Do not invent a payment URL by substituting the public token.
    return 'https://divar.ir/my-divar/my-posts'


def update_status(row, payload):
    state = payload.get('state')
    if not isinstance(state, str) or not state:
        raise kenar.DivarError()
    row.provider_state = state[:80]
    row.reject_reason = str(payload.get('reject_reason') or '')[:1000]
    row.checked_at = timezone.now()
    payment_unavailable = row.confirmed_cost is not None or row.status in ('paying', 'payment_unknown', 'payment_refunded')
    if state != 'POST_STATE_WAITING_FOR_PAYMENT' or not payment_unavailable:
        row.status = POST_STATES.get(state, 'unknown')
    row.save(update_fields=['provider_state', 'reject_reason', 'checked_at', 'status', 'updated_at'])


class DraftSerializer(serializers.Serializer):
    tone = serializers.ChoiceField(choices=list(TONES), required=False, default='professional')
    title = serializers.CharField(max_length=100)
    description = serializers.CharField(max_length=4000)
    category = serializers.RegexField(kenar.SLUG.pattern + r'\Z', allow_blank=True, required=False, default='')
    city = serializers.RegexField(kenar.SLUG.pattern + r'\Z', allow_blank=True, required=False, default='')
    district = serializers.RegexField(kenar.SLUG.pattern + r'\Z', allow_blank=True, required=False, default='')
    business = serializers.CharField(max_length=128, allow_blank=True, required=False, default='')
    fields = serializers.DictField(required=False, default=dict)
    images = serializers.ListField(child=serializers.CharField(max_length=2048), max_length=10, required=False, default=list)
    hide_phone = serializers.BooleanField(required=False, default=False)
    chat_enabled = serializers.BooleanField(required=False, default=True)

    def validate(self, attrs):
        if len(attrs['fields']) > 100 or len(json.dumps(attrs['fields'], ensure_ascii=False)) > 12000:
            raise ValidationError('حجم اطلاعات دسته‌بندی بیش از حد مجاز است.')
        if not attrs['chat_enabled'] and attrs['hide_phone']:
            raise ValidationError('برای ارتباط، گفتگو یا نمایش شماره را فعال کنید.')
        return attrs


def validate_schema(schema, fields):
    rules = schema.get('properties') or {}
    missing = [key for key in schema.get('required', [])
               if key not in fields or fields[key] is None or fields[key] == '' or fields[key] == []]
    if missing:
        labels = [str(rules.get(key, {}).get('title') or key) for key in missing]
        raise ValidationError('فیلدهای الزامی دیوار را وارد کنید: ' + '، '.join(labels))
    if set(fields) - set(rules):
        raise ValidationError('فیلدهای دسته‌بندی را دوباره از دیوار دریافت کنید.')
    for key, value in fields.items():
        rule = rules[key]
        kind = rule.get('type')
        valid = (
            kind == 'boolean' and type(value) is bool
            or kind == 'integer' and type(value) is int
            or kind in ('number', 'float') and type(value) in (int, float) and math.isfinite(value)
            or kind == 'string' and isinstance(value, str)
            or kind == 'array' and isinstance(value, list) and all(isinstance(item, (bool, int, float, str)) for item in value)
            or not kind and 'enum' in rule and value in rule['enum']
        )
        if valid and 'enum' in rule:
            valid = value in rule['enum']
        if valid and kind == 'array' and 'enum' in rule.get('items', {}):
            valid = all(item in rule['items']['enum'] for item in value)
        if valid and kind in ('integer', 'number', 'float'):
            valid = rule.get('minimum', -math.inf) <= value <= rule.get('maximum', math.inf)
        if not valid:
            raise ValidationError('مقدار «' + str(rule.get('title') or key) + '» با قالب دیوار مطابقت ندارد.')


def businesses(token):
    payload = kenar.api('GET', ROOT + 'user/businesses', token=token)
    return [{'id': row['business_token'], 'name': str(row.get('brand_name') or 'کسب‌وکار دیوار')[:150]}
            for row in payload.get('businesses', []) if isinstance(row, dict)
            and isinstance(row.get('business_token'), str) and row['business_token']]


def check_slug(value):
    if not kenar.SLUG.fullmatch(value):
        raise ValidationError('شهر یا دسته‌بندی معتبر انتخاب کنید.')
    return value


def category_schema(value):
    slug = check_slug(value)
    if not any(row['slug'] == slug for row in kenar.estate_categories()):
        raise ValidationError('دسته‌بندی املاک را از فهرست دیوار انتخاب کنید.')
    data = kenar.asset('submit-schema/' + slug).get('schema')
    if not isinstance(data, dict):
        raise kenar.DivarError()
    return data


def price_quote(row, token):
    offer = kenar.api('GET', ROOT + f'post/{row.post_token}/pricing', token=token).get('submit') or {}
    if not isinstance(offer, dict):
        raise kenar.DivarError()
    if offer.get('available') is not True:
        raise ValidationError('دیوار در حال حاضر امکان پرداخت انتشار این آگهی را اعلام نکرده است.')
    try:
        value = offer['cost_rials']
        if type(value) is not int and not (isinstance(value, str) and value.isascii() and value.isdigit()):
            raise ValueError
        amount = int(value)
        if amount < 0:
            raise ValueError
    except (KeyError, TypeError, ValueError) as exc:
        raise kenar.DivarError() from exc
    return amount


def payment_cap():
    try:
        return max(0, int(os.environ.get('DIVAR_PUBLISH_MAX_RIALS', '0')))
    except ValueError:
        return 0


def ai_allowed(user):
    if user.role == User.Role.USER:
        return True
    office_id = office_id_for(user)
    if not office_id:
        return False
    _, plan, plans = office_access(office_id)
    return bool(entitlement(plan, 'ai_copy', data=plans))


class DivarView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [DivarThrottle]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        require_original(request)
        if system_settings().get('features', {}).get('advertisements', True) is not True:
            raise PermissionDenied('دیوارکوب توسط مدیر سامانه فعال نشده است.')
        if is_superadmin(request.user) or office_operations_paused(request.user):
            raise PermissionDenied('دیوارکوب در حساب فعال کاربر یا دفتر در دسترس است.')


class DivarConnectionView(DivarView):
    def post(self, request):
        state = secrets.token_urlsafe(32)
        url = kenar.authorize_url(state)
        DivarConnection.objects.update_or_create(user=request.user, defaults={
            'state_hash': hashlib.sha256(state.encode()).hexdigest(),
            'state_expires_at': timezone.now() + timedelta(minutes=10),
        })
        return Response({'url': url})

    def delete(self, request):
        DivarConnection.objects.filter(user=request.user).delete()
        return Response({'connected': False})


class DivarCallbackView(DivarView):
    def get(self, request):
        state = request.query_params.get('state', '')
        code = request.query_params.get('code', '')
        if not state or len(state) > 160:
            return self.redirect('invalid')
        state_hash = hashlib.sha256(state.encode()).hexdigest()
        if not DivarConnection.objects.filter(
            user=request.user, state_hash=state_hash, state_expires_at__gt=timezone.now(),
        ).update(state_expires_at=None):
            return self.redirect('invalid')
        if request.query_params.get('error') or not code or len(code) > 2048:
            return self.redirect('cancelled')
        try:
            creds = kenar.token_exchange('authorization_code', code)
            identity = kenar.api('GET', ROOT + 'users', token=creds['access_token'])
        except APIException:
            return self.redirect('failed')
        if phone_number(identity.get('phone_number', '')) != request.user.phone:
            return self.redirect('phone_mismatch')
        creds['phone'] = request.user.phone
        updated = DivarConnection.objects.filter(
            user=request.user, state_hash=state_hash, state_expires_at__isnull=True,
        ).update(credentials=kenar.encrypt(creds), state_hash='')
        return self.redirect('connected' if updated else 'invalid')

    @staticmethod
    def redirect(status):
        result = HttpResponseRedirect(PAGE + '?connection=' + status)
        result['Cache-Control'] = 'no-store'
        result['Referrer-Policy'] = 'no-referrer'
        return result


class DivarAssetsView(DivarView):
    def get(self, request, collection):
        if collection == 'catalog':
            return Response({'categories': kenar.estate_categories(), 'cities': kenar.options(kenar.asset('city').get('cities', []))})
        if collection == 'businesses':
            return Response({'businesses': businesses(connect_token(request.user))})
        if collection == 'districts':
            city = check_slug(request.query_params.get('city', ''))
            return Response({'districts': kenar.options(kenar.asset('district/' + city).get('districts', []))})
        if collection == 'schema':
            return Response({'schema': category_schema(request.query_params.get('category', ''))})
        raise ValidationError('فهرست دیوار معتبر نیست.')


class DivarListingView(DivarView):
    def get(self, request):
        connection = DivarConnection.objects.filter(user=request.user).first()
        try:
            connected = kenar.decrypt(connection.credentials if connection else '').get('phone') == request.user.phone
        except kenar.ReconnectRequired:
            connected = False
        rows = DivarListing.objects.filter(owner=request.user, record_id__in=scope(request.user).values('pk')).select_related('record')
        return Response({'configured': kenar.configured(), 'connected': connected,
                         'payment_mode': payment_mode(),
                         'ai_allowed': ai_allowed(request.user),
                         'ai_configured': bool(os.environ.get('OPENAI_API_KEY') and os.environ.get('MLKINO_AD_COPY_MODEL')),
                         'results': [dto(row) for row in rows[:100]]}, headers={'Cache-Control': 'private, no-store'})

    def post(self, request):
        record_id = serializers.IntegerField(min_value=1).run_validation(request.data.get('record_id'))
        record = get_object_or_404(scope(request.user), pk=record_id)
        can_use(request.user, record)
        row, created = DivarListing.objects.get_or_create(owner=request.user, record=record, defaults={
            'draft': {**suggested_copy(record), 'tone': 'professional', 'images': photos(record)[:10], 'fields': {}, 'hide_phone': False, 'chat_enabled': True},
        })
        return Response(dto(row), status=201 if created else 200)


class DivarCopyThrottle(UserRateThrottle):
    rate = '10/day'
    scope = 'divarkoob-copy'


class DivarCopyView(DivarView):
    throttle_classes = [DivarCopyThrottle]

    def get_throttles(self):
        return [DivarThrottle()] if self.request.data.get('use_ai') is False else super().get_throttles()

    def post(self, request, pk):
        row = get_object_or_404(DivarListing.objects.select_related('record'), pk=pk, owner=request.user)
        can_use(request.user, row.record)
        if row.status != 'draft':
            raise ValidationError('ویرایش متن فقط برای پیش‌نویس در دسترس است.')
        tone = serializers.ChoiceField(choices=list(TONES)).run_validation(request.data.get('tone', row.draft.get('tone', 'professional')))
        use_ai = serializers.BooleanField().run_validation(request.data.get('use_ai', True))
        if not use_ai:
            return Response({**suggested_copy(row.record, tone), 'tone': tone, 'source': 'record'})
        if not ai_allowed(request.user):
            raise PermissionDenied('پیشنهاد متن با هوش مصنوعی در پلن فعال دفتر در دسترس نیست.')
        key, model = os.environ.get('OPENAI_API_KEY'), os.environ.get('MLKINO_AD_COPY_MODEL')
        if not key or not model:
            raise ValidationError('سرویس هوش مصنوعی آماده نیست. متن پیشنهادی بر پایهٔ اطلاعات پرونده قابل ویرایش است.')
        result = kenar.call('POST', 'https://api.openai.com/v1/chat/completions',
            headers={'Authorization': 'Bearer ' + key}, json={
                'model': model, 'max_completion_tokens': 750, 'response_format': {'type': 'json_object'},
                'messages': [
                    {'role': 'system', 'content': 'متن فارسی حرفه‌ای آگهی املاک برای دیوار بنویس. فقط داده‌های ورودی را استفاده کن. هزینه، امکانات، هویت یا ادعای جدید نساز. شماره، لینک و آدرس دقیق ننویس. فقط JSON با title حداکثر ۱۰۰ نویسه و description برگردان. برای درخواست، روشن بنویس که متقاضی ملک است.'},
                    {'role': 'user', 'content': json.dumps({'kind': row.record.kind, 'tone': TONES[tone], 'facts': facts(row.record)}, ensure_ascii=False)},
                ],
            })
        try:
            copy = json.loads(result['choices'][0]['message']['content'])
            return Response({'title': serializers.CharField(max_length=100).run_validation(copy['title']),
                             'description': serializers.CharField(max_length=4000).run_validation(copy['description'])})
        except (KeyError, ValueError, TypeError, IndexError) as exc:
            raise kenar.DivarError() from exc


class DivarListingDetailView(DivarView):
    def patch(self, request, pk):
        with transaction.atomic():
            row = get_object_or_404(DivarListing.objects.select_for_update(), pk=pk, owner=request.user)
            can_use(request.user, row.record)
            if row.status != 'draft':
                raise ValidationError('فقط پیش‌نویس قابل ویرایش است.')
            form = DraftSerializer(data={**row.draft, **request.data})
            form.is_valid(raise_exception=True)
            data = form.validated_data
            if set(data['images']) - set(photos(row.record)):
                raise ValidationError('تصاویر آگهی را از تصاویر این پرونده انتخاب کنید.')
            row.draft = data
            row.save(update_fields=['draft', 'updated_at'])
        return Response(dto(row))


class DivarOperationView(DivarView):
    def post(self, request, pk, action):
        row = get_object_or_404(DivarListing.objects.select_related('record'), pk=pk, owner=request.user)
        can_use(request.user, row.record, submit=action in ('submit', 'pay', 'checkout'))
        token = connect_token(request.user)
        if row.account_phone and row.account_phone != request.user.phone:
            raise PermissionDenied('این آگهی از حساب دیوار دیگری ثبت شده است.')
        handler = {'submit': self.submit, 'quote': self.quote, 'pay': self.pay, 'checkout': self.checkout,
                   'status': self.refresh, 'recover': self.recover}.get(action)
        if not handler:
            raise ValidationError('عملیات دیوار معتبر نیست.')
        return handler(request, row, token)

    def submit(self, request, row, token):
        if request.data.get('confirmed') is not True:
            raise ValidationError('متن و مشخصات آگهی را پیش از ارسال تأیید کنید.')
        if row.status != 'draft':
            raise ValidationError('این آگهی قبلاً ارسال شده یا در حال بررسی است.')
        form = DraftSerializer(data=row.draft)
        form.is_valid(raise_exception=True)
        draft = form.validated_data
        category = check_slug(draft['category'])
        city = check_slug(draft['city'])
        validate_schema(category_schema(category), draft['fields'])
        if city not in {item['slug'] for item in kenar.options(kenar.asset('city').get('cities', []))}:
            raise ValidationError('شهر را از فهرست رسمی دیوار انتخاب کنید.')
        district = draft['district']
        if district and district not in {item['slug'] for item in kenar.options(
            kenar.asset('district/' + city).get('districts', []),
        )}:
            raise ValidationError('محله به شهر انتخاب‌شده تعلق ندارد.')
        if draft['business'] not in {business['id'] for business in businesses(token)}:
            raise ValidationError('کسب‌وکار متعلق به همین حساب دیوار را انتخاب کنید.')
        if kenar.api('GET', USER_POSTS + 'can-submit', token=token).get('can_submit') is not True:
            raise PermissionDenied('دیوار برای این حساب امکان ثبت آگهی را تأیید نکرده است.')
        with transaction.atomic():
            locked = DivarListing.objects.select_for_update().get(pk=row.pk)
            can_use(request.user, locked.record, submit=True)
            if locked.status != 'draft' or locked.draft != row.draft:
                raise ValidationError('پیش‌نویس تغییر کرده است. صفحه را به‌روز کنید.')
            if set(draft['images']) - set(photos(locked.record)):
                raise ValidationError('تصاویر انتخابی پرونده تغییر کرده‌اند. دوباره انتخاب کنید.')
            row.status = 'submitting'
            row.account_phone = request.user.phone
            row.save(update_fields=['status', 'account_phone', 'updated_at'])
        try:
            uploaded = kenar.upload_photos([kenar.local_photo_name(url) for url in draft['images']])
        except APIException:
            self.submit_failed(row, False)
            raise
        general = {'category_slug': category, 'city': city, 'title': draft['title'],
                   'description': draft['description'], 'images': uploaded, 'location_type': 'LOCATION_TYPE_EMPTY',
                   'hide_phone': draft['hide_phone'], 'chat_enabled': draft['chat_enabled']}
        if district:
            general['district'] = district
        try:
            response = kenar.api('POST', USER_POSTS + 'new', token=token, json={
                'business_token': draft['business'], 'general_data': general, 'category_fields': draft['fields'],
            })
            received = response.get('post_token')
            if not isinstance(received, str) or not kenar.POST_TOKEN.fullmatch(received):
                raise kenar.DivarError(uncertain=True)
        except kenar.DivarError as exc:
            self.submit_failed(row, exc.uncertain)
            raise
        try:
            row.post_token = received
            row.status = 'payment_due'
            row.save(update_fields=['post_token', 'status', 'updated_at'])
        except IntegrityError as exc:
            self.submit_failed(row, True)
            raise ValidationError('این شناسهٔ آگهی قبلاً در ملکینو ثبت شده است.') from exc
        audit(request.user, 'divar.submitted', 'divar_listing', row.pk, property=row.record)
        return Response(dto(row))

    @staticmethod
    def submit_failed(row, uncertain):
        row.status = 'submit_unknown' if uncertain else 'draft'
        if not uncertain:
            row.account_phone = ''
        row.save(update_fields=['status', 'account_phone', 'updated_at'])

    def quote(self, request, row, token):
        if not row.post_token or row.status != 'payment_due':
            raise ValidationError('آگهی در انتظار پرداخت نیست.')
        amount = price_quote(row, token)
        return Response({'cost_rials': amount, 'allowed': payment_mode() == 'user' or amount <= payment_cap(),
                         'payment_mode': payment_mode()})

    def checkout(self, request, row, token):
        if request.data.get('confirmed') is not True:
            raise ValidationError('ادامهٔ انتشار و پرداخت در دیوار را تأیید کنید.')
        if row.status != 'payment_due' or not row.post_token:
            raise ValidationError('آگهی در انتظار تکمیل انتشار نیست.')
        # Re-read with the user's own OAuth token; redirecting is not proof of payment.
        payload = kenar.api('GET', ROOT + 'user-post/' + row.post_token, token=token)
        with transaction.atomic():
            locked = DivarListing.objects.select_for_update().get(pk=row.pk)
            can_use(request.user, locked.record, submit=True)
            if locked.status != 'payment_due':
                raise ValidationError('وضعیت آگهی تغییر کرده است؛ دوباره بررسی کنید.')
            update_status(locked, payload)
        return Response({'url': user_payment_url(), 'listing': dto(locked), 'payment_mode': 'user'})

    def pay(self, request, row, token):
        if payment_mode() == 'user':
            return self.checkout(request, row, token)
        quoted = request.data.get('cost_rials')
        if request.data.get('confirmed') is not True or type(quoted) is not int or quoted < 0:
            raise ValidationError('هزینهٔ انتشار را تأیید کنید.')
        if not row.post_token or row.status != 'payment_due':
            raise ValidationError('آگهی در انتظار پرداخت نیست.')
        current = price_quote(row, token)
        if current != quoted:
            raise ValidationError('هزینهٔ انتشار تغییر کرده است. مبلغ جدید را دوباره بررسی کنید.')
        if current > payment_cap():
            raise PermissionDenied('هزینهٔ انتشار از سقف اعتبار تعیین‌شده توسط مدیر سامانه بیشتر است.')
        with transaction.atomic():
            row = DivarListing.objects.select_for_update().get(pk=row.pk)
            if row.status != 'payment_due':
                raise ValidationError('پرداخت این آگهی قبلاً شروع شده است.')
            row.status = 'paying'
            row.confirmed_cost = current
            row.save(update_fields=['status', 'confirmed_cost', 'updated_at'])
        try:
            result = kenar.api('POST', f'/experimental/open-platform/post/{row.post_token}/publish', token=token,
                               json={'id': str(row.payment_id)})
            state = (result.get('transaction') or {}).get('state')
            if state != 'TRANSACTION_STATE_COMPLETED':
                raise kenar.DivarError(uncertain=True)
        except kenar.DivarError as exc:
            DivarListing.objects.filter(pk=row.pk, payment_id=row.payment_id, status='paying').update(
                status='payment_unknown' if exc.uncertain else 'payment_due',
                confirmed_cost=current if exc.uncertain else None, updated_at=timezone.now(),
            )
            raise
        if DivarListing.objects.filter(pk=row.pk, payment_id=row.payment_id, status='paying').update(
            status='review', updated_at=timezone.now(),
        ):
            audit(request.user, 'divar.payment_confirmed', 'divar_listing', row.pk, property=row.record, status='review')
        row.refresh_from_db()
        return Response(dto(row))

    def refresh(self, request, row, token):
        if not row.post_token:
            raise ValidationError('برای این پرونده هنوز شناسهٔ دیوار ثبت نشده است.')
        observed_at = row.updated_at
        transaction_state = None
        if row.status == 'payment_unknown' or (
            row.status == 'paying' and observed_at < timezone.now() - timedelta(minutes=5)
        ):
            try:
                result = kenar.api('GET', f'/experimental/open-platform/transactions/{row.payment_id}')
                transaction_state = (result.get('transaction') or {}).get('state')
            except kenar.DivarError as exc:
                if exc.remote_status not in (403, 404):
                    raise
        payload = kenar.api('GET', ROOT + 'user-post/' + row.post_token, token=token)
        with transaction.atomic():
            row = DivarListing.objects.select_for_update().get(pk=row.pk)
            if row.updated_at != observed_at:
                return Response(dto(row))
            if transaction_state == 'TRANSACTION_STATE_COMPLETED':
                row.status = 'review'
            elif transaction_state == 'TRANSACTION_STATE_FAILED':
                row.status = 'payment_due'
                row.payment_id = uuid.uuid4()
                row.confirmed_cost = None
            elif transaction_state == 'TRANSACTION_STATE_REFUNDED':
                row.status = 'payment_refunded'
            if transaction_state in ('TRANSACTION_STATE_COMPLETED', 'TRANSACTION_STATE_FAILED', 'TRANSACTION_STATE_REFUNDED'):
                row.save(update_fields=['status', 'payment_id', 'confirmed_cost', 'updated_at'])
                audit(request.user, 'divar.payment_reconciled', 'divar_listing', row.pk,
                      property=row.record, status=row.status)
            if row.status != 'paying':
                update_status(row, payload)
        return Response(dto(row))

    def recover(self, request, row, token):
        post_token = request.data.get('post_token', '')
        if not isinstance(post_token, str) or not kenar.POST_TOKEN.fullmatch(post_token):
            raise ValidationError('شناسهٔ آگهی دیوار معتبر نیست.')
        payload = kenar.api('GET', ROOT + 'user-post/' + post_token, token=token)
        general = payload.get('general_data') or {}
        with transaction.atomic():
            row = DivarListing.objects.select_for_update().get(pk=row.pk)
            stale = row.status == 'submitting' and row.updated_at < timezone.now() - timedelta(minutes=5)
            if (row.status != 'submit_unknown' and not stale) or row.post_token:
                raise ValidationError('این پرونده در وضعیت بازیابی نیست.')
            if general.get('title') != row.draft.get('title') or general.get('category_slug') != row.draft.get('category'):
                raise ValidationError('عنوان یا دسته‌بندی آگهی دیوار با پروندهٔ ملکینو مطابقت ندارد.')
            try:
                with transaction.atomic():
                    row.post_token = post_token
                    row.save(update_fields=['post_token'])
                    update_status(row, payload)
            except IntegrityError as exc:
                raise ValidationError('این آگهی قبلاً به پرونده‌ای در ملکینو متصل شده است.') from exc
        return Response(dto(row))
