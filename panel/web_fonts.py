import base64
import binascii
import re
import struct
from uuid import uuid4

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

MAX_FONT = 2 * 1024 * 1024
DATA_FONT = re.compile(r'data:font/(woff2?);base64,([A-Za-z0-9+/=]+)\Z')


def save_web_font(value):
    match = DATA_FONT.fullmatch(value)
    if not match or len(match[2]) > (MAX_FONT + 2) // 3 * 4:
        raise ValueError('فایل WOFF یا WOFF2 با حجم حداکثر ۲ مگابایت انتخاب کنید.')
    try:
        binary = base64.b64decode(match[2], validate=True)
        signature, flavor, length, tables, reserved, decompressed = struct.unpack_from('>4sIIHHI', binary)
    except (binascii.Error, ValueError, struct.error) as exc:
        raise ValueError('ساختار فایل وب‌فونت معتبر نیست.') from exc
    ext = match[1]
    header_size = 48 if ext == 'woff2' else 44
    valid = (
        signature == (b'wOF2' if ext == 'woff2' else b'wOFF') and
        flavor in (0x00010000, 0x4F54544F) and length == len(binary) <= MAX_FONT and
        length > header_size and 0 < tables <= 256 and reserved == 0 and
        12 + tables * 16 <= decompressed <= MAX_FONT * 8
    )
    if ext == 'woff':
        valid = valid and 44 + 20 * tables <= length
        if valid:
            for index in range(tables):
                _, offset, compressed_size, original_size, _ = struct.unpack_from('>4sIIII', binary, 44 + 20 * index)
                if offset < 44 + 20 * tables or offset + compressed_size > length or not 0 < compressed_size <= original_size:
                    valid = False
                    break
    elif valid:
        compressed_size = struct.unpack_from('>I', binary, 20)[0]
        valid = 0 < compressed_size < length - header_size
    if not valid:
        raise ValueError('ساختار فایل وب‌فونت معتبر نیست.')
    path = default_storage.save(f'panel-settings/fonts/{uuid4().hex}.{ext}', ContentFile(binary))
    return default_storage.url(path), path
