import hashlib
import uuid
from time import monotonic
from .audit_context import bind_audit_request
from zoneinfo import ZoneInfo
from django.utils import timezone
from django.http import JsonResponse
from .client_ip import get_client_ip

class RequestTimezoneMiddleware:
    def __init__(self,get_response):self.get_response=get_response
    def __call__(self,request):
        from panel.settings_runtime import system_settings
        zone=system_settings().get('general',{}).get('timezone','Asia/Tehran')
        try:timezone.activate(ZoneInfo(zone))
        except (ValueError,KeyError):timezone.activate(ZoneInfo('Asia/Tehran'))
        try:return self.get_response(request)
        finally:timezone.deactivate()


def active_impersonation(request):
    raw=request.COOKIES.get('mlkinoImpersonation')
    if not raw:return None
    try:
        from .sessions import SessionJWTAuthentication
        from .cookies import ACCESS_COOKIE,REFRESH_COOKIE
        from rest_framework_simplejwt.tokens import RefreshToken
        auth=SessionJWTAuthentication()
        try:token=auth.get_validated_token(request.COOKIES.get(ACCESS_COOKIE,'').encode())
        except Exception:token=RefreshToken(request.COOKIES.get(REFRESH_COOKIE,''))
        actor=auth.get_user(token)
        from panel.models import ImpersonationSession
        return ImpersonationSession.objects.filter(token_hash=hashlib.sha256(raw.encode()).hexdigest(),actor=actor,revoked_at__isnull=True,expires_at__gt=timezone.now(),target__is_active=True).first()
    except Exception:return None

class ActivityFailureMiddleware:
    """Audit failed mutations; successful business actions log themselves. Never log navigation."""
    def __init__(self,get_response):self.get_response=get_response
    def __call__(self,request):
        request.activity_id=uuid.uuid4()
        if request.method not in ('GET','HEAD','OPTIONS') and request.path.startswith(('/accounts/','/admin/','/auth/')) and request.path!='/accounts/token/refresh/' and active_impersonation(request):
            return JsonResponse({'message':'عملیات امنیتی در ورود مدیریتی مجاز نیست.'},status=403)
        started = monotonic()
        with bind_audit_request(request) as context:
            response = self.get_response(request)
            if context.activity_ids:
                from .models import ActivityLog
                try:
                    # Rolled-back workflow writes must not suppress the failure log.
                    logged = ActivityLog.objects.filter(pk__in=context.activity_ids, request_id=request.activity_id).update(
                        status_code=response.status_code, duration_ms=max(0, round((monotonic() - started) * 1000)))
                    if logged:
                        request.business_activity_logged = True
                except Exception:
                    import logging
                    logging.getLogger(__name__).exception('Could not finalize workflow activity response')
        if request.method not in ('POST','PATCH','PUT','DELETE') or response.status_code<400 or getattr(request,'business_activity_logged',False):return response
        from .models import ActivityLog
        user=getattr(request,'user',None);actor=user if user and user.is_authenticated else None
        session=getattr(request,'impersonation_session',None)
        action={'POST':'ثبت','PATCH':'ویرایش','PUT':'ویرایش','DELETE':'حذف'}[request.method]
        labels={'users':'کاربر','tasks':'وظیفه','tickets':'تیکت','reminders':'یادآوری','settings':'تنظیمات','profile':'پروفایل','login':'ورود','password':'رمز عبور','chats':'گفتگو'}
        section=next((label for key,label in labels.items() if key in request.path),'اطلاعات')
        try:
            ActivityLog.objects.create(actor=actor,real_actor=session.actor if session else actor,impersonation_session=session,event='request.failed',category='http',method=request.method,path=request.path[:500],status_code=response.status_code,ip_address=get_client_ip(request),user_agent=request.META.get('HTTP_USER_AGENT','')[:500],request_id=request.activity_id,metadata={'description':f'{actor.full_name if actor else "کاربر ناشناس"} — عملیات {action} {section} ناموفق بود؛ کد پاسخ {response.status_code}.','target_type':section})
        except Exception:
            import logging
            logging.getLogger(__name__).exception('Could not record failed mutation')
        return response

class TrustedBrowserOriginMiddleware:
    """Validate exact browser origins and Django CSRF on cookie/browser mutations.

    DRF exempts APIViews from the normal CSRF middleware. Check a non-exempt
    callback here so login/refresh and cookie JWT endpoints receive protection.
    Non-browser clients without cookies or Origin retain bearer/API behavior.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        from django.conf import settings
        from urllib.parse import urlsplit
        from django.middleware.csrf import CsrfViewMiddleware
        if request.method in ('GET', 'HEAD', 'OPTIONS') or not request.path.startswith(('/accounts/', '/panel/', '/api/accounts/', '/api/panel/')):
            return self.get_response(request)
        trusted = set(settings.CSRF_TRUSTED_ORIGINS) | set(settings.CORS_ALLOWED_ORIGINS)
        own = urlsplit(request.build_absolute_uri('/'))
        trusted.add(f'{own.scheme}://{own.netloc}')
        origin = request.META.get('HTTP_ORIGIN')
        if origin is not None and origin not in trusted:
            response = JsonResponse({'message': 'مبدأ درخواست معتبر نیست.', 'error_code': 'untrusted_origin'}, status=403)
        elif origin is not None or any(request.COOKIES.get(key) for key in ('accessToken', 'refreshToken', 'mlkinoImpersonation', settings.SESSION_COOKIE_NAME)):
            class ApiCsrfCheck(CsrfViewMiddleware):
                def _reject(self, request, reason):
                    payload={'message': 'تأیید CSRF انجام نشد. ابتدا توکن CSRF را دریافت کنید.', 'error_code': 'csrf_failed', 'reason': str(reason)}
                    if request.META.get('HTTP_ORIGIN') in ('http://localhost:3000','http://127.0.0.1:3000') and not request.COOKIES.get(settings.CSRF_COOKIE_NAME):
                        payload['message']='کوکی API به مرورگر نرسیده است. نسخه جدید فرانت را از شاخه main بگیرید و با npm start اجرا کنید؛ آدرس درخواست ورود باید /api روی همان localhost باشد.'
                        payload['recovery']='same_origin_proxy'
                    return JsonResponse(payload,status=403)
            csrf = ApiCsrfCheck(self.get_response)
            csrf.process_request(request)
            response = csrf.process_view(request, lambda r: None, (), {})
            if response is None:
                return self.get_response(request)
        else:
            return self.get_response(request)
        response['Cache-Control'] = 'no-store'
        return response

class FeatureAccessMiddleware:
    """Enforce persisted feature flags on API routes, independently of navigation.

    Authentication, recovery, settings/appearance, and geography reads remain
    reachable. Object/role permissions still belong to each view. Only literal
    JSON false disables a feature; missing flags preserve existing behavior.
    """
    LEGACY = {
        'dashboard':'dashboard','announcements':'announcements','users':'users',
        'files':'files','requests':'requests','reminders':'reminders',
        'follow-ups':'follow-ups','contracts':'contracts','tasks':'tasks',
        'chats':'chats','activity-logs':'logs','tickets':'tickets',
        'advertisements':'advertisements','archives':'archives',
    }
    WORKFLOWS = {
        'reports':'reports','saved-filters':'reports','activities':'contracts','contacts':'crm','assignments':'assignments','owner-submissions':'files',
        'favorites':'favorites','visit-slots':'visit-slots','visits':'visits',
        'offers':'offers','archive':'archives','settings':'routing-settings',
        'roles':'workspace-roles','financial-settings':'financial-settings',
        'commission':'finance','finance':'finance','ledger':'finance',
    }

    def __init__(self,get_response):self.get_response=get_response

    @classmethod
    def required_features(cls,request):
        parts=request.path_info.strip('/').split('/')
        if not parts or parts[0]!='panel' or len(parts)<2:
            # GET profile is the panel's identity/bootstrap request; never make
            # disabling the profile editor log a user out of every other module.
            if parts[:2]==['accounts','profile'] and request.method not in ('GET','HEAD','OPTIONS'):
                return ['profile']
            return []
        resource=parts[1]
        if resource in ('settings','appearance','impersonation','locations','public'):
            return []
        keys=[]
        if resource=='workflows':
            keys.append('workflows')
            if len(parts)>2:
                key=cls.WORKFLOWS.get(parts[2])
                if key:keys.append(key)
                if parts[2] in ('financial-settings','finance','commission','ledger'):
                    keys.append('finance')
                if parts[2]=='properties' and len(parts)>4:
                    keys.append('chats' if parts[4]=='chat' else 'files')
                if parts[2]=='contacts':
                    kind=request.GET.get('kind')
                    if kind in ('owner','buyer','landlord','lessor','tenant'):
                        keys.append({'owner':'owners','buyer':'customers','landlord':'landlordTenant','lessor':'landlordTenant','tenant':'landlordTenant'}[kind])
        else:
            key=cls.LEGACY.get(resource)
            if key:keys.append(key)
            if resource=='dashboard' and len(parts)>2 and parts[2]=='tasks':keys.append('tasks')
            if resource=='users' and request.GET.get('role')=='expert':keys.append('users/expert')
            if resource=='requests':
                audience=request.GET.get('requesterType')
                if audience in ('owner','customer'):keys.append('owners-requests' if audience=='owner' else 'customers-requests')
        return list(dict.fromkeys(keys))

    def __call__(self,request):
        if request.method=='OPTIONS':return self.get_response(request)
        keys=self.required_features(request)
        if not keys:return self.get_response(request)
        from panel.settings_runtime import system_settings
        stored=system_settings();features=stored.get('features',{}) if isinstance(stored,dict) else {}
        if not isinstance(features,dict):features={}
        disabled=next((key for key in keys if features.get(key) is False),None)
        if disabled:
            response=JsonResponse({'statusCode':'403','status':403,'message':'این قابلیت توسط مدیر سامانه غیرفعال شده است. اطلاعات قبلی شما حذف نشده‌اند.','error_code':'feature_disabled','feature':disabled},status=403)
            response['Cache-Control']='no-store'
            return response
        return self.get_response(request)
