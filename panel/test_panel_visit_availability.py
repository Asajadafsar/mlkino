from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord, PropertyVisit, VisitSlot


class PanelVisitAvailabilityTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009701', role='agency')
        self.expert = User.objects.create_user('09000009702', role='expert')
        self.visitor = User.objects.create_user('09000009703', first_name='بازدیدکننده')
        self.admin = User.objects.create_superuser('09000009704', 'test-password')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.agency,
            office=self.agency, assigned_expert=self.expert, publication_state='published',
            data={'title': 'فایل قابل بازدید'})
        start = timezone.now() + timedelta(days=3)
        self.slot = VisitSlot.objects.create(property=self.file, expert=self.expert,
            starts_at=start, ends_at=start + timedelta(hours=1))
        self.slots_url = '/api/panel/workflows/visit-slots/'
        self.visits_url = '/api/panel/workflows/visits/'

    def listing(self, user, **params):
        self.client.force_authenticate(user)
        return self.client.get(self.slots_url, params)

    def archive(self):
        self.client.force_authenticate(self.agency)
        response = self.client.post('/api/panel/workflows/archive/',
            {'entity_type': 'property', 'id': self.file.pk, 'archived': True}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

    def test_archived_property_slots_disappear_from_all_role_lists_and_counts(self):
        self.archive()
        for user in (self.agency, self.expert, self.admin, self.visitor):
            with self.subTest(role=user.role):
                response = self.listing(user)
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['data']['results'], [])
                self.assertEqual(response.data['data']['total_results'], 0)
                self.assertEqual(response['Cache-Control'], 'no-store')
        for user in (self.agency, self.expert, self.admin):
            with self.subTest(property_filter=user.role):
                response = self.listing(user, property_id=self.file.pk)
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['data']['results'], [])
        self.assertIn(self.listing(self.visitor, property_id=self.file.pk).status_code, (403, 404))

    def test_stale_selected_slot_cannot_book_after_property_archive(self):
        for user in (self.agency, self.expert, self.admin, self.visitor):
            self.assertEqual(len(self.listing(user, property_id=self.file.pk).data['data']['results']), 1)
        self.archive()
        for user in (self.agency, self.expert, self.admin, self.visitor):
            self.client.force_authenticate(user)
            response = self.client.post(self.visits_url, {'slot_id': self.slot.pk}, format='json')
            self.assertEqual(response.status_code, 404, response.data)
        self.assertFalse(PropertyVisit.objects.exists())
        self.assertTrue(VisitSlot.objects.filter(pk=self.slot.pk).exists())

    def test_professional_direct_booking_and_new_times_reject_archived_property(self):
        self.archive()
        for user in (self.agency, self.expert):
            self.client.force_authenticate(user)
            payload = {'property_id': self.file.pk, 'starts_at': self.slot.starts_at.isoformat(),
                       'ends_at': self.slot.ends_at.isoformat()}
            self.assertEqual(self.client.post(self.visits_url, payload, format='json').status_code, 404)
            self.assertEqual(self.client.post(self.slots_url, payload, format='json').status_code, 404)
            self.assertEqual(self.client.patch(f'{self.slots_url}{self.slot.pk}/', payload, format='json').status_code, 404)
        self.assertFalse(PropertyVisit.objects.exists())
        self.assertEqual(VisitSlot.objects.count(), 1)

    def test_restore_keeps_times_and_existing_history_without_republishing(self):
        visit = PropertyVisit.objects.create(slot=self.slot, visitor=self.visitor, status='cancelled')
        self.archive()
        self.client.force_authenticate(self.agency)
        history = self.client.get(self.visits_url, {'property_id': self.file.pk})
        self.assertEqual([row['id'] for row in history.data['data']['results']], [visit.pk])
        restored = self.client.post('/api/panel/workflows/archive/',
            {'entity_type': 'property', 'id': self.file.pk, 'archived': False}, format='json')
        self.assertEqual(restored.status_code, 200, restored.data)
        self.file.refresh_from_db()
        self.assertEqual(self.file.publication_state, 'draft')
        self.assertEqual(self.listing(self.expert, property_id=self.file.pk).data['data']['results'][0]['id'], self.slot.pk)
        self.assertIn(self.listing(self.visitor, property_id=self.file.pk).status_code, (403, 404))

    def test_calendar_excludes_inactive_private_past_and_request_slots(self):
        request = PropertyRecord.objects.create(kind='request', created_by=self.agency,
            office=self.agency, assigned_expert=self.expert, publication_state='published')
        for changes in ({'active': False}, {'is_public': False},
                        {'starts_at': timezone.now() - timedelta(hours=1)}, {'property': request}):
            VisitSlot.objects.create(property=changes.get('property', self.file), expert=self.expert,
                starts_at=changes.get('starts_at', self.slot.starts_at), ends_at=self.slot.ends_at,
                active=changes.get('active', True), is_public=changes.get('is_public', True))
        response = self.listing(self.admin)
        self.assertEqual([row['id'] for row in response.data['data']['results']], [self.slot.pk])
        self.assertEqual(response.data['data']['total_results'], 1)

    def test_property_filter_preserves_private_office_scope(self):
        self.file.publication_state = 'draft'
        self.file.save(update_fields=['publication_state'])
        outsider = User.objects.create_user('09000009705', role='agency')
        self.assertEqual(self.listing(outsider, property_id=self.file.pk).status_code, 403)
        self.assertEqual(len(self.listing(self.expert, property_id=self.file.pk).data['data']['results']), 1)

    def test_available_booking_still_succeeds_and_full_capacity_is_reported(self):
        response = self.listing(self.visitor, property_id=self.file.pk)
        self.assertEqual(response.data['data']['results'][0]['available'], 1)
        response = self.client.post(self.visits_url, {'slot_id': self.slot.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.listing(self.visitor, property_id=self.file.pk).data['data']['results'][0]['available'], 0)
        self.assertEqual(PropertyVisit.objects.count(), 1)

    def test_guest_cannot_read_private_calendar_or_book(self):
        self.assertIn(self.client.get(self.slots_url).status_code, (401, 403))
        self.assertIn(self.client.post(self.visits_url, {'slot_id': self.slot.pk}, format='json').status_code, (401, 403))
