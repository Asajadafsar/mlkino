from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User


class TechnicalFieldSettingsTests(TestCase):
    settings_url = '/api/panel/settings/'
    files_url = '/api/panel/files/'

    def setUp(self):
        self.admin = User.objects.create_superuser('09120004121', 'sample-password')
        self.expert = User.objects.create_user('09120004122', role=User.Role.EXPERT)
        self.client = APIClient()
        self.file = {
            'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم',
            'address': 'نشانی آزمایشی', 'area': 90, 'totalPrice': 9000000,
            'ownerName': 'مالک نمونه', 'ownerPhone': '09120004123',
        }

    def definition(self, index, kind, options=None):
        return {'id': f'field_{index:016x}', 'label': f'عنوان {kind}', 'type': kind, 'options': options or []}

    def config(self, fields):
        return {'آپارتمان': {'hiddenBuiltins': ['heating'], 'fields': fields}}

    def save_config(self, fields):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(self.settings_url, {'technicalFields': {'config': self.config(fields)}}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.client.force_authenticate(self.expert)

    def test_only_admin_can_configure_fields_and_settings_are_available_to_expert(self):
        field = self.definition(1, 'multiselect', ['آب', 'برق'])
        self.client.force_authenticate(self.expert)
        self.assertEqual(self.client.patch(self.settings_url, {'technicalFields': {'config': self.config([field])}},
                                          format='json').status_code, 403)
        self.save_config([field])
        appearance = self.client.get('/api/panel/appearance/').data['data']
        self.assertEqual(appearance['technicalFields']['config'], self.config([field]))
        self.client.force_authenticate(self.admin)
        settings_payload = self.client.get(self.settings_url).data['data']
        self.assertTrue(settings_payload['features']['sellerRequests'])
        self.assertEqual(self.client.patch(self.settings_url, settings_payload, format='json').status_code, 200)
        bad = self.config([self.definition(2, 'select', ['آب', ' آب '])])
        response = self.client.patch(self.settings_url, {'technicalFields': {'config': bad}}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('technicalFields.config', response.data['errors'])

    def test_file_round_trip_normalizes_every_type_and_preserves_retired_values(self):
        examples = [
            ('text', '  نمونه  ', 'نمونه', []),
            ('textarea', 'سطر اول\nسطر دوم', 'سطر اول\nسطر دوم', []),
            ('integer', '۱۲', 12, []),
            ('decimal', '۲٫۵', 2.5, []),
            ('range', {'min': '۳', 'max': '۷'}, {'min': 3.0, 'max': 7.0}, []),
            ('boolean', False, False, []),
            ('select', 'مستقل', 'مستقل', ['مستقل', 'اشتراکی']),
            ('multiselect', ['آب', 'برق'], ['آب', 'برق'], ['آب', 'برق', 'گاز']),
            ('date', '2026-12-04', '2026-12-04', []),
        ]
        fields = [self.definition(index, kind, options) for index, (kind, raw, expected, options) in enumerate(examples)]
        self.save_config(fields)
        values = {field['id']: example[1] for field, example in zip(fields, examples)}
        response = self.client.post(self.files_url, {**self.file, 'technicalCustomInput': values}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        row = response.data['data']
        saved = row['technicalCustom']
        self.assertEqual({key: entry['value'] for key, entry in saved.items()},
                         {field['id']: example[2] for field, example in zip(fields, examples)})
        self.assertNotIn('technicalCustomInput', row)

        self.save_config(fields[1:])
        url = f'{self.files_url}{row["id"]}/'
        edited = self.client.patch(url, {'description': 'ویرایش فایل'}, format='json')
        self.assertEqual(edited.status_code, 200, edited.data)
        self.assertEqual(edited.data['data']['technicalCustom'], saved)
        clear_id = fields[-1]['id']
        cleared = self.client.patch(url, {'technicalCustomInput': {clear_id: ''}}, format='json')
        self.assertEqual(cleared.status_code, 200, cleared.data)
        self.assertNotIn(clear_id, cleared.data['data']['technicalCustom'])

    def test_values_are_rejected_for_other_property_types_and_invalid_ranges(self):
        field = self.definition(1, 'range')
        self.save_config([field])
        values = {field['id']: {'min': 20, 'max': 5}}
        response = self.client.post(self.files_url, {**self.file, 'technicalCustomInput': values}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('حداقل', str(response.data['technicalCustomInput']))
        values[field['id']] = {'min': 5}
        response = self.client.post(self.files_url, {
            **self.file, 'propertyType': 'ساختمان ویلایی', 'technicalCustomInput': values,
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('technicalCustomInput', response.data)

    def test_hiding_builtin_fields_blocks_new_values_and_keeps_stored_values(self):
        self.client.force_authenticate(self.expert)
        original = self.client.post(self.files_url, {**self.file, 'heating': 'پکیج'}, format='json')
        self.assertEqual(original.status_code, 201, original.data)
        self.save_config([])
        url = f'{self.files_url}{original.data["data"]["id"]}/'
        edited = self.client.patch(url, {'heating': 'بخاری', 'description': 'ویرایش توضیحات'}, format='json')
        self.assertEqual(edited.status_code, 200, edited.data)
        self.assertEqual(edited.data['data']['heating'], 'پکیج')
        another = self.client.post(self.files_url, {**self.file, 'heating': 'بخاری'}, format='json')
        self.assertEqual(another.status_code, 201, another.data)
        self.assertNotIn('heating', another.data['data'])
