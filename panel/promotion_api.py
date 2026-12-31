"""Role-enforced promotions and provider-verified owner checkout."""
from datetime import timedelta
import uuid

from django.conf import settings
from django.db import transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import UserRateThrottle

from accounts.middleware import active_impersonation
from accounts.models import User
from accounts.permissions import IsSuperAdmin
from accounts.zibal import (GatewayUnavailable, ZIBAL_URL, configured_merchant, decrypt, encrypt,
                            gateway_configuration, positive_number, provider_request)
from .models import PropertyPromotion, PropertyPromotionPayment, PropertyRecord
from .property_promotions import (effective_featured, is_publishable, promotion_status,
                                  require_actor, require_property, set_featured)
from .promotion_policy import (DEFAULT_DURATION_DAYS, MAX_BASE_WEEKLY_LIMIT, MAX_DURATION_DAYS,
                               MAX_OWNER_PRICE_TOMAN, featured_policy)
from .settings_models import PanelSettings
from .workflow_services import audit


class FeaturedPolicySerializer(serializers.Serializer):
    owner_price_toman = serializers.IntegerField(min_value=1, max_value=MAX_OWNER_PRICE_TOMAN, allow_null=True, required=False)
    duration_days = serializers.IntegerField(min_value=1, max_value=MAX_DURATION_DAYS, required=False)
    base_weekly_limit = serializers.IntegerField(min_value=0, max_value=MAX_BASE_WEEKLY_LIMIT, required=False)

    def to_internal_value(self, data):
        if not isinstance(data, dict) or not data or set(data) - set(self.fields):
            raise ValidationError({'non_field_errors': ['فیلد تنظیمات معتبر ارسال کنید.']})
        if any(isinstance(value, bool) for value in data.values()):
            raise ValidationError({'non_field_errors': ['مقدار عددی معتبر وارد کنید.']})
        return super().to_internal_value(data)


class FeaturedPolicyView(APIView):
    permission_classes = [IsAuthenticated, IsSuperAdmin]

    def get(self, request):
        return Response(featured_policy(), headers={'Cache-Control': 'private, no-store'})

    @transaction.atomic
    def patch(self, request):
        if active_impersonation(request) or not request.user.is_active:
            raise PermissionDenied()
        value = FeaturedPolicySerializer(data=request.data)
        value.is_valid(raise_exception=True)
        row, _ = PanelSettings.objects.select_for_update().get_or_create(pk=1, defaults={'data': {}})
        previous = row.data.get('featured_policy', {})
        row.data = {**row.data, 'featured_policy': {**(previous if isinstance(previous, dict) else {}), **value.validated_data}}
        row.save(update_fields=['data'])
        audit(request.user, 'property.featured.policy.updated', 'settings', row.pk)
        return self.get(request)


class PropertyPromotionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        require_actor(request.user)
        row = get_object_or_404(PropertyRecord, pk=pk, kind='file')
        return Response(promotion_status(request.user, row))

    def post(self, request, pk):
        if active_impersonation(request):
            raise PermissionDenied()
        require_actor(request.user)
        get_object_or_404(PropertyRecord, pk=pk, kind='file')
        active = serializers.BooleanField().run_validation(request.data.get('active'))
        row = set_featured(request.user, pk, active)
        return Response(promotion_status(request.user, row))


class CheckoutThrottle(UserRateThrottle):
    scope = 'featured-checkout'
    rate = '10/hour'


class PropertyPromotionCheckout(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [CheckoutThrottle]

    @transaction.atomic
    def post(self, request, pk):
        if active_impersonation(request):
            raise PermissionDenied()
        user = User.objects.select_for_update().get(pk=request.user.pk)
        row = get_object_or_404(PropertyRecord.objects.select_for_update(), pk=pk, kind='file')
        if require_property(user, row) != 'owner':
            raise PermissionDenied('این پرداخت مخصوص مالک عادی است.')
        if not is_publishable(row) or effective_featured(row):
            raise ValidationError('فایل باید فعال و منتشرشده باشد و در حال حاضر ویژه نباشد.')
        previous = row.promotion_payments.filter(payer=user, status='pending', track_id__isnull=False).first()
        if previous:
            if previous.review_required_at:
                raise ValidationError('پرداخت قبلی نیاز به بررسی پشتیبانی دارد؛ دوباره پرداخت نکنید.')
            return Response({'url': f'{ZIBAL_URL}/start/{previous.track_id}'})
        if row.promotion_payments.filter(payer=user, review_required_at__isnull=False).exists():
            raise ValidationError('پرداخت این فایل نیاز به بررسی پشتیبانی دارد؛ دوباره پرداخت نکنید.')
        policy = featured_policy()
        price = policy['owner_price_toman']
        config = gateway_configuration()
        merchant = configured_merchant(config)
        if not price or config.provider != 'zibal' or not merchant:
            raise ValidationError('تعرفه یا درگاه ویژه‌کردن هنوز توسط مدیر تنظیم نشده است.')
        confirmed = serializers.IntegerField(min_value=1).run_validation(request.data.get('expected_price_toman'))
        if confirmed != price:
            raise ValidationError('تعرفه تغییر کرده است؛ وضعیت فایل را بازخوانی و مبلغ جدید را تأیید کنید.')
        # Older clients can only have confirmed the original seven-day offer.
        duration = serializers.IntegerField(min_value=1, max_value=MAX_DURATION_DAYS).run_validation(
            request.data.get('expected_duration_days', DEFAULT_DURATION_DAYS))
        if duration != policy['duration_days']:
            raise ValidationError('مدت اعتبار تغییر کرده است؛ وضعیت فایل را بازخوانی و شرایط جدید را تأیید کنید.')
        order = uuid.uuid4()
        callback = reverse('panel:featured-payment-callback', args=[order])
        origin = getattr(settings, 'PANEL_SETTINGS_PUBLIC_BASE_URL', '').rstrip('/')
        result = provider_request('request', {'merchant': merchant, 'amount': price*10, 'orderId': str(order),
            'callbackUrl': f'{origin}{callback}' if origin else request.build_absolute_uri(callback),
            'description': f'ویژه‌کردن فایل ملکی در ملکینو برای {duration} روز'})
        track = positive_number(result.get('trackId'))
        if str(result.get('result')) != '100' or track is None:
            raise GatewayUnavailable('درخواست پرداخت پذیرفته نشد؛ دوباره تلاش کنید.')
        PropertyPromotionPayment.objects.create(property=row, payer=user, amount=price*10, public_id=order,
                                                 encrypted_merchant=encrypt(merchant), track_id=track,
                                                 duration_days=duration)
        audit(user, 'property.featured.payment.started', 'property', row.pk, property=row)
        return Response({'url': f'{ZIBAL_URL}/start/{track}'})


class PropertyPromotionCallback(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @transaction.atomic
    def get(self, request, order):
        attempt = get_object_or_404(PropertyPromotionPayment, public_id=order)
        payer = User.objects.select_for_update().get(pk=attempt.payer_id)
        row = PropertyRecord.objects.select_for_update().get(pk=attempt.property_id)
        payment = PropertyPromotionPayment.objects.select_for_update().get(pk=attempt.pk)
        if payment.track_id is None or positive_number(request.query_params.get('trackId')) != payment.track_id:
            raise ValidationError('شناسهٔ پرداخت با سفارش مطابقت ندارد.')
        if payment.review_required_at:
            outcome = 'review'
        elif payment.verified_at:
            outcome = 'verified'
        elif request.query_params.get('success') != '1':
            # Keep pending: a forged/cancelled browser callback cannot destroy a
            # legitimate receipt. The same checkout remains recoverable.
            outcome = 'incomplete'
        else:
            outcome = self.verify(payment, row, payer)
        response = HttpResponseRedirect(f'/panel/files/{row.pk}?featured_payment={outcome}')
        response['Cache-Control'] = 'no-store'
        return response

    def review(self, payment, row, payer, reason):
        payment.review_required_at = timezone.now()
        payment.review_reason = reason
        payment.save(update_fields=['review_required_at', 'review_reason', 'verified_at', 'status'])
        audit(payer, 'property.featured.payment.review', 'property', row.pk, property=row)
        return 'review'

    def verify(self, payment, row, payer):
        try:
            payload = {'merchant': decrypt(payment.encrypted_merchant), 'trackId': payment.track_id}
            data = provider_request('verify', payload)
            if str(data.get('result')) == '201':
                data = provider_request('inquiry', payload)
        except GatewayUnavailable:
            return 'retry'
        if str(data.get('result')) != '100':
            return 'incomplete'
        if (str(data.get('status')) != '1' or positive_number(data.get('amount')) != payment.amount
                or str(data.get('orderId', '')) != str(payment.public_id)):
            return self.review(payment, row, payer, 'provider_mismatch')
        now = timezone.now()
        payment.verified_at = now
        payment.status = 'verified'
        # Ownership/state can change while the payer is at the bank. Preserve
        # confirmed money for review rather than publishing an ineligible file.
        try:
            eligible = require_property(payer, row) == 'owner' and is_publishable(row) and not effective_featured(row)
        except PermissionDenied:
            eligible = False
        if not eligible:
            return self.review(payment, row, payer, 'property_not_eligible')
        payment.save(update_fields=['verified_at', 'status'])
        PropertyPromotion.objects.create(property=row, actor=payer, payment=payment, source='owner', activated_at=now,
                                         expires_at=now+timedelta(days=payment.duration_days))
        row.featured = False
        row.save(update_fields=['featured'])
        audit(payer, 'property.featured.payment.verified', 'property', row.pk, property=row,
              reference=f'ZIBAL-{payment.track_id}')
        return 'verified'
