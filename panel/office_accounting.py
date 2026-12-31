"""Office cash, immutable commissions and tenant-scoped beneficiary settlements."""
import uuid
import hashlib
import json
from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from accounts.models import User
from accounts.office_availability import office_operations_paused
from accounts.professional_profile_api import require_original
from accounts.validators import validate_iranian_mobile
from .finance_api import CENT, clean_entries, money, positive_id
from .models import AgencyExpertLink, FinancialDocument, EstateActivity
from .office_distribution import PAYABLES, allocation_data, distribution, office_name
from .settings_api import envelope, is_superadmin
from .settings_models import PanelSettings
from .workflow_pagination import paginate
from .workflow_services import audit, feature

TAG = 'office_accounting'


def tax_policy():
    data = PanelSettings.objects.filter(pk=1).values_list('data', flat=True).first() or {}
    policy = data.get('office_accounting_policy', {})
    mode = policy.get('tax_mode') if isinstance(policy, dict) else None
    return {'tax_mode': mode if mode in ('included', 'added') else 'included'}


class OfficeAccountingAPIView(APIView):
    def finalize_response(self, request, response, *args, **kwargs):
        result = super().finalize_response(request, response, *args, **kwargs)
        result['Cache-Control'] = 'private, no-store'
        return result


class OfficeAccountingPolicyView(OfficeAccountingAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        require_role(request.user)
        return envelope(tax_policy(), 'تنظیمات مالیات دفتر دریافت شد.')

    @transaction.atomic
    def patch(self, request):
        require_original(request)
        require_role(request.user)
        if not is_superadmin(request.user):
            raise PermissionDenied('تغییر روش مالیات فقط در اختیار سوپرادمین است.')
        data = request.data
        if not isinstance(data, dict) or set(data) != {'tax_mode'} or data['tax_mode'] not in ('included', 'added'):
            raise ValidationError('روش معتبر محاسبهٔ مالیات را انتخاب کنید.')
        row, _ = PanelSettings.objects.select_for_update().get_or_create(pk=1, defaults={'data':{}})
        previous = row.data.get('office_accounting_policy', {})
        row.data = {**row.data, 'office_accounting_policy':{**(previous if isinstance(previous, dict) else {}), **data}}
        row.save(update_fields=['data'])
        audit(request.user, 'finance.office.policy', 'settings', row.pk)
        return envelope(tax_policy(), 'روش مالیات دفتر ذخیره شد.')


def text(value, label, required=False, limit=200):
    if not isinstance(value, str) or len(value.strip()) > limit or required and not value.strip():
        raise ValidationError({label: 'متن معتبر و کامل وارد کنید.'})
    return value.strip()


def require_role(user):
    if not user.is_active or user.role not in ('agency', 'expert') and not is_superadmin(user):
        raise PermissionDenied('حسابداری دفتر برای مدیر دفتر، کارشناس مرتبط و سوپرادمین است.')


def manager(user, office):
    return is_superadmin(user) or user.role == 'agency' and user.pk == office.pk


def office_for(user, value=None, *, write=False):
    require_role(user)
    default = user.pk if user.role == 'agency' else AgencyExpertLink.objects.filter(expert=user).order_by('id').values_list('agency_id', flat=True).first()
    office = get_object_or_404(User, pk=positive_id(value or default), role='agency')
    if not manager(user, office) and not (user.role == 'expert' and AgencyExpertLink.objects.filter(agency=office, expert=user).exists()):
        raise PermissionDenied('این دفتر در محدودهٔ دسترسی شما نیست.')
    if write and (not manager(user, office) or not office.is_active or office_operations_paused(office)):
        raise PermissionDenied('ثبت حسابداری فقط توسط مدیر دفتر فعال یا سوپرادمین انجام می‌شود.')
    return office


def party_details(raw, side, optional=False):
    raw = {} if raw is None and optional else raw
    if not isinstance(raw, dict) or set(raw) - {'name', 'phone', 'referrer', 'commission'}:
        raise ValidationError({side: 'اطلاعات طرف معامله معتبر نیست.'})
    entered = raw.get('commission', '0')
    amount = money('0' if entered is None or entered=='' else entered)
    required = not optional or amount > 0
    name = text(raw.get('name', ''), side, required)
    phone = text(raw.get('phone', ''), side, required)
    if phone:
        try:
            phone = validate_iranian_mobile(phone)
        except Exception:
            raise ValidationError({side: 'شماره موبایل معتبر ۱۱ رقمی وارد کنید.'})
    return {'name':name, 'phone':phone, 'referrer':text(raw.get('referrer', ''), 'معرف'), 'commission':str(amount)}


def posted_docs(office):
    return FinancialDocument.objects.filter(workspace=office, data__office_accounting=True, status='posted')


def commission_data(row, receipts, settlements, viewer=None, transfers=()):
    owner = sum((r.amount for r in receipts if r.data.get('side')=='owner'), Decimal(0))
    customer = sum((r.amount for r in receipts if r.data.get('side')=='customer'), Decimal(0))
    allocations = allocation_data(row, owner+customer, settlements, transfers)
    visible = allocations if viewer is None else [a for a in allocations if a['kind']=='expert' and a['beneficiary_id']==viewer.pk]
    experts = [a for a in visible if a['kind']=='expert']
    expert_ids = {a['beneficiary_id'] for a in experts}
    result = {'id':row.pk, 'title':row.description, 'created_at':row.created_at.isoformat(),
        'date':row.data.get('date'), 'activity_id':row.activity_id, 'distribution_version':row.data.get('distribution_version',1),
        'expert_id':experts[0]['beneficiary_id'] if experts else None, 'expert_name':'، '.join(a['name'] for a in experts),
        'owner':row.data['owner'], 'customer':row.data['customer'],
        'amount':str(row.amount), 'commission_amount':str(row.calculation.get('commission_amount',row.amount)),
        'owner_received':str(owner), 'customer_received':str(customer), 'received':str(owner+customer),
        'outstanding':str(row.amount-owner-customer), 'allocations':visible,
        'transfers':[{'id':t.pk,'amount':str(t.amount),'source_key':t.data['source_key'],
            'source_name':t.data['source_name'],'target_key':t.data['target_key'],'target_name':t.data['target_allocation']['name'],
            'reason':t.data['reason'],'created_at':t.created_at.isoformat(),'actor_id':t.created_by_id}
            for t in transfers if viewer is None or t.data['source_key']==f'expert:{viewer.pk}' or t.data['target_key']==f'expert:{viewer.pk}'],
        'receipts':[{'id':r.pk, 'side':r.data.get('side'), 'amount':str(r.amount), 'date':r.data.get('date'),
                     'reference':r.data.get('reference','')} for r in receipts],
        'settlements':[{'id':r.pk, 'amount':str(r.amount), 'date':r.data.get('date'),
                        'allocation_key':r.data.get('allocation_key',f"expert:{row.data.get('expert_id')}"),
                        'name':r.data.get('beneficiary_name',row.data.get('expert_name','')),
                        'reference':r.data.get('reference','')} for r in settlements
                       if viewer is None or r.data.get('beneficiary_kind','expert')=='expert' and r.data.get('expert_id') in expert_ids]}
    for field, source in [('expert_share','amount'),('expert_earned','earned'),('expert_paid','paid'),('expert_balance','balance')]:
        result[field] = str(sum((Decimal(a[source]) for a in experts), Decimal(0)))
    if viewer is None:
        result.update(tax_mode=row.data.get('tax_mode','included'), share_mode=row.data.get('share_mode'), share_value=row.data.get('share_value'))
        for kind in ('office','tax','partner_office','unallocated'):
            for suffix,source in [('share','amount'),('earned','earned'),('paid','paid'),('balance','balance')]:
                result[f'{kind}_{suffix}'] = str(sum((Decimal(a[source]) for a in visible if a['kind']==kind),Decimal(0)))
    return result


def commission_rows(office, user):
    invoices = list(posted_docs(office).filter(kind='invoice'))
    managed = manager(user, office)
    if not managed:
        transferred_ids=posted_docs(office).filter(kind='share_transfer',data__target_key=f'expert:{user.pk}').values_list('data__commission_id',flat=True)
        invoices = [row for row in invoices if any(a['kind']=='expert' and a['beneficiary_id']==user.pk
                    for a in allocation_data(row,Decimal(0),[])) or row.pk in transferred_ids]
    children = list(posted_docs(office).filter(kind__in=['payment','settlement','share_transfer'], data__commission_id__in=[r.pk for r in invoices]))
    grouped = {}
    for child in children:
        grouped.setdefault(child.data['commission_id'], {'payment':[],'settlement':[],'share_transfer':[]})[child.kind].append(child)
    return [commission_data(row, grouped.get(row.pk,{}).get('payment',[]), grouped.get(row.pk,{}).get('settlement',[]),
                            None if managed else user,grouped.get(row.pk,{}).get('share_transfer',[])) for row in invoices]


def operation_date(raw):
    from .finance_api import parse_date
    value = parse_date(str(raw or timezone.localdate()))
    if not value:
        raise ValidationError('تاریخ معتبر وارد کنید.')
    return value.isoformat()


def operation_key(raw):
    try:
        return uuid.UUID(str(raw))
    except (ValueError, TypeError, AttributeError):
        raise ValidationError('شناسهٔ تکرارناپذیری معتبر لازم است.')


def input_signature(payload):
    try:
        raw = json.dumps({k:v for k,v in payload.items() if k!='idempotency_key'}, sort_keys=True, separators=(',',':'), ensure_ascii=False, allow_nan=False)
    except (ValueError,TypeError):
        raise ValidationError('اطلاعات عملیات مالی معتبر نیست.')
    return hashlib.sha256(raw.encode()).hexdigest()


def existing_operation(key, office, kind, commission=None, payload=None):
    row = FinancialDocument.objects.filter(idempotency_key=key).first()
    if row and (row.workspace_id!=office.pk or row.kind!=kind or row.data.get(TAG) is not True or row.data.get('commission_id')!=commission):
        raise ValidationError('شناسهٔ عملیات قبلاً برای ثبت دیگری استفاده شده است.')
    if row and payload is not None and row.data.get('request_fingerprint') and row.data['request_fingerprint']!=input_signature(payload):
        raise ValidationError('این شناسه قبلاً با اطلاعات دیگری ثبت شده است؛ ثبت قبلی را بررسی کنید.')
    return row


def create_document(request, office, kind, amount, description, data, key, *, calculation=None, activity=None, accounts=None):
    debit, credit = accounts or {'invoice':('receivables','commission_income'), 'payment':('cash','receivables'),
        'income':('cash','office_other_income'), 'expense':('office_expenses','cash'),
        'settlement':('expert_payable','cash'),'share_transfer':('expert_payable','commission_income'), 'share_accrual':('commission_income','expert_payable')}[kind]
    entries = clean_entries([{'account':debit, 'debit':str(amount), 'credit':'0.00'},
                             {'account':credit, 'debit':'0.00', 'credit':str(amount)}], amount, kind)
    row = FinancialDocument.objects.create(workspace=office, created_by=request.user, approved_by=request.user,
        kind=kind, direction='debit' if kind in ('invoice','payment','income') else 'credit', amount=amount,
        description=description, entries=entries, calculation=calculation or {}, activity=activity,
        data={TAG:True, **data}, idempotency_key=key, status='posted', posted_at=timezone.now())
    audit(request.user, 'finance.office.'+kind, 'financial_document', row.pk, status='posted')
    return row


class OfficeAccountingView(OfficeAccountingAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        feature('finance'); require_role(request.user)
        if request.query_params.get('options')=='true':
            offices = User.objects.filter(role='agency').select_related('agency_profile')
            if request.user.role=='agency' and not is_superadmin(request.user):
                offices = offices.filter(pk=request.user.pk)
            elif not is_superadmin(request.user):
                offices = offices.filter(pk__in=AgencyExpertLink.objects.filter(expert=request.user).values('agency_id'))
            return envelope({'offices':[{'id':r.pk,'name':office_name(r)} for r in offices.order_by('pk')]})
        office = office_for(request.user, request.query_params.get('workspace_id'))
        managed = manager(request.user, office)
        view = request.query_params.get('view','commissions')
        if view not in ('commissions','expenses','experts','incomes'):
            raise ValidationError('نوع فهرست معتبر نیست.')
        commissions = commission_rows(office, request.user)
        expenses = list(posted_docs(office).filter(kind='expense')) if managed else []
        incomes = list(posted_docs(office).filter(kind='income')) if managed else []
        fields = [('commission_total','commission_amount'),('received','received'),('outstanding','outstanding'),
                  ('owner_received','owner_received'),('customer_received','customer_received'),
                  ('expert_share','expert_share'),('expert_earned','expert_earned'),('expert_paid','expert_paid'),('expert_balance','expert_balance')]
        if managed:
            fields += [(f'{kind}_{suffix}',f'{kind}_{suffix}') for kind in ('office','tax','partner_office','unallocated') for suffix in ('share','earned','paid','balance')]
        totals = {key:sum((Decimal(row.get(field,'0')) for row in commissions),Decimal(0)) for key,field in fields}
        if managed:
            totals['expenses'] = sum((r.amount for r in expenses),Decimal(0))
            totals['incomes'] = sum((r.amount for r in incomes),Decimal(0))
            totals['shares_paid'] = sum((Decimal(a['paid']) for row in commissions for a in row['allocations']),Decimal(0))
            totals['cash_balance'] = totals['received']+totals['incomes']-totals['expenses']-totals['shares_paid']
        experts = {}
        for row in commissions:
            for allocation in row['allocations']:
                if allocation['kind']!='expert':continue
                expert = experts.setdefault(allocation['beneficiary_id'], {'id':allocation['beneficiary_id'], 'name':allocation['name'],
                    'count':0, 'share':Decimal(0), 'earned':Decimal(0), 'received':Decimal(0), 'balance':Decimal(0)})
                expert['count'] += 1
                for key,source in [('share','amount'),('earned','earned'),('received','paid'),('balance','balance')]:
                    expert[key] += Decimal(allocation[source])
        expert_rows = [{**r,**{k:str(r[k]) for k in ('share','earned','received','balance')}} for r in experts.values()]
        links = AgencyExpertLink.objects.filter(agency=office, expert__role='expert', expert__is_active=True).select_related('expert')
        from .commission_agreements import offer_for
        options = [{'id':r.expert_id,'name':r.expert.full_name or r.expert.phone,
                    'commission_offer':offer_for(office.pk,r.expert_id)} for r in links] if managed else []
        partners = [{'id':r.pk,'name':getattr(getattr(r,'agency_profile',None),'agency_name','') or r.full_name or f'دفتر شماره {r.pk}'} for r in User.objects.filter(role='agency',is_active=True).exclude(pk=office.pk).select_related('agency_profile').order_by('pk')] if managed else []
        rows = commissions if view=='commissions' else expert_rows if view=='experts' else [
            {'id':r.pk,'title':r.description,'amount':str(r.amount),'category':r.data['category'],
             'payee':r.data.get('payee',''),'date':r.data['date'],'reference':r.data.get('reference','')} for r in (incomes if view=='incomes' else expenses)]
        search = request.query_params.get('search','').strip()
        if len(search)>200:raise ValidationError('جستجو حداکثر ۲۰۰ حرف باشد.')
        if search:rows = [r for r in rows if search.casefold() in str(r).casefold()]
        return envelope({**paginate(rows,request),'summary':{k:str(v) for k,v in totals.items()},'experts':options,
                         'partner_offices':partners,'can_manage':managed,'workspace_id':office.pk,**tax_policy()})

    @transaction.atomic
    def post(self, request):
        feature('finance'); require_original(request)
        d = request.data
        if not isinstance(d,dict):raise ValidationError('اطلاعات ثبت باید یک شیء معتبر باشد.')
        office = office_for(request.user,d.get('workspace_id'),write=True)
        User.objects.select_for_update().get(pk=office.pk)
        kind = d.get('kind')
        if kind not in ('expense','income','commission'):raise ValidationError('نوع ثبت معتبر نیست.')
        allowed = {'kind','workspace_id','idempotency_key','title','date','category','payee','reference','amount',
                   'owner','customer','expert_id','share_mode','share_value','activity_id','allocations','expected_tax_mode'}
        if set(d)-allowed:raise ValidationError('فیلد حسابداری معتبر نیست.')
        key = operation_key(d.get('idempotency_key'))
        old = existing_operation(key,office,'invoice' if kind=='commission' else kind,payload=d)
        if old:return envelope({'id':old.pk}, 'این عملیات قبلاً ثبت شده است.')
        title = text(d.get('title',''),'شرح',True,500);when = operation_date(d.get('date'))
        if kind in ('expense','income'):
            row = create_document(request,office,kind,money(d.get('amount'),True),title,
                {'request_fingerprint':input_signature(d),'date':when,'category':text(d.get('category',''),'دسته‌بندی',True),
                 'payee':text(d.get('payee',''),'طرف حساب'),'reference':text(d.get('reference',''),'شماره پیگیری')},key)
        else:
            expanded = 'allocations' in d
            if expanded and any(k in d for k in ('expert_id','share_mode','share_value')):
                raise ValidationError('دو قالب مختلف تقسیم کمیسیون را هم‌زمان ارسال نکنید.')
            owner,customer = party_details(d.get('owner'),'مالک / فروشنده',expanded),party_details(d.get('customer'),'خریدار / مستأجر',expanded)
            amount = money(Decimal(owner['commission'])+Decimal(customer['commission']),True)
            data = {'request_fingerprint':input_signature(d),'date':when,'owner':owner,'customer':customer}
            if expanded:
                policy = tax_policy()
                if d.get('expected_tax_mode')!=policy['tax_mode']:
                    raise ValidationError('روش مالیات تغییر کرده است؛ اطلاعات حسابداری را بازخوانی و مبالغ جدید را بررسی کنید.')
                allocations,total,tax = distribution(office,amount,d['allocations'],policy['tax_mode'])
                owner_tax = (tax*Decimal(owner['commission'])/amount).quantize(CENT,ROUND_HALF_UP) if policy['tax_mode']=='added' else Decimal(0)
                customer_tax = tax-owner_tax if policy['tax_mode']=='added' else Decimal(0)
                owner.update(tax=str(owner_tax),due=str(Decimal(owner['commission'])+owner_tax))
                customer.update(tax=str(customer_tax),due=str(Decimal(customer['commission'])+customer_tax))
                data.update(distribution_version=2,allocations=allocations,**policy)
                calculation = {kind+'_share':str(sum((Decimal(a['amount']) for a in allocations if a['kind']==kind),Decimal(0))) for kind in ('expert','office','tax','partner_office','unallocated')}
                calculation['commission_amount']=str(amount)
                amount = total
            else:
                expert = get_object_or_404(AgencyExpertLink.objects.select_related('expert'),agency=office,
                    expert_id=positive_id(d.get('expert_id')),expert__role='expert',expert__is_active=True).expert
                mode,value = d.get('share_mode'),money(d.get('share_value'))
                if mode not in ('amount','percent') or mode=='percent' and value>100:raise ValidationError('نوع سهم یا درصد کارشناس معتبر نیست.')
                share = (amount*value/100).quantize(CENT,ROUND_HALF_UP) if mode=='percent' else value
                if share>amount:raise ValidationError('سهم کارشناس نباید بیشتر از کمیسیون باشد.')
                data.update(expert_id=expert.pk,expert_name=expert.full_name or expert.phone,share_mode=mode,share_value=str(value))
                calculation = {'expert_share':str(share),'office_share':str(amount-share)}
            activity = get_object_or_404(EstateActivity,pk=positive_id(d['activity_id']),kind='contracts',office=office) if d.get('activity_id') else None
            row = create_document(request,office,'invoice',amount,title,data,key,calculation=calculation,activity=activity)
        return envelope({'id':row.pk}, {'commission':'پروندهٔ کمیسیون ثبت شد.','expense':'هزینهٔ دفتر ثبت شد.','income':'ورودی مالی دفتر ثبت شد.'}[kind], code=201)


class OfficeCommissionOperationView(OfficeAccountingAPIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk, operation):
        feature('finance');require_original(request)
        row = get_object_or_404(FinancialDocument,pk=pk,kind='invoice',data__office_accounting=True)
        office_for(request.user,row.workspace_id,write=True)
        User.objects.select_for_update().get(pk=row.workspace_id)
        row = FinancialDocument.objects.select_for_update().get(pk=pk)
        if row.status!='posted':raise ValidationError('پروندهٔ کمیسیون فعال نیست.')
        d = request.data
        if not isinstance(d,dict) or set(d)-{'amount','side','date','reference','idempotency_key','allocation_key'} or operation not in ('receive','settle'):
            raise ValidationError('عملیات معتبر نیست.')
        kind = 'payment' if operation=='receive' else 'settlement'
        key = operation_key(d.get('idempotency_key'))
        old = existing_operation(key,row.workspace,kind,row.pk,payload=d)
        if old:
            if str(money(d.get('amount'),True))!=str(old.amount) or (operation=='receive' and d.get('side')!=old.data.get('side')) or (operation=='settle' and d.get('allocation_key',old.data.get('allocation_key'))!=old.data.get('allocation_key')):
                raise ValidationError('شناسهٔ عملیات برای مبلغ یا دریافت‌کنندهٔ دیگری استفاده شده است.')
            return envelope({'id':old.pk}, 'این عملیات قبلاً ثبت شده است.')
        amount = money(d.get('amount'),True)
        children = list(posted_docs(row.workspace).filter(data__commission_id=row.pk))
        payments=[r for r in children if r.kind=='payment'];settlements=[r for r in children if r.kind=='settlement']
        transfers=[r for r in children if r.kind=='share_transfer']
        current = commission_data(row,payments,settlements,transfers=transfers)
        metadata = {'request_fingerprint':input_signature(d),'commission_id':row.pk,'date':operation_date(d.get('date')),'reference':text(d.get('reference',''),'شماره پیگیری')}
        accounts = None
        if operation=='receive':
            side = d.get('side')
            if side not in ('owner','customer'):raise ValidationError('طرف پرداخت‌کننده را انتخاب کنید.')
            if d.get('allocation_key') is not None:raise ValidationError('برای دریافت وجه، فقط طرف پرداخت‌کننده را انتخاب کنید.')
            if amount>Decimal(row.data[side].get('due',row.data[side]['commission']))-Decimal(current[side+'_received']):
                raise ValidationError('دریافتی از ماندهٔ این طرف بیشتر است.')
            metadata.update(side=side,invoice_id=row.pk)
        else:
            allocations = current['allocations']
            selected = d.get('allocation_key')
            if selected is None and row.data.get('distribution_version')!=2:selected=allocations[0]['key']
            allocation = next((a for a in allocations if a['key']==selected and a['can_settle']),None)
            if not allocation:raise ValidationError('دریافت‌کنندهٔ سهم را انتخاب کنید.')
            if amount>Decimal(allocation['balance']):raise ValidationError('پرداخت نباید بیشتر از سهم قابل پرداخت حاصل از وصول باشد.')
            metadata.update(allocation_key=allocation['key'],beneficiary_kind=allocation['kind'],beneficiary_id=allocation['beneficiary_id'],beneficiary_name=allocation['name'])
            if allocation['kind']=='expert':metadata['expert_id']=allocation['beneficiary_id']
            accounts = (PAYABLES.get(allocation['kind'],'office_withdrawals'),'cash')
        result = create_document(request,row.workspace,kind,amount,
            ('دریافت کمیسیون: ' if operation=='receive' else 'پرداخت سهم: ')+row.description,metadata,key,activity=row.activity,accounts=accounts)
        if operation=='receive':
            updated=allocation_data(row,Decimal(current['received'])+amount,settlements,transfers)
            for before,after in zip(current['allocations'],updated):
                accrued = Decimal(after['earned'])-Decimal(before['earned'])
                if accrued>0 and after['kind'] in PAYABLES:
                    create_document(request,row.workspace,'share_accrual',accrued,'شناسایی سهم: '+row.description,
                        {'commission_id':row.pk,'receipt_id':result.pk,'allocation_key':after['key'],
                         'beneficiary_kind':after['kind'],'beneficiary_id':after['beneficiary_id'],
                         **({'expert_id':after['beneficiary_id']} if after['kind']=='expert' else {})},
                        uuid.uuid4(),activity=row.activity,accounts=('commission_income',PAYABLES[after['kind']]))
        return envelope({'id':result.pk}, 'دریافت کمیسیون ثبت شد.' if operation=='receive' else 'پرداخت سهم ثبت شد.', code=201)
