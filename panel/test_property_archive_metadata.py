from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import ActivityLog, User
from panel.models import AgencyExpertLink, PropertyRecord, WorkflowEvent


class PropertyArchiveMetadataTests(TestCase):
    def setUp(self):
        cache.clear()
        self.office = User.objects.create_user('09000310001', role='agency', first_name='مدیر', last_name='دفتر')
        self.expert = User.objects.create_user('09000310002', role='expert', first_name='کارشناس', last_name='بایگانی')
        self.other = User.objects.create_user('09000310003', role='agency', first_name='دفتر', last_name='دیگر')
        self.admin = User.objects.create_superuser('09000310004', 'test-password')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.client = APIClient()
        self.client.force_authenticate(self.office)
        self.archived_at = timezone.now() - timedelta(days=2)

    def record(self, **values):
        return PropertyRecord.objects.create(kind=values.pop('kind', 'file'), created_by=self.office,
            office=self.office, assigned_expert=self.expert, archived_at=values.pop('archived_at', self.archived_at),
            data=values.pop('data', {'title': 'فایل بایگانی آزمایش', 'propertyType': 'آپارتمان'}), **values)

    def event(self, row, actor=None, status='archived', when=None, linked=False, **metadata):
        event = WorkflowEvent.objects.create(property=row if linked else None, actor=actor,
            event='archive.changed', metadata={'entity_type': 'property', 'entity_id': row.pk, 'status': status, **metadata})
        WorkflowEvent.objects.filter(pk=event.pk).update(created_at=when or self.archived_at + timedelta(seconds=1))
        return event

    def listing(self):
        response = self.client.get('/api/panel/workflows/archive/')
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']['results']

    def mutate(self, row, archived):
        return self.client.post('/api/panel/workflows/archive/', {'entity_type': 'property', 'id': row.pk, 'archived': archived}, format='json')

    def test_existing_database_date_and_legacy_event_actor_are_returned(self):
        row = self.record()
        self.event(row, actor=self.expert)
        result = self.listing()[0]
        self.assertEqual(result.get('archived_at'), self.archived_at.isoformat())
        self.assertEqual(result.get('archived_by'), self.expert.full_name)
        self.assertEqual(result.get('archived_by_id'), self.expert.pk)
        self.assertNotEqual(result.get('archived_by_id'), row.created_by_id)
        self.assertEqual(result.get('kind'), 'file')

    def test_new_archive_links_audit_evidence_and_exposes_the_real_archiver(self):
        for user in [self.office, self.expert]:
            with self.subTest(role=user.role):
                row = self.record(archived_at=None, publication_state='published')
                self.client.force_authenticate(user)
                response = self.mutate(row, True)
                self.assertEqual(response.status_code, 200, response.data)
                row.refresh_from_db()
                self.assertEqual(row.publication_state, 'draft')
                result = next(r for r in self.listing() if r['id'] == row.pk)
                self.assertEqual(result.get('archived_at'), row.archived_at.isoformat())
                self.assertEqual(result.get('archived_by_id'), user.pk)
                event = WorkflowEvent.objects.get(event='archive.changed', metadata__entity_id=row.pk)
                self.assertEqual(event.property_id, row.pk)
                self.assertEqual(event.actor_id, user.pk)

    def test_archiving_again_preserves_original_date_actor_and_history(self):
        row = self.record(archived_at=None)
        first = timezone.now()
        with patch('panel.workflow_api.timezone.now', return_value=first):
            self.assertEqual(self.mutate(row, True).status_code, 200)
        row.refresh_from_db(); updated_at = row.updated_at
        self.client.force_authenticate(self.expert)
        with patch('panel.workflow_api.timezone.now', return_value=first + timedelta(hours=1)):
            self.assertEqual(self.mutate(row, True).status_code, 200)
        row.refresh_from_db()
        self.assertEqual(row.archived_at, first)
        self.assertEqual(row.updated_at, updated_at)
        self.assertEqual(self.listing()[0].get('archived_by_id'), self.office.pk)
        self.assertEqual(WorkflowEvent.objects.filter(event='archive.changed').count(), 1)

    def test_restore_clears_archive_and_rearchive_has_fresh_date_and_actor(self):
        row = self.record(archived_at=None)
        first = timezone.now()
        for archived, user, tick in [(True, self.office, 0), (False, self.expert, 1), (False, self.office, 2), (True, self.expert, 3)]:
            self.client.force_authenticate(user)
            with patch('panel.workflow_api.timezone.now', return_value=first + timedelta(minutes=tick)):
                self.assertEqual(self.mutate(row, archived).status_code, 200)
            if not archived:
                self.assertEqual(self.listing(), [])
                row.refresh_from_db()
                self.assertIsNone(row.archived_at)
        result = self.listing()[0]
        self.assertEqual(result.get('archived_at'), (first + timedelta(minutes=3)).isoformat())
        self.assertEqual(result.get('archived_by_id'), self.expert.pk)
        self.assertEqual(WorkflowEvent.objects.filter(event='archive.changed', metadata__status='restored').count(), 1)

    def test_unknown_actor_stays_unknown_and_payload_cannot_impersonate_archive_metadata(self):
        row = self.record(data={'title': 'فاقد سابقه', 'archived_at': '1900-01-01', 'archived_by': 'نام ساختگی', 'archived_by_id': self.other.pk})
        result = self.listing()[0]
        self.assertEqual(result.get('archived_at'), row.archived_at.isoformat())
        self.assertIsNone(result.get('archived_by'))
        self.assertIsNone(result.get('archived_by_id'))

    def test_old_restore_or_other_entity_events_cannot_be_used_as_archiver(self):
        row = self.record()
        self.event(row, actor=self.expert, when=self.archived_at - timedelta(seconds=1))
        self.event(row, actor=self.other, entity_type='activity')
        self.assertIsNone(self.listing()[0].get('archived_by'))
        self.event(row, actor=self.office)
        self.event(row, actor=self.expert, status='restored', when=self.archived_at + timedelta(seconds=2))
        self.assertIsNone(self.listing()[0].get('archived_by'))

    def test_latest_actorless_event_does_not_fall_back_to_an_older_actor(self):
        row = self.record()
        self.event(row, actor=self.expert)
        self.event(row, actor=None, when=self.archived_at + timedelta(seconds=2))
        self.assertIsNone(self.listing()[0].get('archived_by'))

    def test_unrelated_office_cannot_read_or_change_archived_record(self):
        row = self.record()
        self.event(row, actor=self.expert)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.listing(), [])
        self.assertEqual(self.mutate(row, False).status_code, 404)
        row.refresh_from_db()
        self.assertEqual(row.archived_at, self.archived_at)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.listing()[0].get('archived_by_id'), self.expert.pk)
        self.assertEqual(self.mutate(row, False).status_code, 403)

    def test_reading_does_not_rewrite_legacy_history_or_business_records(self):
        row = self.record()
        event = self.event(row, actor=self.expert)
        before = (row.archived_at, row.updated_at, WorkflowEvent.objects.count(), ActivityLog.objects.count())
        self.listing(); self.listing()
        row.refresh_from_db(); event.refresh_from_db()
        self.assertIsNone(event.property_id)
        self.assertEqual(before, (row.archived_at, row.updated_at, WorkflowEvent.objects.count(), ActivityLog.objects.count()))

    def test_request_kind_and_archive_date_survive_pagination(self):
        for kind in ['file', 'request']:
            row = self.record(kind=kind)
            self.event(row, actor=self.expert)
        seen = []
        for page in [1, 2]:
            response = self.client.get('/api/panel/workflows/archive/', {'page': page, 'page_size': 1})
            self.assertEqual(response.status_code, 200, response.data)
            data = response.data['data']; self.assertEqual(data['total_results'], 2)
            seen.extend(data['results'])
        self.assertEqual({row.get('kind') for row in seen}, {'file', 'request'})
        self.assertTrue(all(row.get('archived_at') and row.get('archived_by_id') == self.expert.pk for row in seen))

    def test_string_legacy_ids_and_actor_without_a_name_are_supported(self):
        actor = User.objects.create_user('09000310005', role='expert')
        row = self.record()
        self.event(row, actor=actor, entity_id=str(row.pk))
        result = self.listing()[0]
        self.assertEqual(result.get('archived_by_id'), actor.pk)
        self.assertEqual(result.get('archived_by'), f'کاربر شماره {actor.pk}')
        self.assertNotIn(actor.phone, result.get('archived_by', ''))

    def test_linked_event_target_cannot_be_substituted_by_legacy_metadata(self):
        first = self.record()
        second = self.record()
        self.event(first, actor=self.expert, linked=True)
        self.event(second, actor=self.other, linked=True, entity_id=first.pk, when=self.archived_at+timedelta(seconds=2))
        data = {row['id']: row for row in self.listing()}
        self.assertEqual(data[first.pk].get('archived_by_id'), self.expert.pk)
        self.assertEqual(data[second.pk].get('archived_by_id'), self.other.pk)

    def test_archive_still_unpublishes_an_inconsistent_legacy_record(self):
        row = self.record(publication_state='published')
        self.assertEqual(self.mutate(row, True).status_code, 200)
        row.refresh_from_db()
        self.assertEqual(row.publication_state, 'draft')
        self.assertEqual(self.listing()[0].get('archived_by_id'), self.office.pk)

    def test_attribution_uses_one_history_query_for_many_records_and_none_for_empty_input(self):
        from panel.archive_metadata import property_archive_metadata
        records = [self.record() for _ in range(12)]
        for row in records:
            self.event(row, actor=self.expert)
        with self.assertNumQueries(1):
            data = property_archive_metadata(records)
            self.assertTrue(all(item['archived_by_id'] == self.expert.pk for item in data.values()))
        with self.assertNumQueries(0):
            self.assertEqual(property_archive_metadata([]), {})
