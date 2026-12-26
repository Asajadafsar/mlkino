"""Official Kenar endpoints used by Divarkoob.
Contract: https://github.com/divar-ir/kenar-docs/blob/main/static/openapi-v3.json
"""
import base64
import hashlib
import json
import os
import re
from io import BytesIO
from pathlib import PurePosixPath
from urllib.parse import unquote, urlencode, urlsplit

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.cache import cache
from django.core.files.storage import default_storage
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from accounts.media_processing import decode_raster

API_HOST = 'https://open-api.divar.ir'
OAUTH_HOST = 'https://oauth.divar.ir'
CALLBACK = '/api/panel/advertisements/connection/callback/'
SCOPES = 'USER_ID USER_PHONE USER_BUSINESSES_READ USER_POSTS_GET SUBMIT_USER_POST PAYMENT_ALL_POSTS_PRICING_READ offline_access'
SLUG = re.compile(r'[a-z0-9][a-z0-9-]{0,79}')
POST_TOKEN = re.compile(r'[a-zA-Z0-9_-]{6,32}')


class DivarUnavailable(APIException):
    status_code = 503
    default_detail = 'اتصال کنار دیوار در سامانه پیکربندی نشده است.'


class ReconnectRequired(APIException):
    status_code = 409
    default_detail = 'حساب دیوار را با شماره همراه همین حساب ملکینو دوباره متصل کنید.'


class DivarError(APIException):
    status_code = 502
    default_detail = 'سرویس کنار دیوار درخواست را تکمیل نکرد. دوباره وضعیت را بررسی کنید.'

    def __init__(self, *, remote_status=None, uncertain=False):
        self.remote_status = remote_status
        self.uncertain = uncertain
        message = {
            400: 'دیوار اطلاعات آگهی را نپذیرفت. دسته‌بندی و فیلدهای فرم را بررسی کنید.',
            401: 'مجوز اتصال دیوار معتبر نیست. حساب دیوار را دوباره متصل کنید.',
            403: 'کنار دیوار مجوز یا دسترسی لازم را برای این عملیات تأیید نکرده است.',
            429: 'سقف درخواست‌های دیوار پر شده است. کمی بعد دوباره تلاش کنید.',
        }.get(remote_status)
        super().__init__(detail=message)


def config():
    values = {key.lower(): os.environ.get('DIVAR_' + key, '').strip()
              for key in ('APP_SLUG', 'CLIENT_SECRET', 'API_KEY')}
    values['redirect_uri'] = os.environ.get('DIVAR_REDIRECT_URI') or 'https://mlkino.com' + CALLBACK
    if not all(values.values()) or not values['redirect_uri'].startswith('https://'):
        raise DivarUnavailable()
    return values


def configured():
    try:
        config()
        return True
    except DivarUnavailable:
        return False


def authorize_url(state):
    cfg = config()
    return OAUTH_HOST + '/oauth2/auth?' + urlencode({
        'response_type': 'code', 'client_id': cfg['app_slug'], 'scope': SCOPES,
        'redirect_uri': cfg['redirect_uri'], 'state': state,
    })


def _cipher(secret):
    key = hashlib.sha256(b'mlkino:divar:v1:' + secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt(value):
    return _cipher(settings.SECRET_KEY).encrypt(json.dumps(value).encode()).decode()


def decrypt(value):
    if value:
        for secret in (settings.SECRET_KEY, *settings.SECRET_KEY_FALLBACKS):
            try:
                return json.loads(_cipher(secret).decrypt(value.encode()))
            except (InvalidToken, ValueError):
                continue
    raise ReconnectRequired()


def call(method, url, *, headers=None, **kwargs):
    try:
        response = requests.request(method, url, headers=headers, allow_redirects=False, timeout=(3, 10), **kwargs)
    except requests.RequestException as exc:
        raise DivarError(uncertain=True) from exc
    if not 200 <= response.status_code < 300:
        raise DivarError(remote_status=response.status_code, uncertain=response.status_code >= 500 or response.status_code in (408, 409))
    try:
        body = response.json()
        if not isinstance(body, dict):
            raise ValueError
        return body
    except ValueError as exc:
        raise DivarError(uncertain=True) from exc


def token_exchange(grant, code, refresh_token=None):
    cfg = config()
    form = {'client_id': cfg['app_slug'], 'client_secret': cfg['client_secret'],
            'redirect_uri': cfg['redirect_uri'], 'grant_type': grant, 'code': code}
    if refresh_token:
        form['refresh_token'] = refresh_token
    payload = call('POST', OAUTH_HOST + '/oauth2/token', data=form)
    try:
        token = payload['access_token']
        lifetime = int(payload['expires_in'])
        if not isinstance(token, str) or not token or lifetime < 1:
            raise ValueError
    except (KeyError, ValueError, TypeError) as exc:
        raise DivarError() from exc
    return {'access_token': token, 'refresh_token': payload.get('refresh_token'),
            'expires_at': timezone.now().timestamp() + lifetime}


def api(method, path, *, token=None, **kwargs):
    headers = {'x-api-key': config()['api_key']}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    return call(method, API_HOST + path, headers=headers, **kwargs)


def asset(path):
    key = 'divar:asset:' + path
    payload = cache.get(key)
    if payload is None:
        payload = api('GET', '/v1/open-platform/assets/' + path)
        cache.set(key, payload, 300)
    return payload


def options(items):
    return [{'slug': item['slug'], 'display': str(item.get('display') or item['slug'])[:160]}
            for item in items if isinstance(item, dict) and SLUG.fullmatch(str(item.get('slug', '')))]


def estate_categories():
    # The official assets API is flat. Divar returns Persian labels and stable slugs.
    terms = ('آپارتمان', 'املاک', 'مسکونی', 'ویلا', 'زمین', 'کلنگی', 'اداری', 'تجاری',
             'صنعتی', 'مغازه', 'دفتر کار', 'انبار', 'پیش‌فروش', 'سوئیت')
    return [item for item in options(asset('category').get('categories', []))
            if any(term in item['display'] for term in terms)
            or re.search(r'apartment|villa|real-estate|residential|commercial|office|warehouse|old-house',
                         item['slug'])]


def local_photo_name(url):
    try:
        path = unquote(urlsplit(url).path)
    except ValueError:
        return None
    media_path = urlsplit(settings.MEDIA_URL).path.rstrip('/') + '/'
    if not path.startswith(media_path):
        return None
    local = PurePosixPath(path[len(media_path):])
    if local.is_absolute() or '..' in local.parts or len(local.parts) != 3 or local.parts[0] != 'properties':
        return None
    return local.as_posix()


def upload_photos(names):
    if not names:
        return []
    image = api('GET', '/v2/open-platform/post/upload-urls').get('image') or {}
    if not isinstance(image, dict):
        raise DivarError()
    url = image.get('url', '')
    if not isinstance(url, str):
        raise DivarError()
    try:
        parsed = urlsplit(url)
    except ValueError as exc:
        raise DivarError() from exc
    if (parsed.scheme != 'https' or parsed.netloc not in ('open-api.divar.ir', 'api.divar.ir') or
        image.get('http_method') not in ('POST', 'PUT')):
        raise DivarError()
    uploaded = []
    for name in names:
        try:
            with default_storage.open(name, 'rb') as source:
                image_object = decode_raster(source)
                image_object.thumbnail((1600, 1600))
                jpeg = BytesIO()
                image_object.convert('RGB').save(jpeg, format='JPEG', quality=85)
        except (OSError, ValidationError) as exc:
            raise ValidationError('یکی از تصاویر انتخابی در دسترس نیست یا معتبر نیست.') from exc
        result = call(image['http_method'], url, headers={
            'x-api-key': config()['api_key'], 'Content-Type': 'image/jpeg',
        }, data=jpeg.getvalue())
        path = result.get('path')
        if not isinstance(path, str) or not path:
            raise DivarError()
        uploaded.append(path)
    return uploaded
