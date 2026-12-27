from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from panel.models import AgencyExpertLink, CRMContact, PropertyRecord, PropertyReferral
from panel.workflow_services import dispatch, expire_due


class ClosedRequestReferralTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.applicant = User.objects.create_user('09000004201', first_name='متقاضی', last_name='آزمایش')
        self.office = User.objects.create_user('09000004202', role='agency', province='قم', city='قم')
        self.expert = User.objects.create_user('09000004203', role='expert', province='قم', city='قم')
        self.admin = User.objects.create_superuser('09000004204', 'test-password')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)

    def request(self, referral_status='pending'):
        self.client.force_authenticate(self.applicant)
        response = self.client.post('/panel/requests/', {
            'propertyType': 'آپارتمان', 'contractType': 'فروش',
            'province': 'قم', 'county': 'قم', 'city': 'قم', 'requestStatus': 'باز',
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        row = PropertyRecord.objects.get(pk=response.data['data']['id'])
        return row, row.referrals.get(status=referral_status)

    def close(self, row, status='بسته شده'):
        self.client.force_authenticate(self.applicant)
        return self.client.patch(f'/panel/requests/{row.pk}/', {'requestStatus': status}, format='json')

    def test_closing_cancels_the_pending_offer_and_keeps_it_visible_without_actions(self):
        row, ref = self.request()
        response = self.close(row)
        self.assertEqual(response.status_code, 200, response.data)
        ref.refresh_from_db()
        self.assertEqual(ref.status, 'cancelled')
        self.assertIsNone(ref.expires_at)
        self.assertEqual(row.referrals.count(), 1)
        event = row.workflow_events.get(event='routing.cancelled')
        self.assertEqual(event.actor, self.applicant)
        self.assertEqual(self.close(row).status_code, 200)
        self.assertEqual(row.workflow_events.filter(event='routing.cancelled').count(), 1)
        self.client.force_authenticate(self.expert)
        listed = self.client.get('/panel/workflows/assignments/', {'referral': ref.pk})
        self.assertEqual(listed.status_code, 200, listed.data)
        self.assertEqual(len(listed.data['data']['results']), 1)
        summary = listed.data['data']['results'][0]
        self.assertEqual(summary['status'], 'cancelled')
        self.assertFalse(summary['can_accept'])
        self.assertFalse(summary['can_open_property'])
        self.assertEqual(self.client.get(f'/panel/requests/{row.pk}/').status_code, 404)

    def test_stale_pending_offer_on_a_closed_request_cannot_be_accepted_or_rejected(self):
        for status in ('بسته شده', 'بسته‌شده', 'وصل به نتیجه'):
            for decision in ('accept', 'reject'):
                with self.subTest(status=status, decision=decision):
                    row, ref = self.request()
                    row.data['requestStatus'] = status
                    row.save(update_fields=['data'])
                    self.client.force_authenticate(self.expert)
                    summary = self.client.get('/panel/workflows/assignments/', {'referral': ref.pk}).data['data']['results'][0]
                    self.assertEqual(summary['status'], 'cancelled')
                    self.assertIsNone(summary['expires_at'])
                    response = self.client.post(f'/panel/workflows/assignments/{ref.pk}/respond/', {
                        'decision': decision, 'publish': True,
                    }, format='json')
                    self.assertEqual(response.status_code, 400, response.data)
                    self.assertFalse(summary['can_accept'])
                    ref.refresh_from_db(); row.refresh_from_db()
                    self.assertEqual(ref.status, 'pending')
                    self.assertIsNone(row.assigned_expert_id)
                    self.assertIsNone(row.office_id)
                    self.assertNotEqual(row.publication_state, 'published')
                    self.assertEqual(row.referrals.count(), 1)
        self.assertFalse(CRMContact.objects.exists())

    def test_closed_accepted_request_cannot_be_accepted_again_via_idempotent_response(self):
        row, ref = self.request()
        self.client.force_authenticate(self.expert)
        endpoint = f'/panel/workflows/assignments/{ref.pk}/respond/'
        accepted = self.client.post(endpoint, {'decision': 'accept'}, format='json')
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.client.force_authenticate(self.office)
        closed = self.client.patch(f'/panel/requests/{row.pk}/', {'requestStatus': 'بسته شده'}, format='json')
        self.assertEqual(closed.status_code, 200, closed.data)
        self.client.force_authenticate(self.expert)
        refused = self.client.post(endpoint, {'decision': 'accept'}, format='json')
        self.assertEqual(refused.status_code, 400, refused.data)
        ref.refresh_from_db()
        self.assertEqual(ref.status, 'accepted')  # Preserve the earlier acceptance history.

    def test_legacy_closed_market_offer_is_inactive_and_server_rejects_acceptance(self):
        self.client.force_authenticate(self.admin)
        response = self.client.put('/panel/workflows/settings/', {
            'mode': 'market', 'market_office_id': self.office.pk,
        }, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        row, ref = self.request('market')
        row.data['requestStatus'] = 'بسته شده'
        row.save(update_fields=['data'])
        self.client.force_authenticate(self.office)
        summary = self.client.get('/panel/workflows/assignments/', {'referral': ref.pk}).data['data']['results'][0]
        self.assertEqual(summary['status'], 'cancelled')
        self.assertFalse(summary['can_accept'])
        refused = self.client.post(f'/panel/workflows/assignments/{ref.pk}/respond/', {
            'decision': 'accept', 'publish': True,
        }, format='json')
        self.assertEqual(refused.status_code, 400, refused.data)
        row.refresh_from_db()
        self.assertIsNone(row.office_id)

    def test_manual_rerouting_of_a_closed_request_is_rejected(self):
        row, ref = self.request()
        self.close(row)
        self.client.force_authenticate(self.admin)
        response = self.client.post(f'/panel/workflows/assignments/{ref.pk}/refer/', {
            'expert_id': self.expert.pk,
        }, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        ref.refresh_from_db()
        self.assertEqual(ref.status, 'cancelled')
        self.assertEqual(row.referrals.count(), 1)

    def test_dispatch_does_not_create_an_offer_for_a_closed_request(self):
        row, ref = self.request()
        ref.status = 'rejected'; ref.save(update_fields=['status'])
        row.data['requestStatus'] = 'بسته شده'; row.save(update_fields=['data'])
        self.assertIsNone(dispatch(row.pk))
        self.assertEqual(row.referrals.count(), 1)

    def test_scheduler_cancels_expired_closed_offers_without_advancing_routing(self):
        row, ref = self.request()
        row.data['requestStatus'] = 'بسته شده'; row.save(update_fields=['data'])
        ref.expires_at = timezone.now() - timedelta(seconds=1)
        ref.save(update_fields=['expires_at'])
        expire_due()
        ref.refresh_from_db()
        self.assertEqual(ref.status, 'cancelled')
        self.assertIsNone(ref.expires_at)
        self.assertEqual(row.referrals.count(), 1)
        self.assertEqual(expire_due(), 0)

    def test_closed_rows_do_not_starve_resumed_open_requests(self):
        closed, ref = self.request()
        self.close(closed)
        ref.status = 'cancelled'; ref.save(update_fields=['status'])
        open_request = PropertyRecord.objects.create(kind='request', created_by=self.applicant, publication_state='pending',
                                                    data={**closed.data, 'requestStatus': 'باز'})
        expire_due(limit=1)
        self.assertEqual(open_request.referrals.get().status, 'pending')
        self.assertEqual(closed.referrals.count(), 1)

    def test_reopening_creates_a_fresh_offer_without_reviving_the_cancelled_one(self):
        row, ref = self.request()
        self.close(row)
        next_expert = User.objects.create_user('09000004206', role='expert', province='قم', city='قم')
        AgencyExpertLink.objects.create(agency=self.office, expert=next_expert)
        response = self.close(row, 'باز')
        self.assertEqual(response.status_code, 200, response.data)
        ref.refresh_from_db()
        self.assertEqual(ref.status, 'cancelled')
        self.assertEqual(row.referrals.count(), 2)
        fresh = row.referrals.get(status='pending')
        self.assertNotEqual(fresh.pk, ref.pk)
        self.assertEqual(fresh.attempt, 2)

    def test_market_offer_is_cancelled_and_cannot_be_claimed_after_closure(self):
        self.client.force_authenticate(self.admin)
        response = self.client.put('/panel/workflows/settings/', {
            'mode': 'market', 'market_office_id': self.office.pk,
        }, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.client.force_authenticate(self.applicant)
        created = self.client.post('/panel/requests/', {
            'propertyType': 'آپارتمان', 'contractType': 'فروش',
            'province': 'قم', 'county': 'قم', 'city': 'قم',
        }, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        row = PropertyRecord.objects.get(pk=created.data['data']['id'])
        ref = row.referrals.get(status='market')
        self.assertEqual(self.close(row).status_code, 200)
        ref.refresh_from_db()
        self.assertEqual(ref.status, 'cancelled')
        self.client.force_authenticate(self.office)
        refused = self.client.post(f'/panel/workflows/assignments/{ref.pk}/respond/', {'decision': 'accept'}, format='json')
        self.assertIn(refused.status_code, (400, 404))
        row.refresh_from_db()
        self.assertIsNone(row.office_id)

    def test_unrelated_user_cannot_close_a_request_or_cancel_its_referral(self):
        row, ref = self.request()
        outsider = User.objects.create_user('09000004205')
        self.client.force_authenticate(outsider)
        response = self.client.patch(f'/panel/requests/{row.pk}/', {'requestStatus': 'بسته شده'}, format='json')
        self.assertEqual(response.status_code, 404)
        ref.refresh_from_db(); row.refresh_from_db()
        self.assertEqual(ref.status, 'pending')
        self.assertEqual(row.data['requestStatus'], 'باز')

    def test_closure_and_referral_cancellation_roll_back_together_on_failure(self):
        row, ref = self.request()
        with patch('panel.workflow_services.audit', side_effect=RuntimeError('test audit failure')):
            with self.assertRaises(RuntimeError):
                self.close(row)
        row.refresh_from_db(); ref.refresh_from_db()
        self.assertEqual(row.data['requestStatus'], 'باز')
        self.assertEqual(ref.status, 'pending')
