from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import AgencyProfile, User
from .models import AgencyExpertLink, PropertyFavorite, PropertyRecord


@override_settings(MEDIA_URL='/media/', ALLOWED_HOSTS=['testserver', 'mlkino.com'])
class PublicContactProfileTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.office = User.objects.create_user('09000009701', role='agency', first_name='مدیر', last_name='دفتر',
                                               avatar='avatars/office-manager.webp')
        self.profile = AgencyProfile.objects.create(manager=self.office, agency_name='املاک آفتاب',
                                                    occupancy_type='owner', office_address='نشانی خصوصی دفتر')
        self.expert = User.objects.create_user('09000009702', role='expert', first_name='علی', last_name='رضایی',
                                               avatar='avatars/responsible-expert.webp')
        self.owner = User.objects.create_user('09000009703', first_name='مالک', avatar='avatars/private-owner.webp')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.owner, office=self.office,
            assigned_expert=self.expert, publication_state='published', featured=True, data={
                'propertyType': 'آپارتمان', 'city': 'تهران', 'ownerPhone': self.owner.phone,
                'internalNote': 'یادداشت خصوصی', 'avatar': 'https://example.com/spoofed-avatar.webp',
            })

    def detail(self, row=None):
        response = self.client.get(f'/api/panel/public/catalog/{(row or self.file).pk}/',
                                   secure=True, HTTP_HOST='mlkino.com')
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['data']

    def test_file_featured_and_request_use_responsible_expert_profile(self):
        request = PropertyRecord.objects.create(kind='request', created_by=self.owner, office=self.office,
            assigned_expert=self.expert, publication_state='published')
        for row in (self.file, request):
            with self.subTest(kind=row.kind):
                data = self.detail(row)
                self.assertEqual(data['expert']['id'], self.expert.pk)
                self.assertEqual(data['expert']['name'], 'علی رضایی')
                self.assertEqual(data['expert']['role'], 'expert')
                self.assertEqual(data['expert']['avatar'], 'https://mlkino.com/media/avatars/responsible-expert.webp')
                self.assertEqual(data['office']['name'], 'املاک آفتاب')
                self.assertIsNone(data['expert']['work_phone'])
                for private in ('ownerPhone', 'internalNote', 'avatar', 'email', 'national_code'):
                    self.assertNotIn(private, data)
                self.assertNotIn(self.owner.phone, str(data))
                self.assertNotIn(self.expert.phone, str(data))
                self.assertNotIn('private-owner.webp', str(data))
                self.assertNotIn('spoofed-avatar.webp', str(data))

    def test_profile_and_office_changes_are_reflected_without_editing_listing(self):
        self.expert.first_name = 'حسین'
        self.expert.avatar = 'avatars/updated-expert.webp'
        self.expert.save(update_fields=['first_name', 'avatar'])
        self.profile.agency_name = 'املاک نام جدید'
        self.profile.save(update_fields=['agency_name'])
        data = self.detail()
        self.assertEqual(data['expert']['name'], 'حسین رضایی')
        self.assertEqual(data['expert']['avatar'], 'https://mlkino.com/media/avatars/updated-expert.webp')
        self.assertEqual(data['office']['name'], 'املاک نام جدید')

    def test_missing_avatar_is_null_and_does_not_use_owner_or_office_photo(self):
        self.expert.avatar = ''
        self.expert.save(update_fields=['avatar'])
        self.assertIsNone(self.detail()['expert']['avatar'])

    def test_office_contact_uses_its_own_profile_and_name(self):
        self.file.created_by = self.office
        self.file.assigned_expert = None
        self.file.office = None
        self.file.save(update_fields=['created_by', 'assigned_expert', 'office'])
        data = self.detail()
        self.assertEqual(data['expert']['role'], 'agency')
        self.assertEqual(data['expert']['name'], 'املاک آفتاب')
        self.assertEqual(data['expert']['avatar'], 'https://mlkino.com/media/avatars/office-manager.webp')
        self.assertEqual(data['office']['name'], 'املاک آفتاب')
        self.assertFalse(data['expert']['profile_available'])

    def test_unassigned_request_does_not_publish_applicant_avatar(self):
        row = PropertyRecord.objects.create(kind='request', created_by=self.owner, publication_state='published')
        data = self.detail(row)
        self.assertIsNone(data['expert'])
        self.assertIsNone(data['office'])
        self.assertNotIn('private-owner.webp', str(data))

    def test_catalog_and_favorites_keep_absolute_avatar_urls(self):
        for params in ({}, {'propertyType': 'آپارتمان'}):
            response = self.client.get('/api/panel/public/catalog/', params, secure=True, HTTP_HOST='mlkino.com')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['data']['results'][0]['expert']['avatar'],
                             'https://mlkino.com/media/avatars/responsible-expert.webp')
        PropertyFavorite.objects.create(user=self.owner, property=self.file)
        self.client.force_authenticate(self.owner)
        response = self.client.get('/api/panel/workflows/favorites/', secure=True, HTTP_HOST='mlkino.com')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['results'][0]['property']['expert']['avatar'],
                         'https://mlkino.com/media/avatars/responsible-expert.webp')
