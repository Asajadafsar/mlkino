from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import AgencyExpert, AgencyProfile, OfficeSubscription, User
from panel.models import AgencyExpertLink, PropertyRecord
from panel.public_api import public_rows
from panel.workflow_services import request_expert_links


class OfficeAvailabilityTests(TestCase):
    password = 'local-office-test-password'

    def login(self, user):
        client = APIClient(enforce_csrf_checks=True)
        result = client.post('/api/accounts/login/password/', {
            'phone': user.phone, 'password': self.password,
        }, format='json')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(client.get('/api/accounts/profile/').status_code, 200)
        return client

    def write(self, client, method, url, data):
        return getattr(client, method)(
            url, data, format='json', HTTP_X_CSRFTOKEN=client.cookies['csrftoken'].value,
        )

    def test_manager_can_see_agency_code_but_cannot_change_office_availability_in_managed_session(self):
        agency = User.objects.create_user('09120000921', self.password, role='agency')
        admin = User.objects.create_superuser('09120000922', self.password)
        owner = self.login(agency)
        profile = owner.get('/api/accounts/profile/')
        self.assertEqual(profile['Cache-Control'], 'private, no-store')
        code = profile.data['data']['office_code']
        self.assertTrue(code)
        self.assertEqual(owner.get('/api/accounts/role-applications/').data['subscription']['code'], code)

        support = self.login(admin)
        self.assertEqual(self.write(support, 'post', f'/api/panel/users/{agency.pk}/impersonate/', {}).status_code, 200)
        managed = support.get('/api/accounts/profile/').data['data']
        self.assertTrue(managed['managed_session'])
        self.assertEqual(managed['office_code'], code)
        self.assertEqual(self.write(support, 'patch', '/api/accounts/office-availability/', {'paused': True}).status_code, 403)
        self.assertIsNone(OfficeSubscription.objects.get(office=agency).paused_at)

    def test_pause_limits_office_and_its_experts_until_reopening(self):
        office = User.objects.create_user('09120000923', self.password, role='agency')
        expert = User.objects.create_user('09120000924', self.password, role='expert')
        visitor = User.objects.create_user('09120000925', self.password, role='user', is_staff=True)
        another = User.objects.create_user('09120000926', self.password, role='agency')
        unrelated = User.objects.create_user('09120000927', self.password, role='expert')
        membership = AgencyExpert.objects.create(agency=office, expert=expert)
        AgencyExpertLink.objects.create(agency=office, expert=expert)
        AgencyExpert.objects.create(agency=another, expert=unrelated)
        AgencyExpertLink.objects.create(agency=another, expert=unrelated)
        row = PropertyRecord.objects.create(kind='file', created_by=expert, office=office, assigned_expert=expert,
                                           publication_state='published', data={})
        manager = self.login(office)
        agent = self.login(expert)
        customer = self.login(visitor)
        code = str(OfficeSubscription.objects.get(office=office).code)
        url = '/api/accounts/office-availability/'
        self.assertEqual(customer.get('/api/accounts/office-lookup/', {'code': code}).status_code, 200)
        self.assertEqual(self.write(customer, 'patch', url, {'paused': True}).status_code, 403)
        self.assertEqual(self.write(manager, 'patch', url, {'paused': 'true'}).status_code, 400)
        self.assertEqual(self.write(manager, 'patch', url, {'paused': True}).status_code, 200)
        paused_at = OfficeSubscription.objects.get(office=office).paused_at
        self.assertIsNotNone(paused_at)
        self.assertEqual(self.write(manager, 'patch', url, {'paused': True}).status_code, 200)
        self.assertEqual(OfficeSubscription.objects.get(office=office).paused_at, paused_at)
        self.assertTrue(agent.get('/api/accounts/profile/').data['data']['office_paused'])
        self.assertTrue(manager.get('/api/accounts/profile/').data['data']['office_paused'])
        self.assertEqual(self.write(manager, 'post', '/api/accounts/office-code/', {}).status_code, 403)
        blocked = self.write(agent, 'post', '/api/panel/files/', {})
        self.assertEqual(blocked.status_code, 403, blocked.data)
        self.assertIn('موقتاً تعطیل', blocked.data['detail'])
        self.assertEqual(customer.get('/api/accounts/office-lookup/', {'code': code}).status_code, 404)
        self.assertFalse(public_rows().filter(pk=row.pk).exists())
        self.assertEqual(list(request_expert_links().values_list('expert_id', flat=True)), [unrelated.pk])

        admin_user = User.objects.create_superuser('09120000930', self.password)
        admin = self.login(admin_user)
        for _ in range(2):
            pending = self.write(manager, 'patch', url, {'paused': False})
            self.assertEqual(pending.status_code, 200)
            self.assertTrue(pending.data['office_reopen_requested'])
        self.assertFalse(public_rows().filter(pk=row.pk).exists())
        self.assertTrue(agent.get('/api/accounts/profile/').data['data']['office_paused'])
        self.assertEqual(admin_user.notifications.filter(kind='office_reopening').count(), 1)
        self.assertEqual(customer.get('/api/accounts/role-applications/').data['office_reopenings'], [])
        queue = admin.get('/api/accounts/role-applications/').data['office_reopenings']
        self.assertEqual([item['id'] for item in queue], [office.pk])
        review_url = f'/api/accounts/office-reopenings/{office.pk}/'
        payload = {'decision': 'reject', 'requested_at': queue[0]['requested_at'], 'note': 'نشانی نیاز به بررسی دارد.'}
        self.assertEqual(self.write(manager, 'patch', review_url, payload).status_code, 403)
        self.assertEqual(self.write(admin, 'patch', review_url, {**payload, 'note': ''}).status_code, 400)
        self.assertEqual(self.write(admin, 'patch', review_url, payload).status_code, 200)
        self.assertEqual(office.notifications.get(kind='office_reopening').body, payload['note'])
        self.assertTrue(manager.get('/api/accounts/profile/').data['data']['office_paused'])
        self.assertFalse(manager.get('/api/accounts/profile/').data['data']['office_reopen_requested'])
        self.assertEqual(self.write(manager, 'patch', url, {'paused': False}).status_code, 200)
        self.assertEqual(self.write(admin, 'patch', review_url, payload).status_code, 400)
        queue = admin.get('/api/accounts/role-applications/').data['office_reopenings']
        approved = self.write(admin, 'patch', review_url, {'decision': 'approve', 'requested_at': queue[0]['requested_at']})
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertEqual(admin.get('/api/accounts/role-applications/').data['office_reopenings'], [])
        self.assertFalse(agent.get('/api/accounts/profile/').data['data']['office_paused'])
        self.assertEqual(customer.get('/api/accounts/office-lookup/', {'code': code}).status_code, 200)
        self.assertTrue(public_rows().filter(pk=row.pk).exists())
        self.assertTrue(request_expert_links().filter(expert=expert).exists())
        self.assertEqual(str(OfficeSubscription.objects.get(office=office).code), code)
        membership.refresh_from_db()
        self.assertTrue(membership.is_active)

    def test_manual_office_verification_provisions_code_and_notifies_once_per_change(self):
        agency = User.objects.create_user('09120000928', self.password, role='agency')
        AgencyProfile.objects.create(manager=agency, agency_name='دفتر آزمایشی', occupancy_type='owner', office_address='قم')
        admin = self.login(User.objects.create_superuser('09120000929', self.password))
        url = f'/api/panel/users/{agency.pk}/'
        for status in ('verified', 'verified', 'rejected'):
            response = self.write(admin, 'patch', url, {'office_verification_status': status})
            self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(OfficeSubscription.objects.filter(office=agency).exists())
        self.assertEqual(set(agency.notifications.values_list('title', flat=True)), {
            'احراز هویت دفتر املاک تأیید شد',
            'احراز هویت دفتر املاک رد شد',
        })
        self.assertEqual(agency.notifications.count(), 2)
