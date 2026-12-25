from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import PropertyRecord


class PublicCatalogPaginationTests(TestCase):
    url = '/api/panel/public/catalog/'

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009726', role='agency')
        self.files = [self.create(index) for index in range(1, 6)]
        self.featured = [self.create(index, featured=True) for index in range(6, 11)]
        self.requests = [self.create(index, kind='request') for index in range(11, 16)]
        self.create(99, status='کنسل شد')
        self.create(98, publication_state='pending')

    def create(self, index, *, kind='file', featured=False, publication_state='published', status='فعال'):
        return PropertyRecord.objects.create(
            kind=kind, created_by=self.agency, featured=featured, publication_state=publication_state,
            data={'title': f'pagination-{index}', 'propertyType': 'آپارتمان', 'contractType': 'فروش',
                  'area': 120, 'areaFrom': 100, 'areaTo': 140, 'status': status,
                  'totalPrice': index * 100, 'totalPriceFrom': index * 100, 'totalPriceTo': index * 200},
        )

    def scopes(self):
        return (
            ({'kind': 'file'}, self.files + self.featured),
            ({'kind': 'file', 'featured': '1'}, self.featured),
            ({'kind': 'request'}, self.requests),
        )

    def check_pages(self, params, expected):
        ids = []
        page_count = (len(expected) + 1) // 2
        for page in range(1, page_count + 2):
            response = self.client.get(self.url, {**params, 'page': page, 'page_size': 2})
            self.assertEqual(response.status_code, 200, response.data)
            data = response.data['data']
            self.assertEqual(data['page'], page)
            self.assertEqual(data['page_size'], 2)
            self.assertEqual(data['total_results'], len(expected))
            self.assertEqual(data['has_more'], page < page_count)
            self.assertLessEqual(len(data['results']), 2)
            ids.extend(row['id'] for row in data['results'])
        self.assertEqual(ids, [row.pk for row in expected])
        self.assertEqual(len(ids), len(set(ids)))

    def test_all_catalogs_paginate_newest_and_stop_with_an_empty_page(self):
        for params, records in self.scopes():
            with self.subTest(params=params):
                self.check_pages(params, list(reversed(records)))

    def test_filtering_and_price_sorting_apply_before_pagination_in_all_catalogs(self):
        for params, records in self.scopes():
            for ordering in ('cheapest', 'expensive'):
                with self.subTest(params=params, ordering=ordering):
                    expected = records if ordering == 'cheapest' else list(reversed(records))
                    self.check_pages({**params, 'contractType': 'فروش', 'areaFrom': 90,
                                      'ordering': ordering}, expected)
