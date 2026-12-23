from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import PropertyRecord


class RecordFormSettingsTests(TestCase):
    settings_url = '/api/panel/settings/'
    file_url = '/api/panel/files/'
    request_url = '/api/panel/requests/'
    base = {'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم'}
    complete = {'address': 'نشانی آزمایشی', 'area': 90, 'totalPrice': 9000000,
                'ownerName': 'مالک نمونه', 'ownerPhone': '09120004623'}

    def setUp(self):
        self.admin = User.objects.create_superuser('09120004621', 'sample-password')
        self.expert = User.objects.create_user('09120004622', role=User.Role.EXPERT)
        self.client = APIClient()

    @staticmethod
    def field(index, section, kind):
        return {'id': f'field_{index:016x}', 'label': f'عنوان {index}', 'type': kind, 'options': [],
                'hint': '', 'unit': '', 'section': section}

    def save(self, config, status=200):
        self.client.force_authenticate(self.admin)
        result = self.client.patch(self.settings_url, {'recordForms': {'config': config}}, format='json')
        self.assertEqual(result.status_code, status, result.data)
        self.client.force_authenticate(self.expert)
        return result

    def test_scopes_and_required_builtin_validation(self):
        config = {'request': {'*': {'builtins': {'city': {'label': 'شهر محل جستجو', 'hint': 'انتخاب شهر'}}}}}
        self.client.force_authenticate(self.expert)
        self.assertEqual(self.client.patch(self.settings_url, {'recordForms': {'config': config}}, format='json').status_code, 403)
        self.save(config)
        appearance = self.client.get('/api/panel/appearance/').data['data']
        self.assertEqual(appearance['recordForms']['config'], config)
        invalid = [
            {'file': {'*': {'builtins': {'ownerPhone': {'hidden': 'invalid'}}}}},
            {'file': {'*': {'builtins': {'totalPrice': {'input': 'textarea'}}}}},
            {'file': {'*': {'fields': [self.field(1, 'applicant', 'text')]}}},
            {'request': {'*': {'fields': [self.field(1, 'applicant', 'text')]},
                         'آپارتمان': {'fields': [self.field(1, 'base', 'text')]}}},
        ]
        for item in invalid:
            with self.subTest(item=item):
                self.assertIn('recordForms.config', self.save(item, status=400).data['errors'])

    def test_builtin_requirements_can_be_disabled_or_filled_automatically(self):
        self.save({'file': {'*': {'builtins': {
            'propertyType': {'hidden': True, 'defaultValue': 'ساختمان ویلایی'},
            'contractType': {'hidden': True, 'defaultValue': 'رهن و اجاره'},
            'ownerPhone': {'hidden': True}, 'ownerName': {'required': False},
            'area': {'required': False}, 'address': {'hidden': True}, 'city': {'hidden': True},
            'province': {'hidden': True}, 'county': {'hidden': True},
            'mortgagePrice': {'required': False}, 'monthlyRent': {'required': False},
        }}}})
        response = self.client.post(self.file_url, {}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['data']['propertyType'], 'ساختمان ویلایی')
        self.assertEqual(response.data['data']['contractType'], 'رهن و اجاره')
        self.assertNotIn('ownerPhone', response.data['data'])

    def test_custom_values_in_all_stages_and_private_national_code(self):
        file_fields = [
            self.field(1, 'base', 'text'), self.field(2, 'financial', 'currency'),
            self.field(3, 'technical', 'boolean'), self.field(4, 'description', 'textarea'),
        ]
        request_fields = [
            self.field(5, 'base', 'text'), self.field(6, 'financial', 'range'),
            self.field(7, 'technical', 'integer'), self.field(8, 'applicant', 'nationalCode'),
            self.field(9, 'description', 'textarea'),
        ]
        self.save({'file': {'*': {'fields': file_fields}}, 'request': {'آپارتمان': {'fields': request_fields}}})
        for url, inputs, fields in [
            (self.file_url, ['آزمایشی', '۱۲٬۳۴۵', False, 'سطر اول\nسطر دوم'], file_fields),
            (self.request_url, ['آزمایشی', {'min': '۳', 'max': '۹'}, '۴', '۰۰۱۳۵۴۷۹۶۸', 'توضیحات'], request_fields),
        ]:
            with self.subTest(url=url):
                payload = {field['id']: value for field, value in zip(fields, inputs)}
                response = self.client.post(url, {
                    **self.base, **(self.complete if url == self.file_url else {}), 'technicalCustomInput': payload,
                }, format='json')
                self.assertEqual(response.status_code, 201, response.data)
                record = response.data['data']
                self.assertEqual([record['technicalCustom'][field['id']]['section'] for field in fields],
                                 [field['section'] for field in fields])
                if url == self.file_url:
                    self.assertEqual(record['technicalCustom'][fields[1]['id']]['value'], 12345)
                    self.assertEqual(record['technicalCustom'][fields[1]['id']]['propertyType'], '*')
                else:
                    self.assertEqual(record['technicalCustom'][fields[3]['id']]['value'], '0013547968')
                    PropertyRecord.objects.filter(kind='request', pk=record['id']).update(publication_state='published')
                    public = APIClient().get(f'/api/panel/public/catalog/{record["id"]}/')
                    self.assertEqual(public.status_code, 200, public.data)
                    self.assertNotContains(public, '0013547968')
                    self.assertNotContains(public, 'technicalCustom')
        mismatch = self.client.post(self.request_url, {
            **self.base, 'technicalCustomInput': {file_fields[0]['id']: 'فایل'},
        }, format='json')
        self.assertEqual(mismatch.status_code, 400, mismatch.data)
        invalid_code = self.client.post(self.request_url, {
            **self.base, 'technicalCustomInput': {request_fields[3]['id']: '۱۱۱۱۱۱۱۱۱۱'},
        }, format='json')
        self.assertEqual(invalid_code.status_code, 400, invalid_code.data)

    def test_hidden_values_are_ignored_on_write_and_older_information_survives(self):
        self.client.force_authenticate(self.expert)
        original = self.client.post(self.request_url, {
            **self.base, 'description': 'توضیح ثبت‌شده', 'monthlyRentFrom': 4000,
        }, format='json')
        self.assertEqual(original.status_code, 201, original.data)
        entry = original.data['data']
        self.save({
            'request': {'*': {'builtins': {'description': {'hidden': True}, 'monthlyRent': {'hidden': True}}},
                        'ساختمان ویلایی': {'builtins': {'description': {'hidden': False}}}},
            'file': {'*': {'builtins': {'publicationStatus': {'hidden': True}}}},
        })
        updated = self.client.patch(f'{self.request_url}{entry["id"]}/', {
            'description': 'تغییر نادیده گرفته می‌شود', 'monthlyRentFrom': 9000,
        }, format='json')
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(updated.data['data']['description'], 'توضیح ثبت‌شده')
        self.assertEqual(updated.data['data']['monthlyRentFrom'], 4000)
        override = self.client.post(self.request_url, {
            **self.base, 'propertyType': 'ساختمان ویلایی', 'description': 'فعال',
        }, format='json')
        self.assertEqual(override.status_code, 201, override.data)
        self.assertEqual(override.data['data']['description'], 'فعال')
        hidden_draft = self.client.post(self.file_url, {**self.base, 'publicationStatus': 'draft'}, format='json')
        self.assertEqual(hidden_draft.status_code, 400, hidden_draft.data)

        owner = User.objects.create_user('09120004624', first_name='مالک', last_name='نمونه')
        self.client.force_authenticate(owner)
        owner_draft = self.client.post('/api/panel/workflows/owner-submissions/', {
            'propertyType': 'آپارتمان', 'contractType': 'فروش', 'publicationStatus': 'draft',
        }, format='json')
        self.assertEqual(owner_draft.status_code, 201, owner_draft.data)
        self.assertEqual(owner_draft.data['data']['publication_state'], 'draft')
