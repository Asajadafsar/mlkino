import uuid
from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User
from .models import AgencyExpertLink,FinancialDocument,WorkflowEvent
URL='/api/panel/workflows/office-accounting/'

class CommissionTransferTests(TestCase):
    def setUp(self):
        self.client=APIClient();self.office=User.objects.create_user('09000007201',role='agency')
        self.expert=User.objects.create_user('09000007202',role='expert');self.second=User.objects.create_user('09000007203',role='expert')
        self.partner=User.objects.create_user('09000007204',role='agency')
        for e in (self.expert,self.second):AgencyExpertLink.objects.create(agency=self.office,expert=e)
        self.client.force_authenticate(self.office)
        r=self.client.post(URL,{'kind':'commission','title':'پرونده انتقال','expected_tax_mode':'included','idempotency_key':str(uuid.uuid4()),
            'owner':{'name':'مالک','phone':'09000007211','commission':'1000'},'allocations':[
                {'kind':'expert','beneficiary_id':self.expert.pk,'mode':'percent','value':'40'}]},format='json')
        self.assertEqual(r.status_code,201,r.data);self.pk=r.data['data']['id']

    def receive(self,amount):
        r=self.client.post(f'{URL}{self.pk}/receive/',{'amount':amount,'side':'owner','idempotency_key':str(uuid.uuid4())},format='json')
        self.assertEqual(r.status_code,201,r.data)

    def transfer(self,amount,**extra):
        return self.client.post(f'{URL}{self.pk}/transfer/',{'source_key':f'expert:{self.expert.pk}',
            'target_kind':'office','amount':amount,'reason':'تقسیم خدمات دفتر','idempotency_key':str(uuid.uuid4()),**extra},format='json')

    def data(self):
        r=self.client.get(URL);self.assertEqual(r.status_code,200,r.data);return r.data['data']

    def test_transfer_does_not_change_cash_receipts_invoice_or_original_agreement(self):
        self.receive(500);before=self.data();r=self.transfer(50);self.assertEqual(r.status_code,201,r.data)
        after=self.data();row=after['results'][0]
        self.assertEqual(after['summary']['cash_balance'],before['summary']['cash_balance'])
        self.assertEqual(row['amount'],'1000.00');self.assertEqual(row['received'],'500.00')
        self.assertEqual(Decimal(row['expert_share']),350);self.assertEqual(Decimal(row['expert_earned']),150)
        self.assertEqual(Decimal(row['office_earned']),350)
        self.assertEqual(len(row['transfers']),1)
        self.assertEqual(row['transfers'][0]['reason'],'تقسیم خدمات دفتر')
        original=FinancialDocument.objects.get(pk=self.pk)
        self.assertEqual(Decimal(original.data['allocations'][0]['amount']),400)
        self.assertTrue(WorkflowEvent.objects.filter(event='finance.office.share_transfer').exists())
        self.receive(500);row=self.data()['results'][0]
        self.assertEqual(Decimal(row['expert_earned']),350);self.assertEqual(Decimal(row['office_earned']),650)

    def test_additional_expert_gains_a_private_projection_and_can_receive_a_payment(self):
        self.receive(500)
        r=self.transfer(75,target_kind='expert',target_id=self.second.pk);self.assertEqual(r.status_code,201,r.data)
        self.client.force_authenticate(self.second)
        r=self.client.get(URL,{'workspace_id':self.office.pk});self.assertEqual(r.status_code,200,r.data)
        row=r.data['data']['results'][0]
        self.assertEqual([a['beneficiary_id'] for a in row['allocations']],[self.second.pk])
        self.assertEqual(Decimal(row['expert_balance']),75)
        self.assertEqual(len(row['transfers']),1)
        self.assertEqual(self.transfer(1).status_code,403)
        self.client.force_authenticate(self.office)
        r=self.client.post(f'{URL}{self.pk}/settle/',{'amount':'50','allocation_key':f'expert:{self.second.pk}','idempotency_key':str(uuid.uuid4())},format='json')
        self.assertEqual(r.status_code,201,r.data)
        self.receive(500)
        row=self.data()['results'][0]
        self.assertEqual(Decimal(row['expert_earned']),400)
        self.assertEqual(Decimal(row['expert_paid']),50)
        # Every journal remains balanced including expert-to-expert subaccount movement.
        for document in FinancialDocument.objects.all():
            self.assertEqual(sum(Decimal(e['debit']) for e in document.entries),sum(Decimal(e['credit']) for e in document.entries))

    def test_office_can_move_own_earned_share_to_partner_then_to_expert(self):
        self.receive(500)
        r=self.transfer(80,source_key='office',target_kind='partner_office',target_id=self.partner.pk);self.assertEqual(r.status_code,201,r.data)
        r=self.transfer(20,source_key=f'partner_office:{self.partner.pk}',target_kind='expert',target_id=self.second.pk);self.assertEqual(r.status_code,201,r.data)
        data=self.data()['results'][0]
        self.assertEqual(Decimal(data['partner_office_balance']),60)
        self.assertEqual(Decimal(data['office_earned']),220)
        self.assertEqual(Decimal(data['expert_earned']),220)

    def test_uncollected_or_paid_entitlements_cannot_be_deducted(self):
        self.assertEqual(self.transfer(1).status_code,400)
        self.receive(500)
        self.assertEqual(self.transfer(201).status_code,400)
        self.client.post(f'{URL}{self.pk}/settle/',{'amount':'150','allocation_key':f'expert:{self.expert.pk}','idempotency_key':str(uuid.uuid4())},format='json')
        self.assertEqual(self.transfer(51).status_code,400)
        self.assertEqual(self.transfer(50).status_code,201)

    def test_duplicate_key_does_not_repeat_deduction_and_changed_terms_are_rejected(self):
        self.receive(500);key=str(uuid.uuid4())
        for _ in range(2):self.assertIn(self.transfer(25,idempotency_key=key).status_code,(200,201))
        self.assertEqual(self.transfer(30,idempotency_key=key).status_code,400)
        self.assertEqual(FinancialDocument.objects.filter(kind='share_transfer').count(),1)

    def test_same_target_tax_source_invalid_amount_and_unrelated_expert_are_rejected(self):
        self.receive(500)
        stranger=User.objects.create_user('09000007205',role='expert')
        for extra in ({'target_kind':'expert','target_id':self.expert.pk},{'source_key':'tax'},
            {'amount':'-1'},{'amount':True},{'reason':''},{'target_kind':'tax'},
            {'target_kind':'expert','target_id':stranger.pk},{'target_kind':'partner_office','target_id':self.office.pk}):
            payload=dict(extra);amount=payload.pop('amount',1)
            self.assertEqual(self.transfer(amount,**payload).status_code,400)
        self.assertFalse(FinancialDocument.objects.filter(kind='share_transfer').exists())

    def test_other_office_and_expert_cannot_mutate_and_generic_reversal_is_blocked(self):
        self.receive(500)
        for viewer in (self.partner,self.expert):
            self.client.force_authenticate(viewer);self.assertEqual(self.transfer(1).status_code,403)
        self.client.force_authenticate(self.office)
        r=self.transfer(10);pk=r.data['data']['id']
        r=self.client.post('/api/panel/workflows/finance/',{'kind':'reversal','reverses_id':pk,'amount':'10','idempotency_key':str(uuid.uuid4())},format='json')
        self.assertEqual(r.status_code,400,r.data)


    def test_multiple_new_beneficiaries_and_later_receipts_preserve_all_entitlements(self):
        self.receive(500)
        self.transfer(25,target_kind='expert',target_id=self.second.pk)
        self.transfer(30,source_key='office',target_kind='partner_office',target_id=self.partner.pk)
        self.receive(500)
        row=self.data()['results'][0]
        self.assertEqual(sum(Decimal(a['earned']) for a in row['allocations']),1000)
        self.assertEqual(sum(Decimal(a['amount']) for a in row['allocations']),1000)
        amounts={a['key']:Decimal(a['earned']) for a in row['allocations']}
        self.assertEqual(amounts[f'expert:{self.second.pk}'],25)
        self.assertEqual(amounts[f'partner_office:{self.partner.pk}'],30)
        self.assertEqual(amounts[f'expert:{self.expert.pk}'],375)
        self.assertEqual(amounts['office'],570)


    def test_impersonation_cannot_deduct_a_share(self):
        from unittest.mock import patch
        from rest_framework.exceptions import PermissionDenied
        self.receive(500)
        with patch('panel.commission_transfers.require_original',side_effect=PermissionDenied()):
            self.assertEqual(self.transfer(1).status_code,403)
        self.assertFalse(FinancialDocument.objects.filter(kind='share_transfer').exists())
