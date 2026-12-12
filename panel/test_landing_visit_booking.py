from datetime import timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo
from django.test import TestCase
from django.utils import timezone
from django.core.cache import cache
from rest_framework.test import APIClient
from accounts.models import User
from .models import AgencyExpertLink, PropertyRecord, PropertyVisit, VisitSlot


class LandingVisitBookingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000009601', role='agency')
        self.expert = User.objects.create_user('09000009602', role='expert')
        self.visitor = User.objects.create_user('09000009603', first_name='کاربر', last_name='تستی')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.agency,
            office=self.agency, assigned_expert=self.expert, publication_state='published', data={'title': 'ملک بازدید'})
        # A future UTC evening crosses the Tehran date boundary.
        start = (timezone.now() + timedelta(days=3)).astimezone(dt_timezone.utc).replace(hour=21, minute=0, second=0, microsecond=0)
        self.slot = VisitSlot.objects.create(property=self.file, expert=self.expert,
            starts_at=start, ends_at=start + timedelta(hours=1), capacity=1)
        self.url = f'/api/panel/public/catalog/{self.file.pk}/visits/'
        self.client.force_authenticate(self.visitor)

    def book(self, **changes):
        return self.client.post(self.url, {'slot_id': self.slot.pk, **changes}, format='json')

    def test_profile_values_persist_with_server_slot(self):
        with timezone.override('UTC'):
            response = self.book(preferred_days=['روز دلخواه'], preferred_time='03:00')
        self.assertEqual(response.status_code, 201, response.data)
        visit = PropertyVisit.objects.get(pk=response.data['data']['id'])
        self.assertEqual(visit.visitor, self.visitor)
        self.assertEqual(visit.visitor_name, self.visitor.full_name)
        self.assertEqual(visit.visitor_phone, self.visitor.phone)
        local = self.slot.starts_at.astimezone(ZoneInfo('Asia/Tehran'))
        self.assertEqual(visit.preferred_days, [local.date().isoformat()])
        self.assertEqual(visit.preferred_time, '00:30-01:30')
        self.assertEqual(visit.status, 'pending')

    def test_public_payload_cannot_override_profile_or_visitor(self):
        response = self.book(visitor_name=['نام جعلی'], visitor_phone={'phone': '09123456789'},
                             user_id=self.expert.pk, visitor_id=self.expert.pk)
        self.assertEqual(response.status_code, 201, response.data)
        visit = PropertyVisit.objects.get(pk=response.data['data']['id'])
        self.assertEqual(visit.visitor, self.visitor)
        self.assertEqual(visit.visitor_name, self.visitor.full_name)
        self.assertEqual(visit.visitor_phone, self.visitor.phone)

    def test_incomplete_profile_cannot_be_replaced_by_client_contact_fields(self):
        self.visitor.first_name = self.visitor.last_name = ''
        self.visitor.save(update_fields=['first_name', 'last_name'])
        response = self.book(visitor_name='نام ارسالی مرورگر', visitor_phone='09123456789')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(PropertyVisit.objects.exists())

    def test_internal_customer_booking_still_accepts_explicit_contact_details(self):
        self.client.force_authenticate(self.expert)
        response = self.client.post('/api/panel/workflows/visits/', {
            'slot_id': self.slot.pk, 'visitor_name': 'مشتری دفتر', 'visitor_phone': '+۹۸ ۹۱۲-۳۴۵-۶۷۸۹'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        visit = PropertyVisit.objects.get(pk=response.data['data']['id'])
        self.assertEqual(visit.visitor_name, 'مشتری دفتر')
        self.assertEqual(visit.visitor_phone, '09123456789')

    def test_repeated_submission_is_idempotent_and_capacity_is_enforced(self):
        first = self.book()
        self.assertEqual(first.status_code, 201)
        second = self.book()
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data['data']['id'], first.data['data']['id'])
        self.assertEqual(PropertyVisit.objects.count(), 1)
        another = User.objects.create_user('09000009604', first_name='بازدیدکننده دوم')
        self.client.force_authenticate(another)
        self.assertEqual(self.book().status_code, 400)

    def test_public_booking_rejects_guest_private_past_and_other_property_slots(self):
        self.client.force_authenticate(None)
        self.assertIn(self.book().status_code, (401, 403))
        self.client.force_authenticate(self.visitor)
        other = PropertyRecord.objects.create(kind='file', created_by=self.agency, publication_state='published')
        for fields in ({'is_public':False}, {'starts_at':timezone.now()-timedelta(hours=1)}, {'property':other}):
            candidate = VisitSlot.objects.create(property=fields.get('property', self.file), expert=self.expert,
                starts_at=fields.get('starts_at', self.slot.starts_at), ends_at=self.slot.ends_at,
                is_public=fields.get('is_public', True))
            with self.subTest(fields=fields):
                self.assertIn(self.book(slot_id=candidate.pk).status_code, (400, 404))
        self.assertFalse(PropertyVisit.objects.exists())
