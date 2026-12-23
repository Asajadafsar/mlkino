from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class PropertyFloorValidationTests(TestCase):
    url = '/api/panel/files/'
    payload = {
        'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم',
        'address': 'نشانی آزمایشی', 'area': 90, 'totalPrice': 9000000,
        'ownerName': 'مالک نمونه', 'ownerPhone': '09120009623',
    }

    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09120009621', role=User.Role.AGENCY)
        self.expert = User.objects.create_user('09120009622', role=User.Role.EXPERT)
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.client = APIClient()

    def test_create_rejects_floor_above_total_for_both_roles_and_contracts(self):
        for user in (self.agency, self.expert):
            self.client.force_authenticate(user)
            for contract in ('فروش', 'رهن و اجاره'):
                with self.subTest(role=user.role, contract=contract):
                    result = self.client.post(self.url, {**self.payload, 'contractType': contract,
                        'mortgagePrice': 1000000, 'floor': 8, 'totalFloor': 3}, format='json')
                    self.assertEqual(result.status_code, 400, result.data)
                    self.assertIn('floor', result.data)
                    self.assertFalse(PropertyRecord.objects.exists())

    def test_equal_ground_and_basement_floors_remain_valid(self):
        self.client.force_authenticate(self.expert)
        for floor in (3, 0, -1):
            with self.subTest(floor=floor):
                result = self.client.post(self.url, {**self.payload, 'floor': floor, 'totalFloor': 3}, format='json')
                self.assertEqual(result.status_code, 201, result.data)
                self.assertEqual(result.data['data']['floor'], floor)

    def test_invalid_edit_preserves_saved_floors_and_correction_succeeds(self):
        self.client.force_authenticate(self.expert)
        created = self.client.post(self.url, {**self.payload, 'floor': 3, 'totalFloor': 8}, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        record = PropertyRecord.objects.get(pk=created.data['data']['id'])
        for values in ({'totalFloor': 2}, {'floor': 9}):
            with self.subTest(values=values):
                result = self.client.patch(f'{self.url}{record.pk}/', values, format='json')
                self.assertEqual(result.status_code, 400, result.data)
                self.assertIn('floor', result.data)
                record.refresh_from_db()
                self.assertEqual((record.data['floor'], record.data['totalFloor']), (3, 8))
        result = self.client.patch(f'{self.url}{record.pk}/', {'floor': 3, 'totalFloor': 3}, format='json')
        self.assertEqual(result.status_code, 200, result.data)
