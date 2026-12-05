from contextlib import closing
from io import BytesIO
from tempfile import TemporaryDirectory

from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from asgiref.sync import async_to_sync
from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.contrib.auth import get_user_model
from django.test import TransactionTestCase, TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken
from .models import DirectConversation, DirectMessage

User = get_user_model()


class ChatApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('09121111111', role='agency')
        self.peer = User.objects.create_user('09121111112', role='user')
        self.outsider = User.objects.create_user('09121111113', role='user')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.chat = DirectConversation.objects.create(user1=self.user, user2=self.peer)

    def test_conversation_messages_and_read_receipt_permissions(self):
        response = self.client.post(f'/panel/chats/{self.chat.pk}/messages/', {'body': 'سلام'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['data']['body'], 'سلام')
        message_id = response.data['data']['id']
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f'/panel/chats/{self.chat.pk}/messages/').status_code, 404)
        self.client.force_authenticate(self.peer)
        self.assertEqual(self.client.post(f'/panel/chats/{self.chat.pk}/read/', {'last_message_id': message_id}, format='json').status_code, 200)
        self.assertIsNotNone(DirectMessage.objects.get(pk=message_id).read_at)
        self.assertEqual(self.client.delete(f'/panel/chats/{self.chat.pk}/messages/{message_id}/').status_code, 404)

    def test_image_uses_authenticated_api_and_download_sends_the_actual_image(self):
        media = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=media))
        image = BytesIO()
        Image.new('RGB', (32, 24), '#275fe3').save(image, 'PNG')
        add = f'/api/panel/chats/{self.chat.pk}/messages/'
        sent = self.client.post(add, {
            'attachment': SimpleUploadedFile('گفتگو.png', image.getvalue(), content_type='image/png'),
        }, format='multipart')
        self.assertEqual(sent.status_code, 201, sent.data)
        message = sent.data['data']
        self.assertEqual(message['attachment_type'], 'image')
        url = f"/api/panel/chats/{self.chat.pk}/messages/{message['id']}/attachment/"
        self.assertEqual(message['attachment'], url)
        self.client.force_authenticate(self.peer)
        self.assertEqual(self.client.get(add).data['data']['results'][0]['attachment'], url)
        with closing(self.client.get(url)) as inline:
            self.assertEqual(inline.status_code, 200)
            self.assertEqual(inline['Content-Type'], 'image/webp')
            self.assertTrue(inline['Content-Disposition'].startswith('inline'))
            self.assertEqual(inline['Cache-Control'], 'private, no-store')
            data = BytesIO(b''.join(inline.streaming_content))
            with Image.open(data) as loaded:
                self.assertEqual((loaded.format, loaded.size), ('WEBP', (32, 24)))
        with closing(self.client.get(url, {'download': 1})) as download:
            self.assertEqual(download['Content-Type'], 'image/webp')
            self.assertTrue(download['Content-Disposition'].startswith('attachment'))
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.delete(url.removesuffix('attachment/')).status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_invalid_attachment_is_rejected_without_creating_a_message(self):
        invalid = SimpleUploadedFile('picture.png', b'not an image', content_type='image/png')
        response = self.client.post(f'/api/panel/chats/{self.chat.pk}/messages/', {'attachment': invalid}, format='multipart')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(self.chat.messages.exists())

    def test_settings_are_persistent_and_only_admin_can_save(self):
        response = self.client.get('/panel/appearance/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.patch('/panel/settings/', {'general': {'panelName': 'تست'}}, format='json').status_code, 403)
        admin = User.objects.create_superuser('09121111114', 'temporary-password')
        self.client.force_authenticate(admin)
        self.assertEqual(self.client.patch('/panel/settings/', {'general': {'panelName': 'پنل تست'}}, format='json').status_code, 200)
        self.client.force_authenticate(self.peer)
        self.assertEqual(self.client.get('/panel/appearance/').data['data']['general']['panelName'], 'پنل تست')


class RealtimeTests(TransactionTestCase):
    def test_live_message_delivery_call_signaling_and_access_control(self):
        user = User.objects.create_user('09122222221')
        peer = User.objects.create_user('09122222222')
        outsider = User.objects.create_user('09122222223')
        chat = DirectConversation.objects.create(user1=user, user2=peer)
        from mlkino.asgi import application

        def socket(person, origin='http://localhost:3000'):
            headers = [(b'origin', origin.encode())]
            if person: headers.append((b'cookie', f'accessToken={AccessToken.for_user(person)}'.encode()))
            return WebsocketCommunicator(application, '/ws/inbox/', headers=headers)

        async def verify():
            first, second, third = socket(user), socket(peer), socket(outsider)
            for client in (first, second, third):
                self.assertTrue((await client.connect())[0])
                self.assertEqual((await client.receive_json_from())['event'], 'inbox.connected')
            api = APIClient(); api.force_authenticate(user)
            response = await database_sync_to_async(api.post)(f'/panel/chats/{chat.pk}/messages/', {'body': 'پیام لحظه‌ای'}, format='json')
            self.assertEqual(response.status_code, 201)
            for client in (first, second):
                event = await client.receive_json_from()
                self.assertEqual(event['event'], 'chat.message')
                self.assertEqual(event['data']['body'], 'پیام لحظه‌ای')
            self.assertTrue(await third.receive_nothing(timeout=.1))
            await first.send_json_to({'event': 'call.offer', 'data': {'conversation': chat.pk, 'call_id': 'test-call', 'description': {'type': 'offer', 'sdp': 'test-offer'}}})
            signal = await second.receive_json_from()
            self.assertEqual(signal['event'], 'call.offer')
            self.assertEqual(signal['data']['sender']['id'], user.pk)
            await third.send_json_to({'event': 'call.end', 'data': {'conversation': chat.pk, 'call_id': 'test-call'}})
            error = await third.receive_json_from()
            self.assertEqual((error['event'], error['data']['call_id']), ('call.error', 'test-call'))
            await second.send_json_to({'event': 'call.ringing', 'data': {'conversation': chat.pk, 'call_id': 'test-call'}})
            self.assertEqual((await first.receive_json_from())['event'], 'call.ringing')
            await first.send_json_to({'event': 'call.ice', 'data': {'conversation': chat.pk, 'call_id': 'test-call',
                                     'candidate': {'candidate': 'candidate:123', 'sdpMLineIndex': 0}}})
            self.assertEqual((await second.receive_json_from())['data']['candidate']['sdpMLineIndex'], 0)
            await second.send_json_to({'event': 'call.answer', 'data': {'conversation': chat.pk, 'call_id': 'test-call', 'description': {'type': 'answer', 'sdp': 'test-answer'}}})
            self.assertEqual((await first.receive_json_from())['event'], 'call.answer')
            for client in (first, second, third): await client.disconnect()
            for rejected in (socket(None), socket(user, 'https://untrusted.invalid')):
                self.assertFalse((await rejected.connect())[0]); await rejected.disconnect()
        async_to_sync(verify)()
