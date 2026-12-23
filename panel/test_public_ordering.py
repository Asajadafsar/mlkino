from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User
from .models import PropertyRecord


class PublicPriceOrderingTests(TestCase):
    url = '/api/panel/public/catalog/'

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009301', role='agency')
        self.visitor = User.objects.create_user('09000009302')
        self.low = self.create(totalPrice='۹٬۰۰۰', featured=True)
        self.mid = self.create(totalPrice='20,000', area=250)
        self.high = self.create(totalPrice=100000, area=950)
        self.tie = self.create(totalPrice=20000)
        self.unknown = self.create(totalPrice=0)

    def create(self, *, kind='file', featured=False, **data):
        return PropertyRecord.objects.create(kind=kind, created_by=self.agency,
            publication_state='published', featured=featured,
            data={'title': 'مرتب سازی تست', 'propertyType': 'آپارتمان',
                  'contractType': 'فروش', 'status': 'فعال', **({'area': 100} if kind == 'file' else {}), **data})

    def ids(self, **params):
        response = self.client.get(self.url, {'contractType': 'فروش', **params})
        self.assertEqual(response.status_code, 200, response.data)
        return [row['id'] for row in response.data['data']['results']]

    def test_numeric_prices_are_sorted_for_guests_and_logged_in_users(self):
        for user in (None, self.visitor):
            self.client.force_authenticate(user)
            with self.subTest(user=user):
                self.assertEqual(self.ids(ordering='cheapest'), [self.low.pk, self.tie.pk, self.mid.pk, self.high.pk, self.unknown.pk])
                self.assertEqual(self.ids(ordering='expensive'), [self.high.pk, self.tie.pk, self.mid.pk, self.low.pk, self.unknown.pk])

    def test_newest_and_default_keep_original_order(self):
        expected = [self.unknown.pk, self.tie.pk, self.high.pk, self.mid.pk, self.low.pk]
        self.assertEqual(self.ids(), expected)
        self.assertEqual(self.ids(ordering='newest'), expected)

    def test_global_ordering_precedes_pagination_and_keeps_stable_ties(self):
        expected = [self.low.pk, self.tie.pk, self.mid.pk, self.high.pk, self.unknown.pk]
        actual = []
        for page in (1, 2, 3):
            response = self.client.get(self.url, {'ordering': 'cheapest', 'contractType': 'فروش', 'page_size': 2, 'page': page})
            self.assertEqual(response.status_code, 200, response.data)
            data = response.data['data']
            self.assertEqual(data['total_results'], 5)
            self.assertEqual(data['has_more'], page < 3)
            actual.extend(row['id'] for row in data['results'])
        self.assertEqual(actual, expected)

    def test_rent_uses_deposit_then_monthly_rent_including_zero_deposit_and_full_mortgage(self):
        first = self.create(contractType='رهن و اجاره', mortgagePrice=100, monthlyRent=20)
        low = self.create(contractType='رهن و اجاره', mortgagePrice=10, monthlyRent=1000)
        tie = self.create(contractType='رهن و اجاره', mortgagePrice=100, monthlyRent=10)
        zero = self.create(contractType='رهن و اجاره', mortgagePrice=0, monthlyRent=50)
        full = self.create(contractType='رهن و اجاره', mortgagePrice=200, monthlyRent=0)
        unknown = self.create(contractType='رهن و اجاره', mortgagePrice=0, monthlyRent=0)
        self.assertEqual(self.ids(contractType='رهن و اجاره', ordering='cheapest'), [zero.pk, low.pk, tie.pk, first.pk, full.pk, unknown.pk])
        self.assertEqual(self.ids(contractType='رهن و اجاره', ordering='expensive'), [full.pk, first.pk, tie.pk, low.pk, zero.pk, unknown.pk])

    def test_request_budgets_use_lower_bound_then_available_upper_bound(self):
        high = self.create(kind='request', totalPriceFrom=800, totalPriceTo=1000)
        low = self.create(kind='request', totalPriceFrom=100, totalPriceTo=200)
        upper_only = self.create(kind='request', totalPriceTo=300)
        unknown = self.create(kind='request')
        self.assertEqual(self.ids(kind='request', ordering='cheapest'), [low.pk, upper_only.pk, high.pk, unknown.pk])

    def test_invalid_or_missing_prices_stay_last_without_breaking_catalog(self):
        invalid = [self.create(totalPrice=value).pk for value in (None, '', -1, 'bad', 'NaN', 'Infinity', True, '1e1000000')]
        ids = self.ids(ordering='expensive')
        self.assertEqual(ids[:4], [self.high.pk, self.tie.pk, self.mid.pk, self.low.pk])
        self.assertEqual(set(ids[4:]), set(invalid + [self.unknown.pk]))

    def test_sorting_respects_filters_featured_and_public_visibility(self):
        self.assertEqual(self.ids(ordering='expensive', featured='1'), [self.low.pk])
        self.assertEqual(self.ids(ordering='cheapest', areaFrom='200'), [self.mid.pk, self.high.pk])
        cancelled = self.create(totalPrice=1, status='کنسل شد')
        self.assertNotIn(cancelled.pk, self.ids(ordering='cheapest'))

    def test_invalid_ordering_has_clear_validation_error(self):
        response = self.client.get(self.url, {'ordering': 'not-valid'})
        self.assertEqual(response.status_code, 400)
        self.assertIn('ordering', response.data)

    def test_filters_and_ordering_work_together_in_all_three_catalogs(self):
        marker = 'three-catalog-regression'
        low = self.create(title=marker, featured=True, totalPrice=100, area=90, roomCount=2)
        high = self.create(title=marker, featured=True, totalPrice=500, area=180,
                           roomCount=3, amenities=['آسانسور'], occupancyStatus='تخلیه')
        plain = self.create(title=marker, totalPrice=300, area=100, roomCount=2)
        request_low = self.create(kind='request', title=marker, totalPriceFrom=100,
                                  totalPriceTo=200, areaFrom=80, areaTo=110, roomCount=2)
        request_high = self.create(kind='request', title=marker, totalPriceFrom=500,
                                   totalPriceTo=700, areaFrom=160, areaTo=220,
                                   roomCount=3, amenities=['آسانسور'], occupancyStatus='تخلیه')
        for user in (None, self.visitor):
            self.client.force_authenticate(user)
            for scope, params, expected, upper in (
                ('files', {}, [low.pk, plain.pk, high.pk], high.pk),
                ('featured', {'featured': '1'}, [low.pk, high.pk], high.pk),
                ('requests', {'kind': 'request'}, [request_low.pk, request_high.pk], request_high.pk),
            ):
                with self.subTest(user=user, scope=scope):
                    base = {'search': marker, **params}
                    self.assertEqual(self.ids(**base, ordering='cheapest'), expected)
                    self.assertEqual(self.ids(**base, ordering='expensive'), expected[::-1])
                    for filters in ({'areaFrom': '150'}, {'priceFrom': '400'},
                                    {'roomCount': '3'}, {'amenities': 'آسانسور'},
                                    {'occupancyStatus': 'تخلیه'}):
                        self.assertEqual(self.ids(**base, ordering='cheapest', **filters), [upper])
                    self.assertEqual(self.ids(**base, ordering='cheapest', areaFrom='900'), [])
                    self.assertEqual(self.ids(**base, ordering='cheapest', contractType='رهن و اجاره'), [])
