"""Private office defaults and per-expert agreement history."""
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from accounts.models import User
from accounts.professional_profile_api import require_original
from .commission_agreements import default_for, evidence_data, offer_for, percent, set_agreement
from .models import AgencyExpertLink, ExpertShareAgreement, OfficeCommissionDefault
from .office_accounting import OfficeAccountingAPIView, office_for, manager, text, require_role
from .office_distribution import office_name
from .settings_api import envelope, is_superadmin
from .workflow_services import audit, feature
from .workflow_pagination import paginate


class CommissionAgreementView(OfficeAccountingAPIView):
    permission_classes=[IsAuthenticated]

    def get(self,request):
        feature('finance');require_role(request.user)
        if request.query_params.get('options')=='true':
            offices=User.objects.filter(role='agency').select_related('agency_profile')
            if not is_superadmin(request.user):
                offices=offices.filter(pk=request.user.pk) if request.user.role=='agency' else offices.filter(pk__in=AgencyExpertLink.objects.filter(expert=request.user).values('agency_id'))
            return envelope({'offices':[{'id':r.pk,'name':office_name(r)} for r in offices]})
        office=office_for(request.user,request.query_params.get('workspace_id'))
        managed=manager(request.user,office)
        links=AgencyExpertLink.objects.filter(agency=office).select_related('expert')
        if not managed:links=links.filter(expert=request.user)
        if request.query_params.get('expert_id'):
            from .finance_api import positive_id
            links=links.filter(expert_id=positive_id(request.query_params['expert_id']))
        experts=[{'id':l.expert_id,'name':l.expert.full_name or l.expert.phone,**offer_for(office.pk,l.expert_id)} for l in links]
        ids=[e['id'] for e in experts]
        agreements=ExpertShareAgreement.objects.filter(workspace=office,expert_id__in=ids).select_related('expert')
        defaults=OfficeCommissionDefault.objects.filter(workspace=office)
        history=paginate(agreements,request,evidence_data)
        return envelope({'history_page':history['page'],'history_total':history['total_results'],'history_page_size':history['page_size'],'workspace_id':office.pk,'can_manage':managed,'default':offer_for(office.pk),
            'default_history':[{'id':r.pk,'percent':str(r.share_percent),'created_at':r.created_at.isoformat(),
                               'created_by':r.created_by_id,'reason':r.reason} for r in defaults[:100]],
            'experts':experts,'history':history['results']})

    @transaction.atomic
    def post(self,request):
        feature('finance');require_original(request)
        data=request.data
        if not isinstance(data,dict) or set(data)-{'kind','workspace_id','expert_id','percent','expected_version','reason'}:
            raise ValidationError('اطلاعات توافق معتبر ارسال کنید.')
        office=office_for(request.user,data.get('workspace_id'),write=True)
        User.objects.select_for_update().get(pk=office.pk)
        value=percent(data.get('percent'));reason=text(data.get('reason',''),'توضیح تغییر',True,500)
        kind=data.get('kind')
        if kind=='default':
            previous=offer_for(office.pk)
            if data.get('expected_version')!=previous['version']:raise ValidationError('درصد دفتر تغییر کرده است؛ ابتدا بازخوانی کنید.')
            old=default_for(office.pk)
            if not old or old.share_percent!=value:
                row=OfficeCommissionDefault.objects.create(workspace=office,share_percent=value,created_by=request.user,reason=reason)
                audit(request.user,'commission.default.created','office_commission_default',row.pk,office_id=office.pk)
        elif kind=='expert':
            from .finance_api import positive_id
            link=AgencyExpertLink.objects.select_related('expert').filter(agency=office,expert_id=positive_id(data.get('expert_id'))).first()
            if not link:raise PermissionDenied('کارشناس عضو این دفتر نیست.')
            previous=offer_for(office.pk,link.expert_id)
            if data.get('expected_version')!=previous['version']:raise ValidationError('توافق کارشناس تغییر کرده است؛ ابتدا بازخوانی کنید.')
            set_agreement(office,link.expert,value,request.user,details={'reason':reason},force=previous['source']!='agreement')
        else:raise ValidationError('نوع تنظیم کمیسیون معتبر نیست.')
        return envelope({'saved':True},'نسخهٔ جدید توافق کمیسیون ثبت شد؛ سوابق و اسناد قبلی حفظ شدند.')
