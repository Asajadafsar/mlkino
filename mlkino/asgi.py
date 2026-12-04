import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'mlkino.settings')
from django.core.asgi import get_asgi_application
from django.conf import settings

# Django's ASGI workers must release their connections when each request ends.
# Production settings are inherited from the active release during deployment.
for database in settings.DATABASES.values():
    database['CONN_MAX_AGE'] = 0

http_application = get_asgi_application()
from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import OriginValidator
from panel.ws_auth import CookieJWTASGIMiddleware
from panel.ws_routing import websocket_urlpatterns

application = ProtocolTypeRouter({
    'http': http_application,
    'websocket': OriginValidator(CookieJWTASGIMiddleware(URLRouter(websocket_urlpatterns)), settings.MLKINO_WS_ALLOWED_ORIGINS),
})
