from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class PropertyRequiredFieldsTests(TestCase):
    url = '/api/panel/files/'
    payload = {
        'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم',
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
        for field in ('propertyType', 'province', 'county', 'address', 'ownerName', 'ownerPhone'):
            with self.subTest(field=field):
                response = self.client.patch(f'{self.url}{record.pk}/', {field: ' \n\t '}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(field, response.data)
                record.refresh_from_db()
                self.assertEqual(record.data[field], self.payload[field])

    def test_file_and_request_require_province_and_county_by_default(self):
        self.client.force_authenticate(self.expert)
        for url in (self.url, '/api/panel/requests/'):
            for field in ('province', 'county'):
                for value in (None, '', ' \n\t '):
                    with self.subTest(url=url, field=field, value=value):
                        payload = dict(self.payload)
                        payload.pop(field)
                        if value is not None:
                            payload[field] = value
                        response = self.client.post(url, payload, format='json')
                        self.assertEqual(response.status_code, 400, response.data)
                        self.assertIn(field, response.data)
                        self.assertFalse(PropertyRecord.objects.exists())

    def test_legacy_record_status_can_change_without_new_location_but_location_edits_are_validated(self):
        self.client.force_authenticate(self.expert)
        data = {key: value for key, value in self.payload.items() if key not in ('province', 'county')}
        record = PropertyRecord.objects.create(kind='file', created_by=self.expert, office=self.agency,
                                              assigned_expert=self.expert, data=data)
        response = self.client.patch(f'{self.url}{record.pk}/', {'status': 'کنسل شد'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        response = self.client.patch(f'{self.url}{record.pk}/', {'county': ''}, format='json')
        self.assertEqual(response.status_code, 400, response.data)

    def test_owner_phone_formats_and_empty_name_are_rejected_without_creating_a_record(self):
        for user in (self.agency, self.expert):
            self.client.force_authenticate(user)
            for contract in ('فروش', 'رهن و اجاره'):
                for values in ({'ownerPhone': '123'}, {'ownerPhone': '۱۲۳'}, {'ownerPhone': '08120000000'},
                               {'ownerPhone': '091200000000'}, {'ownerName': ''}, {'ownerName': ' \n\t '}):
                    with self.subTest(role=user.role, contract=contract, values=values):
                        payload = {**self.payload, 'contractType': contract, 'mortgagePrice': 1000000, **values}
                        response = self.client.post(self.url, payload, format='json')
                        self.assertEqual(response.status_code, 400, response.data)
                        self.assertIn(next(iter(values)), response.data)
                        self.assertFalse(PropertyRecord.objects.exists())

    def test_edit_rejects_malformed_owner_phone_and_preserves_saved_value(self):
        self.client.force_authenticate(self.expert)
        created = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        record = PropertyRecord.objects.get(pk=created.data['data']['id'])
        response = self.client.patch(f'{self.url}{record.pk}/', {'ownerPhone': '۱۲۳'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('ownerPhone', response.data)
        record.refresh_from_db()
        self.assertEqual(record.data['ownerPhone'], self.payload['ownerPhone'])
