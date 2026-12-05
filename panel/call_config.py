"""Short-lived TURN credentials for authenticated callers."""
import base64
import hashlib
import hmac
import os
import re
import time

from django.conf import settings
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.professional_profile_api import require_original
from .workflow_services import feature

STUN = {'urls': 'stun:stun.l.google.com:19302'}
DEFAULT_TURN_URLS = ['turn:mlkino.com:3478?transport=udp', 'turn:mlkino.com:3478?transport=tcp']
TURN_URI = re.compile(r'turns?:(?:[a-zA-Z0-9.-]+|\[[0-9A-Fa-f:]+\])(?::[0-9]{1,5})?(?:\?transport=(?:udp|tcp))?\Z')


class CallConfigThrottle(UserRateThrottle):
    rate = '30/min'
    scope = 'chat_call_config'


class CallConfigView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [CallConfigThrottle]

    def get(self, request):
        require_original(request)
        feature('chats', request.user)
        secret = os.environ.get('MLKINO_TURN_SECRET') or getattr(settings, 'MLKINO_TURN_SECRET', '')
        configured = os.environ.get('MLKINO_TURN_URLS', '')
        urls = re.split(r'[\s,]+', configured.strip()) if configured else getattr(settings, 'MLKINO_TURN_URLS', DEFAULT_TURN_URLS)
        urls = [url for url in urls if isinstance(url, str) and TURN_URI.fullmatch(url)]
        servers = [STUN]
        if secret and urls:
            username = f'{int(time.time()) + 3600}:{request.user.pk}'
            credential = base64.b64encode(hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()).decode()
            servers = [{'urls': urls, 'username': username, 'credential': credential}, STUN]
        response = Response({'data': {'ice_servers': servers, 'relay_available': bool(secret and urls)}})
        response['Cache-Control'] = 'no-store, private'
        return response
