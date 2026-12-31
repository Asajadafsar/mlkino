"""Snapshot commission allocations and exact, monotone collected entitlements."""
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction

from rest_framework.exceptions import ValidationError
from accounts.models import User
from .finance_api import CENT, money, positive_id
from .models import AgencyExpertLink

KINDS = ('expert', 'office', 'tax', 'partner_office')
LABELS = {'expert': 'کارشناس', 'office': 'دفتر اصلی', 'tax': 'مالیات',
          'partner_office': 'دفتر همکار', 'unallocated': 'تخصیص‌نیافته'}
PAYABLES = {'expert': 'expert_payable', 'tax': 'tax_payable', 'partner_office': 'partner_office_payable'}


def collected_shares(allocations, collected):
    """D'Hondt allocation of cents: conserved totals and no declining earned share.

    Start with proportional lower quotas; fewer than N cents remain. Allocate
    those by exact rational priority. This is the same fixed priority sequence
    for every collected total, so a later receipt cannot reduce an entitlement.
    """
    weights = [int(Decimal(row['amount']) / CENT) for row in allocations]
    total, count = sum(weights), int(collected / CENT)
    if count < 0 or count > total:
        raise ValidationError('جمع وصول از مبلغ پرونده بیشتر است.')
    if not total:
        return [Decimal(0) for _ in weights]
    earned = [count * weight // total for weight in weights]
    for _ in range(count - sum(earned)):
        index = max((i for i, weight in enumerate(weights) if earned[i] < weight),
                    key=lambda i: (Fraction(weights[i], earned[i] + 1), -i))
        earned[index] += 1
    return [Decimal(value) * CENT for value in earned]


def office_name(office):
    profile = getattr(office, 'agency_profile', None)
    return getattr(profile, 'agency_name', '') or office.full_name or office.phone


def distribution(office, commission, raw, tax_mode='included'):
    if tax_mode not in ('included', 'added'):
        raise ValidationError('روش محاسبهٔ مالیات معتبر نیست.')
    if not isinstance(raw, list) or len(raw) > 50:
        raise ValidationError('حداکثر ۵۰ ردیف سهم معتبر وارد کنید.')
    allocated, seen = [], set()
    for item in raw:
        if not isinstance(item, dict) or set(item) - {'kind','beneficiary_id','mode','value','agreement_version'}:
            raise ValidationError('ردیف سهم معتبر نیست.')
        kind, mode = item.get('kind'), item.get('mode')
        if kind not in KINDS or mode not in ('percent','amount','agreement') or mode=='agreement' and kind!='expert':
            raise ValidationError('نوع سهم و روش محاسبه را مشخص کنید.')
        agreement_snapshot = None
        if mode=='agreement':
            from .commission_agreements import offer_for
            agreement_snapshot=offer_for(office.pk,positive_id(item.get('beneficiary_id')))
            if agreement_snapshot['percent'] is None or item.get('agreement_version')!=agreement_snapshot['version']:
                raise ValidationError('توافق کمیسیون کارشناس تغییر کرده یا تنظیم نشده است؛ اطلاعات را بازخوانی کنید.')
            value=Decimal(agreement_snapshot['percent'])
        else:
            value=money(item.get('value'))
        if mode in ('percent','agreement') and value>100:
            raise ValidationError('درصد سهم باید بین صفر و صد باشد.')
        beneficiary_id = None
        if kind == 'expert':
            beneficiary_id = positive_id(item.get('beneficiary_id'))
            link = AgencyExpertLink.objects.select_related('expert').filter(
                agency=office, expert_id=beneficiary_id, expert__role='expert', expert__is_active=True).first()
            if not link:
                raise ValidationError('کارشناس سهم باید عضو فعال همین دفتر باشد.')
            name = link.expert.full_name or link.expert.phone
        elif kind == 'partner_office':
            beneficiary_id = positive_id(item.get('beneficiary_id'))
            partner = User.objects.filter(pk=beneficiary_id, role='agency', is_active=True).select_related('agency_profile').first()
            if not partner or partner.pk == office.pk:
                raise ValidationError('دفتر همکار معتبر و متفاوت از دفتر اصلی انتخاب کنید.')
            name = office_name(partner)
        else:
            if item.get('beneficiary_id') not in (None, ''):
                raise ValidationError('شناسهٔ دریافت‌کننده برای این نوع سهم ارسال نکنید.')
            name = LABELS[kind]
        key = f'{kind}:{beneficiary_id}' if beneficiary_id else kind
        if key in seen:
            raise ValidationError('سهم یک دریافت‌کننده را بیش از یک بار وارد نکنید.')
        seen.add(key)
        amount = (commission * value / 100).quantize(CENT, ROUND_HALF_UP) if mode in ('percent','agreement') else value
        allocated.append({'key':key, 'kind':kind, 'beneficiary_id':beneficiary_id, 'name':name,
                          'mode':mode, 'value':str(value), 'amount':str(amount),
                          **({'agreement':agreement_snapshot} if agreement_snapshot else {})})
    tax = sum((Decimal(r['amount']) for r in allocated if r['kind']=='tax'), Decimal(0))
    assigned = sum((Decimal(r['amount']) for r in allocated if tax_mode=='included' or r['kind']!='tax'), Decimal(0))
    if assigned > commission:
        raise ValidationError('جمع سهم‌ها از کمیسیون بیشتر است؛ درصدها و مبلغ‌ها را اصلاح کنید.')
    remainder = commission - assigned
    if 'office' not in seen:
        allocated.append({'key':'office', 'kind':'office', 'beneficiary_id':None, 'name':'سهم دفتر اصلی',
                          'mode':'remainder', 'value':'', 'amount':str(remainder)})
    elif remainder:
        allocated.append({'key':'unallocated', 'kind':'unallocated', 'beneficiary_id':None,
                          'name':'تخصیص‌نیافته', 'mode':'remainder', 'value':'', 'amount':str(remainder)})
    total = money(commission + (tax if tax_mode=='added' else 0), True)
    return allocated, total, tax


def allocations_for(row):
    if row.data.get('distribution_version') == 2:
        return row.data['allocations']
    # Preserve previously posted single-expert contracts and their exact terms.
    share = row.calculation['expert_share']
    return [
        {'key':f"expert:{row.data['expert_id']}", 'kind':'expert', 'beneficiary_id':row.data['expert_id'],
         'name':row.data['expert_name'], 'mode':row.data['share_mode'], 'value':row.data['share_value'], 'amount':share},
        {'key':'office', 'kind':'office', 'beneficiary_id':None, 'name':'سهم دفتر اصلی',
         'mode':'remainder', 'value':'', 'amount':str(row.amount - Decimal(share))},
    ]


def allocation_data(row, collected, settlements, transfers=()):
    allocations = allocations_for(row)
    if row.data.get('distribution_version') == 2:
        earned = collected_shares(allocations, collected)
    else:
        first = min(Decimal(allocations[0]['amount']),
                    (collected * Decimal(allocations[0]['amount']) / row.amount).quantize(CENT, ROUND_HALF_UP))
        earned = [first, collected-first]
    allocations=[dict(a) for a in allocations]
    net={}
    for transfer in transfers:
        source,target=transfer.data['source_key'],transfer.data['target_key']
        net[source]=net.get(source,Decimal(0))-transfer.amount
        net[target]=net.get(target,Decimal(0))+transfer.amount
        if not any(a['key']==target for a in allocations):
            allocations.append(transfer.data['target_allocation']);earned.append(Decimal(0))
    result = []
    for item, accrued in zip(allocations, earned):
        adjustment=net.get(item['key'],Decimal(0))
        original=Decimal(item['amount'])
        accrued+=adjustment
        paid = sum((r.amount for r in settlements if r.data.get('allocation_key', allocations[0]['key']) == item['key']), Decimal(0))
        result.append({**item,'original_amount':str(original),'amount':str(original+adjustment),
                       'transferred_net':str(adjustment),'earned':str(accrued),'paid':str(paid),
                       'balance':str(max(Decimal(0), accrued-paid)), 'can_settle':item['kind']!='unallocated'})
    return result
