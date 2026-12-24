"""Anonymous catalog intentionally excludes owner/contact/internal and draft data."""
from decimal import Decimal,InvalidOperation
from django.utils import timezone
from accounts.models import ExpertOfficeHandover, OfficeSubscription
from accounts.office_availability import paused_experts, paused_offices
from django.shortcuts import get_object_or_404
from django.db.models import Q,Exists,OuterRef,F,Count
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView
from rest_framework.exceptions import ValidationError
from .models import PropertyRecord,AgencyExpertLink,VisitSlot
from .settings_api import envelope
from .settings_runtime import system_settings
from .property_api import normalize, property_type, record_field, property_contact, property_responsible_user
from .geography_api import IranLocationsView,MapTileView,county_name
from .workflow_services import feature

SAFE_FIELDS=('title','propertyType','landUse','contractType','province','county','city','district','neighborhood','area','totalPrice','mortgagePrice','monthlyRent','roomCount','images','latitude','longitude','description','technical','heating','cooling','direction','facade','amenities','buildYear','totalFloor','floor','external_links','areaFrom','areaTo','totalPriceFrom','totalPriceTo','mortgagePriceFrom','mortgagePriceTo','monthlyRentFrom','monthlyRentTo','floorPreferences')
ACTIVE_BOOKINGS = ('pending', 'confirmed')
def public_rows():
    membership=AgencyExpertLink.objects.filter(agency_id=OuterRef('office_id'),expert_id=OuterRef('assigned_expert_id'))
    from accounts.office_entitlements import public_promotion_policy
    from accounts.plan_catalog import catalog as plan_catalog
    pending_handover = ExpertOfficeHandover.objects.filter(
        office_id=OuterRef('office_id'), former_expert_id=OuterRef('assigned_expert_id'), successor__isnull=True,
    )
    promotions = OfficeSubscription.objects.filter(
        public_promotion_policy(plan_catalog()), promoted_files=OuterRef('pk'), office_id=OuterRef('office_id'),
        office__role='agency', office__is_active=True, office__account_status='active',
    )
    return PropertyRecord.objects.annotate(paid_promotion=Exists(promotions)).filter(
        publication_state='published', archived_at=None,
    ).filter(
        # Cancellation is independent of publication; legacy rows may have no status.
        Q(data__status__isnull=True) | ~Q(data__status='کنسل شد'),
    ).exclude(office_id__in=paused_offices().values('office_id')).exclude(
        assigned_expert_id__in=paused_experts().values('pk'),
    ).annotate(_expert_membership=Exists(membership)).filter(
        Q(assigned_expert__isnull=True) | Q(Exists(pending_handover)) |
        Q(office_id=F('assigned_expert_id'), office__role='agency', office__is_active=True, office__account_status='active') |
        Q(assigned_expert__role='expert', assigned_expert__is_active=True, assigned_expert__account_status='active')
        & (Q(office__isnull=True) | Q(office_id=F('assigned_expert_id')) | Q(_expert_membership=True))
    ).select_related('assigned_expert', 'office__agency_profile', 'created_by')

def public_image_variants(images, source):
    if not isinstance(source, dict):
        return {}
    result = {}
    for original in images:
        candidates = source.get(original)
        if not isinstance(candidates, list):
            continue
        folder = original.rsplit('/', 1)[0] + '/'
        responsive = []
        for candidate in candidates:
            if not isinstance(candidate, dict) or candidate.get('mime') != 'image/webp':
                continue
            url, width, height = (candidate.get(key) for key in ('url', 'width', 'height'))
            if (isinstance(url, str) and url.startswith(folder) and url.endswith('.webp')
                    and '/' not in url[len(folder):] and not any(char in url for char in '?#')
                    and type(width) is int and type(height) is int and 0 < width <= 1600 and 0 < height <= 1600):
                responsive.append({'url': url, 'width': width, 'height': height, 'mime': 'image/webp'})
        if responsive:
            result[original] = responsive[:3]
    return result


def public_serialize(row, request=None):
    result={k:row.data[k] for k in SAFE_FIELDS if k in row.data}
    for key in ('propertyType', 'landUse'):
        if (value := record_field(row.data, key)) is not None:
            result[key] = value
    if row.kind=='file':
        for key in ('areaFrom','areaTo','totalPriceFrom','totalPriceTo','mortgagePriceFrom','mortgagePriceTo','monthlyRentFrom','monthlyRentTo'):result.pop(key,None)
    # Internal notes, precise postal/address and owner details are never projected.
    if not isinstance(result.get('images',[]),list):result['images']=[]
    result['images']=[x for x in result.get('images',[]) if isinstance(x,str) and x.startswith(('https://','http://'))][:15]
    result['image_variants'] = public_image_variants(result['images'], row.data.get('image_variants'))
    result.update(id=row.pk,kind=row.kind,featured=row.featured or getattr(row, "paid_promotion", False),created_at=row.created_at.isoformat(),title=row.data.get('title') or f'{row.data.get("propertyType", "ملک")} {row.data.get("city", "")}')
    expert = property_contact(row) if row.kind == 'file' else (
        property_responsible_user(row) if row.assigned_expert_id or row.office_id else None
    )
    if expert and expert.role not in ('agency', 'expert'):
        expert = None
    if row.kind == 'file':
        result['allowOnlineChat'] = row.data.get('allowOnlineChat') is not False
        result['workPhone'] = None
    avatar = expert.avatar.url if expert and expert.avatar else None
    result['expert'] = {
        'id': expert.pk, 'name': (getattr(getattr(expert, 'agency_profile', None), 'agency_name', '') or expert.full_name),
        'avatar': request.build_absolute_uri(avatar) if request and avatar else avatar,
        'role': expert.role, 'work_phone': None, 'profile_available': expert.role == 'expert',
    } if expert else None
    office=row.office or (expert if expert and expert.role == 'agency' else None)
    result['office']={'id':office.pk,'name':getattr(getattr(office,'agency_profile',None),'agency_name',office.full_name)} if office else None
    legacy=row.data.get('virtualTourLink')
    links=dict(legacy) if isinstance(legacy,dict) else {}
    if isinstance(legacy,str) and legacy.startswith(('https://','http://')):
        links['virtual_tour']=legacy
    for source,target in (('virtualTourUrl','virtual_tour'),('otherLink','other')):
        value=row.data.get(source)
        if isinstance(value,str) and value.strip():links[target]=value
    external=row.data.get('external_links')
    if isinstance(external,dict):links.update(external)
    result['external_links']={key:value for key,value in links.items()
        if key in ('telegram','instagram','eitaa','virtual_tour','other') and isinstance(value,str) and value.strip()}
    return result

def numeric(value,key):
    try:n=Decimal(normalize(value).replace(',',''))
    except (InvalidOperation,ValueError):raise ValidationError({key:'عدد معتبر وارد کنید.'})
    if not n.is_finite() or n<0 or n>Decimal('1e16'):raise ValidationError({key:'عدد خارج از محدوده است.'})
    return n

def filter_catalog(rows,params):
    search=normalize(params.get('search',''))
    if search:rows=[r for r in rows if search in normalize(' '.join(str(r.data.get(k,'')) for k in ('title','description','province','county','city','district','neighborhood','propertyType')))]
    for key in ('propertyType','landUse','contractType','province','county','city','district','neighborhood','documentType','roomCount','buildYear','totalFloor','floor','occupancyStatus'):
        transform = property_type if key == 'propertyType' else normalize
        wanted={transform(x) for x in params.get(key,'').split('|') if x}
        if wanted:
            def matches(row):
                value = record_field(row.data, key)
                if key == 'county' and not value:
                    value = county_name(str(row.data.get('province') or ''), str(row.data.get('city') or ''))
                return bool(wanted & {normalize(x) for x in (value if isinstance(value, list) else [value])})
            rows = [row for row in rows if matches(row)]
    for key in ('office','expert'):
        if params.get(key):
            try:pk=int(params[key])
            except ValueError:raise ValidationError({key:'شناسه معتبر نیست.'})
            rows=[r for r in rows if (r.office_id if key=='office' else r.assigned_expert_id or r.created_by_id)==pk]
    if params.get('amenities'):
        wanted={normalize(value) for value in params['amenities'].split('|') if value}
        rows=[r for r in rows if isinstance(r.data.get('amenities'), list) and wanted<={normalize(value) for value in r.data['amenities']}]
    if params.get('roomsFrom'):
        minimum = numeric(params['roomsFrom'], 'roomsFrom')
        rows = [row for row in rows if row.data.get('roomCount') is not None and numeric(row.data['roomCount'], 'roomCount') >= minimum]
    for prefix in ('price','area','buildYear'):
        lo=numeric(params[prefix+'From'],prefix+'From') if params.get(prefix+'From') not in (None,'') else None
        hi=numeric(params[prefix+'To'],prefix+'To') if params.get(prefix+'To') not in (None,'') else None
        if lo is not None and hi is not None and lo>hi:raise ValidationError('حداقل نباید بیشتر از حداکثر باشد.')
        def match(row):
            key=('mortgagePrice' if row.data.get('contractType')=='رهن و اجاره' else 'totalPrice') if prefix=='price' else prefix
            a=row.data.get(key,row.data.get(key+'From'));b=row.data.get(key,row.data.get(key+'To'))
            try:return (lo is None or b is not None and Decimal(str(b))>=lo) and (hi is None or a is not None and Decimal(str(a))<=hi)
            except InvalidOperation:return False
        if lo is not None or hi is not None:rows=[r for r in rows if match(r)]
    from django.utils.dateparse import parse_date
    for suffix in ('From','To'):
        raw=params.get('created'+suffix)
        if raw:
            d=parse_date(raw)
            if not d:raise ValidationError('تاریخ معتبر نیست.')
            rows=[r for r in rows if (r.created_at.date()>=d if suffix=='From' else r.created_at.date()<=d)]
    if params.get('bbox'):
        try:w,s,e,n=[float(x) for x in params['bbox'].split(',')];assert -180<=w<=e<=180 and -90<=s<=n<=90
        except (ValueError,AssertionError):raise ValidationError('محدوده نقشه معتبر نیست.')
        def inside(r):
            try:return w<=float(r.data['longitude'])<=e and s<=float(r.data['latitude'])<=n
            except (KeyError,ValueError,TypeError):return False
        rows=[r for r in rows if inside(r)]
    return rows

PUBLIC_ORDERINGS = ('newest', 'cheapest', 'expensive')


def ordering_amount(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        amount = Decimal(normalize(value).replace(',', '').replace('٬', '').replace('٫', '.'))
    except (InvalidOperation, ValueError):
        return None
    return amount if amount.is_finite() and 0 <= amount <= Decimal('1e16') else None


def public_price_key(row):
    def component(key):
        value = row.data.get(key)
        if value in (None, '') and row.kind == 'request':
            value = row.data.get(key + 'From')
            if value in (None, ''):
                value = row.data.get(key + 'To')
        return ordering_amount(value)

    if normalize(row.data.get('contractType')) in ('رهن و اجاره', 'اجاره'):
        deposit, rent = component('mortgagePrice'), component('monthlyRent')
        candidates = [deposit, rent]
        if row.kind == 'request':
            candidates += [ordering_amount(row.data.get(key)) for key in ('mortgagePriceTo', 'monthlyRentTo')]
        if not any(value is not None and value > 0 for value in candidates):
            return None
        return (deposit or Decimal(0), rent or Decimal(0))
    price = component('totalPrice')
    upper = ordering_amount(row.data.get('totalPriceTo')) if row.kind == 'request' else None
    return (price,) if price is not None and (price > 0 or upper is not None and upper > 0) else None


def order_catalog(rows, ordering):
    if ordering == 'newest':
        return rows
    priced, unpriced = [], []
    for row in rows:
        price = public_price_key(row)
        if price is None:
            unpriced.append(row)
        else:
            priced.append((price, row))
    # The queryset is already newest-first; stable sorting preserves that tie-breaker.
    priced.sort(key=lambda item: item[0], reverse=ordering == 'expensive')
    return [row for _, row in priced] + unpriced


class PublicMapView(APIView):
    permission_classes=[AllowAny];authentication_classes=[]
    def get(self,request):
        from accounts.models import AgencyProfile
        from .dashboard_estate_api import coordinates
        features = system_settings().get('features', {})
        kinds = [kind for kind in ('file', 'request') if features.get(kind + 's') is not False]
        rows = []
        for row in public_rows().filter(kind__in=kinds).order_by('-created_at')[:1500]:
            point = coordinates(row.data, exact_allowed=row.kind == 'file')
            if point:
                rows.append({'id': row.pk, 'kind': row.kind, **point,
                             'title': row.data.get('title') or row.data.get('propertyType') or 'ملک'})
        profiles = AgencyProfile.objects.select_related('manager').filter(
            manager__role='agency', manager__is_active=True, manager__account_status='active',
            latitude__isnull=False, longitude__isnull=False,
        ).exclude(manager_id__in=paused_offices().values('office_id'))
        offices=[{'id':p.manager_id,'kind':'agency','title':p.agency_name,'latitude':float(p.latitude),'longitude':float(p.longitude),'city':p.manager.city,'province':p.manager.province,'images':[]} for p in profiles[:1500]]
        for office in offices:office['map_kind']='agency'
        return envelope({'results':rows+offices,'total_results':len(rows)+len(offices)})

class PublicCatalogView(APIView):
    permission_classes=[AllowAny];authentication_classes=[]
    def get(self,request,pk=None):
        kind=request.query_params.get('kind','file')
        if kind not in ('file','request'):raise ValidationError('نوع فهرست معتبر نیست.')
        if not pk:feature('files' if kind=='file' else 'requests')
        if pk:
            row=get_object_or_404(public_rows(),pk=pk);feature('files' if row.kind=='file' else 'requests');return envelope(public_serialize(row, request))
        ordering = request.query_params.get('ordering') or 'newest'
        if ordering not in PUBLIC_ORDERINGS:
            raise ValidationError({'ordering': 'روش مرتب‌سازی معتبر نیست.'})
        qs=public_rows().filter(kind=kind)
        if request.query_params.get('featured') in ('true','1'):qs=qs.filter(Q(featured=True) | Q(paid_promotion=True))
        elif request.query_params.get('featured') in ('false','0'):qs=qs.filter(featured=False,paid_promotion=False)
        try:page=max(1,int(request.query_params.get('page',1)));size=min(60,max(1,int(request.query_params.get('page_size',24))))
        except ValueError:raise ValidationError('صفحه معتبر نیست.')
        filters={k:v for k,v in request.query_params.items() if k not in ('kind','featured','page','page_size','ordering') and v}
        # The home page must not deserialize the entire catalog to render 24 cards.
        if not filters and ordering == 'newest':
            count=qs.count();rows=qs[(page-1)*size:page*size]
            return envelope({'results':[public_serialize(r, request) for r in rows],'total_results':count,'page':page,'page_size':size,'has_more':page*size<count})
        rows=order_catalog(filter_catalog(list(qs),request.query_params), ordering)
        return envelope({'results':[public_serialize(r, request) for r in rows[(page-1)*size:page*size]],'total_results':len(rows),'page':page,'page_size':size,'has_more':page*size<len(rows)})

def bookable_office_slots(slots):
    former = ExpertOfficeHandover.objects.filter(
        office_id=OuterRef('property__office_id'), former_expert_id=OuterRef('expert_id'),
    )
    return slots.exclude(Exists(former)).exclude(
        ~Q(expert_id=F('property__assigned_expert_id')) & Q(property__assigned_expert_id=F('property__office_id')),
    )


class PublicVisitSlotsView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, pk):
        feature('files')
        feature('visits')
        row = get_object_or_404(public_rows(), pk=pk, kind='file')
        slots = VisitSlot.objects.filter(property=row, active=True, is_public=True, starts_at__gt=timezone.now())
        slots = bookable_office_slots(slots).annotate(reserved=Count('bookings', filter=Q(bookings__status__in=ACTIVE_BOOKINGS))).filter(reserved__lt=F('capacity'))
        response = envelope({'results': [
            {'id': pk, 'starts_at': start.isoformat(), 'ends_at': end.isoformat()}
            for pk, start, end in slots.order_by('starts_at', 'pk').values_list('pk', 'starts_at', 'ends_at')
        ]})
        response['Cache-Control'] = 'no-store'
        return response

def public_appearance(cfg):
    from .settings_api import appearance_settings
    current = appearance_settings(cfg)
    branding = current['branding']
    labels = current['presentation']['labels']
    return {
        'hero_image': branding['heroImage'],
        'branding': {key: branding[key] for key in ('logo', 'mobileLogo', 'landingLogo', 'landingMobileLogo', 'favicon', 'heroImage')},
        'theme': current['landingTheme'],
        'typography': current['typography'],
        'labels': {key: value for key, value in labels.items() if key.startswith('landing.')},
        'brand_name': current['general']['shortName'],
        'features': {key: current['features'].get(key, True) for key in ('favorites','visits','chats','files','requests')},
    }


class PublicAppearanceView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from .settings_models import PanelSettings
        current = PanelSettings.objects.filter(pk=1).values_list('data', flat=True).first() or {}
        response = envelope(public_appearance(current))
        response['Cache-Control'] = 'no-store'
        return response


class PublicConfigView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from accounts.models import User
        cfg = system_settings()
        contact = cfg.get('contact', {})
        return envelope({
            **public_appearance(cfg),
            'support': {key: contact.get(key, '') for key in ('phone','email','instagram','telegram','eitaa','whatsapp')},
            'stats': {'files': public_rows().filter(kind='file').count(),
                      'requests': public_rows().filter(kind='request').count(),
                      'offices': User.objects.filter(role='agency', is_active=True).count(),
                      'experts': User.objects.filter(role='expert', is_active=True).count()},
        })


class PublicLocationsView(IranLocationsView):
    permission_classes=[AllowAny];authentication_classes=[]
class PublicMapTileView(MapTileView):
    permission_classes=[AllowAny];authentication_classes=[]
