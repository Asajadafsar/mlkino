"""Server-side Zibal adapter for office subscription payments."""
import base64
import hashlib
import os
import re
import uuid

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.db import transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from panel.workflow_services import audit
from .middleware import active_impersonation
from .models import PaymentGatewayConfiguration, RoleApplication, User, ZibalCheckout
from .notices import notify


ZIBAL_URL = 'https://gateway.zibal.ir'
MERCHANT_FORMAT = re.compile(r'[A-Za-z0-9_-]{1,128}\Z')


class GatewayUnavailable(APIException):
    status_code = 502
    default_detail = 'ارتباط با درگاه زیبال برقرار نشد. کمی بعد دوباره تلاش کنید.'


def cipher(secret):
    key = hashlib.sha256(b'mlkino:zibal:v1:' + secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt(value):
    return cipher(settings.SECRET_KEY).encrypt(value.encode()).decode()


def decrypt(value):
    for secret in (settings.SECRET_KEY, *settings.SECRET_KEY_FALLBACKS):
        try:
            return cipher(secret).decrypt(value.encode()).decode()
        except InvalidToken:
            continue
    raise GatewayUnavailable('تنظیمات اتصال زیبال نیاز به بررسی مدیر سامانه دارد.')


def valid_merchant(value):
    return bool(MERCHANT_FORMAT.fullmatch(value) and value.lower() != 'zibal')


def gateway_configuration():
    # Keep an explicitly saved provider; new installations start with Zibal.
    return PaymentGatewayConfiguration.objects.filter(pk=1).first() or PaymentGatewayConfiguration(provider='zibal')


def configured_merchant(config):
    if config.encrypted_merchant:
        return decrypt(config.encrypted_merchant)
    value = os.getenv('ZIBAL_MERCHANT', '').strip()
    return value if valid_merchant(value) else ''


def gateway_data(config):
    return {'provider': config.provider, 'merchant_configured': bool(config.encrypted_merchant or configured_merchant(config))}


def provider_request(method, payload):
    try:
        response = requests.post(f'{ZIBAL_URL}/v1/{method}', json=payload, timeout=(3, 7), allow_redirects=False)
        if response.status_code != 200:
            raise GatewayUnavailable()
        data = response.json()
    except (requests.RequestException, ValueError):
        raise GatewayUnavailable() from None
    if not isinstance(data, dict):
        raise GatewayUnavailable()
    return data


def positive_number(value):
    if not re.fullmatch(r'[0-9]{1,19}', str(value)):
        return None
    value = int(value)
    return value if 0 < value <= 2**63 - 1 else None


class StartZibalCheckout(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        user = request.user
        if active_impersonation(request) or not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
            raise PermissionDenied()
        row = get_object_or_404(RoleApplication.objects.select_for_update(), pk=pk, applicant=user, status='await_pay')
        if row.details.get('payment_reference'):
            raise ValidationError('شناسهٔ پرداخت قبلاً برای بررسی ثبت شده است.')
        attempt = row.zibal_checkouts.filter(track_id__isnull=False).order_by('-id').first()
        if attempt:
            if attempt.review_required_at:
                raise ValidationError('این پرداخت نیاز به بررسی پشتیبانی دارد.')
            return Response({'url': f'{ZIBAL_URL}/start/{attempt.track_id}'})

        config = gateway_configuration()
        merchant = configured_merchant(config)
        if config.provider != 'zibal' or not merchant:
            raise ValidationError('درگاه زیبال برای پرداخت اشتراک فعال نیست.')
        amount = row.details.get('monthly_price', 0) * 10
        if type(amount) is not int or not positive_number(amount):
            raise ValidationError('مبلغ درخواست معتبر نیست.')

        order = uuid.uuid4()
        callback = reverse('accounts:zibal-callback', args=[order])
        # Production uses the configured canonical origin regardless of proxy or request headers.
        origin = getattr(settings, 'PANEL_SETTINGS_PUBLIC_BASE_URL', '').rstrip('/')
        result = provider_request('request', {
            'merchant': merchant, 'amount': amount, 'orderId': str(order),
            'callbackUrl': f'{origin}{callback}' if origin else request.build_absolute_uri(callback),
            'description': 'اشتراک دفتر املاک ملکینو',
        })
        track_id = positive_number(result.get('trackId'))
        if str(result.get('result')) != '100' or track_id is None:
            raise GatewayUnavailable('زیبال درخواست ایجاد پرداخت را نپذیرفت. تنظیمات درگاه را بررسی کنید.')
        ZibalCheckout.objects.create(application=row, public_id=order, amount=amount,
                                     encrypted_merchant=encrypt(merchant), track_id=track_id)
        return Response({'url': f'{ZIBAL_URL}/start/{track_id}'})


class ZibalCallback(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @transaction.atomic
    def get(self, request, order):
        checkout = get_object_or_404(ZibalCheckout, public_id=order)
        row = RoleApplication.objects.select_for_update().get(pk=checkout.application_id)
        checkout.refresh_from_db()
        if positive_number(request.query_params.get('trackId')) != checkout.track_id or checkout.track_id is None:
            raise ValidationError('شناسهٔ پرداخت با درخواست مطابقت ندارد.')
        if checkout.verified_at:
            result = 'verified'
        elif checkout.review_required_at or row.status != 'await_pay' or row.details.get('payment_reference'):
            result = 'review'
        elif request.query_params.get('success') != '1':
            result = 'incomplete'
        else:
            result = self.verify(checkout, row)

        response = HttpResponseRedirect(f'/panel/role-applications?payment={result}')
        response['Cache-Control'] = 'no-store'
        return response

    def verify(self, checkout, row):
        try:
            data = provider_request('verify', {'merchant': decrypt(checkout.encrypted_merchant), 'trackId': checkout.track_id})
        except GatewayUnavailable:
            return 'retry'
        code = str(data.get('result'))
        if code not in ('100', '201'):
            return 'incomplete'
        if (code != '100' or positive_number(data.get('amount')) != checkout.amount
                or row.details.get('monthly_price') != checkout.amount // 10):
            checkout.review_required_at = timezone.now()
            checkout.save(update_fields=['review_required_at'])
            audit(row.applicant, 'payment.zibal.review', 'office_payment', row.pk)
            return 'review'

        checkout.verified_at = timezone.now()
        checkout.save(update_fields=['verified_at'])
        reference = f'ZIBAL-{checkout.track_id}'
        row.details = {**row.details, 'payment_reference': reference, 'payment_provider': 'zibal'}
        row.save(update_fields=['details'])
        audit(row.applicant, 'payment.zibal.verified', 'office_payment', row.pk, reference=reference)
        notify(row.applicant, 'office_payment', 'پرداخت در زیبال تأیید شد',
               'شناسهٔ پرداخت برای تأیید اشتراک ثبت شد.', '/role-applications', required=True)
        return 'verified'
