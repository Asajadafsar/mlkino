from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import OfficeSubscription, User
from .models import PropertyRecord


class PublicFeaturedCatalogTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.office = User.objects.create_user('09000009616', role='agency')
        self.low = self.create(totalPrice=100)
        self.high = self.create(totalPrice=300)
        self.rent = self.create(contractType='رهن و اجاره', mortgagePrice=20)
        self.manual = self.create(featured=True, totalPrice=200)
        self.paid = self.create(totalPrice=150)
        self.subscription = OfficeSubscription.objects.create(
            office=self.office, tier='pro', paid_until=timezone.now() + timedelta(days=30),
        )
        self.subscription.promoted_files.add(self.paid)
        self.create(status='کنسل شد')
        self.create(publication_state='pending')
        self.create(kind='request', featured=True)

    def create(self, *, kind='file', featured=False, publication_state='published', **data):
        return PropertyRecord.objects.create(
            kind=kind, created_by=self.office, office=self.office, featured=featured,
            publication_state=publication_state,
            data={'title': 'آگهی آزمایشی', 'propertyType': 'آپارتمان',
                  'contractType': 'فروش', 'area': 100, 'status': 'فعال', **data},
        )

    def catalog(self, **params):
        response = self.client.get('/api/panel/public/catalog/', {'kind': 'file', **params})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']

    def test_omitting_featured_keeps_the_complete_public_catalog(self):
        data = self.catalog()
        self.assertEqual(data['total_results'], 5)
        self.assertEqual({row['id'] for row in data['results']},
                         {self.low.pk, self.high.pk, self.rent.pk, self.manual.pk, self.paid.pk})

    def test_regular_filter_excludes_manual_and_paid_featured_files(self):
        for value in ('0', 'false'):
            with self.subTest(featured=value):
                data = self.catalog(featured=value)
                self.assertEqual(data['total_results'], 3)
                self.assertEqual({row['id'] for row in data['results']},
                                 {self.low.pk, self.high.pk, self.rent.pk})
                self.assertTrue(all(row['featured'] is False for row in data['results']))

    def test_featured_filter_keeps_manual_and_paid_files(self):
        for value in ('1', 'true'):
            with self.subTest(featured=value):
                data = self.catalog(featured=value)
                self.assertEqual(data['total_results'], 2)
                self.assertEqual({row['id'] for row in data['results']}, {self.manual.pk, self.paid.pk})
                self.assertTrue(all(row['featured'] is True for row in data['results']))

    def test_regular_filter_precedes_sorting_and_pagination(self):
        for ordering, expected in (
            ('newest', [self.high.pk, self.low.pk]),
            ('cheapest', [self.low.pk, self.high.pk]),
            ('expensive', [self.high.pk, self.low.pk]),
        ):
            for page, pk in enumerate(expected, 1):
                with self.subTest(ordering=ordering, page=page):
                    data = self.catalog(featured='0', contractType='فروش', areaFrom=90,
                                        areaTo=110, ordering=ordering, page_size=1, page=page)
                    self.assertEqual(data['total_results'], 2)
                    self.assertEqual([row['id'] for row in data['results']], [pk])
                    self.assertEqual(data['has_more'], page == 1)

    def test_expired_promotion_returns_to_regular_files(self):
        self.subscription.paid_until = timezone.now() - timedelta(seconds=1)
        self.subscription.save(update_fields=['paid_until'])
        regular = self.catalog(featured='0')
        self.assertEqual({row['id'] for row in regular['results']},
                         {self.low.pk, self.high.pk, self.rent.pk, self.paid.pk})
        self.assertTrue(all(row['featured'] is False for row in regular['results']))
        featured = self.catalog(featured='1')
        self.assertEqual([row['id'] for row in featured['results']], [self.manual.pk])

    def test_no_regular_files_does_not_fall_back_to_featured(self):
        PropertyRecord.objects.filter(pk__in=[self.low.pk, self.high.pk, self.rent.pk]).delete()
        data = self.catalog(featured='0')
        self.assertEqual(data['total_results'], 0)
        self.assertEqual(data['results'], [])
        self.assertFalse(data['has_more'])
