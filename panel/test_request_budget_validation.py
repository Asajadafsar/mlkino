from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class RequestBudgetValidationTests(TestCase):
    url = '/api/panel/requests/'
    payload = {'propertyType': 'آپارتمان', 'province': 'قم', 'county': 'قم', 'city': 'قم'}
    budgets = (('totalPrice', 'فروش'), ('mortgagePrice', 'رهن و اجاره'), ('monthlyRent', 'رهن و اجاره'))

    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09120007621', role=User.Role.AGENCY)
        self.expert = User.objects.create_user('09120007622', role=User.Role.EXPERT)
        self.customer = User.objects.create_user('09120007623')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.client = APIClient()

    def test_create_rejects_reversed_budgets_for_all_roles(self):
        for user in (self.agency, self.expert, self.customer):
            self.client.force_authenticate(user)
            for key, contract in self.budgets:
                with self.subTest(role=user.role, budget=key):
                    result = self.client.post(self.url, {**self.payload, 'contractType': contract,
                        key + 'From': 3000000000, key + 'To': 1000000000}, format='json')
                    self.assertEqual(result.status_code, 400, result.data)
                    self.assertIn(key + 'To', result.data)
                    self.assertFalse(PropertyRecord.objects.exists())

    def test_valid_equal_and_optional_budget_bounds_remain_accepted(self):
        self.client.force_authenticate(self.customer)
        for key, contract in self.budgets:
            for bounds in ({key + 'From': 1000000000, key + 'To': 3000000000},
                           {key + 'From': 1000000000, key + 'To': 1000000000},
                           {key + 'From': 3000000000}, {key + 'To': 1000000000}, {}):
                with self.subTest(budget=key, bounds=bounds):
                    result = self.client.post(self.url, {**self.payload, 'contractType': contract, **bounds}, format='json')
                    self.assertEqual(result.status_code, 201, result.data)
                    for field, value in bounds.items():
                        self.assertEqual(result.data['data'][field], value)

    def test_invalid_budget_edits_preserve_values_and_correction_succeeds(self):
        self.client.force_authenticate(self.expert)
        for key, contract in self.budgets:
            with self.subTest(budget=key):
                created = self.client.post(self.url, {**self.payload, 'contractType': contract,
                    key + 'From': 1000000000, key + 'To': 3000000000}, format='json')
                self.assertEqual(created.status_code, 201, created.data)
                record = PropertyRecord.objects.get(pk=created.data['data']['id'])
                for bounds in ({key + 'From': 4000000000}, {key + 'To': 500000000}):
                    result = self.client.patch(f'{self.url}{record.pk}/', bounds, format='json')
                    self.assertEqual(result.status_code, 400, result.data)
                    self.assertIn(key + 'To', result.data)
                    record.refresh_from_db()
                    self.assertEqual((record.data[key + 'From'], record.data[key + 'To']), (1000000000, 3000000000))
                result = self.client.patch(f'{self.url}{record.pk}/', {key + 'To': 4000000000}, format='json')
                self.assertEqual(result.status_code, 200, result.data)
