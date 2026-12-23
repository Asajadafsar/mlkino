from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class PropertyRequiredFieldsTests(TestCase):
    url = '/api/panel/files/'
    payload = {
        'propertyType': 'آپارتمان', 'contractType': 'فروش', 'city': 'قم',
        'address': 'نشانی آزمایشی', 'area': 90, 'totalPrice': 9000000,
        'ownerName': 'مالک نمونه', 'ownerPhone': '09120004623',
    }

    def setUp(self):
        self.agency = User.objects.create_user('09120005621', role=User.Role.AGENCY)
        self.expert = User.objects.create_user('09120005622', role=User.Role.EXPERT)
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.client = APIClient()

    def test_create_rejects_missing_empty_and_whitespace_type_or_address(self):
        for user in (self.agency, self.expert):
            self.client.force_authenticate(user)
            for contract in ('فروش', 'رهن و اجاره'):
                for field in ('propertyType', 'address'):
                    for value in (None, '', ' \n\t '):
                        with self.subTest(role=user.role, contract=contract, field=field, value=value):
                            payload = {**self.payload, 'contractType': contract, 'mortgagePrice': 1000000}
                            payload.pop(field)
                            if value is not None:
                                payload[field] = value
                            response = self.client.post(self.url, payload, format='json')
                            self.assertEqual(response.status_code, 400, response.data)
                            self.assertIn(field, response.data)
                            self.assertFalse(PropertyRecord.objects.exists())

    def test_edit_cannot_clear_required_type_or_address(self):
        self.client.force_authenticate(self.expert)
        created = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        record = PropertyRecord.objects.get(pk=created.data['data']['id'])
        for field in ('propertyType', 'address'):
            with self.subTest(field=field):
                response = self.client.patch(f'{self.url}{record.pk}/', {field: ' \n\t '}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(field, response.data)
                record.refresh_from_db()
                self.assertEqual(record.data[field], self.payload[field])
