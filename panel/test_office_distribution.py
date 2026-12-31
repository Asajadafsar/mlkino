import uuid
from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase, SimpleTestCase
from django.core.cache import cache
from rest_framework.test import APIClient
from accounts.models import User
from .models import AgencyExpertLink, FinancialDocument, UserBusinessRole
from .office_distribution import collected_shares
from .settings_models import PanelSettings

URL='/api/panel/workflows/office-accounting/'


class CollectedAllocationTests(SimpleTestCase):
    def test_exact_conservation_and_monotone_entitlements_at_cent_boundaries(self):
        for weights in ([1,1,4],[3,7,13],[15,15,9,5,5,2],[0,1,0,7]):
            allocations=[{'amount':str(Decimal(w)/100)} for w in weights]
            previous=[Decimal(0)]*len(weights)
            for count in range(sum(weights)+1):
                earned=collected_shares(allocations,Decimal(count)/100)
                self.assertEqual(sum(earned),Decimal(count)/100)
                for i,value in enumerate(earned):
                    self.assertGreaterEqual(value,previous[i])
                    self.assertLessEqual(value,Decimal(weights[i])/100)
                previous=earned
            self.assertEqual(previous,[Decimal(w)/100 for w in weights])


class OfficeDistributionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client=APIClient()
        self.office=User.objects.create_user('09000007401',role='agency')
        self.partner=User.objects.create_user('09000007402',role='agency',first_name='دفتر همکار')
        self.expert=User.objects.create_user('09000007403',role='expert',first_name='کارشناس یک')
        self.second=User.objects.create_user('09000007404',role='expert',first_name='کارشناس دو')
        self.stranger=User.objects.create_user('09000007405',role='expert')
        self.ordinary=User.objects.create_user('09000007406')
        self.admin=User.objects.create_superuser('09000007407','test-only')
        for expert in (self.expert,self.second):AgencyExpertLink.objects.create(agency=self.office,expert=expert)
        self.client.force_authenticate(self.office)

    def payload(self,**changes):
        return {'kind':'commission','title':'پرونده چندسهمی','idempotency_key':str(uuid.uuid4()),'expected_tax_mode':'included',
            'owner':{'name':'فروشنده','phone':'09000007411','commission':'1000'},
            'customer':{'name':'خریدار','phone':'09000007412','commission':'2000'},'allocations':[],**changes}

    def shares(self):
        return [{'kind':'expert','beneficiary_id':self.expert.pk,'mode':'percent','value':'40'},
                {'kind':'expert','beneficiary_id':self.second.pk,'mode':'percent','value':'10'},
                {'kind':'tax','mode':'percent','value':'10'},
                {'kind':'partner_office','beneficiary_id':self.partner.pk,'mode':'amount','value':'600'}]

    def create(self,**kw):
        r=self.client.post(URL,self.payload(**kw),format='json');self.assertEqual(r.status_code,201,r.data)
        return r.data['data']['id']

    def get(self,**kw):
        r=self.client.get(URL,{'workspace_id':self.office.pk,**kw});self.assertEqual(r.status_code,200,r.data)
        return r.data['data']

    def op(self,pk,operation,amount,**kw):
        return self.client.post(f'{URL}{pk}/{operation}/',{'amount':amount,'idempotency_key':str(uuid.uuid4()),**kw},format='json')

    def policy(self,mode):
        self.client.force_authenticate(self.admin)
        r=self.client.patch(URL+'policy/',{'tax_mode':mode},format='json');self.assertEqual(r.status_code,200,r.data)
        self.client.force_authenticate(self.office)

    def test_empty_optional_components_give_office_the_remainder(self):
        self.create(owner=None)
        row=self.get()['results'][0]
        self.assertEqual(row['owner']['commission'],'0.00')
        self.assertEqual(row['allocations'][0]['kind'],'office')
        self.assertEqual(Decimal(row['office_share']),2000)
        self.assertEqual(Decimal(row['received']),0)
        self.assertEqual(FinancialDocument.objects.count(),1)

    def test_multiple_beneficiaries_receipts_settlements_and_cash_are_independent(self):
        pk=self.create(allocations=self.shares())
        self.assertEqual(self.op(pk,'receive','1000',side='owner').status_code,201)
        row=self.get()['results'][0]
        self.assertEqual(Decimal(row['office_share']),600)
        self.assertEqual(Decimal(row['expert_earned']),500)
        self.assertEqual(Decimal(row['tax_earned']),100)
        for key,amount in [(f'expert:{self.expert.pk}',200),(f'expert:{self.second.pk}',50),('tax',50),(f'partner_office:{self.partner.pk}',100),('office',100)]:
            self.assertEqual(self.op(pk,'settle',amount,allocation_key=key).status_code,201)
        data=self.get()
        self.assertEqual(Decimal(data['summary']['cash_balance']),500)
        self.assertEqual(Decimal(data['summary']['expert_paid']),250)
        self.assertEqual(Decimal(data['summary']['shares_paid']),500)
        self.assertEqual(Decimal(data['summary']['partner_office_balance']),100)
        self.assertEqual(Decimal(data['summary']['tax_balance']),50)
        for doc in FinancialDocument.objects.all():
            self.assertEqual(sum(Decimal(e['debit']) for e in doc.entries),sum(Decimal(e['credit']) for e in doc.entries))

    def test_added_tax_is_split_between_parties_but_not_in_expert_percentage_base(self):
        self.policy('added')
        pk=self.create(allocations=self.shares(),expected_tax_mode='added')
        row=self.get()['results'][0]
        self.assertEqual(Decimal(row['amount']),3300)
        self.assertEqual(Decimal(row['owner']['due']),1100)
        self.assertEqual(Decimal(row['customer']['due']),2200)
        self.assertEqual(Decimal(row['expert_share']),1500)
        self.assertEqual(Decimal(row['office_share']),900)
        self.assertEqual(self.op(pk,'receive',1101,side='owner').status_code,400)
        self.assertEqual(self.op(pk,'receive',1100,side='owner').status_code,201)
        self.assertEqual(self.op(pk,'receive',2200,side='customer').status_code,201)
        self.assertEqual(Decimal(self.get()['results'][0]['expert_earned']),1500)
        self.policy('included')
        unchanged=self.get()['results'][0]
        self.assertEqual(unchanged['tax_mode'],'added')
        self.assertEqual(Decimal(unchanged['amount']),3300)
        self.assertEqual(Decimal(unchanged['owner']['due']),1100)

    def test_explicit_office_share_does_not_silently_absorb_an_unallocated_remainder(self):
        self.create(allocations=[{'kind':'office','mode':'percent','value':'25'}])
        row=self.get()['results'][0]
        self.assertEqual(Decimal(row['office_share']),750)
        self.assertEqual(Decimal(row['unallocated_share']),2250)
        pk=row['id'];self.op(pk,'receive',1000,side='owner')
        self.assertEqual(self.op(pk,'settle',1,allocation_key='unallocated').status_code,400)

    def test_expenses_and_independent_income_are_not_commission_receipts(self):
        for kind,amount in [('income','1000.50'),('expense','150.25')]:
            r=self.client.post(URL,{'kind':kind,'title':'جریان مالی روزانه','category':'سایر','amount':amount,'idempotency_key':str(uuid.uuid4())},format='json')
            self.assertEqual(r.status_code,201,r.data)
            self.assertIn('ثبت شد',r.data['message'])
            self.assertNotIn('تنظیمات',r.data['message'])
        data=self.get(view='incomes')
        self.assertEqual(len(data['results']),1)
        self.assertEqual(Decimal(data['summary']['cash_balance']),Decimal('850.25'))
        self.assertEqual(Decimal(data['summary']['received']),0)
        self.assertEqual(Decimal(data['summary']['incomes']),Decimal('1000.50'))

    def test_invalid_or_overallocated_shares_fail_atomically(self):
        invalid=[
            [{'kind':'tax','mode':'percent','value':'101'}],
            [{'kind':'tax','mode':'amount','value':'-1'}],
            [{'kind':'expert','beneficiary_id':self.stranger.pk,'mode':'percent','value':'20'}],
            [{'kind':'partner_office','beneficiary_id':self.office.pk,'mode':'amount','value':'1'}],
            [{'kind':'tax','mode':'amount','value':'1'}]*2,
            [{'kind':'office','mode':'amount','value':'3001'}],
            [{'kind':'tax','mode':'amount','value':'NaN'}],
            [{'kind':'expert','beneficiary_id':True,'mode':'amount','value':'1'}],
            [{'kind':'unknown','mode':'amount','value':'1'}],
            [{'kind':'office','mode':'amount','value':'1','balance':'0'}],
        ]
        for shares in invalid:
            with self.subTest(shares=shares):
                response=self.client.post(URL,self.payload(allocations=shares),format='json')
                self.assertEqual(response.status_code,400,response.data)
                self.assertFalse(FinancialDocument.objects.exists())

    def test_stale_tax_confirmation_cannot_silently_create_a_different_invoice(self):
        self.policy('added')
        response=self.client.post(URL,self.payload(allocations=self.shares()),format='json')
        self.assertEqual(response.status_code,400,response.data)
        self.assertFalse(FinancialDocument.objects.exists())

    def test_policy_is_superadmin_only_preserves_settings_and_survives_general_save(self):
        PanelSettings.objects.create(pk=1,data={'featured_policy':{'duration_days':14}})
        for viewer in (self.office,self.expert,self.ordinary):
            self.client.force_authenticate(viewer)
            self.assertEqual(self.client.patch(URL+'policy/',{'tax_mode':'added'},format='json').status_code,403)
        self.policy('added');self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.patch('/api/panel/settings/',{'general':{'panelName':'ملکینو'}},format='json').status_code,200)
        self.assertEqual(self.client.get(URL+'policy/').data['data']['tax_mode'],'added')
        self.assertEqual(PanelSettings.objects.get(pk=1).data['featured_policy'],{'duration_days':14})
        for payload in ({},{'tax_mode':'other'},{'tax_mode':True},{'tax_mode':'included','extra':1}):
            self.assertEqual(self.client.patch(URL+'policy/',payload,format='json').status_code,400)

    def test_expert_only_receives_own_share_even_with_a_finance_grant(self):
        pk=self.create(allocations=self.shares());self.op(pk,'receive',1000,side='owner')
        self.op(pk,'settle',50,allocation_key=f'expert:{self.second.pk}')
        self.op(pk,'settle',100,allocation_key=f'expert:{self.expert.pk}')
        UserBusinessRole.objects.create(user=self.expert,workspace=self.office,role='finance')
        self.client.force_authenticate(self.expert)
        data=self.get();row=data['results'][0]
        self.assertFalse(data['can_manage'])
        self.assertEqual([a['beneficiary_id'] for a in row['allocations']],[self.expert.pk])
        self.assertEqual(len(row['settlements']),1)
        for field in ('office_share','tax_share','partner_office_share'):
            self.assertNotIn(field,row)
            self.assertNotIn(field,data['summary'])
        self.assertEqual(Decimal(row['expert_paid']),100)
        self.assertEqual(data['partner_offices'],[])
        for view in ('expenses','incomes'):self.assertEqual(self.get(view=view)['results'],[])
        self.assertEqual(self.op(pk,'settle',1,allocation_key=f'expert:{self.expert.pk}').status_code,403)
        generic=self.client.get('/api/panel/workflows/finance/').data['data']['results']
        self.assertEqual(generic,[])
        # Generic documents without the office tag remain within the existing finance grant.
        FinancialDocument.objects.create(workspace=self.office,created_by=self.office,kind='payment',amount=5,status='posted',data={})
        self.assertEqual(len(self.client.get('/api/panel/workflows/finance/').data['data']['results']),1)

    def test_ordinary_users_and_other_offices_have_no_office_access(self):
        pk=self.create(allocations=self.shares())
        UserBusinessRole.objects.create(user=self.ordinary,workspace=self.office,role='finance')
        for viewer in (self.ordinary,self.partner,self.stranger):
            self.client.force_authenticate(viewer)
            self.assertEqual(self.client.get(URL,{'workspace_id':self.office.pk}).status_code,403)
            self.assertEqual(self.op(pk,'receive',1,side='owner').status_code,403)
        self.client.force_authenticate(self.ordinary)
        self.assertEqual(self.client.get(URL,{'options':'true'}).status_code,403)

    def test_superadmin_can_inspect_each_office_without_mixing_their_summaries(self):
        self.create(allocations=self.shares())
        self.client.force_authenticate(self.admin)
        data=self.get()
        self.assertEqual(Decimal(data['summary']['commission_total']),3000)
        other=self.client.get(URL,{'workspace_id':self.partner.pk}).data['data']
        self.assertEqual(other['results'],[])
        self.assertEqual(Decimal(other['summary']['commission_total']),0)
        offices=self.client.get(URL,{'options':'true'}).data['data']['offices']
        self.assertEqual({o['id'] for o in offices},{self.office.pk,self.partner.pk})

    def test_duplicate_receipts_and_beneficiary_payments_are_idempotent(self):
        pk=self.create(allocations=self.shares());key=str(uuid.uuid4())
        for _ in range(2):self.assertIn(self.op(pk,'receive',1000,side='owner',idempotency_key=key).status_code,(200,201))
        key=str(uuid.uuid4())
        for _ in range(2):self.assertIn(self.op(pk,'settle',50,allocation_key=f'expert:{self.expert.pk}',idempotency_key=key).status_code,(200,201))
        self.assertEqual(self.op(pk,'settle',50,allocation_key=f'expert:{self.second.pk}',idempotency_key=key).status_code,400)
        self.assertEqual(Decimal(self.get()['summary']['expert_paid']),50)
        self.assertEqual(Decimal(self.get()['summary']['received']),1000)

    def test_no_overpayment_or_allocation_before_collecting_cash(self):
        pk=self.create(allocations=self.shares())
        self.assertEqual(self.op(pk,'settle',1,allocation_key='tax').status_code,400)
        self.op(pk,'receive',1000,side='owner')
        self.assertEqual(self.op(pk,'settle',101,allocation_key='tax').status_code,400)
        self.assertEqual(self.op(pk,'settle',1,allocation_key='does-not-exist').status_code,400)
        self.assertEqual(self.op(pk,'settle',1).status_code,400)
        self.assertEqual(Decimal(self.get()['summary']['shares_paid']),0)

    def test_impersonation_cannot_change_tax_policy_or_office_financial_documents(self):
        from rest_framework.exceptions import PermissionDenied
        with patch('panel.office_accounting.require_original',side_effect=PermissionDenied()):
            self.assertEqual(self.client.post(URL,self.payload(),format='json').status_code,403)
            self.client.force_authenticate(self.admin)
            self.assertEqual(self.client.patch(URL+'policy/',{'tax_mode':'added'},format='json').status_code,403)


    def test_reusing_a_create_key_with_changed_terms_never_claims_the_new_amount_was_saved(self):
        payload=self.payload()
        first=self.client.post(URL,payload,format='json')
        self.assertEqual(first.status_code,201)
        payload['owner']['commission']='5000'
        self.assertEqual(self.client.post(URL,payload,format='json').status_code,400)
        self.assertEqual(FinancialDocument.objects.count(),1)
        self.assertEqual(FinancialDocument.objects.get().amount,3000)


    def test_false_or_container_commissions_are_not_silently_treated_as_empty_amounts(self):
        for amount in (False,True,[],{}):
            data=self.payload(owner={'commission':amount})
            response=self.client.post(URL,data,format='json')
            self.assertEqual(response.status_code,400,response.data)
        self.assertFalse(FinancialDocument.objects.exists())
