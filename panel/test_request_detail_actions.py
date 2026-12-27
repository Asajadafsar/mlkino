"""Request detail destinations keep their context and existing authorization scope."""
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient
from accounts.models import User
from .models import AgencyExpertLink, EstateActivity, ExpertPermission, PropertyOffer, PropertyRecord


class RequestDetailActionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.agency = User.objects.create_user('09000280001', role='agency')
        self.expert = User.objects.create_user('09000280002', role='expert')
        self.buyer = User.objects.create_user('09000280003', role='user')
        self.other = User.objects.create_user('09000280004', role='user')
        self.admin = User.objects.create_superuser('09000280005', 'test-password')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.first = PropertyRecord.objects.create(kind='request', created_by=self.buyer, assigned_expert=self.expert, office=self.agency, data={'title': 'درخواست اول'})
        self.second = PropertyRecord.objects.create(kind='request', created_by=self.buyer, office=self.agency, data={'title': 'درخواست دوم'})
        self.foreign = PropertyRecord.objects.create(kind='request', created_by=self.other, data={'title': 'درخواست دیگر'})
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.agency, office=self.agency, data={'title': 'فایل اول'})
        file2 = PropertyRecord.objects.create(kind='file', created_by=self.agency, office=self.agency, data={'title': 'فایل دوم'})
        self.offers = [PropertyOffer.objects.create(request=r, property=f, created_by=self.agency, message='پیشنهاد')
                       for r, f in [(self.first, self.file), (self.first, file2), (self.second, self.file), (self.foreign, self.file)]]

    def test_request_filter_applies_before_pagination_for_all_authorized_roles(self):
        for user in [self.buyer, self.agency, self.expert, self.admin]:
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                response = self.client.get('/panel/workflows/offers/', {'request_id': self.first.pk, 'page_size': 1})
                self.assertEqual(response.status_code, 200, response.data)
                data = response.data['data']
                self.assertEqual(data['total_results'], 2)
                self.assertEqual(len(data['results']), 1)
                self.assertTrue(data['has_more'])
                self.assertEqual(data['results'][0]['request_id'], self.first.pk)
                page2 = self.client.get('/panel/workflows/offers/', {'request_id': self.first.pk, 'page_size': 1, 'page': 2}).data['data']
                self.assertEqual(page2['total_results'], 2)
                self.assertNotEqual(data['results'][0]['id'], page2['results'][0]['id'])

    def test_request_filter_does_not_expand_basic_user_access(self):
        self.client.force_authenticate(self.buyer)
        response = self.client.get('/panel/workflows/offers/', {'request_id': self.foreign.pk})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['data']['results'], [])
        self.assertEqual(response.data['data']['total_results'], 0)
        self.assertEqual(self.client.get('/panel/workflows/offers/').data['data']['total_results'], 3)

    def test_invalid_request_filter_is_rejected(self):
        self.client.force_authenticate(self.buyer)
        for value in ['bad', '0', '-1', '1.5', '']:
            with self.subTest(value=value):
                self.assertEqual(self.client.get('/panel/workflows/offers/', {'request_id': value}).status_code, 400)

    def test_followup_links_to_the_accessible_request_for_agency_and_expert(self):
        for user in [self.agency, self.expert]:
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                response = self.client.post('/panel/follow-ups/', {'property_id': self.first.pk, 'file_name': 'درخواست اول', 'full_name': 'متقاضی', 'phone_number': '09120000000'}, format='json')
                self.assertEqual(response.status_code, 201, response.data)
                record = EstateActivity.objects.get(pk=response.data['data']['id'])
                self.assertEqual(record.property_id, self.first.pk)
                self.assertEqual(record.created_by_id, user.pk)

    def test_basic_user_cannot_create_a_followup_even_with_request_id(self):
        self.client.force_authenticate(self.buyer)
        response = self.client.post('/panel/follow-ups/', {'property_id': self.first.pk, 'file_name': 'غیرمجاز'}, format='json')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(EstateActivity.objects.count(), 0)

    def test_denied_expert_and_foreign_request_are_rejected_without_writes(self):
        ExpertPermission.objects.create(workspace=self.agency, expert=self.expert, updated_by=self.agency, permissions={'can_manage_followups': False})
        self.client.force_authenticate(self.expert)
        response = self.client.post('/panel/follow-ups/', {'property_id': self.first.pk, 'file_name': 'غیرمجاز'}, format='json')
        self.assertEqual(response.status_code, 403)
        self.client.force_authenticate(self.agency)
        response = self.client.post('/panel/follow-ups/', {'property_id': self.foreign.pk, 'file_name': 'خارج از دفتر'}, format='json')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(EstateActivity.objects.count(), 0)
