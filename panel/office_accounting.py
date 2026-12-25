"""Office costs, two-sided commissions and cash receipts on the existing journal."""
import uuid
from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from accounts.models import User
from accounts.validators import validate_iranian_mobile
from .finance_api import CENT, can_finance, clean_entries, money, positive_id
from .models import AgencyExpertLink, FinancialDocument, EstateActivity
from .settings_api import envelope, is_superadmin
from .workflow_pagination import paginate
from .workflow_services import audit, feature, workspace, workspaces

TAG = 'office_accounting'


def text(value, label, required=False, limit=200):
    if not isinstance(value, str) or len(value.strip()) > limit or required and not value.strip():
        raise ValidationError({label: 'متن معتبر و کامل وارد کنید.'})
    return value.strip()


def office_for(user, value=None, *, write=False):
    ws = positive_id(value or workspace(user))
    office = get_object_or_404(User, pk=ws, role='agency', is_active=True)
    if write:
        can_finance(user, office.pk)
    elif not is_superadmin(user) and office.pk != user.pk:
        if user.role != 'expert' or not AgencyExpertLink.objects.filter(agency=office, expert=user).exists():
            can_finance(user, office.pk)
    return office


def manager(user, office):
    try:
        can_finance(user, office.pk)
        return True
    except PermissionDenied:
        return False


def party_details(raw, side):
    if not isinstance(raw, dict) or set(raw) - {'name', 'phone', 'referrer', 'commission'}:
        raise ValidationError({side: 'اطلاعات طرف معامله معتبر نیست.'})
    name = text(raw.get('name', ''), side, True)
    phone = text(raw.get('phone', ''), side, True)
    try:
        phone = validate_iranian_mobile(phone)
    except Exception:
        raise ValidationError({side: 'شماره موبایل معتبر ۱۱ رقمی وارد کنید.'})
    return {'name': name, 'phone': phone, 'referrer': text(raw.get('referrer', ''), 'معرف'),
            'commission': str(money(raw.get('commission', '0')))}


def posted_docs(office):
    return FinancialDocument.objects.filter(workspace=office, data__office_accounting=True, status='posted')


def commission_data(row, receipts, settlements):
    owner = sum((r.amount for r in receipts if r.data.get('side') == 'owner'), Decimal(0))
    customer = sum((r.amount for r in receipts if r.data.get('side') == 'customer'), Decimal(0))
    collected = owner + customer
    share = Decimal(row.calculation['expert_share'])
    earned = min(share, (collected * share / row.amount).quantize(CENT, ROUND_HALF_UP))
    paid = sum((r.amount for r in settlements), Decimal(0))
    return {'id': row.pk, 'title': row.description, 'created_at': row.created_at.isoformat(),
            'activity_id': row.activity_id, 'expert_id': row.data['expert_id'],
            'expert_name': row.data['expert_name'], 'owner': row.data['owner'],
            'customer': row.data['customer'], 'share_mode': row.data['share_mode'],
            'share_value': row.data['share_value'], 'amount': str(row.amount),
            'owner_received': str(owner), 'customer_received': str(customer),
            'received': str(collected), 'outstanding': str(row.amount - collected),
            'expert_share': str(share), 'expert_earned': str(earned),
            'expert_paid': str(paid), 'expert_balance': str(max(Decimal(0), earned - paid)),
            'receipts': [{'id': r.pk, 'side': r.data.get('side'), 'amount': str(r.amount),
                          'date': r.data.get('date'), 'reference': r.data.get('reference', '')} for r in receipts],
            'settlements': [{'id': r.pk, 'amount': str(r.amount), 'date': r.data.get('date'),
                             'reference': r.data.get('reference', '')} for r in settlements]}


def commission_rows(office, user):
    qs = posted_docs(office).filter(kind='invoice')
    if not manager(user, office):
        qs = qs.filter(data__expert_id=user.pk)
    invoices = list(qs)
    children = list(posted_docs(office).filter(kind__in=['payment', 'settlement'], data__commission_id__in=[r.pk for r in invoices]))
    grouped = {}
    for row in children:
        grouped.setdefault(row.data['commission_id'], {'payment': [], 'settlement': []})[row.kind].append(row)
    return [commission_data(row, grouped.get(row.pk, {}).get('payment', []),
                            grouped.get(row.pk, {}).get('settlement', [])) for row in invoices]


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


def existing_operation(key, office, kind, commission=None):
    row = FinancialDocument.objects.filter(idempotency_key=key).first()
    if row:
        if row.workspace_id != office.pk or row.kind != kind or row.data.get(TAG) is not True or row.data.get('commission_id') != commission:
            raise ValidationError('شناسهٔ عملیات قبلاً برای ثبت دیگری استفاده شده است.')
    return row


def create_document(request, office, kind, amount, description, data, key, *, calculation=None, activity=None, party=None):
    account = {'invoice': ('receivables', 'commission_income'), 'payment': ('cash', 'receivables'),
               'expense': ('office_expenses', 'cash'), 'settlement': ('expert_payable', 'cash'),
               'share_accrual': ('commission_income', 'expert_payable')}[kind]
    entries = clean_entries([{'account': account[0], 'debit': str(amount), 'credit': '0.00'},
                             {'account': account[1], 'debit': '0.00', 'credit': str(amount)}], amount, kind)
    row = FinancialDocument.objects.create(workspace=office, created_by=request.user, approved_by=request.user,
        kind=kind, direction='debit' if kind in ('invoice', 'payment') else 'credit', amount=amount,
        description=description, entries=entries, calculation=calculation or {},
        activity=activity, party=party, data={TAG: True, **data}, idempotency_key=key,
        status='posted', posted_at=timezone.now())
    audit(request.user, 'finance.office.' + kind, 'financial_document', row.pk, status='posted')
    return row


class OfficeAccountingView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        feature('finance')
        if request.user.role not in ('agency', 'expert', 'superadmin') and not is_superadmin(request.user):
            can_finance(request.user)
        if request.query_params.get('options') == 'true':
            offices = User.objects.filter(role='agency', is_active=True).select_related('agency_profile')
            if not is_superadmin(request.user):
                offices = offices.filter(pk__in=workspaces(request.user))
            return envelope({'offices': [{'id': r.pk, 'name': getattr(getattr(r, 'agency_profile', None), 'agency_name', '') or r.full_name or r.phone} for r in offices.order_by('pk')]})
        office = office_for(request.user, request.query_params.get('workspace_id'))
        managed = manager(request.user, office)
        if request.query_params.get('view', 'commissions') not in ('commissions', 'expenses', 'experts'):
            raise ValidationError('نوع فهرست معتبر نیست.')
        commissions = commission_rows(office, request.user)
        expenses = list(posted_docs(office).filter(kind='expense')) if managed else []
        totals = {key: sum((Decimal(row[field]) for row in commissions), Decimal(0)) for key, field in
                  [('commission_total', 'amount'), ('received', 'received'), ('outstanding', 'outstanding'),
                   ('expert_share', 'expert_share'), ('expert_earned', 'expert_earned'), ('expert_paid', 'expert_paid'),
                   ('expert_balance', 'expert_balance')]}
        totals['expenses'] = sum((row.amount for row in expenses), Decimal(0))
        totals['cash_balance'] = totals['received'] - totals['expenses'] - totals['expert_paid']
        experts = {}
        for row in commissions:
            expert = experts.setdefault(row['expert_id'], {'id': row['expert_id'], 'name': row['expert_name'],
                'count': 0, 'share': Decimal(0), 'earned': Decimal(0), 'received': Decimal(0), 'balance': Decimal(0)})
            expert['count'] += 1
            for key, field in [('share', 'expert_share'), ('earned', 'expert_earned'), ('received', 'expert_paid'), ('balance', 'expert_balance')]:
                expert[key] += Decimal(row[field])
        expert_rows = [{**r, **{key: str(r[key]) for key in ('share', 'earned', 'received', 'balance')}} for r in experts.values()]
        links = AgencyExpertLink.objects.filter(agency=office, expert__role='expert', expert__is_active=True).select_related('expert')
        options = [{'id': r.expert_id, 'name': r.expert.full_name or r.expert.phone} for r in links] if managed else []
        view = request.query_params.get('view', 'commissions')
        rows = commissions if view == 'commissions' else expert_rows if view == 'experts' else [
            {'id': r.pk, 'title': r.description, 'amount': str(r.amount), 'category': r.data['category'],
             'payee': r.data.get('payee', ''), 'date': r.data['date'], 'reference': r.data.get('reference', '')} for r in expenses]
        search = request.query_params.get('search', '').strip()
        if len(search) > 200:
            raise ValidationError('جستجو حداکثر ۲۰۰ حرف باشد.')
        if search:
            rows = [r for r in rows if search.casefold() in str(r).casefold()]
        return envelope({**paginate(rows, request), 'summary': {k: str(v) for k, v in totals.items()},
                         'experts': options, 'can_manage': managed, 'workspace_id': office.pk})

    @transaction.atomic
    def post(self, request):
        feature('finance')
        d = request.data
        if not isinstance(d, dict):
            raise ValidationError('اطلاعات ثبت باید یک شیء معتبر باشد.')
        office = office_for(request.user, d.get('workspace_id'), write=True)
        User.objects.select_for_update().get(pk=office.pk)
        kind = d.get('kind')
        if kind not in ('expense', 'commission'):
            raise ValidationError('نوع ثبت معتبر نیست.')
        allowed = {'kind', 'workspace_id', 'idempotency_key', 'title', 'date', 'category', 'payee', 'reference',
                   'amount', 'owner', 'customer', 'expert_id', 'share_mode', 'share_value', 'activity_id'}
        if set(d) - allowed:
            raise ValidationError('فیلد حسابداری معتبر نیست.')
        key = operation_key(d.get('idempotency_key'))
        old = existing_operation(key, office, 'invoice' if kind == 'commission' else kind)
        if old:
            return envelope({'id': old.pk}, code=200)
        title = text(d.get('title', ''), 'شرح', True, 500)
        when = operation_date(d.get('date'))
        if kind == 'expense':
            row = create_document(request, office, 'expense', money(d.get('amount'), True), title,
                {'date': when, 'category': text(d.get('category', ''), 'دستهٔ هزینه', True),
                 'payee': text(d.get('payee', ''), 'دریافت‌کننده'), 'reference': text(d.get('reference', ''), 'شماره پیگیری')}, key)
        else:
            owner, customer = party_details(d.get('owner'), 'مالک / فروشنده'), party_details(d.get('customer'), 'خریدار / مستأجر')
            amount = money(Decimal(owner['commission']) + Decimal(customer['commission']), True)
            expert = get_object_or_404(AgencyExpertLink.objects.select_related('expert'), agency=office,
                expert_id=positive_id(d.get('expert_id')), expert__role='expert', expert__is_active=True).expert
            mode = d.get('share_mode')
            value = money(d.get('share_value'))
            if mode not in ('amount', 'percent') or mode == 'percent' and value > 100:
                raise ValidationError('نوع سهم یا درصد کارشناس معتبر نیست.')
            share = (amount * value / 100).quantize(CENT, ROUND_HALF_UP) if mode == 'percent' else value
            if share > amount:
                raise ValidationError('سهم کارشناس نباید بیشتر از کمیسیون باشد.')
            activity = None
            if d.get('activity_id'):
                activity = get_object_or_404(EstateActivity, pk=positive_id(d['activity_id']), kind='contracts', office=office)
            row = create_document(request, office, 'invoice', amount, title,
                {'date': when, 'owner': owner, 'customer': customer, 'expert_id': expert.pk,
                 'expert_name': expert.full_name or expert.phone, 'share_mode': mode, 'share_value': str(value)}, key,
                calculation={'expert_share': str(share), 'office_share': str(amount - share)}, activity=activity)
        return envelope({'id': row.pk}, code=201)


class OfficeCommissionOperationView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk, operation):
        feature('finance')
        row = get_object_or_404(FinancialDocument, pk=pk, kind='invoice', data__office_accounting=True)
        can_finance(request.user, row.workspace_id)
        User.objects.select_for_update().get(pk=row.workspace_id)
        row = FinancialDocument.objects.select_for_update().get(pk=pk)
        if row.status != 'posted':
            raise ValidationError('پروندهٔ کمیسیون فعال نیست.')
        d = request.data
        if not isinstance(d, dict):
            raise ValidationError('اطلاعات عملیات معتبر نیست.')
        if set(d) - {'amount', 'side', 'date', 'reference', 'idempotency_key'} or operation not in ('receive', 'settle'):
            raise ValidationError('عملیات معتبر نیست.')
        kind = 'payment' if operation == 'receive' else 'settlement'
        key = operation_key(d.get('idempotency_key'))
        old = existing_operation(key, row.workspace, kind, row.pk)
        if old:
            return envelope({'id': old.pk})
        amount = money(d.get('amount'), True)
        children = list(posted_docs(row.workspace).filter(data__commission_id=row.pk))
        current = commission_data(row, [r for r in children if r.kind == 'payment'], [r for r in children if r.kind == 'settlement'])
        metadata = {'commission_id': row.pk, 'expert_id': row.data['expert_id'], 'date': operation_date(d.get('date')),
                    'reference': text(d.get('reference', ''), 'شماره پیگیری')}
        if operation == 'receive':
            side = d.get('side')
            if side not in ('owner', 'customer'):
                raise ValidationError('طرف پرداخت‌کننده را انتخاب کنید.')
            if amount > Decimal(row.data[side]['commission']) - Decimal(current[side + '_received']):
                raise ValidationError('دریافتی از ماندهٔ این طرف بیشتر است.')
            metadata.update(side=side, invoice_id=row.pk)
        elif amount > Decimal(current['expert_balance']):
            raise ValidationError('پرداخت به کارشناس نباید بیشتر از سهم قابل پرداخت حاصل از وصول باشد.')
        result = create_document(request, row.workspace, kind, amount,
            ('دریافت کمیسیون: ' if operation == 'receive' else 'پرداخت سهم کارشناس: ') + row.description,
            metadata, key, activity=row.activity)
        if operation == 'receive':
            share = Decimal(row.calculation['expert_share'])
            earned = min(share, ((Decimal(current['received']) + amount) * share / row.amount).quantize(CENT, ROUND_HALF_UP))
            accrued = earned - Decimal(current['expert_earned'])
            if accrued > 0:
                create_document(request, row.workspace, 'share_accrual', accrued,
                    'شناسایی سهم کارشناس: ' + row.description,
                    {'commission_id': row.pk, 'receipt_id': result.pk, 'expert_id': row.data['expert_id']},
                    uuid.uuid4(), activity=row.activity)
        return envelope({'id': result.pk}, code=201)
