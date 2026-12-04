from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from io import BytesIO
from tempfile import TemporaryDirectory
from PIL import Image
from accounts.models import AgencyExpert, ExpertProfile, OfficeSubscription

User = get_user_model()


class UserManagementScopeTests(TestCase):
    def test_user_directory_returns_the_profile_avatar(self):
        self.expert.avatar = 'avatars/fixture.webp'
        self.expert.save(update_fields=['avatar'])
        self.client.force_authenticate(self.admin)
        result = self.client.get('/panel/users/', {'group': 'expert'})
        self.assertEqual(result.status_code, 200, result.data)
        row = next(item for item in result.data['data']['results'] if item['id'] == self.expert.pk)
        self.assertTrue(row['avatar'].endswith('/avatars/fixture.webp'))

    def setUp(self):
        self.admin = User.objects.create_superuser('09123333000', 'root-password')
        self.agency = User.objects.create_user('09123333001', role='agency')
        self.other_agency = User.objects.create_user('09123333002', role='agency')
        self.expert = User.objects.create_user('09123333003', role='expert')
        self.other_expert = User.objects.create_user('09123333004', role='expert')
        self.member = User.objects.create_user('09123333005', role='user')
        AgencyExpert.objects.create(agency=self.agency, expert=self.expert)
        AgencyExpert.objects.create(agency=self.other_agency, expert=self.other_expert)
        ExpertProfile.objects.create(user=self.expert)
        ExpertProfile.objects.create(user=self.other_expert)
        self.client = APIClient()
        self.client.force_authenticate(self.agency)

    def test_agency_sees_and_edits_only_own_experts(self):
        response = self.client.get('/panel/users/?group=expert')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row['id'] for row in response.data['data']['results']], [self.expert.pk])
        self.assertEqual(self.client.get(f'/panel/users/{self.other_expert.pk}/').status_code, 404)
        response = self.client.patch(f'/panel/users/{self.expert.pk}/', {'first_name': 'کارشناس', 'job_title': 'فروش', 'job_details': 'توضیحات حرفه‌ای'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.client.patch(f'/panel/users/{self.other_expert.pk}/', {'first_name': 'تغییر'}, format='json').status_code, 404)
        self.assertEqual(self.client.patch(f'/panel/users/{self.expert.pk}/', {'role': 'superadmin'}, format='json').status_code, 403)
        self.assertEqual(self.client.get('/panel/users/?group=agency').status_code, 403)
        groups = self.client.get('/panel/users/groups/').data['data']['results']
        self.assertEqual([group['role'] for group in groups], ['expert'])

    def test_full_name_search_normalizes_persian_letters_and_preserves_scope(self):
        for expert in (self.expert, self.other_expert):
            expert.first_name = 'علي'
            expert.last_name = 'كريمي'
            expert.save(update_fields=['first_name', 'last_name'])
        response = self.client.get('/panel/users/', {'group': 'expert', 'search': 'علی کریمی'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([row['id'] for row in response.data['data']['results']], [self.expert.pk])

    def test_agency_must_use_collaboration_instead_of_manually_creating_experts(self):
        payload = {'phone': '09123333006', 'password': 'expert-password', 'first_name': 'کارشناس', 'last_name': 'جدید', 'role': 'expert'}
        response = self.client.post('/panel/users/', payload, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(User.objects.filter(phone=payload['phone']).exists())

    def test_other_roles_cannot_access_user_management(self):
        for user in (self.member, self.expert):
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get('/panel/users/').status_code, 403)
            self.assertEqual(self.client.get('/panel/users/groups/').status_code, 403)
            self.assertEqual(self.client.get(f'/panel/users/{self.member.pk}/').status_code, 403)

    def test_superadmin_manages_all_categories_and_can_create_admin(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get('/panel/users/groups/')
        self.assertEqual(len(response.data['data']['results']), 4)
        self.assertEqual(self.client.get(f'/panel/users/{self.other_expert.pk}/').status_code, 200)
        response = self.client.post('/panel/users/', {'phone': '09123333008', 'password': 'admin-password', 'first_name': 'مدیر', 'last_name': 'جدید', 'role': 'superadmin', 'admin_level': 'support', 'is_staff': True, 'is_superuser': False}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        created = User.objects.get(pk=response.data['data']['id'])
        self.assertEqual(created.role, 'superadmin')
        self.assertTrue(created.is_staff)
        self.assertFalse(created.is_superuser)

    def test_superadmin_can_create_agency_with_manager_and_national_card_images(self):
        media = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.client.force_authenticate(self.admin)
        image = BytesIO()
        Image.new('RGB', (2, 2), color='white').save(image, format='PNG')
        png = image.getvalue()
        payload = {
            'phone': '09123333009', 'password': 'agency-password',
            'first_name': 'مدیر', 'last_name': 'دفتر', 'role': 'agency',
            'user_type': 'investor', 'agency_name': 'املاک نمونه',
            'occupancy_type': 'owner', 'office_address': 'تهران، خیابان نمونه',
            'avatar': SimpleUploadedFile('manager.png', png, content_type='image/png'),
            'national_code_image': SimpleUploadedFile('national-card.png', png, content_type='image/png'),
        }
        response = self.client.post('/panel/users/', payload, format='multipart')
        self.assertEqual(response.status_code, 201, response.data)
        created = User.objects.get(pk=response.data['data']['id'])
        self.assertEqual(created.user_type, User.UserType.CONSUMER)
        self.assertTrue(created.avatar.name)
        self.assertTrue(created.national_code_image.name)
        self.assertEqual(response.data['data']['agency_profile']['agency_name'], 'املاک نمونه')
        self.assertEqual(OfficeSubscription.objects.get(office=created).active_tier, 'free')
        agency_client = APIClient()
        login = agency_client.post('/api/accounts/login/password/', {
            'phone': created.phone, 'password': payload['password'],
        }, format='json')
        self.assertEqual(login.status_code, 200, login.data)
        self.assertEqual(agency_client.get('/api/accounts/profile/').data['data']['role'], 'agency')
        self.assertEqual(agency_client.get('/api/accounts/role-applications/').data['subscription']['tier'], 'free')
