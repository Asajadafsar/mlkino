from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from .models import PropertyRecord


class PublicVirtualTourTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user('09000009818', role='agency')

    def links(self, **data):
        row = PropertyRecord.objects.create(kind='file', created_by=self.user,
                                           publication_state='published', data=data)
        detail = self.client.get(f'/api/panel/public/catalog/{row.pk}/')
        listing = self.client.get('/api/panel/public/catalog/')
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertEqual(listing.status_code, 200, listing.data)
        listed = next(item for item in listing.data['data']['results'] if item['id'] == row.pk)
        self.assertEqual(listed['external_links'], detail.data['data']['external_links'])
        return listed['external_links']

    def test_empty_media_does_not_invent_a_virtual_tour(self):
        self.assertEqual(self.links(), {})
        self.assertEqual(self.links(virtualTourLink={'telegram': '', 'eitaa': '   '}), {})

    def test_direct_and_platform_links_survive_together(self):
        self.assertEqual(self.links(
            virtualTourLink={'telegram': 'https://t.me/example/1', 'eitaa': 'https://eitaa.com/example/1'},
            external_links={'virtual_tour': 'https://tour.example/1', 'other': 'https://info.example/1'},
        ), {'telegram': 'https://t.me/example/1', 'eitaa': 'https://eitaa.com/example/1',
            'virtual_tour': 'https://tour.example/1', 'other': 'https://info.example/1'})

    def test_direct_field_fallback_and_explicit_external_precedence(self):
        self.assertEqual(self.links(virtualTourUrl='https://tour.example/old',
                                    otherLink='https://info.example/1',
                                    external_links={'virtual_tour': 'https://tour.example/current'}),
                         {'virtual_tour': 'https://tour.example/current', 'other': 'https://info.example/1'})
        self.assertEqual(self.links(virtualTourLink='https://tour.example/legacy'),
                         {'virtual_tour': 'https://tour.example/legacy'})

    def test_only_known_nonempty_string_media_fields_are_public(self):
        self.assertEqual(self.links(virtualTourLink={'telegram': None, 'private': 'private note'},
                                    external_links={'other': 'https://info.example/1'}),
                         {'other': 'https://info.example/1'})
