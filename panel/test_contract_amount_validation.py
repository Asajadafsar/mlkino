from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, EstateActivity


class ContractAmountValidationTests(TestCase):
    url = '/api/panel/contracts/'
    payload = {'file_name': 'قرارداد نمونه', 'contract_type': 'فروش', 'description': 'توضیحات حفظ‌شده'}

    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09120006621', role=User.Role.AGENCY)
        self.expert = User.objects.create_user('09120006622', role=User.Role.EXPERT)
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.client = APIClient()

    def test_create_rejects_negative_amount_for_both_roles_and_contract_types(self):
        for user in (self.agency, self.expert):
            self.client.force_authenticate(user)
            for contract in ('فروش', 'رهن و اجاره'):
                for value in (-1, -0.5, '-۱'):
                    with self.subTest(role=user.role, contract=contract, value=value):
                        response = self.client.post(self.url, {**self.payload, 'contract_type': contract, 'agreed_price': value}, format='json')
                        self.assertEqual(response.status_code, 400, response.data)
                        self.assertIn('agreed_price', response.data)
                        self.assertFalse(EstateActivity.objects.exists())

    def test_zero_positive_and_decimal_amounts_preserve_signed_price_difference(self):
        self.client.force_authenticate(self.agency)
        for value in (0, 250000, 0.5):
            with self.subTest(value=value):
                response = self.client.post(self.url, {**self.payload, 'agreed_price': value, 'price_difference': -100}, format='json')
                self.assertEqual(response.status_code, 201, response.data)
                self.assertEqual(float(response.data['data']['agreed_price']), value)
                self.assertEqual(response.data['data']['price_difference'], -100)

    def test_invalid_edit_preserves_saved_amount_and_zero_correction_succeeds(self):
        self.client.force_authenticate(self.expert)
        created = self.client.post(self.url, {**self.payload, 'agreed_price': 1000}, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        row = EstateActivity.objects.get(pk=created.data['data']['id'])
        for value in (-100, -0.5):
            with self.subTest(value=value):
                response = self.client.patch(f'{self.url}{row.pk}/', {'agreed_price': value}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn('agreed_price', response.data)
                row.refresh_from_db()
                self.assertEqual(row.data['agreed_price'], 1000)
                self.assertEqual(row.data['description'], self.payload['description'])
        response = self.client.patch(f'{self.url}{row.pk}/', {'agreed_price': 0}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['agreed_price'], 0)
