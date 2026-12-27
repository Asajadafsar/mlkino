import uuid
from datetime import timedelta
from django.db import transaction
from django.db.models import Q, Count, F
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied,ValidationError
from accounts.models import User, ActivityLog
from accounts.audit_context import current_audit_request
from accounts.client_ip import get_client_ip
from .workflow_audit_labels import workflow_activity_label
from accounts.notices import notify
from accounts.office_availability import office_operations_paused, paused_experts, paused_offices
from .models import (AgencyExpertLink,PropertyRecord,PropertyReferral,WorkflowEvent,CRMContact,
    UserBusinessRole,ExpertPermission,PropertyVisit,VisitAssignment,ExpertShareAgreement)
from .settings_api import is_superadmin
from .settings_runtime import system_settings
from .property_api import is_self_service, normalize, require_file_fields, request_is_closed

ROUTING_DEFAULTS={'enabled':True,'mode':'round_robin','response_minutes':20,'max_attempts':20,'geographic_priority':['neighborhood','district','city','province','other'],'expert_order':[],'notifications':True,'request_preferred_office_id':None,'market_office_id':None}
EXPERT_PERMISSION_DEFAULTS={
    'can_manage_files':True,'can_manage_requests':True,'can_manage_visits':True,
    'can_manage_contacts':True,'can_manage_followups':True,'can_manage_finance':True,
    'can_publish':True,
}
def policy():return {**ROUTING_DEFAULTS,**system_settings().get('workflow',{}).get('routing',{})}
def feature(key, user=None):
    if system_settings().get('features',{}).get(key,True) is False:raise PermissionDenied('این قابلیت توسط مدیر غیرفعال شده است.')
    if user:
        from accounts.office_entitlements import require_plan_feature
        require_plan_feature(user, key)

def workspaces(user):
    return {user.pk,*AgencyExpertLink.objects.filter(expert=user).values_list('agency_id',flat=True),*UserBusinessRole.objects.filter(user=user,role='finance').values_list('workspace_id',flat=True)}
def workspace(user):
    if user.role=='agency':return user.pk
    if user.role=='expert':return AgencyExpertLink.objects.filter(expert=user).order_by('id').values_list('agency_id',flat=True).first() or user.pk
    return UserBusinessRole.objects.filter(user=user,role='finance').order_by('id').values_list('workspace_id',flat=True).first() or user.pk

def expert_permissions(user,workspace_id=None):
    """Return an explicit office policy while keeping old offices backwards compatible."""
    if user.role!='expert':return dict(EXPERT_PERMISSION_DEFAULTS)
    workspace_id=workspace_id or workspace(user)
    row=ExpertPermission.objects.filter(workspace_id=workspace_id,expert=user).first()
    values=dict(EXPERT_PERMISSION_DEFAULTS)
    if row:
        values.update({key:value for key,value in row.permissions.items() if key in values and isinstance(value,bool)})
    return values

def require_expert_permission(user,key,workspace_id=None):
    if is_superadmin(user) or user.role=='agency':return
    if user.role!='expert' or not expert_permissions(user,workspace_id).get(key,False):
        raise PermissionDenied('مدیر دفتر این اختیار را برای حساب شما فعال نکرده است.')

def audit(actor,event,entity,pk,property=None,**metadata):
    clean={k:v for k,v in metadata.items() if k in ('status','attempt','decision','reference','previous_status','office_id')}
    WorkflowEvent.objects.create(property=property,actor=actor,event=event,metadata={'entity_type':entity,'entity_id':pk,**clean})
    context = current_audit_request()
    request = context.request if context else None
    session = getattr(request, 'impersonation_session', None) if request is not None else None
    details = {'target_type': entity, 'target_id': str(pk), **clean,
               'execution_context': 'http' if request is not None else 'background'}
    if property is not None:
        details['record_kind'] = property.kind
    details['description'] = f"{workflow_activity_label(event, details) or event}؛ شناسه: {pk}"
    log = ActivityLog.objects.create(
        actor=actor, real_actor=session.actor if session else actor, impersonation_session=session,
        event=event, category='workflow', metadata=details,
        request_id=request.activity_id if request is not None else uuid.uuid4(),
        method=request.method if request is not None else '',
        path=request.path[:500] if request is not None else '',
        ip_address=get_client_ip(request) if request is not None else None,
        user_agent=request.META.get('HTTP_USER_AGENT', '')[:500] if request is not None else '')
    if context is not None:
        context.activity_ids.append(log.pk)

def touch_contact(row,expert):
    self_service = is_self_service(row)
    is_file=row.kind=='file' or (not self_service and row.data.get('requesterType')=='owner')
    prefix='owner' if is_file else 'customer'
    phone=row.data.get(prefix+'Phone') or row.data.get('ownerPhone') or row.created_by.phone
    name=row.data.get(prefix+'Name') or row.data.get('ownerName') or row.created_by.full_name or 'متقاضی'
    roles=(['owner','landlord'] if row.data.get('contractType')=='رهن و اجاره' else ['owner']) if is_file else (['tenant'] if row.data.get('contractType')=='رهن و اجاره' else ['buyer'])
    ws=row.office_id or workspace(expert)
    if self_service and row.created_by.role == User.Role.USER:
        phone = row.created_by.phone
        name = row.created_by.full_name or name
    applicant = row.created_by if row.created_by.phone == phone else User.objects.filter(phone=phone).first()
    defaults={'name':name,'expert':expert,'user':applicant,'roles':roles,'phone2':row.data.get(prefix+'Phone2',''),'job':row.data.get(prefix+'Job',''),'data':{'province':row.data.get('province',''),'city':row.data.get('city','')}}
    contact, created = CRMContact.objects.select_for_update().get_or_create(workspace_id=ws, phone=phone, defaults=defaults)
    if not created:
        contact.roles=list(dict.fromkeys(contact.roles+roles));contact.expert=expert
        if defaults['user'] and phone == contact.phone:
            contact.user = defaults['user']
        contact.name=name or contact.name
        contact.phone2=row.data.get(prefix+'Phone2') or contact.phone2;contact.job=row.data.get(prefix+'Job') or contact.job
        contact.save(update_fields=['name','roles','expert','user','national_code','phone2','job','updated_at'])
    contact.properties.add(row)
    if row.data.get('partyContactId')!=contact.pk:
        row.data={**row.data,'partyContactId':contact.pk,'partyRole':roles[0]}
        row.save(update_fields=['data','updated_at'])
    return contact

def candidates(row,config):
    previous=set(row.referrals.exclude(expert=None).values_list('expert_id',flat=True))
    users=list(User.objects.filter(role='expert',is_active=True,account_status='active').exclude(pk__in=previous).exclude(pk__in=paused_experts().values('pk')).annotate(referral_load=Count('property_referrals',filter=Q(property_referrals__status='pending'))))
    order=config.get('expert_order',[])
    agencies={}
    for link in AgencyExpertLink.objects.filter(expert_id__in=[u.pk for u in users]).select_related('agency__agency_profile').order_by('id'):
        agencies.setdefault(link.expert_id,link)
    def priority(user):
        agency=agencies.get(user.pk)
        profile=getattr(agency.agency,'agency_profile',None) if agency else None
        match={'neighborhood':getattr(profile,'office_neighborhood',''),'district':getattr(profile,'office_district',''),'city':user.city,'province':user.province}
        rank=len(config['geographic_priority'])
        for i,key in enumerate(config['geographic_priority']):
            values=row.data.get(key);values=values if isinstance(values,list) else [values]
            if key=='other' or match.get(key) and normalize(match[key]) in [normalize(x) for x in values]:rank=i;break
        return rank,order.index(user.pk) if user.pk in order else len(order),user.referral_load,user.pk
    return sorted(users,key=priority)

def market_offices():
    return User.objects.filter(role=User.Role.AGENCY, is_active=True, account_status=User.AccountStatus.ACTIVE).exclude(
        pk__in=paused_offices().values('office_id'),
    )


def market_office_for(user):
    return user.role == User.Role.AGENCY and user.is_active and user.account_status == User.AccountStatus.ACTIVE and (
        user.pk == policy()['market_office_id'] and not office_operations_paused(user)
    )


def record_feature(row):
    return 'files' if row.kind == 'file' else 'requests'


def eligible_referral_link(link, row):
    from accounts.office_entitlements import office_access
    key = record_feature(row)
    return (expert_permissions(link.expert, link.agency_id).get('can_manage_' + key, False)
            and office_access(link.agency_id)[0].get(key) is not False)


def request_expert_links():
    links = AgencyExpertLink.objects.filter(
        agency__role=User.Role.AGENCY, agency__is_active=True, agency__account_status=User.AccountStatus.ACTIVE,
        expert__role=User.Role.EXPERT, expert__is_active=True, expert__account_status=User.AccountStatus.ACTIVE,
    ).exclude(agency_id__in=paused_offices().values('office_id')).exclude(
        expert_id__in=paused_experts().values('pk'),
    ).select_related('agency__agency_profile', 'expert', 'expert__agency_membership')
    return links.filter(
        Q(expert__agency_membership__isnull=True) |
        Q(expert__agency_membership__is_active=True, expert__agency_membership__agency_id=F('agency_id')),
    )


def request_geography(value, field):
    value = normalize(value)
    return value.removeprefix('منطقه').strip() if field == 'district' else value


def self_service_candidates(row, config):
    previous_ids = set(row.referrals.exclude(expert=None).values_list('expert_id', flat=True))
    links = list(request_expert_links().exclude(expert_id__in=previous_ids).order_by('id'))
    expert_ids = {link.expert_id for link in links}
    blocked = {
        (permission.expert_id, permission.workspace_id)
        for permission in ExpertPermission.objects.filter(expert_id__in=expert_ids)
        if permission.permissions.get('can_manage_' + record_feature(row)) is False
    }
    loads = dict(PropertyReferral.objects.filter(expert_id__in=expert_ids, status='pending')
                 .values_list('expert_id').annotate(total=Count('pk')))
    from accounts.office_entitlements import office_access
    office_features = {}
    previous_offices = set(WorkflowEvent.objects.filter(property=row, event='routing.assigned')
                           .values_list('metadata__office_id', flat=True))
    order = {pk: index for index, pk in enumerate(config['expert_order'])}
    fields = ('province', 'city', 'district', 'neighborhood')
    requested = {
        field: {request_geography(value, field) for value in
                (row.data[field] if isinstance(row.data.get(field), list) else [row.data.get(field)])} - {''}
        for field in fields
    }
    preferred = config['request_preferred_office_id']
    # The internal office gets the first offer. Subsequent attempts use geography.
    preferred = preferred if not previous_ids else None
    ranked = []
    for link in links:
        if (link.expert_id, link.agency_id) in blocked:
            continue
        first = link.agency_id == preferred
        if link.agency_id == config['market_office_id'] and not first:
            continue
        profile = getattr(link.agency, 'agency_profile', None)
        office = {
            'province': getattr(profile, 'office_province', '') or link.agency.province,
            'city': getattr(profile, 'office_city', '') or link.agency.city,
            'district': getattr(profile, 'office_district', ''),
            'neighborhood': getattr(profile, 'office_neighborhood', ''),
        }
        match = {field: request_geography(office[field], field) in requested[field] for field in fields}
        province_ok = not requested['province'] or match['province']
        city_ok = province_ok and match['city']
        district_ok = city_ok and (not requested['district'] or match['district'])
        matches = {'province': match['province'], 'city': city_ok,
                   'district': city_ok and match['district'], 'neighborhood': district_ok and match['neighborhood']}
        rank = next((i for i, field in enumerate(config['geographic_priority']) if matches.get(field)), None)
        local = (
            (district_ok and match['district']) if requested['district'] else
            city_ok if requested['city'] else
            match['province'] if requested['province'] else False
        )
        if not first and (rank is None or not local):
            continue
        if link.agency_id not in office_features:
            office_features[link.agency_id] = office_access(link.agency_id)[0]
        if office_features[link.agency_id].get(record_feature(row)) is False:
            continue
        ranked.append(((not first, rank if rank is not None else len(fields), link.agency_id in previous_offices,
                        loads.get(link.expert_id, 0), order.get(link.expert_id, len(order)), link.pk), link))
    return [link for _rank, link in sorted(ranked, key=lambda item: item[0])]


def cancel_closed_request_referrals(row, actor=None):
    """Cancel outstanding offers while the caller holds the property's row lock."""
    if not request_is_closed(row):
        return
    refs = list(row.referrals.select_for_update(of=('self',)).filter(status__in=('pending', 'market')))
    if not refs:
        return
    row.referrals.filter(pk__in=[ref.pk for ref in refs]).update(
        status='cancelled', expires_at=None, updated_at=timezone.now(),
    )
    for ref in refs:
        audit(actor, 'routing.cancelled', 'referral', ref.pk, property=row,
              status='cancelled', previous_status=ref.status)


@transaction.atomic
def dispatch(property_id,actor=None,explicit_expert=None):
    row=PropertyRecord.objects.select_for_update(of=('self',)).get(pk=property_id)
    if request_is_closed(row):
        cancel_closed_request_referrals(row, actor)
        return None
    if row.archived_at or row.publication_state == 'published':return None
    existing=row.referrals.filter(status__in=['pending','accepted','market']).first()
    if existing:return existing
    config=policy()
    if not config['enabled'] and explicit_expert is None:return None
    attempt=row.referrals.count()+1
    chosen = explicit_expert
    office_id = None
    self_service = is_self_service(row)
    if explicit_expert and self_service:
        link = next((link for link in request_expert_links().filter(expert=explicit_expert).order_by('id')
                     if eligible_referral_link(link, row)), None)
        if not link:
            raise ValidationError('کارشناس باید عضو یک دفتر فعال و مجاز به مدیریت پرونده باشد.')
        office_id = link.agency_id
    if not chosen and (self_service or attempt <= config['max_attempts']) and config['mode'] != 'market':
        if self_service:
            options = self_service_candidates(row, config)
            if options:
                chosen, office_id = options[0].expert, options[0].agency_id
        else:
            eligible = candidates(row, config)
            chosen = eligible[0] if eligible else None
    if chosen and (chosen.role != 'expert' or not chosen.is_active or chosen.account_status != 'active'
                   or office_operations_paused(chosen)):
        raise ValidationError('کارشناس فعال و مجاز انتخاب کنید.')
    status='pending' if chosen else 'market'
    minutes = config['response_minutes']
    referral=PropertyReferral.objects.create(property=row,expert=chosen,status=status,attempt=attempt,expires_at=timezone.now()+timedelta(minutes=minutes) if chosen else None)
    row.publication_state='pending'
    row.data={**row.data, 'publicationStatus': 'pending'}
    if row.kind == 'request' and self_service:
        row.data.update(selfServiceRequest=True, requesterType='customer')
    row.save(update_fields=['publication_state', 'data', 'updated_at'])
    market = market_offices().filter(pk=config['market_office_id']).first() if not chosen else None
    audit(actor,'routing.assigned' if chosen else 'routing.market','referral',referral.pk,property=row,
          status=status,attempt=attempt,office_id=office_id or (market.pk if market else None))
    if config['notifications']:
        label = 'فایل' if row.kind == 'file' else 'درخواست'
        link = f'/assignments?referral={referral.pk}'
        if chosen:
            notify(chosen,'referral',f'{label} جدید برای بررسی',link=link)
        elif market:
            notify(market,'referral',f'{label} جدید در بازار املاک ملکینو',link=link)
        else:
            for manager in User.objects.filter(Q(role=User.Role.SUPER_ADMIN) | Q(is_superuser=True),
                                               is_active=True, account_status=User.AccountStatus.ACTIVE):
                notify(manager,'referral',f'{label} در انتظار تعیین دفتر بازار املاک ملکینو',link=link)
    return referral

@transaction.atomic
def respond(referral_id, user, decision, publish=False):
    from accounts.office_entitlements import require_plan_capacity

    property_id = PropertyReferral.objects.values_list('property_id', flat=True).get(pk=referral_id)
    row = PropertyRecord.objects.select_for_update(of=('self',)).get(pk=property_id)
    ref = PropertyReferral.objects.select_for_update(of=('self',)).get(pk=referral_id)
    if row.archived_at or not user.is_active or user.account_status != User.AccountStatus.ACTIVE:
        raise PermissionDenied('این ارجاع دیگر در دسترس نیست.')
    if request_is_closed(row):
        raise ValidationError('این درخواست بسته شده است و ارجاع آن قابل پاسخ نیست.')
    market = ref.status == 'market'
    target = 'accepted' if decision == 'accept' else 'rejected'
    if ref.status == target and (ref.expert_id == user.pk or ref.expert_id is None and row.office_id == user.pk):
        return ref
    if market:
        if not market_office_for(user) or decision != 'accept':
            raise PermissionDenied('پذیرش این پرونده در اختیار دفتر بازار املاک ملکینو است.')
        handler = User.objects.select_for_update().get(pk=user.pk)
        if not market_office_for(handler):
            raise PermissionDenied('دفتر مقصد در حال حاضر برای پذیرش فعال نیست.')
        office_id = handler.pk
    else:
        if ref.expert_id != user.pk or user.role != User.Role.EXPERT:
            raise PermissionDenied('این ارجاع متعلق به شما نیست.')
        if ref.status != 'pending':
            raise ValidationError('این ارجاع دیگر قابل پاسخ نیست.')
        if ref.expires_at is None or ref.expires_at <= timezone.now():
            ref.status = 'expired'
            ref.save(update_fields=['status', 'updated_at'])
            audit(user, 'routing.expired', 'referral', ref.pk, property=row, status='expired')
            dispatch(row.pk, user)
            return ref
        handler = user
        offer = row.workflow_events.filter(event='routing.assigned', metadata__entity_id=ref.pk).first()
        office_id = offer.metadata.get('office_id') if offer else None
        if decision == 'accept' and is_self_service(row):
            links = request_expert_links().filter(expert=user)
            if office_id is not None:
                links = links.filter(agency_id=office_id)
            link = links.order_by('id').first()
            if not link or not eligible_referral_link(link, row):
                raise PermissionDenied('عضویت یا دسترسی رسیدگی به این پرونده دیگر فعال نیست.')
            office_id = link.agency_id
        if office_operations_paused(handler):
            raise PermissionDenied('دفتر فعلی بسته است.')
        office_id = office_id or workspace(handler)

    if decision == 'reject':
        ref.status = 'rejected'
        ref.save(update_fields=['status', 'updated_at'])
        audit(user, 'routing.responded', 'referral', ref.pk, property=row, decision=decision, status=target)
        dispatch(row.pk, user)
        return ref

    feature(record_feature(row), handler)
    if handler.role == User.Role.EXPERT:
        require_expert_permission(handler, 'can_manage_' + record_feature(row), office_id)
        if publish:
            require_expert_permission(handler, 'can_publish', office_id)
    if publish and row.kind == 'file':
        require_file_fields(row.data)
    if office_id:
        if not market:
            User.objects.select_for_update().get(pk=office_id)
        require_plan_capacity(office_id, 'files_limit' if row.kind == 'file' else 'requests_limit',
                              PropertyRecord.objects.filter(office_id=office_id, kind=row.kind, archived_at=None).exclude(pk=row.pk))
    ref.status = 'accepted'
    ref.save(update_fields=['status', 'updated_at'])
    row.assigned_expert = None if market else handler
    row.office_id = office_id
    row.publication_state = 'published' if publish else 'draft'
    row.data = {**row.data, 'publicationStatus': row.publication_state}
    row.save(update_fields=['assigned_expert', 'office', 'publication_state', 'data', 'updated_at'])
    touch_contact(row, handler)
    audit(user, 'routing.responded', 'referral', ref.pk, property=row, decision=decision, status=target, office_id=office_id)
    label = 'ملک' if row.kind == 'file' else 'درخواست'
    notify(row.created_by, 'referral', f'{label} شما پذیرفته شد', link=f'/{"files" if row.kind == "file" else "requests"}/{row.pk}')
    return ref

def expire_due(limit=200):
    ids=list(PropertyReferral.objects.filter(status='pending',expires_at__lte=timezone.now()).order_by('expires_at', 'pk').values_list('pk',flat=True)[:limit])
    count=0
    for pk in ids:
        with transaction.atomic():
            candidate=PropertyReferral.objects.get(pk=pk)
            row = PropertyRecord.objects.select_for_update(of=('self',)).get(pk=candidate.property_id)
            ref=PropertyReferral.objects.select_for_update(of=('self',)).get(pk=pk)
            if ref.status!='pending' or ref.expires_at>timezone.now():continue
            if request_is_closed(row):
                cancel_closed_request_referrals(row)
                count += 1
                continue
            ref.status='expired';ref.save(update_fields=['status','updated_at']);audit(None,'routing.expired','referral',ref.pk,property=ref.property,status='expired');dispatch(ref.property_id);count+=1
    if policy()['enabled'] and count < limit:
        # Resume submissions left waiting while automatic routing was disabled.
        waiting = PropertyRecord.objects.filter(
            Q(data__ownerSubmission=True) | Q(data__selfServiceRequest=True),
            publication_state='pending', archived_at=None,
        ).exclude(referrals__status__in=['pending', 'accepted', 'market']).order_by('pk')
        resumed = 0
        for row in waiting.select_related('created_by').iterator(chunk_size=200):
            if request_is_closed(row):
                continue
            dispatch(row.pk)
            resumed += 1
            if resumed >= limit - count:
                break
    return count


def visit_office_id(visit):
    row=visit.slot.property
    if row.office_id:return row.office_id
    expert=row.assigned_expert or visit.slot.expert
    return AgencyExpertLink.objects.filter(expert=expert).order_by('id').values_list('agency_id',flat=True).first()

def visit_candidates(visit):
    office_id=visit_office_id(visit)
    used=set(visit.assignments.values_list('expert_id',flat=True))
    if office_id:
        ids=AgencyExpertLink.objects.filter(agency_id=office_id,expert__role='expert',expert__is_active=True,expert__account_status='active').exclude(
            agency_id__in=paused_offices().values('office_id'),
        ).exclude(expert_id__in=paused_experts().values('pk')).order_by('id').values_list('expert_id',flat=True)
        experts=list(User.objects.filter(pk__in=ids).exclude(pk__in=used))
        order={pk:i for i,pk in enumerate(ids)}
        experts.sort(key=lambda x:(0 if x.pk==visit.slot.expert_id else 1,order.get(x.pk,999999),x.pk))
        return experts
    fallback=visit.slot.expert
    return [fallback] if (fallback.pk not in used and fallback.role=='expert' and fallback.is_active
                          and fallback.account_status=='active' and not office_operations_paused(fallback)) else []

@transaction.atomic
def dispatch_visit(visit_id,actor=None):
    visit=PropertyVisit.objects.select_related('slot__property','slot__expert').select_for_update(of=('self',)).get(pk=visit_id)
    current=visit.assignments.filter(status='pending').first()
    if current:return current
    experts=visit_candidates(visit)
    if not experts:
        visit.assigned_expert=None;visit.expires_at=None
        visit.save(update_fields=['assigned_expert','expires_at','updated_at'])
        audit(actor,'visit.queue.exhausted','visit',visit.pk,property=visit.slot.property,status='unassigned')
        return None
    expert=experts[0];expires=timezone.now()+timedelta(minutes=policy()['response_minutes'])
    assignment=VisitAssignment.objects.create(visit=visit,expert=expert,attempt=visit.assignments.count()+1,expires_at=expires)
    visit.assigned_expert=expert;visit.expires_at=expires;visit.status='pending'
    visit.save(update_fields=['assigned_expert','expires_at','status','updated_at'])
    audit(actor,'visit.queue.assigned','visit_assignment',assignment.pk,property=visit.slot.property,status='pending',attempt=assignment.attempt)
    notify(expert,'visit','درخواست بازدید جدید؛ پیش از تأیید با خریدار تماس بگیرید.',link=f'/visits?visit={visit.pk}')
    return assignment

@transaction.atomic
def respond_visit(visit_id,user,decision):
    if decision not in ('accept','reject'):raise ValidationError('پاسخ بازدید معتبر نیست.')
    visit=PropertyVisit.objects.select_related('slot__property','visitor').select_for_update(of=('self',)).get(pk=visit_id)
    assignment=VisitAssignment.objects.select_for_update(of=('self',)).filter(visit=visit,status='pending').first()
    if not assignment:raise ValidationError('این درخواست بازدید دیگر در صف پاسخ نیست.')
    if not is_superadmin(user) and assignment.expert_id!=user.pk:raise PermissionDenied('این نوبت بازدید متعلق به شما نیست.')
    require_expert_permission(user,'can_manage_visits',visit_office_id(visit))
    if assignment.expires_at<=timezone.now():
        assignment.status='expired';assignment.save(update_fields=['status','updated_at'])
        audit(user,'visit.queue.expired','visit_assignment',assignment.pk,property=visit.slot.property,status='expired')
        dispatch_visit(visit.pk,user)
        return visit
    assignment.status='accepted' if decision=='accept' else 'rejected';assignment.save(update_fields=['status','updated_at'])
    audit(user,'visit.queue.responded','visit_assignment',assignment.pk,property=visit.slot.property,decision=decision,status=assignment.status)
    if decision=='accept':
        visit.assigned_expert_id=assignment.expert_id;visit.status='confirmed';visit.expires_at=None
        visit.save(update_fields=['assigned_expert','status','expires_at','updated_at'])
        if visit.visitor_id:notify(visit.visitor,'visit','درخواست بازدید شما تأیید شد.',link=f'/visits?visit={visit.pk}')
        if visit.slot.property.created_by_id!=visit.visitor_id:
            notify(visit.slot.property.created_by,'visit','یک بازدید برای فایل شما تأیید شد.',link=f'/visits?visit={visit.pk}')
        audit(user,'visit.confirmed','visit',visit.pk,property=visit.slot.property,status='confirmed')
    else:dispatch_visit(visit.pk,user)
    return visit

def expire_visit_due(limit=200):
    ids=list(VisitAssignment.objects.filter(status='pending',expires_at__lte=timezone.now()).values_list('visit_id',flat=True)[:limit]);count=0
    for visit_id in ids:
        with transaction.atomic():
            visit=PropertyVisit.objects.select_for_update(of=('self',)).get(pk=visit_id)
            assignment=VisitAssignment.objects.select_for_update(of=('self',)).filter(visit=visit,status='pending').first()
            if not assignment or assignment.expires_at>timezone.now():continue
            assignment.status='expired';assignment.save(update_fields=['status','updated_at'])
            audit(None,'visit.queue.expired','visit_assignment',assignment.pk,property=visit.slot.property,status='expired')
            dispatch_visit(visit.pk);count+=1
    return count

def calculate_visit_commission(visit):
    total=visit.owner_commission+visit.buyer_commission
    office_id=visit_office_id(visit)
    agreement=ExpertShareAgreement.objects.filter(workspace_id=office_id,expert_id=visit.assigned_expert_id,valid_from__lte=timezone.localdate()).first() if office_id and visit.assigned_expert_id else None
    percent=agreement.share_percent if agreement else 0
    visit.expert_share=(total*percent/100).quantize(__import__('decimal').Decimal('.01'))
    visit.office_share=total-visit.expert_share
    return total
