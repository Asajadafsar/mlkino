"""Persisted, scoped property files and search requests."""
import json
import math
import re
import uuid
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.core.files.storage import default_storage
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from rest_framework.exceptions import PermissionDenied, ValidationError
from .models import PropertyRecord, AgencyExpertLink, PropertyPin
from .property_technical import clean_technical
from .technical_field_settings import BUILTINS, PROPERTY_TYPES, apply_custom_technical_values
from .record_form_settings import record_rules
from .settings_api import envelope, is_superadmin, http_url

FLOORS = {'طبقه اول', 'طبقه آخر', 'پیلوت', 'فرقی نمی‌کند', 'سایر طبقات'}
NUMBERS = {'area','totalPrice','pricePerMeter','rent','mortgagePrice','monthlyRent','latitude','longitude','buildYear','roomCount','totalFloor','floor','areaFrom','areaTo','totalPriceFrom','totalPriceTo','mortgagePriceFrom','mortgagePriceTo','monthlyRentFrom','monthlyRentTo','monthlyCharge','monthlyChargeFrom','monthlyChargeTo'}
FIELDS = NUMBERS | {'contractType','propertyType','priority','landUse','documentType','province','county','city','district','neighborhood','address','budgetType','status','publicationStatus','requestStatus','assignedTo','vacateDate','occupancyDate','occupancyStatus','mortgageTerms','bathroom','heating','cooling','flooring','facade','direction','amenities','ownerName','ownerPhone','ownerPhone2','ownerJob','customerName','customerPhone','customerPhone2','customerJob','description','internalNote','images','virtualTourLink','floorPreferences','requesterType','title','documentTypeOther','technical','virtualTourUrl','otherLink','external_links'}
PARTY_IDS = {'ownerNationalId', 'ownerNationalCode', 'customerNationalId', 'customerNationalCode'}
FIELDS -= PARTY_IDS
LAND_USES = {'مسکونی', 'تجاری', 'اداری', 'کشاورزی', 'باغی', 'اوقاف', 'مسکن ملی'}
LEGACY_TYPES = {'ویلا': 'ساختمان ویلایی', 'ویلایی': 'ساختمان ویلایی', 'سوله': 'صنعتی', 'کشاورزی': 'زمین'}
DIRECTIONS = {'شمال': 'شمالی', 'جنوب': 'جنوبی'}

def normalize(value):
    return str('' if value is None else value).translate(str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يك−','01234567890123456789یک-')).replace('\u200c',' ').strip().lower()

def record_code_id(value):
    match = re.fullmatch(r'(?:mlk\s*-\s*)?([0-9]+)', normalize(value))
    if not match:
        return None
    # Keep a canonical string so even an excessively long input needs no int conversion.
    return match.group(1).lstrip('0') or '0'

def property_type(value):
    normalized = normalize(value)
    return LEGACY_TYPES.get(normalized, normalized)

def record_field(data, key):
    if key == 'propertyType':
        return property_type(data.get(key))
    if key == 'landUse' and normalize(data.get('propertyType')) == 'کشاورزی':
        return data.get(key) or 'کشاورزی'
    if key == 'direction':
        value = data.get(key)
        return DIRECTIONS.get(normalize(value), value)
    return data.get(key)

def require_estate_write(user):
    if is_superadmin(user):
        raise PermissionDenied('دسترسی سوپرادمین در این بخش فقط برای مشاهده است.')

def scope(user):
    from .property_promotions import with_promotions
    qs = with_promotions(PropertyRecord.objects.all())
    if is_superadmin(user): return qs
    if user.role not in ('agency','expert'):
        from .models import WorkflowEvent
        submitted=WorkflowEvent.objects.filter(actor=user,event='property.owner.submitted').values('property_id')
        return qs.filter(created_by=user).filter((Q(kind='request')&(Q(data__selfServiceRequest=True)|Q(data__selfServiceRequest__isnull=True, office__isnull=True)))|Q(data__ownerSubmission=True)|Q(pk__in=submitted))
    if user.role=='agency':
        experts=AgencyExpertLink.objects.filter(agency=user).values('expert_id')
        return qs.filter(Q(office=user)|Q(office__isnull=True,created_by=user)|Q(office__isnull=True,created_by_id__in=experts))
    offices=AgencyExpertLink.objects.filter(expert=user).values_list('agency_id',flat=True)
    return qs.filter(Q(created_by=user, assigned_expert=None)|Q(assigned_expert=user)).filter(Q(office__isnull=True)|Q(office=user)|Q(office_id__in=offices))

def is_self_service(row):
    if row.kind == 'file':
        return row.data.get('ownerSubmission') is True
    return row.data.get('selfServiceRequest', row.created_by.role == 'user') is True


def request_is_closed(row):
    return row.kind == 'request' and normalize(row.data.get('requestStatus') or row.data.get('status')) in (
        'بسته شده', 'وصل به نتیجه', 'closed',
    )


def property_responsible_user(row):
    if row.office_id and not row.assigned_expert_id and is_self_service(row):
        return row.office
    contact = row.assigned_expert or row.created_by
    if row.office_id and contact.role == 'agency' and contact.pk != row.office_id:
        return row.office
    return contact


def property_contact(row):
    if row.kind != 'file':
        return None
    if row.assigned_expert_id or row.created_by.role in ('expert', 'agency'):
        return property_responsible_user(row)
    return row.office if row.office and row.office.role == 'agency' else None


def require_file_fields(data, rules=None):
    required_keys = (rules or record_rules('file', property_type(data.get('propertyType'))))['required']
    required = {
        'area': 'متراژ',
        'address': 'آدرس',
        'ownerName': 'نام مالک',
        'ownerPhone': 'شماره موبایل مالک',
    }
    missing = {key: f'{label} الزامی است.' for key, label in required.items()
               if key in required_keys and (not data.get(key) or not str(data[key]).strip())}
    if data.get('contractType') == 'رهن و اجاره':
        if required_keys & {'mortgagePrice', 'monthlyRent'} and not (data.get('mortgagePrice') or data.get('monthlyRent')):
            missing['mortgagePrice'] = 'مبلغ رهن یا اجاره الزامی است.'
    elif 'totalPrice' in required_keys and not data.get('totalPrice'):
        missing['totalPrice'] = 'قیمت ملک الزامی است.'
    if missing:
        raise ValidationError(missing)


def property_payload(request):
    if 'payload' in request.data:
        try: incoming=json.loads(request.data['payload'])
        except (TypeError,ValueError): raise ValidationError('اطلاعات فرم معتبر نیست.')
    else: incoming=request.data
    if not isinstance(incoming,dict): raise ValidationError('اطلاعات فرم معتبر نیست.')
    return incoming


def file_publication_choice(request, row=None):
    """Honor an explicit professional choice without publishing an unrelated edit."""
    current = row.publication_state if row else 'draft'
    incoming = property_payload(request)
    if 'publicationStatus' not in incoming:
        return current
    common = record_rules('file', '')
    type_rule = common['builtins'].get('propertyType', {})
    saved_type = property_type(row.data.get('propertyType')) if row else ''
    chosen_type = property_type(incoming.get('propertyType') or saved_type)
    if type_rule.get('hidden'):
        chosen_type = saved_type or type_rule.get('defaultValue') or 'آپارتمان'
    elif type_rule.get('required') is False and not chosen_type:
        chosen_type = type_rule.get('defaultValue') or 'آپارتمان'
    if 'publicationStatus' in record_rules('file', chosen_type)['hiddenBuiltins']:
        return current
    target = incoming['publicationStatus']
    if target not in ('draft', 'pending', 'published'):
        raise ValidationError({'publicationStatus': 'وضعیت انتشار معتبر انتخاب کنید.'})
    if target == current:
        return current
    # Authorize before validating/storing uploads, including the multipart path.
    from .workflow_services import require_expert_permission
    if row:
        from .workflow_api import can_manage
        can_manage(request.user, row)
    if request.user.role == 'expert' and 'published' in (current, target):
        require_expert_permission(request.user, 'can_publish', row.office_id if row else None)
    if target == 'published' and row:
        if row.archived_at:
            raise ValidationError({'publicationStatus': 'ابتدا فایل را از بایگانی بازیابی کنید.'})
        if not property_contact(row):
            raise ValidationError({'publicationStatus': 'ابتدا مسئول فایل را مشخص کنید.'})
    return target


def validate_payload(request, kind, previous=None, *, require_complete=False):
    incoming = property_payload(request)
    data={**{key:value for key,value in (previous or {}).items() if key not in PARTY_IDS}, **{key:value for key,value in incoming.items() if key in FIELDS}}
    existing = previous or {}
    common = record_rules(kind, '')
    prospective_type = property_type(data.get('propertyType'))
    type_rule = common['builtins'].get('propertyType', {})
    if 'propertyType' in common['hiddenBuiltins']:
        prospective_type = property_type(existing.get('propertyType') or type_rule.get('defaultValue') or 'آپارتمان')
    elif type_rule.get('required') is False and not prospective_type:
        prospective_type = type_rule.get('defaultValue') or 'آپارتمان'
    if not prospective_type or prospective_type not in PROPERTY_TYPES and prospective_type != property_type(existing.get('propertyType')):
        raise ValidationError({'propertyType': 'نوع ملک معتبر انتخاب کنید.'})
    data['propertyType'] = prospective_type
    rules = record_rules(kind, prospective_type)
    hidden = rules['hiddenBuiltins'] - {'propertyType', 'contractType'}
    contract_rule = rules['builtins'].get('contractType', {})
    if contract_rule.get('hidden'):
        data['contractType'] = existing.get('contractType') or contract_rule.get('defaultValue') or 'فروش'
    elif contract_rule.get('required') is False and not data.get('contractType'):
        data['contractType'] = contract_rule.get('defaultValue') or 'فروش'
    if data.get('contractType') not in ('فروش', 'رهن و اجاره'):
        raise ValidationError({'contractType': 'نوع معامله معتبر نیست.'})
    if kind == 'file' and request.user.role not in ('agency', 'expert'):
        # The owner workflow uses explicit draft and submit actions outside the form.
        hidden.discard('publicationStatus')
    saved_for_type = previous if previous and property_type(previous.get('propertyType')) == data['propertyType'] else {}
    if 'documentType' in hidden:
        hidden.add('documentTypeOther')
    if 'propertyMap' in hidden:
        hidden.update(('latitude', 'longitude'))
    for key in ('monthlyCharge', 'area', 'totalPrice', 'mortgagePrice', 'monthlyRent'):
        if key in hidden:
            hidden.update((key + 'From', key + 'To'))
    hidden_fields = hidden & FIELDS
    # Restore a hidden district before checking the neighborhood's parent.
    for key in sorted(hidden_fields, key=lambda key: key == 'neighborhood'):
        saved = saved_for_type if key in BUILTINS or key == 'documentTypeOther' else existing
        if key in ('district', 'neighborhood') and any(
            data.get(part) != existing.get(part) for part in ('province', 'county', 'city')
        ):
            data.pop(key, None)
        elif key == 'neighborhood' and 'district' not in hidden and data.get('district') != existing.get('district'):
            data.pop(key, None)
        elif key in saved:
            data[key] = saved[key]
        else:
            data.pop(key, None)
    for key in ('province', 'county', 'city'):
        if key in hidden and not data.get(key) and rules['builtins'].get(key, {}).get('defaultValue'):
            data[key] = rules['builtins'][key]['defaultValue']
    if data.get('publicationStatus') != 'draft':
        for key in rules['required'] & {'province', 'county', 'city'}:
            if key in {'province', 'county'} and previous is not None and not require_complete:
                location_write = any(name in incoming for name in ('province', 'county', 'city'))
                submitting = data.get('publicationStatus') != existing.get('publicationStatus')
                if not location_write and not submitting and not rules['builtins'].get(key, {}).get('required'):
                    # Preserve status/chat operations on older records missing the new defaults.
                    continue
            if not isinstance(data.get(key), str) or not data[key].strip():
                raise ValidationError({key: 'این فیلد الزامی است.'})
    for key in (FIELDS-NUMBERS-{'district','neighborhood','amenities','images','virtualTourLink','external_links','floorPreferences','technical'}) & data.keys():
        if data[key] is None: data[key]=''
        if not isinstance(data[key],str) or len(data[key])>10000: raise ValidationError({key:'متن معتبر وارد کنید.'})
    if 'technicalCustomInput' in incoming:
        data['technicalCustom'] = apply_custom_technical_values(
            data['propertyType'], incoming['technicalCustomInput'], data.get('technicalCustom'), rules,
        )
    land_use = record_field(data, 'landUse')
    if data['propertyType'] == 'زمین' and land_use:
        if normalize(land_use) not in LAND_USES:
            raise ValidationError({'landUse':'کاربری زمین معتبر انتخاب کنید.'})
        data['landUse'] = normalize(land_use)
    else:
        data.pop('landUse', None)
    direction = record_field(data, 'direction')
    if direction and direction not in ('شمالی', 'جنوبی') and direction != (previous or {}).get('direction'):
        raise ValidationError({'direction':'جهت شمالی یا جنوبی انتخاب کنید.'})
    if direction:
        data['direction'] = direction
    if normalize(data.get('heating')).replace(' ', '') == 'کولرآبی':
        data.pop('heating', None)
    links=data.get('virtualTourLink',{})
    hidden_links = hidden & {'eitaa', 'telegram', 'instagram'}
    if hidden_links and isinstance(links, dict):
        saved_links = existing.get('virtualTourLink') or {}
        links = {**{key: value for key, value in links.items() if key not in hidden_links},
                 **{key: saved_links[key] for key in hidden_links if key in saved_links}}
        if links or 'virtualTourLink' in data:
            data['virtualTourLink'] = links
    if links and (not isinstance(links,dict) or any(k not in ('eitaa','telegram','instagram') or not isinstance(v,str) or v and not http_url(v) for k,v in links.items())): raise ValidationError({'virtualTourLink':'لینک تور مجازی باید یک نشانی وب معتبر باشد.'})
    if kind == 'file' and request.user.role in ('expert', 'agency'):
        if 'allowOnlineChat' in incoming and 'allowOnlineChat' not in hidden:
            if not isinstance(incoming['allowOnlineChat'], bool):
                raise ValidationError({'allowOnlineChat': 'وضعیت گفتگو باید روشن یا خاموش باشد.'})
            data['allowOnlineChat'] = incoming['allowOnlineChat']
    external=dict(data.get('external_links') or {})
    for src,target in [('virtualTourUrl','virtual_tour'),('otherLink','other')]:
        if data.get(src):external[target]=data[src]
    if external:data['external_links']=external
    external=data.get('external_links',{})
    if external and (not isinstance(external,dict) or len(external)>8 or any(k not in ('eitaa','telegram','instagram','virtual_tour','other') or not isinstance(v,str) or len(v)>2000 or not http_url(v) for k,v in external.items())):raise ValidationError({'external_links':'لینک خارجی معتبر نیست.'})
    images=data.get('images',[])
    if not isinstance(images,list) or len(images)>15 or any(not isinstance(v,str) or not http_url(v) for v in images): raise ValidationError({'images':'تصاویر معتبر نیستند.'})
    if data['contractType'] != 'رهن و اجاره':
        for key in ('monthlyCharge','monthlyChargeFrom','monthlyChargeTo'):data.pop(key,None)
    for key in NUMBERS & data.keys():
        value=data[key]
        if value in ('',None): data.pop(key);continue
        try: number=float(normalize(value).replace(',',''))
        except (ValueError,TypeError): raise ValidationError({key:'عدد معتبر وارد کنید.'})
        if not math.isfinite(number) or abs(number)>1e16 or (number<0 and key!='floor'): raise ValidationError({key:'عدد خارج از محدوده است.'})
        if key in ('floor', 'totalFloor') and not number.is_integer():
            raise ValidationError({key:'شماره و تعداد طبقات باید عدد صحیح باشد.'})
        data[key]=int(number) if number.is_integer() else number
    if data.get('documentType') != 'سایر':
        data.pop('documentTypeOther', None)
    elif 'documentTypeOther' not in hidden and ('documentType' in incoming or 'documentTypeOther' in incoming) and not data.get('documentTypeOther', '').strip():
        raise ValidationError({'documentTypeOther': 'نوع سند را وارد کنید.'})
    if len(data.get('documentTypeOther', '')) > 120:
        raise ValidationError({'documentTypeOther': 'نوع سند حداکثر ۱۲۰ نویسه است.'})
    if 'technical' in data:
        if isinstance(data['technical'], dict):
            stored = saved_for_type.get('technical') or {}
            data['technical'] = (
                {**stored, **incoming['technical']} if isinstance(incoming.get('technical'), dict)
                else {**data['technical']}
            )
            for key in hidden & data['technical'].keys():
                if key in stored:
                    data['technical'][key] = stored[key]
                else:
                    data['technical'].pop(key, None)
        data['technical'] = clean_technical(data['propertyType'], data['technical'], data)
        if kind == 'request':
            for field in ('floorPrices', 'priceMode'):
                data['technical'].pop(field, None)
        prices = data['technical'].get('floorPrices', [])
        by_floor = not (hidden & {'priceMode', 'floorPrices'}) and data['technical'].get('priceMode') == 'floor'
        if kind == 'file' and data['contractType'] == 'فروش' and (by_floor or not data.get('totalPrice')):
            if 'floorPrices' not in hidden and prices and len(prices) == data.get('totalFloor') and all(prices):
                data['totalPrice'] = sum(prices)
                data['pricePerMeter'] = round(data['totalPrice'] / data['area']) if data.get('area') else 0
            elif by_floor:
                data.pop('totalPrice', None)
    if kind == 'file' and require_complete and data.get('publicationStatus') != 'draft':
        require_file_fields(data, rules)
    if kind == 'file' and data.get('totalFloor') is not None and data.get('floor', 0) > data['totalFloor']:
        if not previous or any(str(data.get(key)) != str(previous.get(key)) for key in ('floor', 'totalFloor')):
            raise ValidationError({'floor':'شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.'})
    for key in ['area','totalPrice','mortgagePrice','monthlyRent','monthlyCharge']:
        lo,hi=data.get(key+'From'),data.get(key+'To')
        if lo is not None and hi is not None and lo>hi: raise ValidationError({key+'To':'حداکثر نباید کمتر از حداقل باشد.'})
    for key in ['amenities','floorPreferences']+(['district','neighborhood'] if kind=='request' else []):
        values=data.get(key,[])
        if isinstance(values,str): values=[values] if values else []
        if not isinstance(values,list) or len(values)>100 or any(not isinstance(v,str) or len(v)>150 for v in values): raise ValidationError({key:'گزینه‌های انتخاب‌شده معتبر نیست.'})
        data[key]=list(dict.fromkeys(values))
    if kind=='request':
        for key in ('address','occupancyStatus','bathroom','totalFloorFrom','totalFloorTo'): data.pop(key,None)
        if not set(data['floorPreferences'])<=FLOORS: raise ValidationError({'floorPreferences':'طبقه انتخاب‌شده معتبر نیست.'})
        if 'فرقی نمی‌کند' in data['floorPreferences']: data['floorPreferences']=['فرقی نمی‌کند']
    if data.get('province') and data.get('city'):
        from .geography_api import catalog, choose, municipal_zones, local_neighborhoods
        province=choose(catalog('provinces'),data['province'])
        if not province: raise ValidationError({'province':'استان معتبر انتخاب کنید.'})
        cities=[c for c in catalog('cities-filtered') if c['province_id']==province['id']]
        city=choose(cities,data['city'])
        if not city: raise ValidationError({'city':'شهر با استان انتخاب‌شده مطابقت ندارد.'})
        if data.get('county'):
            county=choose(catalog('counties'),data['county'])
            if not county or city['county_id']!=county['id']: raise ValidationError({'county':'شهر با شهرستان انتخاب‌شده مطابقت ندارد.'})
        if kind=='request':
            selected={normalize(x) for x in data.get('district',[]) if x!='همه مناطق'}
            valid_zones={normalize(z['name']) for z in municipal_zones(city)}
            if selected and not selected<=valid_zones: raise ValidationError({'district':'منطقه با شهر انتخاب‌شده مطابقت ندارد.'})
            known={}
            for n in local_neighborhoods(city):known.setdefault(normalize(n['name']),[]).append(n)
            for name in data.get('neighborhood',[]):
                row=known.get(normalize(name))
                if row and selected and not any(normalize(x.get('district')) in selected for x in row): raise ValidationError({'neighborhood':'محله با منطقه انتخاب‌شده مطابقت ندارد.'})
    if data.get('requesterType') not in (None,'customer','owner'):raise ValidationError({'requesterType':'نوع درخواست‌کننده معتبر نیست.'})
    if kind == 'request' and data.get('priority') not in (None, '', 'متوسط', 'بالا', 'فوری'):
        raise ValidationError({'priority': 'سطح درخواست معتبر نیست.'})
    for prefix in ('owner','customer'):
        job_field = prefix + 'Job'
        if re.search(r'\d', str(data.get(job_field) or '')) and data.get(job_field) != (previous or {}).get(job_field):
            raise ValidationError({job_field: 'عنوان شغل نباید شامل عدد باشد.'})
        phone=data.get(prefix+'Phone')
        if phone:
            from accounts.validators import validate_iranian_mobile
            try:data[prefix+'Phone']=validate_iranian_mobile(normalize(phone).replace(' ',''))
            except Exception:raise ValidationError({prefix+'Phone':'شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.'})
        phone2=data.get(prefix+'Phone2')
        if phone2:
            clean=re.sub(r'[^0-9+]','',normalize(phone2))
            if not re.fullmatch(r'\+?\d{8,15}',clean):raise ValidationError({prefix+'Phone2':'تلفن دوم معتبر وارد کنید.'})
            data[prefix+'Phone2']=clean
    if len(json.dumps(data,ensure_ascii=False))>100000: raise ValidationError('حجم اطلاعات بیش از حد مجاز است.')
    uploads=request.FILES.getlist('images') if hasattr(request,'FILES') and 'images' not in hidden else []
    if len(uploads)>15: raise ValidationError({'images':'حداکثر ۱۵ تصویر مجاز است.'})
    if sum(upload.size for upload in uploads)>40*1024*1024:
        raise ValidationError({'images':'حجم مجموع تصاویر جدید باید حداکثر ۴۰ مگابایت باشد.'})
    for key,minimum,maximum in [('latitude',24,40),('longitude',44,64)]:
        if key in data and not minimum<=data[key]<=maximum:raise ValidationError({key:'موقعیت باید داخل محدوده ایران باشد.'})
    for upload in uploads:
        if upload.size>5*1024*1024: raise ValidationError({'images':'حجم تصویر باید کمتر از ۵ مگابایت باشد.'})
        try:
            serializers.ImageField().run_validation(upload)
        except ValidationError as error:
            raise ValidationError({'images':error.detail}) from error
    if uploads:
        from accounts.media_processing import store_property_image
        images=list(data.get('images',[]))
        if len(images)+len(uploads)>15:raise ValidationError({'images':'مجموع تصاویر حداکثر ۱۵ مورد است.'})
        variants=dict((previous or {}).get('image_variants',{}))
        stored_paths=[]
        try:
            for upload in uploads:
                stored=store_property_image(upload,request)
                stored_paths.extend(stored['stored_paths'])
                images.append(stored['url']);variants[stored['url']]=stored['variants']
        except Exception as error:
            # Only delete derivatives created by this failed batch, never saved images.
            for path in stored_paths:
                try:
                    default_storage.delete(path)
                except OSError:
                    import logging
                    logging.getLogger(__name__).exception('Could not remove an incomplete property image derivative')
            if isinstance(error,ValidationError):
                raise ValidationError({'images':error.detail}) from error
            raise
        data['images']=images;data['image_variants']=variants
    return data

def serialize(row,user=None):
    from .property_promotions import effective_featured
    result={**{key:value for key,value in row.data.items() if key not in PARTY_IDS | {'privateDocuments'}},**({'requesterName':row.created_by.full_name,'requesterPhone':row.created_by.phone} if row.kind=='request' else {}),'id':row.pk,'created_at':row.created_at.isoformat(),'updated_at':row.updated_at.isoformat(),'publication_state':row.publication_state,'assigned_expert_id':row.assigned_expert_id,'office_id':row.office_id,'featured':effective_featured(row),'archived':bool(row.archived_at)}
    if row.kind == 'file':
        result['publicationStatus'] = row.publication_state
    if not result.get('county') and result.get('province') and result.get('city'):
        from .geography_api import county_name
        if county := county_name(str(result['province']), str(result['city'])):
            result['county'] = county
    if user is not None and user.role in ('agency', 'expert', 'superadmin'):
        author = property_responsible_user(row)
        result['created_by_name'] = author.full_name
        result['created_by_avatar'] = author.avatar.url if author.avatar else None
    if row.kind == 'file':
        contact = property_contact(row)
        result.pop('work_phone', None)
        result['workPhone'] = contact.phone if contact else None
        result['contact_user_id'] = contact.pk if contact else None
        result['expert_profile_id'] = contact.pk if contact and contact.role == 'expert' else None
    for key in ('propertyType', 'direction', 'landUse'):
        if (value := record_field(row.data, key)) is not None:
            result[key] = value
    if user is not None:
        result['pinned'] = (row.is_pinned if hasattr(row, 'is_pinned')
                            else PropertyPin.objects.filter(user=user, property=row).exists())
    return result

class PropertyListView(APIView):
    permission_classes=[IsAuthenticated]

    @staticmethod
    def paginate_in_database(query, user, params, page, size):
        active_values = ('فعال', 'تایید شده', 'تأیید شده', 'تایید شده توسط کارشناس')
        customer = Q(data__requesterType='customer') | Q(data__requesterType__isnull=True)
        stats = None
        if params.get('stats') != '0':
            stats = query.aggregate(
                total=Count('pk'),
                active=Count('pk', filter=Q(data__requestStatus__in=active_values) |
                             Q(data__requestStatus__isnull=True, data__status__in=active_values)),
                customer=Count('pk', filter=customer),
                owner=Count('pk', filter=Q(data__requesterType='owner')),
            )
        audience = params.get('requesterType')
        pinned = params.get('pinned') in ('true', '1')
        if audience:
            query = query.filter(customer if audience == 'customer' else Q(data__requesterType=audience))
        if pinned:
            query = query.filter(is_pinned=True)
        total = query.count() if audience or pinned or stats is None else stats['total']
        start = (page - 1) * size
        return envelope({
            'results': [serialize(row, user) for row in query[start:start + size]] if start < total else [],
            'total_results': total, 'has_more': start + size < total,
            **({'stats': stats} if stats is not None else {}),
        })

    def get(self,request,kind):
        from .workflow_services import feature,require_expert_permission
        feature('files' if kind=='file' else 'requests', request.user)
        if request.user.role=='expert':require_expert_permission(request.user,'can_manage_files' if kind=='file' else 'can_manage_requests')
        params = request.query_params
        try:
            page = max(1, int(params.get('page', 1)))
            size = min(100, max(1, int(params.get('page_size', 24))))
        except ValueError as exc:
            raise ValidationError('شماره صفحه معتبر نیست.') from exc
        query = scope(request.user).filter(kind=kind).select_related('created_by', 'assigned_expert', 'office').annotate(
            is_pinned=Exists(PropertyPin.objects.filter(user=request.user, property_id=OuterRef('pk'))),
        )
        has_extra_filters = any(value for key, value in params.items() if key not in {'page', 'page_size', 'requesterType', 'pinned', 'stats'})
        if not has_extra_filters:
            return self.paginate_in_database(query, request.user, params, page, size)
        rows = list(query)
        stats={'total':len(rows),'active':sum(r.data.get('requestStatus',r.data.get('status','')) in ('فعال','تایید شده','تأیید شده','تایید شده توسط کارشناس') for r in rows),'customer':sum(r.data.get('requesterType','customer')=='customer' for r in rows),'owner':sum(r.data.get('requesterType')=='owner' for r in rows)}
        params=request.query_params
        audience=params.get('requesterType')
        if audience: rows=[r for r in rows if r.data.get('requesterType','customer')==audience]
        search=normalize(params.get('search'))
        if search:
            code_id = record_code_id(search)
            def searchable(row):
                if code_id == str(row.pk):
                    return True
                values = [str(value) for key, value in row.data.items()
                          if key not in PARTY_IDS | {'images', 'virtualTourLink', 'privateDocuments', 'technicalCustom'}]
                values.extend(str(entry) for entry in row.data.get('technicalCustom', {}).values()
                              if entry.get('type') != 'nationalCode')
                return search in normalize(' '.join(values))

            rows = [row for row in rows if searchable(row)]
        from .geography_api import county_name
        for key in ['propertyType','contractType','province','county','city','district','neighborhood','status','roomCount','buildYear','totalFloor','floor','landUse','documentType']:
            expected=property_type(params.get(key)) if key == 'propertyType' else normalize(params.get(key))
            if expected:
                def matches(row):
                    value = record_field(row.data, key)
                    if key == 'county' and not value:
                        value = county_name(str(row.data.get('province') or ''), str(row.data.get('city') or ''))
                    return any(expected == normalize(item) for item in (value if isinstance(value, list) else [value]))
                rows = [row for row in rows if matches(row)]
        if params.get('office'):
            rows = [row for row in rows if str(row.office_id) == params['office']]
        if params.get('recordId'):
            code_id = record_code_id(params['recordId'])
            rows = [row for row in rows if str(row.pk) == code_id]
        if params.get('creatorRoles'):
            roles = params['creatorRoles'].split('|')
            rows = [row for row in rows if row.created_by.role in roles]
        if params.get('amenities'):
            desired = set(params['amenities'].split('|'))
            rows = [row for row in rows if desired.issubset(row.data.get('amenities') or [])]
        def within_bound(row,prefix,suffix,amount):
            field='area' if prefix=='area' else ('mortgagePrice' if row.data.get('contractType')=='رهن و اجاره' else 'totalPrice')
            value = row.data.get(field, row.data.get(field + suffix))
            if field not in row.data:
                value = row.data.get(field + ('To' if suffix == 'From' else 'From'))
                if value is None:
                    return row.data.get(field + suffix) is not None
            try:
                number = float(normalize(value).replace(',', ''))
            except ValueError:
                return False
            return number >= amount if suffix == 'From' else number <= amount
        for prefix in ('area','price'):
            for suffix in ('From','To'):
                raw=params.get(prefix+suffix)
                if not raw:continue
                try:amount=float(normalize(raw).replace(',',''))
                except ValueError:raise ValidationError({prefix+suffix:'عدد معتبر وارد کنید.'})
                if not math.isfinite(amount) or amount<0:raise ValidationError({prefix+suffix:'عدد معتبر وارد کنید.'})
                rows=[r for r in rows if within_bound(r,prefix,suffix,amount)]
        price=params.get('totalPrice')
        if price:
            try: amount=float(normalize(price).replace(',',''))
            except ValueError: raise ValidationError({'totalPrice':'قیمت معتبر وارد کنید.'})
            rows=[r for r in rows if (r.data.get('totalPrice',r.data.get('totalPriceFrom',0))<=amount<=r.data.get('totalPrice',r.data.get('totalPriceTo',float('inf'))))]
        pinned=params.get('pinned')
        if pinned in ('true','1'):rows=[r for r in rows if r.is_pinned]
        total=len(rows);return envelope({'results':[serialize(r,request.user) for r in rows[(page-1)*size:page*size]],'total_results':total,'has_more':page*size<total,'stats':stats})
    @transaction.atomic
    def post(self,request,kind):
        require_estate_write(request.user)
        if kind=='file' and request.user.role not in ('agency','expert'): raise PermissionDenied('ثبت فایل برای این نقش مجاز نیست.')
        from .workflow_services import dispatch,feature,audit,workspace,require_expert_permission,touch_contact
        feature('files' if kind=='file' else 'requests', request.user)
        if request.user.role=='expert':require_expert_permission(request.user,'can_manage_files' if kind=='file' else 'can_manage_requests')
        if kind == 'file':
            feature('fileCreation', request.user)
        if request.user.role in ('agency', 'expert'):
            from accounts.office_entitlements import office_id_for, require_plan_capacity
            from accounts.models import User
            office_id = office_id_for(request.user)
            if office_id:
                User.objects.select_for_update().get(pk=office_id)
                require_plan_capacity(office_id, 'files_limit' if kind == 'file' else 'requests_limit',
                                      PropertyRecord.objects.filter(office_id=office_id, kind=kind, archived_at=None))
        publication = file_publication_choice(request) if kind == 'file' else None
        data=validate_payload(request,kind,require_complete=True)
        professional=request.user.role in ('agency','expert')
        if kind == 'file' and 'publicationStatus' in data:
            data['publicationStatus'] = publication
        data['source']='panel' if professional else 'landing'
        if kind=='request':data['selfServiceRequest']=not professional;data['requesterType']='customer'
        if not professional and kind == 'request':
            data['publicationStatus'] = 'draft' if data.get('publicationStatus') == 'draft' else 'pending'
        row=PropertyRecord.objects.create(kind=kind,created_by=request.user,data=data,
            publication_state=publication if kind == 'file' else 'pending' if not professional and data.get('publicationStatus') == 'pending' else 'draft',
            office_id=workspace(request.user) if professional else None,
            assigned_expert=request.user if request.user.role=='expert' else None)
        if professional and (kind != 'file' or data.get('ownerPhone')):
            touch_contact(row,request.user)
        audit(request.user,'property.created','property',row.pk,property=row)
        if kind == 'file' and row.publication_state == 'published':
            audit(request.user,'property.publication','property',row.pk,property=row,status='published')
        if kind=='request' and not professional and data.get('publicationStatus')!='draft':dispatch(row.pk,request.user)
        return envelope(serialize(row,request.user),message='اطلاعات ثبت شد.',code=201)

class PropertyDetailView(APIView):
    permission_classes=[IsAuthenticated]
    def get(self,request,kind,pk):
        from .workflow_services import feature
        feature('files' if kind == 'file' else 'requests', request.user)
        row=get_object_or_404(scope(request.user),kind=kind,pk=pk)
        if request.user.role=='expert':
            from .workflow_services import require_expert_permission
            require_expert_permission(request.user,'can_manage_files' if kind=='file' else 'can_manage_requests',row.office_id)
        data = serialize(row, request.user)
        if request.user.role == 'user':
            data['can_edit'] = not (row.assigned_expert_id or (row.office_id and row.referrals.filter(status='accepted').exists()))
        return envelope(data)
    @transaction.atomic
    def patch(self,request,kind,pk):
        require_estate_write(request.user)
        from .workflow_services import feature
        feature('files' if kind == 'file' else 'requests', request.user)
        row=get_object_or_404(scope(request.user).select_for_update(of=('self',)),kind=kind,pk=pk)
        if request.user.role=='expert':
            from .workflow_services import require_expert_permission
            require_expert_permission(request.user,'can_manage_files' if kind=='file' else 'can_manage_requests',row.office_id)
        if request.user.role not in ('agency','expert'):
            if row.assigned_expert_id or (row.office_id and row.referrals.filter(status='accepted').exists()):raise PermissionDenied('این پرونده به کارشناس سپرده شده است؛ تغییرات را با مسئول پرونده هماهنگ کنید.')
        elif row.referrals.filter(status='market').exists():
            raise PermissionDenied('ابتدا پرونده را از کارتابل سیستم ارجاع بپذیرید.')
        if row.created_by_id!=request.user.pk and row.assigned_expert_id!=request.user.pk and not (request.user.role=='agency' and row.office_id==request.user.pk): raise PermissionDenied('ویرایش این پرونده مجاز نیست.')
        previous_publication = row.publication_state
        professional_file = kind == 'file' and request.user.role in ('agency', 'expert')
        publication = file_publication_choice(request, row) if professional_file else row.publication_state
        data = validate_payload(request, kind, row.data,
                                require_complete=professional_file and publication == 'published' and previous_publication != 'published')
        if professional_file:
            row.publication_state = publication
            if 'publicationStatus' in data:
                data['publicationStatus'] = publication
        old_data = row.data
        if kind == 'file' and (
            old_data.get('publicationStatus') == 'draft' and data.get('publicationStatus') == 'pending'
            or all(old_data.get(key) for key in ('ownerName', 'ownerPhone', 'address', 'area'))
        ):
            require_file_fields(data)
        if is_self_service(row):
            data['requesterType'] = 'owner' if kind == 'file' else 'customer'
        if request.user.role == 'user' and is_self_service(row):
            queued = row.publication_state == 'pending' or data.get('publicationStatus') == 'pending'
            row.publication_state = 'pending' if queued else 'draft'
            data['publicationStatus'] = row.publication_state
        row.data = data
        row.save(update_fields=['data', 'publication_state', 'updated_at'])
        if professional_file and row.publication_state != previous_publication:
            from .workflow_services import audit
            audit(request.user,'property.publication','property',row.pk,property=row,status=row.publication_state)
        if request_is_closed(row):
            from .workflow_services import cancel_closed_request_referrals
            cancel_closed_request_referrals(row, request.user)
        if kind == 'file' and request.user.role in ('expert', 'agency') and data.get('ownerPhone') and any(
            data.get(key) != old_data.get(key) for key in ('ownerName', 'ownerPhone', 'ownerPhone2', 'ownerJob')
        ):
            from .workflow_services import touch_contact
            contact = touch_contact(row, row.assigned_expert or request.user)
            old_contact = old_data.get('partyContactId')
            if old_contact and old_contact != contact.pk:
                row.crm_contacts.remove(old_contact)
        if row.data.get('publicationStatus')=='pending' and (kind=='file' or row.data.get('selfServiceRequest')):
            from .workflow_services import dispatch
            dispatch(row.pk,request.user)
        return envelope(serialize(row,request.user),message='تغییرات ذخیره شد.')
