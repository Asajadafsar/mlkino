from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import AccountPreferences
from .chat_contacts import ChatStartThrottle
from .models import ChatBlock, DirectConversation
from .workflow_models import ConversationArchive

User = get_user_model()


class PrivateChatContactsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user('09000008101', first_name='آغازگر', role='user')
        self.peer = User.objects.create_user('09000008102', first_name='مخاطب مشخص', role='expert')
        self.other = User.objects.create_user('09000008103', first_name='کاربر نامرتبط', role='agency')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def post(self, path, data):
        return self.client.post('/api/panel/' + path, data, format='json')

    def contacts(self, **params):
        return self.client.get('/api/panel/chats/contacts/', params)

    def start(self, **data):
        return self.post('chats/', data or {'phone': self.peer.phone})

    def test_authentication_required_for_contacts_lookup_and_start(self):
        self.client.force_authenticate(None)
        for response in [self.contacts(), self.post('chats/contacts/', {'phone': self.peer.phone}), self.start()]:
            self.assertIn(response.status_code, (401, 403))

    def test_empty_or_name_search_never_lists_registered_users(self):
        for params in [{}, {'search': 'مخاطب'}, {'search': self.peer.phone}, {'phone': self.peer.phone}]:
            response = self.contacts(**params)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['data'], [])

    def test_lookup_is_exact_minimal_and_does_not_save_a_contact(self):
        response = self.post('chats/contacts/', {'phone': self.peer.phone})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['id'], self.peer.pk)
        self.assertEqual(set(response.data['data']), {'id', 'full_name', 'role', 'avatar'})
        self.assertEqual(DirectConversation.objects.count(), 0)
        self.assertEqual(self.contacts().data['data'], [])

    def test_partial_name_missing_and_malformed_phones_are_rejected(self):
        for phone in [None, '', '090000', 'مخاطب مشخص', '*', self.peer.phone + '9', 9000008102, ['09000008102'], 'x' * 33]:
            response = self.post('chats/contacts/', {'phone': phone})
            self.assertEqual(response.status_code, 400, (phone, response.data))
        self.assertEqual(DirectConversation.objects.count(), 0)

    def test_normalized_persian_arabic_and_country_code_phones_find_only_exact_peer(self):
        for phone in ['۰۹۰۰۰۰۰۸۱۰۲', '٠٩٠٠٠٠٠٨١٠٢', '+98 900-000-8102', '989000008102']:
            response = self.post('chats/contacts/', {'phone': phone})
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['data']['id'], self.peer.pk)

    def test_id_only_cannot_start_with_unknown_users_or_use_another_users_contact(self):
        DirectConversation.objects.create(user1=self.peer, user2=self.other)
        for peer_id in [self.peer.pk, self.other.pk, 999999]:
            response = self.start(user_id=peer_id)
            self.assertEqual(response.status_code, 403, response.data)
        self.assertEqual(DirectConversation.objects.count(), 1)

    def test_phone_cannot_be_combined_with_a_different_user_id(self):
        response = self.start(phone=self.peer.phone, user_id=self.other.pk)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(DirectConversation.objects.count(), 0)

    def test_successful_start_saves_named_contact_and_allows_later_id_reopen(self):
        response = self.start(phone='۰۹۰۰۰۰۰۸۱۰۲')
        self.assertEqual(response.status_code, 201, response.data)
        chat_id = response.data['data']['id']
        self.assertEqual(response.data['data']['peer']['id'], self.peer.pk)
        # A fresh client/session still sees the same personal address book.
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        contacts = self.contacts().data['data']
        self.assertEqual([row['id'] for row in contacts], [self.peer.pk])
        self.assertEqual(contacts[0]['full_name'], 'مخاطب مشخص')
        repeat = self.start(user_id=self.peer.pk)
        self.assertEqual(repeat.status_code, 200, repeat.data)
        self.assertEqual(repeat.data['data']['id'], chat_id)
        self.assertEqual(self.start().data['data']['id'], chat_id)
        self.assertEqual(DirectConversation.objects.count(), 1)
        message = self.post(f'chats/{chat_id}/messages/', {'body': 'سلام مخاطب مشخص'})
        self.assertEqual(message.status_code, 201, message.data)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.contacts().data['data'], [])
        self.assertEqual(self.post(f'chats/{chat_id}/messages/', {'body': 'غیرمجاز'}).status_code, 404)

    def test_unavailable_unknown_inactive_hidden_and_blocked_phones_share_response(self):
        responses = [self.post('chats/contacts/', {'phone': '09000008999'})]
        self.peer.is_active = False
        self.peer.save(update_fields=['is_active'])
        responses.append(self.post('chats/contacts/', {'phone': self.peer.phone}))
        self.peer.is_active = True
        self.peer.account_status = User.AccountStatus.SUSPENDED
        self.peer.save(update_fields=['is_active', 'account_status'])
        responses.append(self.post('chats/contacts/', {'phone': self.peer.phone}))
        self.peer.account_status = User.AccountStatus.ACTIVE
        self.peer.save(update_fields=['account_status'])
        preferences = AccountPreferences.objects.create(user=self.peer, privacy={'listed_in_contacts': False})
        responses.append(self.post('chats/contacts/', {'phone': self.peer.phone}))
        preferences.privacy = {'allow_new_conversations': False}
        preferences.save(update_fields=['privacy'])
        responses.append(self.post('chats/contacts/', {'phone': self.peer.phone}))
        preferences.delete()
        ChatBlock.objects.create(blocker=self.peer, blocked=self.user)
        responses.append(self.post('chats/contacts/', {'phone': self.peer.phone}))
        for response in responses:
            self.assertEqual(response.status_code, 404, response.data)
            self.assertEqual(response.data, responses[0].data)
        self.assertEqual(DirectConversation.objects.count(), 0)

    def test_direct_phone_start_rechecks_privacy_after_lookup(self):
        self.assertEqual(self.post('chats/contacts/', {'phone': self.peer.phone}).status_code, 200)
        AccountPreferences.objects.create(user=self.peer, privacy={'allow_new_conversations': False})
        self.assertEqual(self.start().status_code, 404)
        self.assertEqual(self.contacts().data['data'], [])

    def test_self_contact_is_rejected(self):
        self.assertEqual(self.post('chats/contacts/', {'phone': self.user.phone}).status_code, 400)
        self.assertEqual(self.start(phone=self.user.phone).status_code, 400)

    def test_existing_peers_remain_personal_contacts_when_public_discovery_is_disabled(self):
        self.start()
        AccountPreferences.objects.create(user=self.peer, privacy={'listed_in_contacts': False, 'allow_new_conversations': False})
        self.assertEqual(self.contacts().data['data'][0]['id'], self.peer.pk)
        self.assertEqual(self.start(user_id=self.peer.pk).status_code, 200)

    def test_blocking_hides_saved_peer_and_prevents_reopening_in_both_directions(self):
        self.start()
        for blocker, blocked in [(self.user, self.peer), (self.peer, self.user)]:
            block = ChatBlock.objects.create(blocker=blocker, blocked=blocked)
            self.assertEqual(self.contacts().data['data'], [])
            self.assertEqual(self.start(user_id=self.peer.pk).status_code, 403)
            self.assertEqual(self.start().status_code, 404)
            block.delete()

    def test_archiving_does_not_forget_contact_and_reopen_restores_only_callers_inbox(self):
        chat = DirectConversation.objects.get(pk=self.start().data['data']['id'])
        ConversationArchive.objects.create(user=self.user, conversation=chat)
        ConversationArchive.objects.create(user=self.peer, conversation=chat)
        self.assertEqual(self.contacts().data['data'][0]['id'], self.peer.pk)
        self.assertEqual(self.start(user_id=self.peer.pk).status_code, 200)
        self.assertFalse(ConversationArchive.objects.filter(user=self.user, conversation=chat).exists())
        self.assertTrue(ConversationArchive.objects.filter(user=self.peer, conversation=chat).exists())

    def test_lookup_and_start_share_a_per_account_rate_limit(self):
        with patch.object(ChatStartThrottle, 'rate', '2/min'):
            self.assertEqual(self.post('chats/contacts/', {'phone': self.peer.phone}).status_code, 200)
            self.assertEqual(self.start().status_code, 201)
            self.assertEqual(self.post('chats/contacts/', {'phone': self.other.phone}).status_code, 429)
            self.assertEqual(self.start().status_code, 429)
            self.client.force_authenticate(self.other)
            self.assertEqual(self.post('chats/contacts/', {'phone': self.peer.phone}).status_code, 200)
