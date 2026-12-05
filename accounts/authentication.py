import hashlib
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from accounts.sessions import SessionJWTAuthentication
from rest_framework.authentication import CSRFCheck
from accounts.cookies import ACCESS_COOKIE
from accounts.office_availability import office_operations_paused

IMPERSONATION_COOKIE = 'mlkinoImpersonation'
BLOCKED_PATH_PARTS = (
    '/auth/', '/accounts/', '/impersonation/start/',
    '/impersonation/stop/', '/admin/',
)
PAUSE_EXCEPTIONS = (
    '/accounts/office-availability/', '/accounts/office-identity-card/', '/accounts/profile/', '/accounts/password/',
    '/accounts/change-password/', '/accounts/token/refresh/', '/accounts/logout/',
    '/accounts/preferences/', '/accounts/sessions/', '/accounts/notifications/',
    '/panel/impersonation/exit/',
)


def check_office_operations(request, user):
    path = request.path.removeprefix('/api') if request.path.startswith('/api/') else request.path
    safe = request.method in ('GET', 'HEAD', 'OPTIONS')
    if not path.startswith(('/panel/', '/accounts/')) or path.startswith(PAUSE_EXCEPTIONS):
        return
    if safe and (user.role != user.Role.EXPERT or not path.startswith('/panel/') or path.startswith(
        ('/panel/public/', '/panel/locations/', '/panel/appearance/', '/panel/settings/', '/panel/impersonation/status/'),
    )):
        return
    if not office_operations_paused(user):
        return
    if user.role == user.Role.EXPERT and request.method == 'POST' and path == '/accounts/role-applications/':
        # The application endpoint independently enforces the suspended-office rule.
        return
    raise PermissionDenied('دفتر املاک موقتاً تعطیل است. برای همکاری در دفتر دیگر از بخش ارتقای حساب اقدام کنید.')


def can_manage_expert_session(actor, target):
    if actor.role != actor.Role.AGENCY or actor.account_status != actor.AccountStatus.ACTIVE:
        return False
    if target.role != target.Role.EXPERT or not target.is_active or target.account_status != target.AccountStatus.ACTIVE:
        return False
    from .models import AgencyExpert
    return (AgencyExpert.objects.filter(agency=actor, expert=target, is_active=True).exists()
            and not office_operations_paused(actor))


class CookieJWTAuthentication(SessionJWTAuthentication):
    def authenticate(self, request):
        raw_token = request.COOKIES.get(ACCESS_COOKIE)
        if not raw_token:
            header = self.get_header(request)
            if header is None:
                return None
            raw_token = self.get_raw_token(header)
            if raw_token is None:
                return None
        validated = self.get_validated_token(raw_token)
        actor = self.get_user(validated)
        check_office_operations(request, actor)
        if actor.registration_required and request.path.startswith(('/panel/', '/api/panel/')):
            raise PermissionDenied('ابتدا ثبت‌نام را با کد ملی و استعلام کد پستی تکمیل کنید.')
        if request.method not in ('GET','HEAD','OPTIONS') and request.path.startswith('/panel/') and not request.path.startswith('/panel/tickets') and not (actor.is_superuser or actor.role == actor.Role.SUPER_ADMIN):
            from panel.settings_runtime import system_settings
            if system_settings().get('general',{}).get('maintenanceMode',False):
                from rest_framework.exceptions import APIException
                error=APIException('سامانه در حال به‌روزرسانی است؛ ثبت تغییرات موقتاً غیرفعال است.')
                error.status_code=503
                raise error
        raw_imp = request.COOKIES.get(IMPERSONATION_COOKIE)
        if not raw_imp:
            return actor, validated

        from panel.models import ImpersonationSession
        session = (ImpersonationSession.objects.select_related('actor', 'target')
                   .filter(token_hash=hashlib.sha256(raw_imp.encode()).hexdigest())
                   .first())
        # The primary JWT remains authoritative. An obsolete secondary cookie
        # must never switch identities or invalidate a valid primary session.
        if (not session or session.actor_id != actor.pk or session.revoked_at
                or session.expires_at <= timezone.now() or not session.target.is_active
                or not (actor.is_superuser or actor.role == actor.Role.SUPER_ADMIN or can_manage_expert_session(actor, session.target))):
            return actor, validated
        if session.target.account_status == session.target.AccountStatus.SUSPENDED:
            return actor, validated
        if request.method not in ('GET', 'HEAD', 'OPTIONS'):
            if actor.role == actor.Role.AGENCY:
                raise PermissionDenied('نشست مدیریتی دفتر فقط برای مشاهده پنل کارشناس است.')
            path = request.path.lower()
            if any(fragment in path for fragment in BLOCKED_PATH_PARTS):
                raise PermissionDenied('عملیات امنیتی در حالت ورود مدیریتی مجاز نیست.')
            checker = CSRFCheck(lambda req: None)
            checker.process_request(request)
            reason = checker.process_view(request, None, (), {})
            if reason:
                raise PermissionDenied('CSRF نامعتبر است: ' + str(reason))
        check_office_operations(request, session.target)
        request._request.impersonation_session = session
        # Request-local model instance: preserve the real actor in workflow audits.
        session.target._mlkino_impersonation_session = session
        return session.target, validated

    def authenticate_header(self, request):
        return 'Bearer realm="api"'
