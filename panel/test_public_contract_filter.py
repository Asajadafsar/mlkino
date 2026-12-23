from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import PropertyRecord


class PublicContractFilterTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.visitor = User.objects.create_user('09000009501')
        self.records = {}
        for kind in ('file', 'request'):
            for contract in ('فروش', 'رهن و اجاره'):
                self.records[kind, contract] = PropertyRecord.objects.create(
                    kind=kind, created_by=self.visitor, publication_state='published', featured=True,
                    data={'title': 'آگهی تست', 'propertyType': 'آپارتمان',
                          'contractType': contract, 'status': 'فعال'},
                )

    def test_contract_filter_returns_only_selected_deal_for_guests_and_users(self):
        for user in (None, self.visitor):
            self.client.force_authenticate(user)
            for kind in ('file', 'request'):
                for contract in ('فروش', 'رهن و اجاره'):
                    with self.subTest(user=user, kind=kind, contract=contract):
                        response = self.client.get('/api/panel/public/catalog/', {
                            'kind': kind, 'contractType': contract,
                        })
                        self.assertEqual(response.status_code, 200, response.data)
                        data = response.data['data']
                        self.assertEqual(data['total_results'], 1)
                        self.assertEqual([row['id'] for row in data['results']], [self.records[kind, contract].pk])
                        self.assertEqual(data['results'][0]['contractType'], contract)

    def test_featured_filter_keeps_contract_constraint(self):
        response = self.client.get('/api/panel/public/catalog/', {'featured': '1', 'contractType': 'رهن و اجاره'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([row['id'] for row in response.data['data']['results']], [self.records['file', 'رهن و اجاره'].pk])

    def test_no_matching_rent_does_not_fall_back_to_sale(self):
        self.records['file', 'رهن و اجاره'].delete()
        response = self.client.get('/api/panel/public/catalog/', {'contractType': 'رهن و اجاره'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['results'], [])
        self.assertEqual(response.data['data']['total_results'], 0)
