from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyFavorite, PropertyRecord, PropertyVisit, VisitSlot


class CancelledPublicListingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009701', role='agency')
        self.expert = User.objects.create_user('09000009702', role='expert')
        self.visitor = User.objects.create_user('09000009703', first_name='بازدیدکننده تست')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.file = self.create_file()
        self.active = self.create_file()
        start = timezone.now() + timedelta(days=2)
        self.slot = VisitSlot.objects.create(
            property=self.file, expert=self.expert, starts_at=start,
            ends_at=start + timedelta(hours=1), is_public=True,
        )
        self.public_url = f'/api/panel/public/catalog/{self.file.pk}/'

    def create_file(self, **data):
        return PropertyRecord.objects.create(
            kind='file', created_by=self.agency, office=self.agency,
            assigned_expert=self.expert, publication_state='published', featured=True,
            data={'title': 'آگهی آزمایشی', 'propertyType': 'آپارتمان',
                  'contractType': 'فروش', 'province': 'قم', 'city': 'قم',
                  'status': 'فعال', 'latitude': 34.64, 'longitude': 50.87, **data},
        )

    def change_status(self, user, status):
        self.client.force_authenticate(user)
        response = self.client.patch(
            f'/api/panel/files/{self.file.pk}/', {'status': status}, format='json',
        )
        self.assertEqual(response.status_code, 200, response.data)

    def test_panel_cancellation_hides_file_from_all_public_surfaces(self):
        self.assertEqual(self.client.get(self.public_url).status_code, 200)
        self.change_status(self.agency, 'کنسل شد')
        for user in (None, self.visitor):
            self.client.force_authenticate(user)
            with self.subTest(user=user):
                for params in ({}, {'featured': 'true'}, {'search': 'آگهی'}):
                    response = self.client.get('/api/panel/public/catalog/', params)
                    self.assertEqual(response.status_code, 200, response.data)
                    data = response.data['data']
                    self.assertEqual(data['total_results'], 1)
                    self.assertEqual([row['id'] for row in data['results']], [self.active.pk])
                self.assertEqual(self.client.get(self.public_url).status_code, 404)
                self.assertEqual(self.client.get(self.public_url + 'visit-slots/').status_code, 404)
                points = self.client.get('/api/panel/public/map/').data['data']['results']
                self.assertEqual([row['id'] for row in points], [self.active.pk])
                stats = self.client.get('/api/panel/public/config/').data['data']['stats']
                self.assertEqual(stats['files'], 1)

    def test_stale_booking_page_cannot_book_after_expert_cancels_file(self):
        slots = self.client.get(self.public_url + 'visit-slots/').data['data']['results']
        self.assertEqual([row['id'] for row in slots], [self.slot.pk])
        self.change_status(self.expert, 'کنسل شد')
        self.client.force_authenticate(self.visitor)
        response = self.client.post(
            self.public_url + 'visits/', {'slot_id': self.slot.pk}, format='json',
        )
        self.assertEqual(response.status_code, 404, response.data)
        self.assertFalse(PropertyVisit.objects.exists())
        self.slot.refresh_from_db()
        self.assertTrue(self.slot.active)

    def test_cancelled_file_is_kept_in_panel_and_can_be_reactivated(self):
        self.change_status(self.agency, 'کنسل شد')
        response = self.client.get(f'/api/panel/files/{self.file.pk}/')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['status'], 'کنسل شد')
        self.file.refresh_from_db()
        self.assertEqual(self.file.publication_state, 'published')
        self.assertEqual(self.client.get(self.public_url).status_code, 404)
        self.change_status(self.agency, 'فعال')
        self.assertEqual(self.client.get(self.public_url).status_code, 200)

    def test_existing_cancelled_records_are_hidden_without_a_data_migration(self):
        self.file.data['status'] = 'کنسل شد'
        self.file.save(update_fields=['data'])
        self.assertEqual(self.client.get(self.public_url).status_code, 404)

    def test_legacy_published_files_without_status_stay_visible(self):
        for data in ({}, {'status': None}, {'status': ''}, {'status': 'فعال'}):
            with self.subTest(data=data):
                self.file.data.pop('status', None)
                self.file.data.update(data)
                self.file.save(update_fields=['data'])
                self.assertEqual(self.client.get(self.public_url).status_code, 200)

    def test_cancelled_favorite_is_hidden_but_not_deleted(self):
        favorite = PropertyFavorite.objects.create(user=self.visitor, property=self.file)
        self.change_status(self.agency, 'کنسل شد')
        self.client.force_authenticate(self.visitor)
        url = '/api/panel/workflows/favorites/'
        response = self.client.get(url)
        self.assertEqual(response.data['data']['total_results'], 0)
        self.assertEqual(self.client.get(url, {'ids': 'true'}).data['data']['ids'], [])
        self.assertEqual(self.client.post(url, {'property_id': self.file.pk}).status_code, 404)
        self.assertTrue(PropertyFavorite.objects.filter(pk=favorite.pk).exists())
