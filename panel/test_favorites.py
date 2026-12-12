from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, PropertyFavorite, PropertyRecord


class FavoritesTests(TestCase):
    endpoint = '/panel/workflows/favorites/'

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user('09000009801')
        self.other = User.objects.create_user('09000009802')
        self.expert = User.objects.create_user('09000009803', role='expert')
        self.agency = User.objects.create_user('09000009804', role='agency')
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.expert)
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.expert,
            assigned_expert=self.expert, office=self.agency, publication_state='published',
            data={'title': 'آپارتمان ذخیره‌شده', 'city': 'تهران', 'ownerPhone': self.other.phone,
                  'workPhone': self.expert.phone, 'internalNote': 'یادداشت خصوصی'})

    def save_file(self):
        return self.client.post(self.endpoint, {'property_id': self.file.pk}, format='json')

    def test_guest_cannot_read_add_or_delete_favorites(self):
        for response in (self.client.get(self.endpoint), self.save_file(),
                         self.client.delete(f'{self.endpoint}{self.file.pk}/')):
            self.assertIn(response.status_code, (401, 403))
            self.assertIn('no-store', response['Cache-Control'])
        self.assertFalse(PropertyFavorite.objects.exists())

    def test_add_persists_and_fresh_session_reads_real_public_file(self):
        self.client.force_authenticate(self.user)
        self.assertEqual(self.save_file().status_code, 201)
        self.assertTrue(PropertyFavorite.objects.filter(user=self.user, property=self.file).exists())
        fresh = APIClient()
        fresh.force_authenticate(User.objects.get(pk=self.user.pk))
        response = fresh.get(self.endpoint, {'kind': 'file'})
        self.assertEqual(response.status_code, 200)
        data = response.data['data']
        self.assertEqual(data['total_results'], 1)
        self.assertEqual(data['results'][0]['property_id'], self.file.pk)
        self.assertEqual(data['results'][0]['property']['title'], self.file.data['title'])
        for private in (self.other.phone, self.expert.phone, 'یادداشت خصوصی'):
            self.assertNotContains(response, private)
        self.assertEqual(fresh.get(self.endpoint, {'ids': 'true', 'kind': 'file'}).data['data']['ids'], [self.file.pk])
        self.assertIn('no-store', response['Cache-Control'])
        self.assertIn('Cookie', response['Vary'])

    def test_repeated_save_and_delete_are_idempotent(self):
        self.client.force_authenticate(self.user)
        self.assertEqual(self.save_file().status_code, 201)
        self.assertEqual(self.save_file().status_code, 200)
        self.assertEqual(PropertyFavorite.objects.count(), 1)
        for _ in range(2):
            self.assertEqual(self.client.delete(f'{self.endpoint}{self.file.pk}/').status_code, 200)
        self.assertFalse(PropertyFavorite.objects.exists())
        self.assertEqual(self.client.get(self.endpoint).data['data']['total_results'], 0)

    def test_accounts_have_separate_lists_and_cannot_remove_each_others_favorite(self):
        self.client.force_authenticate(self.user)
        self.save_file()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.endpoint).data['data']['total_results'], 0)
        self.assertEqual(self.client.get(self.endpoint, {'ids':'true'}).data['data']['ids'], [])
        self.client.delete(f'{self.endpoint}{self.file.pk}/')
        self.assertTrue(PropertyFavorite.objects.filter(user=self.user, property=self.file).exists())
        self.save_file()
        self.assertEqual(PropertyFavorite.objects.count(), 2)

    def test_hidden_and_unpublished_files_cannot_be_saved_or_returned(self):
        self.client.force_authenticate(self.user)
        self.save_file()
        for changes in ({'publication_state':'draft'}, {'archived_at':timezone.now()},):
            with self.subTest(changes=changes):
                PropertyRecord.objects.filter(pk=self.file.pk).update(**({'publication_state':'published', 'archived_at':None} | changes))
                self.assertEqual(self.save_file().status_code, 404)
                self.assertEqual(self.client.get(self.endpoint).data['data']['total_results'], 0)
                self.assertEqual(self.client.get(self.endpoint, {'ids':'true'}).data['data']['ids'], [])
        PropertyRecord.objects.filter(pk=self.file.pk).update(publication_state='published', archived_at=None)
        self.expert.is_active = False
        self.expert.save(update_fields=['is_active'])
        self.assertEqual(self.save_file().status_code, 404)
        self.assertEqual(self.client.get(self.endpoint).data['data']['total_results'], 0)
        self.assertEqual(self.client.get(self.endpoint, {'ids':'true'}).data['data']['ids'], [])
        # A hidden favorite remains removable from the account.
        self.assertEqual(self.client.delete(f'{self.endpoint}{self.file.pk}/').status_code, 200)

    def test_file_list_count_and_pagination_exclude_requests(self):
        self.client.force_authenticate(self.user)
        request = PropertyRecord.objects.create(kind='request', created_by=self.user, publication_state='published')
        PropertyFavorite.objects.create(user=self.user, property=request)
        self.save_file()
        response = self.client.get(self.endpoint, {'kind':'file', 'page_size':1})
        self.assertEqual(response.data['data']['total_results'], 1)
        self.assertEqual(response.data['data']['results'][0]['property_id'], self.file.pk)
        self.assertFalse(response.data['data']['has_more'])
        self.assertEqual(self.client.get(self.endpoint, {'kind':'file', 'page':2}).data['data']['results'], [])
        self.assertEqual(self.client.get(self.endpoint, {'kind':'invalid'}).status_code, 400)
        self.assertEqual(self.client.get(self.endpoint, {'page':0}).status_code, 400)

    def test_invalid_file_ids_are_rejected(self):
        self.client.force_authenticate(self.user)
        for value in (None, '', True, -1, 0, 'not-an-id'):
            with self.subTest(value=value):
                response = self.client.post(self.endpoint, {'property_id':value}, format='json')
                self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.post(self.endpoint, {'property_id':999999}, format='json').status_code, 404)
        self.assertFalse(PropertyFavorite.objects.exists())
