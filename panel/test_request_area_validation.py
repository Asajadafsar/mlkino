from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class RequestAreaValidationTests(TestCase):
    url = '/api/panel/requests/'
    payload = {'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم'}

    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09120008621', role=User.Role.AGENCY)
        self.expert = User.objects.create_user('09120008622', role=User.Role.EXPERT)
        self.customer = User.objects.create_user('09120008623')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.client = APIClient()

    def test_create_rejects_reversed_area_for_all_roles_and_contracts(self):
        for user in (self.agency, self.expert, self.customer):
            self.client.force_authenticate(user)
            for contract in ('فروش', 'رهن و اجاره'):
                with self.subTest(role=user.role, contract=contract):
                    result = self.client.post(self.url, {**self.payload, 'contractType': contract,
                        'areaFrom': 500, 'areaTo': 100}, format='json')
                    self.assertEqual(result.status_code, 400, result.data)
                    self.assertIn('areaTo', result.data)
                    self.assertFalse(PropertyRecord.objects.exists())

    def test_valid_equal_and_optional_area_bounds_remain_accepted(self):
        self.client.force_authenticate(self.customer)
        for bounds in ({'areaFrom': 100, 'areaTo': 500}, {'areaFrom': 100, 'areaTo': 100},
                       {'areaFrom': 500}, {'areaTo': 100}, {}):
            with self.subTest(bounds=bounds):
                result = self.client.post(self.url, {**self.payload, **bounds}, format='json')
                self.assertEqual(result.status_code, 201, result.data)
                for key, value in bounds.items():
                    self.assertEqual(result.data['data'][key], value)

    def test_invalid_edits_preserve_saved_area_and_correction_succeeds(self):
        self.client.force_authenticate(self.expert)
        created = self.client.post(self.url, {**self.payload, 'areaFrom': 100, 'areaTo': 500}, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        record = PropertyRecord.objects.get(pk=created.data['data']['id'])
        for bounds in ({'areaFrom': 600}, {'areaTo': 50}):
            with self.subTest(bounds=bounds):
                result = self.client.patch(f'{self.url}{record.pk}/', bounds, format='json')
                self.assertEqual(result.status_code, 400, result.data)
                self.assertIn('areaTo', result.data)
                record.refresh_from_db()
                self.assertEqual((record.data['areaFrom'], record.data['areaTo']), (100, 500))
        result = self.client.patch(f'{self.url}{record.pk}/', {'areaTo': 600}, format='json')
        self.assertEqual(result.status_code, 200, result.data)
