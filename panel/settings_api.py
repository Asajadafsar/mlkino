import base64
import binascii
import copy
import io
import json
import re
import uuid
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.db import transaction
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response
from accounts.services.sms_state import ROUTING_KEY

from .settings_models import PanelSettings
from .technical_field_settings import configuration_error
from .record_form_settings import record_configuration_error
from .web_fonts import save_web_font

DEFAULTS = json.loads((Path(__file__).parent / "settings_defaults.json").read_text(encoding="utf-8"))
MAX_IMAGE = 5 * 1024 * 1024
IMAGE_KEYS = {('branding', key) for key in DEFAULTS['branding']} | {('seo', 'ogImage')}
PRESENTATION_KEY = re.compile(r'[a-z][a-zA-Z0-9._/-]{0,89}\Z')

LENGTHS = {
    "general": {"panelName": 100, "shortName": 50, "description": 2000, "language": 35, "timezone": 64, "dateFormat": 32},
    "seo": {"title": 200, "description": 2000, "keywords": 1000},
    "contact": {"phone": 32, "email": 254, "address": 2000},
}
ROBOTS = {"index, follow", "noindex, follow", "index, nofollow", "noindex, nofollow"}
LEGACY_BRAND = re.compile(r'تن[\s\u200c\u200dـ-]*شهروندان', re.I)

def brand_text(value):
    return LEGACY_BRAND.sub('ملکینو', value) if isinstance(value, str) else value


def landing_colors(data):
    if isinstance(data.get('landingTheme'), dict):
        return {**DEFAULTS['landingTheme'], **data['landingTheme']}
    previous = data.get('theme', {})
    if not isinstance(previous, dict):
        return DEFAULTS['landingTheme'].copy()
    colors = DEFAULTS['landingTheme'].copy()
    previous_defaults = {'primary', 'secondary', 'background', 'text', 'success', 'warning', 'error'}
    for key in colors.keys() & previous.keys():
        value = previous[key]
        if isinstance(value, str) and not (key in previous_defaults and value.lower() == DEFAULTS['theme'][key].lower()):
            colors[key] = value
    return colors


def appearance_settings(data):
    result = copy.deepcopy(DEFAULTS)
    if isinstance(data, dict):
        for group, values in data.items():
            if group in result and isinstance(values, dict):
                result[group].update({key: value for key, value in values.items() if key in result[group]})
        result['landingTheme'] = landing_colors(data)
    legacy_identity = any(
        isinstance(result['general'][key], str) and LEGACY_BRAND.search(result['general'][key])
        for key in ('panelName', 'shortName')
    )
    if legacy_identity:
        for key in ('logo', 'mobileLogo', 'landingLogo', 'landingMobileLogo', 'favicon'):
            result['branding'][key] = ''
    for group, keys in {'general': ('panelName', 'shortName'), 'seo': ('title',)}.items():
        for key in keys:
            result[group][key] = brand_text(result[group][key])
    labels = result['presentation'].get('labels')
    if isinstance(labels, dict):
        result['presentation']['labels'] = {key: brand_text(value) for key, value in labels.items() if isinstance(value, str) and value.strip()}
    return result


MODES = {"light", "dark", "system"}
DATA_RE = re.compile(r"^data:image/(png|jpeg|webp|gif|avif|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/\r\n=]+)$", re.I)
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

def inherit_fields(result, stored):
    fields=stored.get('fields',{}) if isinstance(stored,dict) else {}
    for key in result['fields']:
        parts=key.split('.')
        if len(parts)==3 and key not in fields:
            result['fields'][key]=fields.get(parts[0]+'.'+parts[2],True)

def envelope(data=None, message="تنظیمات با موفقیت دریافت شد", code=200, errors=None):
    payload = {"statusCode": str(code), "status": code, "message": message}
    if errors is not None:
        payload["errors"] = errors
    else:
        payload["data"] = data
    return Response(payload, status=code)

def is_superadmin(user):
    return bool(user.is_authenticated and user.is_active and
                (user.is_superuser or getattr(user, "role", None) == "superadmin" or
                 getattr(user, "role", None) == getattr(getattr(type(user), "Role", None), "SUPER_ADMIN", object())))

def http_url(value):
    try:
        parsed = urlsplit(value)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc) and not any(c.isspace() for c in value) and len(value) <= 2048 and not parsed.username and not parsed.password
    except ValueError:
        return False

def validate_value(group, key, value):
    if (group, key) == ('recordForms', 'config'):
        return record_configuration_error(value)
    if (group, key) == ('technicalFields', 'config'):
        return configuration_error(value)
    if (group,key)==("general","language") and value not in ("fa","fa-IR"):return "زبان پنل باید فارسی باشد."
    if (group, key) == ('general', 'allowSharedNationalCode'):
        return None if type(value) is bool else 'حالت ثبت کد ملی باید روشن یا خاموش باشد.'
    if (group, key) == ('typography', 'family'):
        return None if value in ('default', 'samim', 'vazirmatn', 'system', 'custom') else 'فونت انتخاب‌شده معتبر نیست.'
    if (group, key) == ('typography', 'customFont'):
        if not isinstance(value, str):
            return 'وب‌فونت معتبر نیست.'
        return None if not value or value.startswith(('data:font/woff', '/media/', 'https://', 'http://')) else 'فایل وب‌فونت معتبر نیست.'
    if group == 'typography':
        return None if type(value) is int and 80 <= value <= 140 else 'اندازه متن باید بین ۸۰ تا ۱۴۰ درصد باشد.'
    if group == 'presentation':
        if not isinstance(value, dict) or len(value) > 400:
            return 'تنظیمات متن یا تصاویر بخش‌ها معتبر نیست.'
        for name, entry in value.items():
            if not isinstance(name, str) or not PRESENTATION_KEY.fullmatch(name) or not isinstance(entry, str):
                return 'شناسه یا مقدار تنظیم ظاهر معتبر نیست.'
            if key == 'labels' and len(entry) > 300:
                return 'متن هر بخش حداکثر ۳۰۰ نویسه است.'
            if key == 'sectionImages' and entry and not (http_url(entry) or DATA_RE.fullmatch(entry)):
                return 'آدرس یا فایل تصویر این بخش معتبر نیست.'
        return None
    if isinstance(value, bool):
        return None if (group, key) == ("general", "maintenanceMode") or group in ("features", "fields") else "مقدار این فیلد معتبر نیست."
    if (group, key) == ("general", "maintenanceMode") or group in ("features", "fields"):
        return "لطفاً وضعیت روشن یا خاموش را انتخاب کنید."
    if not isinstance(value, str):
        return "مقدار این فیلد باید متن باشد."
    if (group, key) in IMAGE_KEYS:
        if value == "":
            return None
        if value.startswith("data:"):
            return None if DATA_RE.fullmatch(value) else "فرمت تصویر معتبر نیست."
        return None if http_url(value) else "لینک تصویر معتبر نیست."
    if group in ("theme", "landingTheme"):
        if key == "mode":
            return None if value in MODES else "حالت نمایش انتخاب‌شده معتبر نیست."
        return None if (not value and DEFAULTS[group][key] == '') or HEX_RE.fullmatch(value) else "کد رنگ باید مانند #1E61CD باشد."
    max_length = LENGTHS.get(group, {}).get(key, 2048)
    if len(value) > max_length:
        return f"این فیلد نباید بیشتر از {max_length} کاراکتر باشد."
    if (group, key) == ("general", "panelName") and not value.strip():
        return "نام پنل نمی‌تواند خالی باشد."
    if group == "general" and key in ("language", "timezone", "dateFormat") and not value.strip():
        return "این فیلد نمی‌تواند خالی باشد."
    if (group, key) == ("general", "timezone"):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError, KeyError):
            return "منطقه زمانی معتبر نیست."
    if (group, key) == ("seo", "robots") and value not in ROBOTS:
        return "تنظیم ربات‌های جست‌وجو معتبر نیست."
    if (group, key) == ("contact", "email") and value:
        try:
            validate_email(value)
        except ValidationError:
            return "آدرس ایمیل معتبر نیست."
    if group == "contact" and key in ("instagram", "telegram", "linkedin", "whatsapp") and value and not http_url(value):
        return "لینک واردشده معتبر نیست."
    return None

def convert_image(value, group, key, public_base=""):
    if not value.startswith("data:"):
        return value, None
    match = DATA_RE.fullmatch(value)
    if not match:
        raise ValueError("فرمت تصویر معتبر نیست.")
    mime = match.group(1).lower()
    raw64 = match.group(2).replace("\n", "").replace("\r", "")
    if len(raw64) > (MAX_IMAGE * 4 // 3 + 100):
        raise ValueError("حجم تصویر بیشتر از ۵ مگابایت است.")
    try:
        binary = base64.b64decode(raw64, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("فایل تصویر قابل خواندن نیست.")
    if not binary or len(binary) > MAX_IMAGE:
        raise ValueError("حجم تصویر باید کمتر از ۵ مگابایت باشد.")
    ext = "ico" if mime in ("x-icon", "vnd.microsoft.icon") else ("jpg" if mime == "jpeg" else mime)
    try:
        from PIL import Image
        with Image.open(io.BytesIO(binary)) as img:
            if img.format.lower() not in ({"jpeg"} if ext == "jpg" else {ext}):
                raise ValueError("نوع فایل تصویر با محتوای آن مطابقت ندارد.")
            if img.width > 4096 or img.height > 4096:
                raise ValueError("ابعاد تصویر بیش از حد مجاز است.")
            img.verify()
    except ImportError:
        raise ValueError("برای بارگذاری تصویر کتابخانه Pillow روی سرور لازم است.")
    except ValueError:
        raise
    except Exception:
        raise ValueError("تصویر انتخاب‌شده معتبر نیست.")
    # Favicon ICO stays in its native container; appropriate raster assets are
    # re-encoded from pixel data, removing EXIF/GPS and shrinking large uploads.
    if ext != "ico":
        from accounts.media_processing import decode_raster, encode_image
        from django.core.files.uploadedfile import SimpleUploadedFile
        from rest_framework.exceptions import ValidationError as MediaValidationError
        try:
            decoded = decode_raster(SimpleUploadedFile("branding." + ext, binary, content_type="image/" + ("jpeg" if ext == "jpg" else ext)))
            optimized = encode_image(decoded, max_width=1920 if (group,key)==("seo","ogImage") else 1024)
            binary = optimized.content
            ext = optimized.extension
        except MediaValidationError as exc:
            detail = exc.detail[0] if isinstance(exc.detail,list) else exc.detail
            raise ValueError(str(detail)) from exc
    name = f"panel-settings/{group}/{key}/{uuid.uuid4().hex}.{ext}"
    saved = default_storage.save(name, ContentFile(binary))
    try:
        url = default_storage.url(saved)
        if url.startswith("/"):
            request_base = getattr(settings, "PANEL_SETTINGS_PUBLIC_BASE_URL", "") or public_base
            if not request_base:
                raise ValueError("آدرس عمومی فایل‌ها روی سرور تنظیم نشده است.")
            url = request_base.rstrip("/") + url
        if not http_url(url):
            raise ValueError("آدرس عمومی تصویر معتبر نیست.")
        return url, saved
    except Exception:
        default_storage.delete(saved)
        raise

class PanelSettingsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_superadmin(request.user):return envelope(message='این بخش فقط برای سوپرادمین است.',code=403)
        obj = PanelSettings.objects.filter(pk=1).first()
        result = appearance_settings(obj.data if obj else {})
        inherit_fields(result, obj.data if obj else {})
        return envelope(result)

    @transaction.atomic
    def patch(self, request):
        if not is_superadmin(request.user):
            return envelope(message="شما اجازه تغییر تنظیمات پنل را ندارید.", code=403, errors={})
        incoming = request.data
        if not isinstance(incoming, dict) or not incoming:
            return envelope(message="لطفاً تنظیماتی برای ذخیره انتخاب کنید.", code=400, errors={})
        errors = {}
        for group, changes in incoming.items():
            if group not in DEFAULTS:
                errors[group] = ["این بخش تنظیمات شناخته‌شده نیست."]
                continue
            if not isinstance(changes, dict) or not changes:
                errors[group] = ["لطفاً حداقل یک فیلد را وارد کنید."]
                continue
            for key, value in changes.items():
                field = f"{group}.{key}"
                if key not in DEFAULTS[group]:
                    errors[field] = ["این گزینه در تنظیمات وجود ندارد."]
                    continue
                error = validate_value(group, key, value)
                if error:
                    errors[field] = [error]
        if errors:
            return envelope(message="برخی اطلاعات تنظیمات نیاز به اصلاح دارند.", code=400, errors=errors)

        obj, _ = PanelSettings.objects.select_for_update().get_or_create(pk=1, defaults={"data": copy.deepcopy(DEFAULTS)})
        updated = appearance_settings(obj.data)
        if isinstance(obj.data,dict):
            for retained in ('geography','workflow','demo_gateway','plan_catalog','office_transition_rules','featured_policy','office_accounting_policy',ROUTING_KEY):
                if retained in obj.data:updated[retained]=obj.data[retained]
        inherit_fields(updated, obj.data if obj else {})
        typography = incoming.get('typography', {})
        saved_font = updated['typography']['customFont']
        font = typography.get('customFont', saved_font)
        if font and font != saved_font and not font.startswith('data:font/woff'):
            return envelope(message='وب‌فونت باید از طریق بارگذاری فایل انتخاب شود.', code=400, errors={})
        if typography.get('family', updated['typography']['family']) == 'custom' and not font:
            return envelope(message='ابتدا یک وب‌فونت بارگذاری کنید.', code=400, errors={})
        created_files = []
        try:
            for group, changes in incoming.items():
                for key, value in changes.items():
                    if (group, key) == ('typography', 'customFont') and value.startswith('data:font/woff'):
                        value, saved = save_web_font(value)
                        created_files.append(saved)
                    if (group, key) in IMAGE_KEYS and value.startswith("data:"):
                        value, saved = convert_image(value, group, key, request.build_absolute_uri("/").rstrip("/"))
                        if saved:
                            created_files.append(saved)
                    if (group, key) == ('presentation', 'sectionImages'):
                        images = {}
                        for name, source in value.items():
                            image, saved = convert_image(source, group, key, request.build_absolute_uri('/').rstrip('/'))
                            images[name] = image
                            if saved:
                                created_files.append(saved)
                        value = images
                    updated[group][key] = value
            obj.data = updated
            obj.updated_by = request.user
            obj.save()
        except ValueError as exc:
            for name in created_files:
                default_storage.delete(name)
            transaction.set_rollback(True)
            return envelope(message=str(exc), code=400, errors={"upload": [str(exc)]})
        except Exception:
            for name in created_files:
                default_storage.delete(name)
            raise
        from django.core.cache import cache
        cache.delete('mlkino:system-settings')
        transaction.on_commit(lambda: cache.delete('mlkino:system-settings'))
        return envelope(appearance_settings(updated), "تنظیمات با موفقیت ذخیره شد.")


class PanelAppearanceView(APIView):
    permission_classes=[IsAuthenticated]
    def get(self,request):
        obj=PanelSettings.objects.filter(pk=1).first()
        result = appearance_settings(obj.data if obj else {})
        inherit_fields(result, obj.data if obj else {})
        from accounts.office_entitlements import user_plan_features
        for key, allowed in user_plan_features(request.user).items():
            result['features'][key] = result['features'].get(key, True) and allowed

        return envelope(data={key:result[key] for key in ('general','branding','theme','seo','features','fields','technicalFields','recordForms','typography','presentation')})
