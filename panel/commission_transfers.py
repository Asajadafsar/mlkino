"""Recorded reallocation of earned, unpaid shares; cash and invoices are unchanged."""
from decimal import Decimal
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError
from accounts.models import User
from accounts.notices import notify
from accounts.professional_profile_api import require_original
from .finance_api import money, positive_id
from .models import FinancialDocument
from .office_distribution import PAYABLES, distribution
from .office_accounting import (OfficeAccountingAPIView, office_for, posted_docs, operation_key, existing_operation,
                               commission_data, create_document, text, input_signature)
from .settings_api import envelope
from .workflow_services import feature


class CommissionTransferView(OfficeAccountingAPIView):
    permission_classes=[IsAuthenticated]

    @transaction.atomic
    def post(self,request,pk):
        feature('finance');require_original(request)
        row=get_object_or_404(FinancialDocument,pk=pk,kind='invoice',data__office_accounting=True)
        office=office_for(request.user,row.workspace_id,write=True)
        User.objects.select_for_update().get(pk=office.pk)
        row=FinancialDocument.objects.select_for_update().get(pk=pk)
        if row.status!='posted':raise ValidationError('پروندهٔ کمیسیون فعال نیست.')
        data=request.data
        if not isinstance(data,dict) or set(data)-{'source_key','target_kind','target_id','amount','reason','idempotency_key'}:
            raise ValidationError('اطلاعات کسر و انتقال معتبر نیست.')
        key=operation_key(data.get('idempotency_key'))
        old=existing_operation(key,office,'share_transfer',row.pk,payload=data)
        if old:return envelope({'id':old.pk},'این انتقال قبلاً ثبت شده است.')
        amount=money(data.get('amount'),True)
        reason=text(data.get('reason',''),'علت کسر و انتقال',True,500)
        children=list(posted_docs(office).filter(data__commission_id=row.pk))
        current=commission_data(row,[r for r in children if r.kind=='payment'],[r for r in children if r.kind=='settlement'],
                                transfers=[r for r in children if r.kind=='share_transfer'])
        source=next((a for a in current['allocations'] if a['key']==data.get('source_key')),None)
        if not source or source['kind'] not in ('office','expert','partner_office'):
            raise ValidationError('کسر فقط از سهم دفتر، کارشناس یا دفتر همکار امکان‌پذیر است.')
        if amount>Decimal(source['balance']):raise ValidationError('کسر نباید از سهم وصول‌شده و پرداخت‌نشده بیشتر باشد.')
        target_kind=data.get('target_kind')
        if target_kind not in ('office','expert','partner_office'):raise ValidationError('دریافت‌کنندهٔ انتقال را مشخص کنید.')
        raw={'kind':target_kind,'mode':'amount','value':'0'}
        if target_kind!='office':raw['beneficiary_id']=positive_id(data.get('target_id'))
        elif data.get('target_id') not in (None,''):raise ValidationError('شناسه برای سهم دفتر اصلی ارسال نکنید.')
        target=distribution(office,Decimal(row.calculation.get('commission_amount',row.amount)),[raw])[0][0]
        if target['key']==source['key']:raise ValidationError('دریافت‌کننده باید با سهم مبدأ متفاوت باشد.')
        accounts=(PAYABLES.get(source['kind'],'commission_income'),PAYABLES.get(target_kind,'commission_income'))
        result=create_document(request,office,'share_transfer',amount,'کسر و انتقال سهم: '+row.description,
            {'request_fingerprint':input_signature(data),'commission_id':row.pk,'source_key':source['key'],
             'source_name':source['name'],'target_key':target['key'],'target_allocation':target,'reason':reason},
            key,activity=row.activity,accounts=accounts)
        for allocation in (source,target):
            if allocation['kind']=='expert':
                notify(User.objects.get(pk=allocation['beneficiary_id']),'commission_transfer','تغییر ثبت‌شده در سهم کمیسیون شما',
                    f'{amount} تومان '+('از سهم شما کسر شد.' if allocation is source else 'به سهم شما اضافه شد.')+' علت: '+reason,
                    '/finance',required=True)
        return envelope({'id':result.pk},'کسر و انتقال سهم با حفظ تاریخچه ثبت شد؛ ماندهٔ نقدی تغییر نکرد.',code=201)
