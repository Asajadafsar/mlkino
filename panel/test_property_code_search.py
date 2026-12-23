from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord


class PropertyCodeSearchTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009201', role='agency')
        self.expert = User.objects.create_user('09000009202', role='expert')
        self.other_agency = User.objects.create_user('09000009203', role='agency')
        self.other_expert = User.objects.create_user('09000009204', role='expert')
        self.admin = User.objects.create_superuser('09000009205', 'test-password')
        self.user = User.objects.create_user('09000009206')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.other_expert)
        self.file = PropertyRecord.objects.create(pk=2, kind='file', created_by=self.expert,
            office=self.agency, assigned_expert=self.expert, publication_state='published',
            data={'title': 'آپارتمان نمونه', 'city': 'قم', 'propertyType': 'آپارتمان',
                  'contractType': 'فروش', 'status': 'فعال', 'area': 120})
        self.request = PropertyRecord.objects.create(pk=3, kind='request', created_by=self.user,
            data={'title': 'درخواست نمونه', 'city': 'تهران', 'propertyType': 'آپارتمان',
                  'contractType': 'فروش', 'areaFrom': 80, 'areaTo': 140})
        self.foreign = PropertyRecord.objects.create(pk=12, kind='file', created_by=self.other_agency,
            office=self.other_agency, data={'title': 'ملک دفتر دیگر', 'propertyType': 'زمین'})
        self.client.force_authenticate(self.agency)

    def get(self, kind='files', **params):
        response = self.client.get(f'/api/panel/{kind}/', params)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']

    def test_padded_plain_full_and_local_digit_codes_find_same_file(self):
        for field in ('search', 'recordId'):
            for code in ('00002', '2', 'MLK-00002', 'mlk-00002', 'MLK-۰۰۰۰۲', '۰۰۰۰۲', '٠٠٠٠٢', '  MLK - 00002  '):
                with self.subTest(field=field, code=code):
                    data = self.get(**{field: code})
                    self.assertEqual(data['total_results'], 1)
                    self.assertEqual([row['id'] for row in data['results']], [self.file.pk])

    def test_agency_expert_and_superadmin_find_accessible_file(self):
        for user in (self.agency, self.expert, self.admin):
            self.client.force_authenticate(user)
            for field in ('search', 'recordId'):
                with self.subTest(role=user.role, field=field):
                    self.assertEqual([row['id'] for row in self.get(**{field: '00002'})['results']], [2])

    def test_code_search_does_not_expand_visibility_to_other_offices_or_experts(self):
        for user in (self.other_agency, self.other_expert, self.user):
            self.client.force_authenticate(user)
            for field in ('search', 'recordId'):
                with self.subTest(role=user.role, field=field):
                    self.assertEqual(self.get(**{field: 'MLK-00002'})['total_results'], 0)
        self.client.force_authenticate(self.agency)
        self.assertEqual(self.get(recordId='00012')['total_results'], 0)
        self.assertEqual(self.get(search='MLK-00012')['total_results'], 0)

    def test_regular_text_search_is_preserved(self):
        for search in ('آپارتمان', 'قم', 'نمونه', '120'):
            with self.subTest(search=search):
                self.assertEqual([row['id'] for row in self.get(search=search)['results']], [2])
        self.assertEqual(self.get(search='شیراز')['results'], [])

    def test_missing_and_invalid_exact_codes_return_no_results_without_errors(self):
        for code in ('00000', 'MLK-99999', 'MLK-invalid', '2.0', '-2', 'file-2', '0' * 5000):
            with self.subTest(code=code[:40]):
                self.assertEqual(self.get(recordId=code)['results'], [])
        self.assertEqual(self.get(search='MLK-99999')['total_results'], 0)

    def test_code_intersects_existing_filters_and_pagination(self):
        self.assertEqual([row['id'] for row in self.get(search='00002', propertyType='آپارتمان', areaFrom='100')['results']], [2])
        self.assertEqual(self.get(search='00002', city='تهران')['total_results'], 0)
        self.assertEqual(self.get(search='00002', recordId='00012')['total_results'], 0)
        data = self.get(recordId='00002', page=2, page_size=1)
        self.assertEqual(data['total_results'], 1)
        self.assertEqual(data['results'], [])
        self.assertFalse(data['has_more'])

    def test_request_code_works_within_kind_and_ordinary_user_scope(self):
        self.client.force_authenticate(self.user)
        for field in ('search', 'recordId'):
            self.assertEqual([row['id'] for row in self.get(kind='requests', **{field: 'MLK-00003'})['results']], [3])
            self.assertEqual(self.get(kind='requests', **{field: 'MLK-00002'})['total_results'], 0)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.get(recordId='00003')['total_results'], 0)

    def test_guest_still_cannot_search_panel_files(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get('/api/panel/files/', {'search': '00002'}).status_code, (401, 403))
