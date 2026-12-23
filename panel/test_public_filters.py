from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User
from .models import PropertyRecord


class PublicLiveFilterTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        user = User.objects.create_user('09000009401', role='agency')
        self.small = PropertyRecord.objects.create(kind='file', created_by=user, publication_state='published', data={'propertyType': 'آپارتمان', 'contractType': 'فروش', 'area': 110, 'roomCount': 1, 'amenities': ['پارکینگ'], 'occupancyStatus': 'مالک'})
        self.large = PropertyRecord.objects.create(kind='file', created_by=user, publication_state='published', featured=True, data={'propertyType': 'آپارتمان', 'contractType': 'فروش', 'area': 950, 'roomCount': 4, 'amenities': ['آسانسور', 'انباری', 'بالکن', 'روف گاردن'], 'occupancyStatus': 'تخلیه'})
        self.medium = PropertyRecord.objects.create(kind='file', created_by=user, publication_state='published', data={'propertyType': 'آپارتمان', 'contractType': 'رهن و اجاره', 'area': 250, 'roomCount': 3, 'amenities': ['انباری', 'بالکن'], 'occupancyStatus': 'مستاجر'})
        self.request = PropertyRecord.objects.create(kind='request', created_by=user, publication_state='published', data={'propertyType': 'آپارتمان', 'contractType': 'فروش', 'areaFrom': 900, 'areaTo': 1100, 'roomCount': 4})

    def ids(self, **params):
        response = self.client.get('/api/panel/public/catalog/', params)
        self.assertEqual(response.status_code, 200, response.data)
        data = response.data['data']
        self.assertEqual(data['total_results'], len(data['results']))
        return {row['id'] for row in data['results']}

    def test_area_ranges_and_property_type_are_applied(self):
        self.assertEqual(self.ids(areaFrom='900', propertyType='آپارتمان'), {self.large.pk})
        self.assertEqual(self.ids(areaTo='120'), {self.small.pk})
        self.assertEqual(self.ids(areaFrom='200', areaTo='300'), {self.medium.pk})
        self.assertEqual(self.ids(areaFrom='1200'), set())

    def test_totals_match_filtered_catalogs_and_do_not_depend_on_page_size(self):
        for filters, expected in (({}, 3), ({'featured': '1'}, 1), ({'kind': 'request'}, 1)):
            with self.subTest(filters=filters):
                first = self.client.get('/api/panel/public/catalog/', {**filters, 'page_size': 1})
                self.assertEqual(first.status_code, 200, first.data)
                self.assertEqual(first.data['data']['total_results'], expected)
                self.assertEqual(len(first.data['data']['results']), 1)
                beyond = self.client.get('/api/panel/public/catalog/', {**filters, 'page_size': 1, 'page': expected + 1})
                self.assertEqual(beyond.status_code, 200, beyond.data)
                self.assertEqual(beyond.data['data']['results'], [])
                self.assertEqual(beyond.data['data']['total_results'], expected)
                empty = self.client.get('/api/panel/public/catalog/', {**filters, 'areaFrom': '1000000'})
                self.assertEqual(empty.status_code, 200, empty.data)
                self.assertEqual(empty.data['data']['results'], [])
                self.assertEqual(empty.data['data']['total_results'], 0)

    def test_bedroom_exact_and_minimum(self):
        self.assertEqual(self.ids(roomCount='3'), {self.medium.pk})
        self.assertEqual(self.ids(roomsFrom='4'), {self.large.pk})

    def test_each_amenity_and_intersections(self):
        self.assertEqual(self.ids(amenities='پارکینگ'), {self.small.pk})
        self.assertEqual(self.ids(amenities='آسانسور'), {self.large.pk})
        self.assertEqual(self.ids(amenities='انباری'), {self.large.pk, self.medium.pk})
        self.assertEqual(self.ids(amenities='بالکن'), {self.large.pk, self.medium.pk})
        self.assertEqual(self.ids(amenities='روف گاردن'), {self.large.pk})
        self.assertEqual(self.ids(amenities='انباری|بالکن|آسانسور'), {self.large.pk})

    def test_occupancy_uses_real_persisted_field(self):
        for status, expected in [('مالک', self.small), ('تخلیه', self.large), ('مستاجر', self.medium)]:
            self.assertEqual(self.ids(occupancyStatus=status), {expected.pk})
        self.assertEqual(self.ids(occupancyStatus='تخلیه|مالک'), {self.small.pk, self.large.pk})

    def test_filters_combine_with_featured_contract_and_request_kind(self):
        self.assertEqual(self.ids(areaFrom='900', roomCount='4', amenities='آسانسور|بالکن', occupancyStatus='تخلیه', featured='1', contractType='فروش'), {self.large.pk})
        self.assertEqual(self.ids(areaFrom='900', contractType='رهن و اجاره'), set())
        self.assertEqual(self.ids(kind='request', areaFrom='1000'), {self.request.pk})

    def test_invalid_ranges_return_validation_errors(self):
        for params in ({'areaFrom': '900', 'areaTo': '100'}, {'areaFrom': '-1'}, {'areaFrom': 'NaN'}, {'priceFrom': '300', 'priceTo': '100'}):
            with self.subTest(params=params):
                self.assertEqual(self.client.get('/api/panel/public/catalog/', params).status_code, 400)
