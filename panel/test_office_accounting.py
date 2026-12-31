import uuid
from decimal import Decimal

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, FinancialDocument, UserBusinessRole, ExpertPermission


class OfficeAccountingTests(TestCase):
    url = '/api/panel/workflows/office-accounting/'

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.office = User.objects.create_user('09000007601', role='agency')
        self.other = User.objects.create_user('09000007602', role='agency')
        self.expert = User.objects.create_user('09000007603', role='expert', first_name='کارشناس', last_name='دفتر')
        self.stranger = User.objects.create_user('09000007604', role='expert')
        self.customer = User.objects.create_user('09000007605')
        self.admin = User.objects.create_superuser('09000007606', 'test-only-password')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.client.force_authenticate(self.office)

    def payload(self, **changes):
        return {'kind': 'commission', 'title': 'معاملهٔ آزمایشی', 'idempotency_key': str(uuid.uuid4()),
                'owner': {'name': 'مالک نمونه', 'phone': '09000007611', 'referrer': 'معرف مالک', 'commission': '1000'},
                'customer': {'name': 'مشتری نمونه', 'phone': '09000007612', 'referrer': 'معرف مشتری', 'commission': '2000'},
                'expert_id': self.expert.pk, 'share_mode': 'percent', 'share_value': '40', **changes}

    def commission(self, **changes):
        response = self.client.post(self.url, self.payload(**changes), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return response.data['data']['id']

    def op(self, pk, operation, amount, **values):
        return self.client.post(f'{self.url}{pk}/{operation}/', {'amount': amount, 'idempotency_key': str(uuid.uuid4()), **values}, format='json')

    def get(self, **params):
        response = self.client.get(self.url, params)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']

    def test_commission_stores_both_parties_referrers_and_share_without_counting_a_receipt(self):
        pk = self.commission()
        data = self.get()
        row = data['results'][0]
        self.assertEqual(row['id'], pk)
        self.assertEqual(row['owner']['referrer'], 'معرف مالک')
        self.assertEqual(row['customer']['phone'], '09000007612')
        self.assertEqual(Decimal(row['amount']), Decimal(3000))
        self.assertEqual(Decimal(row['expert_share']), Decimal(1200))
        for field in ('received', 'expert_earned', 'expert_paid', 'expert_balance'):
            self.assertEqual(Decimal(row[field]), 0)
        self.assertEqual(Decimal(data['summary']['cash_balance']), 0)

    def test_partial_party_receipts_and_expert_payments_accumulate_exactly(self):
        pk = self.commission()
        self.assertEqual(self.op(pk, 'receive', '500', side='owner').status_code, 201)
        row = self.get()['results'][0]
        self.assertEqual(Decimal(row['owner_received']), 500)
        self.assertEqual(Decimal(row['expert_earned']), 200)
        self.assertEqual(Decimal(row['expert_paid']), 0)
        self.assertEqual(self.op(pk, 'settle', '80').status_code, 201)
        self.assertEqual(self.op(pk, 'settle', '20').status_code, 201)
        self.assertEqual(self.op(pk, 'receive', '500', side='owner').status_code, 201)
        self.assertEqual(self.op(pk, 'receive', '2000', side='customer').status_code, 201)
        data = self.get()
        row = data['results'][0]
        self.assertEqual(Decimal(row['received']), 3000)
        self.assertEqual(Decimal(row['outstanding']), 0)
        self.assertEqual(Decimal(row['expert_paid']), 100)
        self.assertEqual(Decimal(row['expert_balance']), 1100)
        self.assertEqual(Decimal(data['summary']['cash_balance']), 2900)
        expert = self.get(view='experts')['results'][0]
        self.assertEqual(Decimal(expert['received']), 100)
        self.assertEqual(Decimal(expert['earned']), 1200)

    def test_expense_reduces_cash_and_has_balanced_posted_entries(self):
        response = self.client.post(self.url, {'kind': 'expense', 'title': 'قبض دفتر', 'category': 'قبوض',
            'amount': '250.50', 'payee': 'دریافت‌کننده', 'reference': 'TEST-123', 'idempotency_key': str(uuid.uuid4())}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        data = self.get(view='expenses')
        self.assertEqual(data['results'][0]['category'], 'قبوض')
        self.assertEqual(Decimal(data['summary']['expenses']), Decimal('250.50'))
        self.assertEqual(Decimal(data['summary']['cash_balance']), Decimal('-250.50'))
        row = FinancialDocument.objects.get(pk=response.data['data']['id'])
        self.assertEqual(row.status, 'posted')
        self.assertEqual(sum(Decimal(e['debit']) for e in row.entries), sum(Decimal(e['credit']) for e in row.entries))

    def test_receipt_creates_correct_expert_payable_and_settlement_reduces_it(self):
        pk = self.commission()
        self.op(pk, 'receive', '1000', side='owner')
        self.op(pk, 'settle', '150')
        response = self.client.get('/api/panel/workflows/ledger/')
        totals = {r['account']: r for r in response.data['data']['results']}
        self.assertEqual(Decimal(totals['cash']['balance']), 850)
        self.assertEqual(Decimal(totals['expert_payable']['balance']), -250)
        self.assertEqual(Decimal(totals['receivables']['balance']), 2000)

    def test_repeated_operation_keys_do_not_duplicate_financial_documents_or_totals(self):
        payload = self.payload()
        first = self.client.post(self.url, payload, format='json')
        second = self.client.post(self.url, payload, format='json')
        self.assertEqual(first.data['data']['id'], second.data['data']['id'])
        pk = first.data['data']['id']
        key = str(uuid.uuid4())
        first = self.op(pk, 'receive', '1000', side='owner', idempotency_key=key)
        second = self.op(pk, 'receive', '1000', side='owner', idempotency_key=key)
        self.assertEqual(first.data['data']['id'], second.data['data']['id'])
        self.assertEqual(FinancialDocument.objects.filter(kind='share_accrual').count(), 1)
        key = str(uuid.uuid4())
        first = self.op(pk, 'settle', '200', idempotency_key=key)
        second = self.op(pk, 'settle', '200', idempotency_key=key)
        self.assertEqual(first.data['data']['id'], second.data['data']['id'])
        self.assertEqual(Decimal(self.get()['summary']['expert_paid']), 200)

    def test_same_key_cannot_be_reused_for_another_commission(self):
        one, two = self.commission(), self.commission()
        key = str(uuid.uuid4())
        self.assertEqual(self.op(one, 'receive', 50, side='owner', idempotency_key=key).status_code, 201)
        self.assertEqual(self.op(two, 'receive', 50, side='owner', idempotency_key=key).status_code, 400)

    def test_zero_negative_excess_precision_and_nonfinite_amounts_are_rejected(self):
        for value in ('0', '-1', 'NaN', 'Infinity', '1.001', '1e1000', True):
            with self.subTest(value=value):
                response = self.client.post(self.url, {'kind': 'expense', 'title': 'هزینه', 'category': 'قبوض',
                    'amount': value, 'idempotency_key': str(uuid.uuid4())}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(FinancialDocument.objects.count(), 0)

    def test_required_party_data_invalid_phone_and_invalid_shares_are_rejected_atomically(self):
        for change in ({'owner': {}}, {'customer': {'name': '', 'phone': '123'}},
                       {'share_value': '101'}, {'share_value': '-1'}, {'share_mode': 'bad'},
                       {'share_mode': 'amount', 'share_value': '3001'}):
            with self.subTest(change=change):
                self.assertEqual(self.client.post(self.url, self.payload(**change), format='json').status_code, 400)
        self.assertFalse(FinancialDocument.objects.exists())

    def test_fixed_share_and_partial_rounding_never_exceed_final_entitlement(self):
        pk = self.commission(share_mode='amount', share_value='100')
        self.op(pk, 'receive', '1000', side='owner')
        self.assertEqual(Decimal(self.get()['results'][0]['expert_earned']), Decimal('33.33'))
        self.op(pk, 'receive', '2000', side='customer')
        self.assertEqual(Decimal(self.get()['results'][0]['expert_earned']), Decimal('100'))
        accrued = sum(FinancialDocument.objects.filter(kind='share_accrual').values_list('amount', flat=True))
        self.assertEqual(accrued, 100)

    def test_over_receipt_and_over_settlement_are_rejected_without_changing_totals(self):
        pk = self.commission()
        self.assertEqual(self.op(pk, 'settle', 1).status_code, 400)
        self.assertEqual(self.op(pk, 'receive', 1001, side='owner').status_code, 400)
        self.op(pk, 'receive', 500, side='owner')
        self.assertEqual(self.op(pk, 'settle', 201).status_code, 400)
        self.assertEqual(self.op(pk, 'receive', 501, side='owner').status_code, 400)
        self.assertEqual(Decimal(self.get()['summary']['received']), 500)
        self.assertEqual(Decimal(self.get()['summary']['expert_paid']), 0)

    def test_other_office_and_unrelated_experts_cannot_read_or_change_a_commission(self):
        pk = self.commission()
        for user in (self.other, self.stranger, self.customer):
            self.client.force_authenticate(user)
            self.assertIn(self.client.get(self.url, {'workspace_id': self.office.pk}).status_code, (403, 404))
            self.assertEqual(self.op(pk, 'receive', 10, side='owner').status_code, 403)
        self.client.force_authenticate(self.office)
        response = self.client.post(self.url, self.payload(expert_id=self.stranger.pk), format='json')
        self.assertEqual(response.status_code, 404)

    def test_expert_reads_only_own_commissions_and_cannot_self_record_receipts(self):
        pk = self.commission()
        AgencyExpertLink.objects.create(agency=self.office, expert=self.stranger)
        self.commission(expert_id=self.stranger.pk)
        self.client.force_authenticate(self.expert)
        data = self.get(workspace_id=self.office.pk)
        self.assertFalse(data['can_manage'])
        self.assertEqual([r['id'] for r in data['results']], [pk])
        self.assertEqual(data['experts'], [])
        self.assertEqual(self.op(pk, 'settle', 5).status_code, 403)
        self.assertEqual(self.get(workspace_id=self.office.pk, view='expenses')['results'], [])

    def test_office_expert_remains_read_only_even_with_a_generic_finance_grant(self):
        UserBusinessRole.objects.create(user=self.expert, workspace=self.office, role='finance')
        self.client.force_authenticate(self.expert)
        self.assertFalse(self.get(workspace_id=self.office.pk)['can_manage'])
        ExpertPermission.objects.create(workspace=self.office, expert=self.expert, updated_by=self.office, permissions={'can_manage_finance': False})
        self.assertFalse(self.get(workspace_id=self.office.pk)['can_manage'])
        self.assertEqual(self.client.post(self.url, self.payload(workspace_id=self.office.pk), format='json').status_code, 403)

    def test_admin_selects_real_office_and_search_paginates_without_changing_summary(self):
        self.commission(title='پرونده اول')
        self.commission(title='پرونده دوم')
        self.client.force_authenticate(self.admin)
        data = self.get(workspace_id=self.office.pk, search='معرف مالک', page=2, page_size=1)
        self.assertEqual(data['total_results'], 2)
        self.assertEqual(len(data['results']), 1)
        self.assertEqual(Decimal(data['summary']['commission_total']), 6000)
        empty = self.get(workspace_id=self.office.pk, search='ناموجود')
        self.assertEqual(empty['total_results'], 0)
        self.assertEqual(Decimal(empty['summary']['commission_total']), 6000)

    def test_unrelated_legacy_documents_do_not_inflate_office_accounting_totals(self):
        FinancialDocument.objects.create(workspace=self.office, created_by=self.office, kind='payment', amount=999,
                                         status='posted', data={}, entries=[])
        self.commission()
        self.assertEqual(Decimal(self.get()['summary']['received']), 0)

    def test_generic_finance_paths_cannot_bypass_side_receipt_or_reversal_guards(self):
        pk = self.commission()
        base = '/api/panel/workflows/finance/'
        for body in ({'kind': 'payment', 'invoice_id': pk}, {'kind': 'reversal', 'reverses_id': pk}):
            response = self.client.post(base, {**body, 'amount': 10, 'idempotency_key': str(uuid.uuid4())}, format='json')
            self.assertEqual(response.status_code, 400, response.data)

    def test_invalid_operation_date_and_missing_idempotency_key_fail_without_writes(self):
        for change in ({'date': '2026-02-31'}, {'idempotency_key': ''}, {'idempotency_key': 'not-a-uuid'}, {'date': 'invalid'}):
            self.assertEqual(self.client.post(self.url, self.payload(**change), format='json').status_code, 400)
        self.assertFalse(FinancialDocument.objects.exists())

    def test_malformed_bodies_and_unexpected_financial_fields_are_rejected(self):
        self.assertEqual(self.client.post(self.url, [], format='json').status_code, 400)
        self.assertEqual(self.client.post(self.url, self.payload(entries=[]), format='json').status_code, 400)
        pk = self.commission()
        self.assertEqual(self.client.post(f'{self.url}{pk}/receive/', [], format='json').status_code, 400)
        self.assertEqual(self.op(pk, 'receive', 5, side='invalid').status_code, 400)
        self.assertEqual(FinancialDocument.objects.count(), 1)
