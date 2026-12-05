"""Attachment metadata and authenticated delivery for chat messages."""
from pathlib import PurePosixPath

from django.http import FileResponse, Http404

IMAGE_TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
               '.webp': 'image/webp', '.avif': 'image/avif'}
VOICE_TYPES = {'.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
               '.m4a': 'audio/mp4', '.webm': 'audio/webm'}
FILE_EXTENSIONS = {*IMAGE_TYPES, *VOICE_TYPES, '.pdf', '.docx', '.xlsx', '.zip'}
INLINE_NAMES = {'image': 'عکس', 'voice': 'پیام صوتی', 'file': 'پیوست'}


def attachment_details(message):
    extension = PurePosixPath(message.attachment.name).suffix.lower()
    if extension in IMAGE_TYPES:
        return 'image', extension, IMAGE_TYPES[extension]
    if message.attachment_kind == 'voice' and extension in VOICE_TYPES:
        return 'voice', extension, VOICE_TYPES[extension]
    return 'file', extension if extension in FILE_EXTENSIONS else '.bin', 'application/octet-stream'


def chat_attachment_response(message, *, download):
    kind, extension, mime = attachment_details(message)
    try:
        file = message.attachment.open('rb')
    except OSError as exc:
        raise Http404 from exc
    response = FileResponse(file, as_attachment=download or kind == 'file',
                            filename=INLINE_NAMES[kind] + extension, content_type=mime)
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    response['Content-Security-Policy'] = "sandbox; default-src 'none'"
    response['Cross-Origin-Resource-Policy'] = 'same-site'
    return response
