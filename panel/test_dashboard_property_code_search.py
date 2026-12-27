from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from accounts.models import User
from panel.models import AgencyExpertLink, PropertyRecord


class DashboardPropertyCodeSearchTests(TestCase):
    url = '/api/panel/dashboard/estate-overview/'

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009501', role='agency', province='قم', city='قم')
        self.expert = User.objects.create_user('09000009502', role='expert', province='قم', city='قم')
        self.other = User.objects.create_user('09000009503', role='agency', province='قم', city='قم')
        self.other_expert = User.objects.create_user('09000009504', role='expert', province='قم', city='قم')
        self.admin = User.objects.create_superuser('09000009505', 'test-password')
        self.buyer = User.objects.create_user('09000009506')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.other_expert)
        self.file = self.record(2)
        self.second = self.record(4)
        self.foreign = self.record(12, owner=self.other)
        self.request = PropertyRecord.objects.create(pk=3, kind='request', created_by=self.buyer,
            publication_state='published', data={'title': 'درخواست نمونه', 'propertyType': 'آپارتمان', 'province': 'قم', 'city': 'قم', 'contractType': 'فروش'})
        self.client.force_authenticate(self.agency)

    def record(self, pk, owner=None, **extra):
        return PropertyRecord.objects.create(pk=pk, kind='file', created_by=owner or self.expert,
            assigned_expert=None if owner else self.expert, office=owner or self.agency, publication_state='published',
            data={'title': f'ملک آزمایش {pk}', 'province': 'قم', 'city': 'قم', 'propertyType': 'آپارتمان',
                  'contractType': 'فروش', 'status': 'فعال', 'area': 120, 'totalPrice': 9000000, 'latitude': 34.64, 'longitude': 50.87, **extra})

    def get(self, **params):
        response = self.client.get(self.url, {'browse': '1', 'advanced': '1', 'detail': '1', 'paginate': '1', 'map_layers': 'files', **params})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']

    def test_padded_full_and_local_digit_codes_find_the_exact_file(self):
        for pk in [2, 4]:
            for code in [str(pk), f'{pk:05}', f'MLK-{pk:05}', f'mlk-{pk:05}', f' MLK - {pk:05} ',
                         f'{pk:05}'.translate(str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹')),
                         f'MLK-{pk:05}'.translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))]:
                with self.subTest(code=code):
                    result = self.get(recordId=code)
                    self.assertEqual([row['id'] for row in result['rows']], [pk])
                    self.assertEqual([point['id'] for point in result['points']], [pk])
                    self.assertEqual(result['matching_items'], 1)
                    self.assertEqual(result['matching_files'], 1)

    def test_search_works_for_permitted_professionals_and_administrator(self):
        for user in [self.agency, self.expert, self.admin]:
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                self.assertEqual([row['id'] for row in self.get(recordId='MLK-00002')['rows']], [2])

    def test_id_filter_does_not_expand_other_office_or_expert_scope(self):
        for user in [self.other, self.other_expert]:
            self.client.force_authenticate(user)
            result = self.get(recordId='MLK-00002')
            self.assertEqual(result['rows'], [])
            self.assertEqual(result['matching_items'], 0)
        self.client.force_authenticate(self.agency)
        self.assertEqual(self.get(recordId='MLK-00012')['rows'], [])

    def test_code_respects_public_visibility_for_ordinary_users(self):
        self.client.force_authenticate(self.buyer)
        self.assertEqual([row['id'] for row in self.get(recordId='MLK-00002')['rows']], [2])
        PropertyRecord.objects.filter(pk=2).update(publication_state='draft')
        self.assertEqual(self.get(recordId='MLK-00002')['rows'], [])
        PropertyRecord.objects.filter(pk=2).update(publication_state='published', archived_at=timezone.now())
        self.assertEqual(self.get(recordId='MLK-00002')['rows'], [])

    def test_invalid_or_missing_codes_return_empty_without_broadening_the_search(self):
        for code in ['MLK-99999', '00000', 'MLK-bad', '2.0', '-2', 'file-2', 'REQ-00002', '0'*5000]:
            with self.subTest(code=code[:30]):
                result = self.get(recordId=code)
                self.assertEqual(result['rows'], [])
                self.assertEqual(result['points'], [])
                self.assertEqual(result['matching_items'], 0)

    def test_code_intersects_existing_property_price_and_area_filters(self):
        result = self.get(recordId='MLK-00002', propertyType='آپارتمان', areaFrom='100', priceTo='10000000')
        self.assertEqual([row['id'] for row in result['rows']], [2])
        for filters in [{'propertyType': 'زمین'}, {'areaFrom': '900'}, {'priceFrom': '10000000'}]:
            with self.subTest(filters=filters):
                self.assertEqual(self.get(recordId='MLK-00002', **filters)['rows'], [])

    def test_code_keeps_total_statistics_and_pagination_consistent(self):
        result = self.get(recordId='MLK-00002')
        self.assertEqual(result['counts']['files']['total'], 2)
        result = self.get(recordId='00002', page='2')
        self.assertEqual(result['matching_items'], 1)
        self.assertEqual(result['rows'], [])
        self.assertFalse(result['has_more'])
        self.assertEqual({row['id'] for row in self.get(recordId='')['rows']}, {2, 4})

    def test_record_id_is_taken_from_the_model_not_json_metadata(self):
        self.file.data['id'] = 999
        self.file.save(update_fields=['data'])
        self.assertEqual([row['id'] for row in self.get(recordId='00002')['rows']], [2])
        self.assertEqual(self.get(recordId='00999')['rows'], [])

    def test_request_kind_and_archived_files_remain_separate(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual([row['id'] for row in self.get(recordId='MLK-00003', map_layers='requests')['rows']], [3])
        self.assertEqual(self.get(recordId='MLK-00003')['rows'], [])
        PropertyRecord.objects.filter(pk=2).update(archived_at=timezone.now())
        self.assertEqual(self.get(recordId='MLK-00002')['rows'], [])

    def test_guest_cannot_search_the_authenticated_dashboard(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url, {'recordId': 'MLK-00002'}).status_code, [401, 403])
