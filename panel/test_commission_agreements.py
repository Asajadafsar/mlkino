from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User,AgencyProfile,OfficeSubscription,RoleApplication,ExpertProfile,AccountNotification
from .models import AgencyExpertLink,ExpertShareAgreement,OfficeCommissionDefault,ExpertCommissionEvidence,FinancialDocument,WorkflowEvent
from .commission_agreements import offer_for,set_agreement

URL='/api/panel/workflows/commission-agreements/'
FIN='/api/panel/workflows/office-accounting/'

class CommissionAgreementTests(TestCase):
    def setUp(self):
        self.client=APIClient()
        self.office=User.objects.create_user('09000007301',role='agency')
        self.other=User.objects.create_user('09000007302',role='agency')
        self.expert=User.objects.create_user('09000007303',role='expert')
        self.user=User.objects.create_user('09000007304',is_staff=True)
        self.admin=User.objects.create_superuser('09000007305','test-only')
        AgencyExpertLink.objects.create(agency=self.office,expert=self.expert)
        AgencyProfile.objects.create(manager=self.office,agency_name='دفتر توافق',office_address='قم',occupancy_type='owner')
        self.sub=OfficeSubscription.objects.create(office=self.office)
        self.client.force_authenticate(self.office)

    def default(self,value='40'):
        r=self.client.post(URL,{'kind':'default','percent':value,'reason':'شرایط استخدام جدید','expected_version':offer_for(self.office.pk)['version']},format='json')
        self.assertEqual(r.status_code,200,r.data)
        return offer_for(self.office.pk)

    def application(self,offer=None):
        self.client.force_authenticate(self.user)
        return self.client.post('/accounts/role-applications/',{'kind':'expert','code':self.sub.collaboration_code,
            'confirm_office':True,'accept_commission':True,'commission_version':(offer or offer_for(self.office.pk))['version'],
            'job_title':'کارشناس','specialties':['فروش'],'experience_years':1,'job_details':'رزومه آزمایش'},format='json')

    def test_default_preview_requires_explicit_acceptance_and_exact_version(self):
        offer=self.default('37.1234')
        self.client.force_authenticate(self.user)
        r=self.client.get('/accounts/office-lookup/',{'code':self.sub.collaboration_code})
        self.assertEqual(r.data['commission_offer']['percent'],'37.1234')
        for extra in ({'accept_commission':False},{'commission_version':'d:999'}):
            data={'kind':'expert','code':self.sub.collaboration_code,'confirm_office':True,'accept_commission':True,'commission_version':offer['version']}
            data.update(extra)
            self.assertEqual(self.client.post('/accounts/role-applications/',data,format='json').status_code,400)
        self.assertFalse(RoleApplication.objects.exists())

    def test_hiring_approval_preserves_the_accepted_offer_even_if_default_changed(self):
        offer=self.default('40');r=self.application(offer)
        self.assertEqual(r.status_code,201,r.data)
        self.assertTrue(WorkflowEvent.objects.filter(event='commission.hiring.accepted',actor=self.user).exists())
        pk=r.data['id'];consent=r.data['details']['commission_consent']
        self.assertEqual(consent['accepted_by'],self.user.pk)
        self.assertEqual(consent['version'],offer['version'])
        self.client.force_authenticate(self.office);self.default('20')
        r=self.client.post(f'/accounts/role-applications/{pk}/decision/',{'decision':'approve'},format='json')
        self.assertEqual(r.status_code,200,r.data)
        agreement=ExpertShareAgreement.objects.filter(workspace=self.office,expert=self.user).first()
        self.assertEqual(agreement.share_percent,40)
        evidence=ExpertCommissionEvidence.objects.get(agreement=agreement)
        self.assertEqual(evidence.source,'hiring')
        self.assertEqual(evidence.details['accepted_at'],consent['accepted_at'])
        self.assertEqual(evidence.details['application_id'],pk)
        self.assertEqual(offer_for(self.office.pk,self.user.pk)['percent'],'40.0000')
        old_id=agreement.pk
        set_agreement(self.office,self.user,'25',self.office,details={'reason':'تغییر شرایط جاری'})
        agreement.refresh_from_db();self.assertEqual(agreement.share_percent,40)
        self.assertEqual(ExpertCommissionEvidence.objects.get(agreement_id=old_id).details['accepted_at'],consent['accepted_at'])
        self.assertEqual(offer_for(self.office.pk,self.user.pk)['percent'],'25.0000')
        self.assertTrue(AccountNotification.objects.filter(user=self.user,kind='commission_agreement').exists())

    def test_changing_default_does_not_rewrite_an_existing_personal_agreement(self):
        agreement=set_agreement(self.office,self.expert,'30',self.office)
        self.default('50');self.assertEqual(offer_for(self.office.pk,self.expert.pk)['percent'],'30.0000')
        self.assertEqual(ExpertShareAgreement.objects.get(pk=agreement.pk).share_percent,30)

    def test_stale_default_or_personal_updates_rejected_without_new_versions(self):
        first=self.default('30');self.default('40')
        r=self.client.post(URL,{'kind':'default','percent':'50','expected_version':first['version'],'reason':'تغییر'},format='json')
        self.assertEqual(r.status_code,400)
        self.assertEqual(OfficeCommissionDefault.objects.count(),2)
        version=offer_for(self.office.pk,self.expert.pk)['version']
        set_agreement(self.office,self.expert,'20',self.office)
        r=self.client.post(URL,{'kind':'expert','expert_id':self.expert.pk,'percent':'10','expected_version':version,'reason':'تغییر'},format='json')
        self.assertEqual(r.status_code,400)
        self.assertEqual(ExpertShareAgreement.objects.count(),1)

    def test_private_history_is_scoped_and_preserves_actor(self):
        other_expert=User.objects.create_user('09000007306',role='expert')
        AgencyExpertLink.objects.create(agency=self.office,expert=other_expert)
        set_agreement(self.office,self.expert,'20',self.office)
        set_agreement(self.office,other_expert,'80',self.office)
        self.client.force_authenticate(self.expert)
        r=self.client.get(URL,{'workspace_id':self.office.pk})
        self.assertFalse(r.data['data']['can_manage'])
        self.assertEqual([x['expert_id'] for x in r.data['data']['history']],[self.expert.pk])
        self.assertEqual(r.data['data']['history'][0]['recorded_by'],self.office.pk)
        self.assertEqual(self.client.post(URL,{'kind':'default','percent':'50','expected_version':'unset','reason':'تغییر'},format='json').status_code,403)
        for viewer in (self.user,self.other):
            self.client.force_authenticate(viewer)
            self.assertEqual(self.client.get(URL,{'workspace_id':self.office.pk}).status_code,403)

    def test_automatic_accounting_uses_server_agreement_and_freezes_its_version(self):
        import uuid
        self.default('40');offer=offer_for(self.office.pk,self.expert.pk)
        data={'kind':'commission','title':'کمیسیون توافقی','idempotency_key':str(uuid.uuid4()),'expected_tax_mode':'included',
            'owner':{'name':'مالک','phone':'09000007311','commission':'1000'},'allocations':[
                {'kind':'expert','beneficiary_id':self.expert.pk,'mode':'agreement','value':'99','agreement_version':offer['version']}]}
        response=self.client.post(FIN,data,format='json');self.assertEqual(response.status_code,201,response.data)
        row=FinancialDocument.objects.get(pk=response.data['data']['id'])
        self.assertEqual(Decimal(row.data['allocations'][0]['amount']),400)
        self.assertEqual(row.data['allocations'][0]['agreement']['version'],offer['version'])
        self.default('20');row.refresh_from_db();self.assertEqual(Decimal(row.data['allocations'][0]['amount']),400)
        data['idempotency_key']=str(uuid.uuid4())
        self.assertEqual(self.client.post(FIN,data,format='json').status_code,400)
        self.assertEqual(FinancialDocument.objects.count(),1)

    def test_explicit_zero_is_a_valid_default_and_hiring_term(self):
        offer=self.default('0');r=self.application(offer)
        self.assertEqual(r.status_code,201,r.data)
        self.assertEqual(Decimal(r.data['details']['commission_consent']['percent']),0)

    def test_invalid_percent_or_cross_office_expert_never_changes_history(self):
        for value in (-1,101,True,'1.12345','NaN',None):
            self.assertEqual(self.client.post(URL,{'kind':'default','percent':value,'reason':'تغییر','expected_version':'unset'},format='json').status_code,400)
        self.assertEqual(OfficeCommissionDefault.objects.count(),0)
        self.client.force_authenticate(self.other)
        r=self.client.post(URL,{'kind':'expert','expert_id':self.expert.pk,'percent':'10','reason':'تغییر','expected_version':'unset'},format='json')
        self.assertEqual(r.status_code,403)

    def test_permission_editor_updates_only_this_office_agreement_and_captures_actor(self):
        from .workflow_services import EXPERT_PERMISSION_DEFAULTS
        AgencyExpertLink.objects.create(agency=self.other,expert=self.expert)
        set_agreement(self.other,self.expert,'55',self.other)
        response=self.client.patch(f'/api/panel/workflows/expert-permissions/{self.expert.pk}/',
            {'permissions':EXPERT_PERMISSION_DEFAULTS,'expert_share_percent':'20'},format='json')
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(Decimal(offer_for(self.office.pk,self.expert.pk)['percent']),20)
        self.assertEqual(Decimal(offer_for(self.other.pk,self.expert.pk)['percent']),55)
        self.assertEqual(ExpertShareAgreement.objects.filter(workspace=self.office).first().evidence.recorded_by,self.office)


    def test_automatic_agreement_with_four_decimals_is_recorded_exactly_to_currency_precision(self):
        import uuid
        offer=self.default('40.1234')
        response=self.client.post(FIN,{'kind':'commission','title':'سهم دقیق','expected_tax_mode':'included','idempotency_key':str(uuid.uuid4()),
            'owner':{'name':'مالک','phone':'09000007311','commission':'1000000'},'allocations':[
                {'kind':'expert','beneficiary_id':self.expert.pk,'mode':'agreement','agreement_version':offer['version']}]},format='json')
        self.assertEqual(response.status_code,201,response.data)
        row=FinancialDocument.objects.get(pk=response.data['data']['id'])
        self.assertEqual(Decimal(row.data['allocations'][0]['amount']),401234)

    def test_profile_edit_capture_stays_in_the_managing_office_and_keeps_evidence(self):
        from django.test import RequestFactory
        from accounts.audit_context import bind_audit_request
        AgencyExpertLink.objects.create(agency=self.other,expert=self.expert)
        set_agreement(self.other,self.expert,'60',self.other)
        request=RequestFactory().patch('/api/panel/users/')
        request.user=self.office;request.activity_id=__import__('uuid').uuid4()
        with bind_audit_request(request):
            ExpertProfile.objects.update_or_create(user=self.expert,defaults={'commission_share_rate':Decimal(20)})
        self.assertEqual(Decimal(offer_for(self.office.pk,self.expert.pk)['percent']),20)
        self.assertEqual(Decimal(offer_for(self.other.pk,self.expert.pk)['percent']),60)
        self.assertEqual(ExpertShareAgreement.objects.filter(workspace=self.office).first().evidence.recorded_by,self.office)

    def test_original_office_application_percent_is_applied_once_without_rewriting_later_policy(self):
        # Use a valid pending office application: the existing onboarding workflow owns profile validation.
        row=RoleApplication.objects.create(applicant=self.user,kind='office',tier='free',details={
            'applicant_role':'user','monthly_price':0,'commission_default_percent':'32.5'})
        self.client.force_authenticate(self.admin)
        response=self.client.post(f'/accounts/role-applications/{row.pk}/decision/',{'decision':'approve'},format='json')
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(Decimal(offer_for(self.user.pk)['percent']),Decimal('32.5'))
        self.assertEqual(OfficeCommissionDefault.objects.filter(workspace=self.user).count(),1)

    def test_old_agreement_versions_remain_reachable_through_scoped_pagination(self):
        for value in ('10','20','30'):
            set_agreement(self.office,self.expert,value,self.office)
        response=self.client.get(URL,{'page':3,'page_size':1})
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(response.data['data']['history_total'],3)
        self.assertEqual(Decimal(response.data['data']['history'][0]['percent']),10)
        self.assertEqual(response.data['data']['history_page'],3)


    def test_impersonated_users_cannot_record_agreements_or_accept_hiring_terms(self):
        from unittest.mock import patch
        from rest_framework.exceptions import PermissionDenied
        with patch('panel.commission_api.require_original',side_effect=PermissionDenied()):
            response=self.client.post(URL,{'kind':'default','percent':'10','reason':'تست','expected_version':'unset'},format='json')
            self.assertEqual(response.status_code,403)
        self.assertFalse(OfficeCommissionDefault.objects.exists())
