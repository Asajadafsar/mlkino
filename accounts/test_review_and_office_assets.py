from io import BytesIO
from tempfile import TemporaryDirectory
from uuid import uuid4

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import AgencyExpert, AgencyProfile, ExpertProfile, ProfessionalProfileChange, RoleApplication, User, ZibalCheckout
from panel.models import PropertyPin, PropertyRecord


class ReviewAndOfficeAssetsTest(TestCase):
    def setUp(self):
        media = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.client = APIClient()
        self.owner = User.objects.create_user(phone='09120000671', role='agency', first_name='مدیر آزمایشی')
        self.other = User.objects.create_user(phone='09120000672', role='agency')
        self.expert = User.objects.create_user(phone='09120000673', role='expert')
        self.admin = User.objects.create_user(phone='09120000674', role='superadmin')
        AgencyExpert.objects.create(agency=self.owner, expert=self.expert)
        AgencyProfile.objects.create(manager=self.owner, agency_name='دفتر نمونه', occupancy_type='owner', office_address='قم')

    @staticmethod
    def image():
        image = BytesIO()
        Image.new('RGB', (32, 24), '#0e4085').save(image, 'PNG')
        return SimpleUploadedFile('fixture.png', image.getvalue(), content_type='image/png')

    def test_dashboard_image_is_scoped_to_office_and_active_experts(self):
        url = '/api/accounts/office-dashboard-image/'
        for user in (self.admin, self.expert):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.put(url, {'image': self.image()}, format='multipart').status_code, 403)
        self.client.force_authenticate(self.owner)
        uploaded = self.client.put(url, {'image': self.image()}, format='multipart')
        self.assertEqual(uploaded.status_code, 200, uploaded.data)
        image = uploaded.data['image']
        self.client.force_authenticate(self.expert)
        self.assertEqual(self.client.get('/api/accounts/profile/').data['data']['dashboard_welcome_image'], image)
        self.client.force_authenticate(self.other)
        self.assertIsNone(self.client.get('/api/accounts/profile/').data['data']['dashboard_welcome_image'])
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.delete(url).status_code, 200)
        self.client.force_authenticate(self.expert)
        self.assertIsNone(self.client.get('/api/accounts/profile/').data['data']['dashboard_welcome_image'])

    def test_custom_welcome_logo_is_shared_with_office_and_reset_independently(self):
        image_url = '/api/accounts/office-dashboard-image/'
        logo_url = '/api/accounts/office-dashboard-logo/'
        self.client.force_authenticate(self.expert)
        self.assertEqual(self.client.put(logo_url, {'image': self.image()}, format='multipart').status_code, 403)
        self.client.force_authenticate(self.owner)
        image = self.client.put(image_url, {'image': self.image()}, format='multipart').data['image']
        logo = self.client.put(logo_url, {'image': self.image()}, format='multipart').data['image']
        self.assertNotEqual(image, logo)
        for user, expected in ((self.owner, logo), (self.expert, logo), (self.other, None)):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get('/api/accounts/profile/').data['data']['dashboard_welcome_logo'], expected)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.delete(logo_url).status_code, 200)
        data = self.client.get('/api/accounts/profile/').data['data']
        self.assertIsNone(data['dashboard_welcome_logo'])
        self.assertEqual(data['dashboard_welcome_image'], image)

    def test_national_card_upload_is_owner_only_and_admin_can_read(self):
        upload = '/api/accounts/office-identity-card/'
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.put(upload, {'image': self.image()}, format='multipart').status_code, 403)
        self.assertEqual(self.client.patch(f'/api/panel/users/{self.owner.pk}/', {
            'national_code_image': self.image(),
        }, format='multipart').status_code, 403)
        self.client.force_authenticate(self.owner)
        result = self.client.put(upload, {'image': self.image()}, format='multipart')
        self.assertEqual(result.status_code, 200, result.data)
        card = f'/api/accounts/documents/{self.owner.pk}/national-card/'
        self.assertTrue(result.data['image'].endswith(card))
        for user, status in ((self.owner, 200), (self.admin, 200), (self.other, 404), (self.expert, 404)):
            self.client.force_authenticate(user)
            response = self.client.get(card)
            self.assertEqual(response.status_code, status)
            if status == 200:
                self.assertEqual(response['Cache-Control'], 'private, no-store')
                response.close()

    def test_office_queue_applies_changes_from_the_role_application_review_path(self):
        self.client.force_authenticate(self.owner)
        request = self.client.post('/api/accounts/professional-profile/', {'agency_name': 'دفتر به‌روز'}, format='json')
        self.assertEqual(request.status_code, 201, request.data)
        pk = request.data['id']
        queue = '/api/accounts/professional-review/'
        self.client.force_authenticate(self.expert)
        self.assertEqual(self.client.get(queue).status_code, 403)
        self.assertEqual(self.client.get(f'{queue}{pk}/').status_code, 403)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(f'{queue}{pk}/').status_code, 404)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get('/api/accounts/role-applications/').status_code, 200)
        notice = self.admin.notifications.get()
        self.assertEqual(notice.link, f'/profile-review?change={pk}')
        self.assertEqual(self.client.get('/api/accounts/notifications/', {'view': 'role-decisions'}).data['data']['profile_review_pending_count'], 1)
        result = self.client.get(queue, {'role': 'agency'})
        self.assertEqual([row['id'] for row in result.data['results']], [pk])
        self.assertNotIn('changes', result.data['results'][0])
        detail = self.client.get(f'{queue}{pk}/')
        self.assertEqual(detail.data['applicant_profile']['agency_profile']['agency_name'], 'دفتر نمونه')
        decision = self.client.post(f'/api/accounts/professional-profile/{pk}/decision/', {'decision': 'approve'})
        self.assertEqual(decision.status_code, 200, decision.data)
        own = APIClient()
        own.force_authenticate(self.owner)
        self.assertEqual(own.get('/api/accounts/profile/').data['data']['agency_profile']['agency_name'], 'دفتر به‌روز')
        self.assertEqual(ProfessionalProfileChange.objects.get(pk=pk).status, 'approved')

    def test_role_applications_batch_checkout_queries(self):
        for index in range(12):
            user = User.objects.create_user(phone=f'09121111{index:03d}', role='user')
            app = RoleApplication.objects.create(applicant=user, kind='office', status='await_pay')
            ZibalCheckout.objects.create(application=app, public_id=uuid4(), track_id=1000 + index, amount=1000)
        self.client.force_authenticate(self.admin)
        with CaptureQueriesContext(connection) as calls:
            result = self.client.get('/api/accounts/role-applications/')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(len(result.data['incoming']), 12)
        self.assertTrue(all(row['zibal_checkout']['track_id'] for row in result.data['incoming']))
        self.assertEqual(sum('FROM "accounts_zibalcheckout"' in query['sql'] for query in calls), 1)

    def test_request_pagination_limits_work_and_preserves_audience_and_pins(self):
        requests = PropertyRecord.objects.bulk_create([
            PropertyRecord(created_by=self.owner, office=self.owner, kind='request',
                           data={'title': str(index), 'status': 'فعال', **({'requesterType': 'owner'} if index % 2 else {})})
            for index in range(42)
        ])
        PropertyPin.objects.create(user=self.owner, property=requests[0])
        self.client.force_authenticate(self.owner)
        with CaptureQueriesContext(connection) as calls:
            page = self.client.get('/api/panel/requests/', {'requesterType': 'customer', 'page_size': 5}).data['data']
        self.assertEqual(page['total_results'], 21)
        self.assertEqual(page['stats'], {'total': 42, 'active': 42, 'customer': 21, 'owner': 21})
        self.assertEqual(len(page['results']), 5)
        self.assertLessEqual(len(calls), 6)
        pinned = self.client.get('/api/panel/requests/', {'pinned': 'true'}).data['data']
        self.assertEqual([row['id'] for row in pinned['results']], [requests[0].pk])
        self.assertTrue(pinned['results'][0]['pinned'])
