import json
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit
from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import SimpleTestCase, TestCase, override_settings
from PIL import Image
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import OfficeSubscription, User
from . import divar_client
from .models import AgencyExpertLink, DivarConnection, DivarListing, ExpertPermission, PropertyRecord, WorkflowEvent
from .settings_models import PanelSettings


BASE = '/api/panel/advertisements/'
ASSETS = '/v1/open-platform/assets/'
KENAR = '/v1/open-platform/'
OPERATIONS = '/experimental/open-platform/'
TOKEN = 'FixturePost01'
PRICE = 1_250_000


class DivarkoobTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.settings = PanelSettings.objects.create(pk=1, data={'features': {'advertisements': True}})
        self.user = User.objects.create_user(phone='09120000121', password='fixture-password')
        self.other = User.objects.create_user(phone='09120000122', password='fixture-password')
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.user, data={
            'ownerSubmission': True, 'propertyType': 'آپارتمان', 'contractType': 'فروش',
            'city': 'قم', 'area': 110, 'totalPrice': 1_000_000_000,
            'description': 'متن داخلی حاوی اطلاعات خصوصی', 'ownerPhone': '09120000555',
            'address': 'نشانی دقیق آزمایشی',
        })
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        environment = patch.dict('os.environ', {
            'DIVAR_APP_SLUG': 'mlkino-fixture', 'DIVAR_CLIENT_SECRET': 'test-client-secret', 'DIVAR_API_KEY': 'fixture-api-key',
            'DIVAR_PUBLISH_MAX_RIALS': str(PRICE), 'OPENAI_API_KEY': 'fixture-ai-key', 'MLKINO_AD_COPY_MODEL': 'fixture-ai-model',
            'DIVAR_PAYMENT_MODE': 'provider',
        })
        environment.start()
        self.addCleanup(environment.stop)
        provider_patch = patch('panel.divar_client.api', side_effect=self.provider)
        self.remote = provider_patch.start()
        self.addCleanup(provider_patch.stop)
        self.divar_state = 'POST_STATE_WAITING_FOR_PAYMENT'
        self.transaction_state = 'TRANSACTION_STATE_PENDING'
        self.price = PRICE

    def provider(self, method, path, *, token=None, **options):
        api_responses = {
            ASSETS + 'category': {'categories': [
                {'slug': 'apartment-sell', 'display': 'فروش آپارتمان'},
                {'slug': 'sample-demand-category', 'display': 'درخواست آپارتمان (نمونهٔ تست)'},
            ]},
            ASSETS + 'city': {'cities': [{'slug': 'qom', 'display': 'قم'}]},
            ASSETS + 'district/qom': {'districts': [{'slug': 'pardisan', 'display': 'پردیسان'}]},
            ASSETS + 'submit-schema/sample-demand-category': {'schema': {
                'required': ['budget'], 'properties': {'budget': {'type': 'integer', 'minimum': 1}},
            }},
            ASSETS + 'submit-schema/apartment-sell': {'schema': {
                'required': ['size', 'parking'], 'properties': {
                    'size': {'type': 'integer', 'minimum': 1, 'title': 'متراژ'},
                    'parking': {'type': 'boolean', 'title': 'پارکینگ'},
                },
            }},
        }
        if path in api_responses:
            self.assertEqual(method, 'GET')
            self.assertIsNone(token)
            return api_responses[path]
        if path.startswith(OPERATIONS + 'transactions/'):
            self.assertEqual(method, 'GET')
            self.assertIsNone(token)
            return {'transaction': {'state': self.transaction_state}}
        self.assertEqual(token, 'fixture-access')
        if path == KENAR + 'users':
            return {'phone_number': '+989120000121'}
        if path == KENAR + 'user/businesses':
            return {'businesses': [{'business_token': 'fixture-business', 'brand_name': 'دفتر آزمایشی'}]}
        if path == OPERATIONS + 'user-posts/can-submit':
            return {'can_submit': True}
        if path == OPERATIONS + 'user-posts/new':
            self.assertEqual(method, 'POST')
            return {'post_token': TOKEN}
        if path == KENAR + f'post/{TOKEN}/pricing':
            return {'submit': {'available': True, 'cost_rials': str(self.price)}}
        if path == OPERATIONS + f'post/{TOKEN}/publish':
            self.assertEqual(method, 'POST')
            return {'transaction': {'state': self.transaction_state}}
        if path == KENAR + 'user-post/' + TOKEN:
            return {'state': self.divar_state, 'reject_reason': 'علت نمونه' if self.divar_state.endswith('REJECTED') else '',
                    'general_data': {'title': 'آپارتمان ۱۱۰ متری', 'category_slug': 'apartment-sell'}}
        self.fail(f'Unexpected endpoint {method} {path}')

    def connect(self):
        credentials = {'access_token': 'fixture-access', 'refresh_token': 'fixture-refresh',
                       'expires_at': timezone.now().timestamp() + 3600, 'phone': self.user.phone}
        return DivarConnection.objects.create(user=self.user, credentials=divar_client.encrypt(credentials))

    def draft(self, record=None):
        response = self.client.post(BASE, {'record_id': (record or self.file).pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertNotContains(response, '09120000555', status_code=201)
        return response.data

    def ready_draft(self):
        row = self.draft()
        response = self.client.patch(BASE + f'{row["id"]}/', {
            'title': 'آپارتمان ۱۱۰ متری', 'category': 'apartment-sell', 'city': 'qom',
            'district': 'pardisan', 'business': 'fixture-business', 'fields': {'size': 110, 'parking': False},
        }, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def action(self, row, action, expected=200, **payload):
        response = self.client.post(BASE + f'{row["id"]}/{action}/', payload, format='json')
        self.assertEqual(response.status_code, expected, getattr(response, 'data', None))
        return response.data

    def test_oauth_phone_match_and_single_use_state(self):
        response = self.client.post(BASE + 'connection/', {}, format='json')
        self.assertEqual(response.status_code, 200)
        parsed = urlsplit(response.data['url'])
        params = parse_qs(parsed.query)
        self.assertEqual(parsed.netloc, 'oauth.divar.ir')
        self.assertIn('USER_PHONE', params['scope'][0])
        self.assertEqual(params['redirect_uri'], ['https://mlkino.com' + BASE + 'connection/callback/'])
        state = params['state'][0]
        self.assertNotEqual(DivarConnection.objects.get(user=self.user).state_hash, state)
        with patch('panel.divar_client.token_exchange', return_value={
            'access_token': 'fixture-access', 'refresh_token': 'fixture-refresh', 'expires_at': timezone.now().timestamp() + 3600,
        }) as exchange:
            self.client.force_authenticate(self.other)
            self.assertRedirects(self.client.get(BASE + 'connection/callback/', {'state': state, 'code': 'code'}),
                                 '/panel/advertisements?connection=invalid', fetch_redirect_response=False)
            self.client.force_authenticate(self.user)
            self.assertRedirects(self.client.get(BASE + 'connection/callback/', {'state': state, 'code': 'code'}),
                                 '/panel/advertisements?connection=connected', fetch_redirect_response=False)
            self.assertRedirects(self.client.get(BASE + 'connection/callback/', {'state': state, 'code': 'code'}),
                                 '/panel/advertisements?connection=invalid', fetch_redirect_response=False)
            exchange.assert_called_once_with('authorization_code', 'code')
        state = parse_qs(urlsplit(self.client.post(BASE + 'connection/', {}, format='json').data['url']).query)['state'][0]
        with patch('panel.divar_client.token_exchange', return_value={'access_token': 'fixture-access'}), patch.object(
            divar_client, 'api', return_value={'phone_number': self.other.phone},
        ):
            self.assertRedirects(self.client.get(BASE + 'connection/callback/', {'state': state, 'code': 'other'}),
                                 '/panel/advertisements?connection=phone_mismatch', fetch_redirect_response=False)
        self.assertNotIn('fixture-access', DivarConnection.objects.get(user=self.user).credentials)
        self.assertEqual(self.client.get(BASE).data['connected'], True)
        self.assertNotContains(self.client.get(BASE), 'fixture-access')

    def test_expired_oauth_token_refreshes_and_preserves_phone_binding(self):
        connection = self.connect()
        credentials = divar_client.decrypt(connection.credentials)
        credentials['expires_at'] = 1
        connection.credentials = divar_client.encrypt(credentials)
        connection.save()
        with patch('panel.divar_client.token_exchange', return_value={
            'access_token': 'fixture-access', 'refresh_token': 'renewed-refresh', 'expires_at': timezone.now().timestamp() + 3600,
        }) as exchange:
            self.assertEqual(self.client.get(BASE + 'assets/businesses/').status_code, 200)
            self.assertEqual(self.client.get(BASE + 'assets/businesses/').status_code, 200)
            exchange.assert_called_once_with('refresh_token', 'fixture-access', 'fixture-refresh')
        connection.refresh_from_db()
        self.assertEqual(divar_client.decrypt(connection.credentials)['phone'], self.user.phone)

    def test_private_drafts_feature_flag_and_ownership(self):
        row = self.draft()
        self.assertEqual(self.client.post(BASE, {'record_id': self.file.pk}, format='json').data['id'], row['id'])
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(BASE).data['results'], [])
        self.assertEqual(self.client.post(BASE, {'record_id': self.file.pk}, format='json').status_code, 404)
        self.assertEqual(self.client.patch(BASE + f'{row["id"]}/', {'title': 'ویرایش دیگران'}, format='json').status_code, 404)
        self.settings.data['features']['advertisements'] = False
        self.settings.save()
        cache.clear()
        self.assertEqual(self.client.get(BASE).status_code, 403)

    def test_new_user_flow_redirects_to_divar_without_spending_app_wallet(self):
        self.connect()
        row = self.ready_draft()
        self.action(row, 'submit', confirmed=True)
        with patch.dict('os.environ', {'DIVAR_PAYMENT_MODE': '', 'DIVAR_PUBLISH_MAX_RIALS': '0'}):
            quote = self.action(row, 'quote')
            self.assertEqual(quote['payment_mode'], 'user')
            self.assertTrue(quote['allowed'])
            self.action(row, 'checkout', expected=400)
            destination = self.action(row, 'checkout', confirmed=True)
            self.assertEqual(destination['url'], 'https://divar.ir/my-divar/my-posts')
            self.assertEqual(destination['listing']['status'], 'payment_due')
            self.action(row, 'pay', confirmed=True, cost_rials=PRICE)
        self.assertFalse(any(call.args[1].endswith('/publish') for call in self.remote.call_args_list))
        self.assertEqual(DivarListing.objects.get(pk=row['id']).status, 'payment_due')

    def test_external_payment_is_confirmed_only_from_divar_state(self):
        self.connect()
        row = self.ready_draft()
        self.action(row, 'submit', confirmed=True)
        self.divar_state = 'POST_STATE_PUBLISHED'
        with patch.dict('os.environ', {'DIVAR_PAYMENT_MODE': ''}):
            destination = self.action(row, 'checkout', confirmed=True)
        self.assertEqual(destination['listing']['status'], 'published')
        self.assertEqual(destination['listing']['url'], 'https://divar.ir/v/' + TOKEN)
        self.assertIsNone(DivarListing.objects.get(pk=row['id']).confirmed_cost)

    def test_tone_generation_works_from_real_record_without_ai_or_private_fields(self):
        row = self.draft()
        copies = []
        with patch.dict('os.environ', {'OPENAI_API_KEY': '', 'MLKINO_AD_COPY_MODEL': ''}), patch('panel.divar_client.call') as ai:
            for tone in ('professional', 'friendly', 'concise'):
                result = self.action(row, 'copy', tone=tone, use_ai=False)
                self.assertEqual(result['tone'], tone)
                self.assertEqual(result['source'], 'record')
                self.assertIn('۱۱۰' if '۱۱۰' in result['description'] else '110', result['description'])
                self.assertNotIn('09120000555', str(result))
                self.assertNotIn('نشانی دقیق آزمایشی', str(result))
                copies.append(result['description'])
            self.assertEqual(len(set(copies)), 3)
            ai.assert_not_called()
        self.action(row, 'copy', expected=400, tone='invalid', use_ai=False)

    def test_cancelled_and_archived_records_cannot_be_submitted(self):
        self.file.data['status'] = 'کنسل شد'
        self.file.save()
        self.assertEqual(self.client.post(BASE, {'record_id': self.file.pk}, format='json').status_code, 403)
        self.file.data['status'] = 'فعال'
        self.file.archived_at = timezone.now()
        self.file.save()
        self.assertEqual(self.client.post(BASE, {'record_id': self.file.pk}, format='json').status_code, 403)

    def test_request_ai_copy_uses_whitelisted_fields_and_keeps_draft(self):
        request = PropertyRecord.objects.create(kind='request', created_by=self.user, data={
            'selfServiceRequest': True, 'contractType': 'فروش', 'propertyType': 'آپارتمان', 'city': 'قم',
            'totalPriceTo': 500_000_000, 'ownerPhone': '09120000555', 'address': 'نشانی دقیق آزمایشی',
        })
        row = self.draft(request)
        self.assertIn('درخواست خرید', row['draft']['title'])
        self.assertEqual(row['facts']['totalPriceTo'], 500_000_000)
        self.assertIn('حداکثر بودجه خرید', row['draft']['description'])
        copy = {'title': 'متقاضی خرید آپارتمان', 'description': 'خرید آپارتمان در قم با بودجه مشخص.'}
        with patch('panel.divar_client.call', return_value={'choices': [{'message': {'content': json.dumps(copy)}}]}) as ai:
            self.assertEqual(self.action(row, 'copy'), copy)
        request_data = ai.call_args.kwargs['json']
        self.assertNotIn('09120000555', str(request_data))
        self.assertNotIn('نشانی دقیق آزمایشی', str(request_data))
        self.assertEqual(DivarListing.objects.get(pk=row['id']).draft['title'], row['draft']['title'])

    def test_office_ai_respects_plan_and_expiry(self):
        office = User.objects.create_user(phone='09120000123', password='fixture-password', role='agency')
        record = PropertyRecord.objects.create(kind='file', created_by=office, office=office, data={
            'contractType': 'فروش', 'propertyType': 'آپارتمان',
        })
        self.client.force_authenticate(office)
        row = self.draft(record)
        self.assertFalse(self.client.get(BASE).data['ai_allowed'])
        self.action(row, 'copy', 403)
        subscription = OfficeSubscription.objects.create(
            office=office, tier='diamond', paid_until=timezone.now() + timedelta(days=1),
        )
        self.assertTrue(self.client.get(BASE).data['ai_allowed'])
        copy = {'title': 'آپارتمان برای فروش', 'description': 'آپارتمان در بازار فروش.'}
        with patch('panel.divar_client.call', return_value={'choices': [{'message': {'content': json.dumps(copy)}}]}):
            self.assertEqual(self.action(row, 'copy'), copy)
        subscription.paid_until = timezone.now() - timedelta(days=1)
        subscription.save(update_fields=['paid_until'])
        self.action(row, 'copy', 403)

    def test_submission_payment_and_review_are_separate_and_consented(self):
        self.connect()
        row = self.ready_draft()
        self.action(row, 'submit', 400)
        self.action(row, 'submit', confirmed=True)
        sent = next(call.kwargs['json'] for call in self.remote.call_args_list if call.args[1] == OPERATIONS + 'user-posts/new')
        self.assertEqual(sent['category_fields'], {'size': 110, 'parking': False})
        self.assertEqual(sent['general_data']['city'], 'qom')
        self.assertNotIn('ownerPhone', str(sent))
        self.assertEqual(self.action(row, 'quote'), {'cost_rials': PRICE, 'allowed': True, 'payment_mode': 'provider'})
        self.price = PRICE + 1
        self.assertEqual(self.action(row, 'quote')['allowed'], False)
        self.action(row, 'pay', 400, confirmed=True, cost_rials=PRICE)
        self.action(row, 'pay', 403, confirmed=True, cost_rials=PRICE + 1)
        self.price = PRICE
        self.transaction_state = 'TRANSACTION_STATE_COMPLETED'
        self.assertEqual(self.action(row, 'pay', confirmed=True, cost_rials=PRICE)['status'], 'review')
        self.assertEqual(self.action(row, 'status')['status'], 'review')
        self.action(row, 'pay', 400, confirmed=True, cost_rials=PRICE)
        payments = [call for call in self.remote.call_args_list if call.args[1].endswith('/publish')]
        self.assertEqual([call.kwargs['json']['id'] for call in payments], [str(DivarListing.objects.get(pk=row['id']).payment_id)])
        self.assertTrue(WorkflowEvent.objects.filter(event='divar.payment_confirmed', property=self.file).exists())
        self.divar_state = 'POST_STATE_PUBLISHED'
        published = self.action(row, 'status')
        self.assertEqual((published['status'], published['url']), ('published', 'https://divar.ir/v/' + TOKEN))

    def test_demand_uses_the_provider_category_and_can_publish(self):
        self.connect()
        demand = PropertyRecord.objects.create(kind='request', created_by=self.user, data={
            'contractType': 'خرید', 'city': 'قم', 'propertyType': 'آپارتمان',
            'totalPriceTo': 500_000_000, 'selfServiceRequest': True,
        })
        row = self.draft(demand)
        result = self.client.patch(BASE + f'{row["id"]}/', {
            'category': 'sample-demand-category', 'city': 'qom', 'business': 'fixture-business',
            'fields': {'budget': 500_000_000},
        }, format='json')
        self.assertEqual(result.status_code, 200)
        self.action(row, 'submit', confirmed=True)
        sent = next(call.kwargs['json'] for call in self.remote.call_args_list if call.args[1] == OPERATIONS + 'user-posts/new')
        self.assertEqual(sent['general_data']['category_slug'], 'sample-demand-category')
        self.assertEqual(sent['category_fields'], {'budget': 500_000_000})
        self.assertEqual(sent['general_data']['images'], [])
        self.transaction_state = 'TRANSACTION_STATE_COMPLETED'
        self.action(row, 'pay', confirmed=True, cost_rials=PRICE)
        self.divar_state = 'POST_STATE_PUBLISHED'
        self.assertEqual(self.action(row, 'status')['url'], 'https://divar.ir/v/' + TOKEN)

    def test_late_payment_response_keeps_reconciled_publication_status(self):
        self.connect()
        row = self.ready_draft()
        self.action(row, 'submit', confirmed=True)

        def provider(method, path, **options):
            if path.endswith('/publish'):
                DivarListing.objects.filter(pk=row['id']).update(status='published')
            return self.provider(method, path, **options)

        self.remote.side_effect = provider
        self.transaction_state = 'TRANSACTION_STATE_COMPLETED'
        self.assertEqual(self.action(row, 'pay', confirmed=True, cost_rials=PRICE)['status'], 'published')

    def test_ambiguous_submission_requires_reconciliation_and_avoids_duplicate(self):
        self.connect()
        row = self.ready_draft()

        def provider(method, path, **options):
            if path == OPERATIONS + 'user-posts/new':
                raise divar_client.DivarError(uncertain=True)
            return self.provider(method, path, **options)

        self.remote.side_effect = provider
        self.action(row, 'submit', 502, confirmed=True)
        self.action(row, 'submit', 400, confirmed=True)
        creates = [call for call in self.remote.call_args_list if call.args[1].endswith('user-posts/new')]
        self.assertEqual(len(creates), 1)
        self.assertEqual(self.action(row, 'recover', post_token=TOKEN)['status'], 'payment_due')

    def test_ambiguous_payment_reconciles_using_existing_transaction(self):
        self.connect()
        row = self.ready_draft()
        self.action(row, 'submit', confirmed=True)
        self.action(row, 'pay', 502, confirmed=True, cost_rials=PRICE)
        self.assertEqual(self.action(row, 'status')['status'], 'payment_unknown')
        self.action(row, 'pay', 400, confirmed=True, cost_rials=PRICE)
        self.transaction_state = 'TRANSACTION_STATE_COMPLETED'
        self.assertEqual(self.action(row, 'status')['status'], 'review')
        transactions = [call for call in self.remote.call_args_list if '/transactions/' in call.args[1]]
        self.assertEqual({call.args[1].split('/')[-1] for call in transactions}, {str(DivarListing.objects.get(pk=row['id']).payment_id)})

    def test_schema_rejects_bad_values_and_foreign_photos(self):
        self.connect()
        row = self.ready_draft()
        path = BASE + f'{row["id"]}/'
        self.assertEqual(self.client.patch(path, {'images': ['/media/properties/another-account/house.jpg']}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(path, {'fields': {'size': 0, 'parking': 'false'}}, format='json').status_code, 200)
        self.action(row, 'submit', 400, confirmed=True)
        self.assertFalse(any(call.args[1].endswith('user-posts/new') for call in self.remote.call_args_list))

    def test_legacy_null_photos_do_not_break_draft_creation_or_listing(self):
        self.file.data['images'] = None
        self.file.save(update_fields=['data'])
        row = self.draft()
        self.assertEqual(row['photos'], [])
        response = self.client.get(BASE)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['results'][0]['photos'], [])

    def test_office_and_expert_scope_and_publish_permissions_remain_authoritative(self):
        office = User.objects.create_user(phone='09120000141', role='agency')
        expert = User.objects.create_user(phone='09120000142', role='expert')
        admin = User.objects.create_superuser('09120000143', 'fixture-password')
        AgencyExpertLink.objects.create(agency=office, expert=expert)
        record = PropertyRecord.objects.create(kind='file', created_by=office, office=office, assigned_expert=expert, data={'contractType': 'فروش', 'propertyType': 'آپارتمان'})
        self.client.force_authenticate(office)
        self.draft(record)
        self.client.force_authenticate(expert)
        row = self.draft(record)
        policy = ExpertPermission.objects.create(workspace=office, expert=expert, updated_by=office, permissions={'can_publish': False})
        self.action(row, 'submit', 403, confirmed=True)
        policy.permissions['can_manage_files'] = False
        policy.save(update_fields=['permissions'])
        self.assertEqual(self.client.post(BASE, {'record_id': record.pk}, format='json').status_code, 403)
        self.client.force_authenticate(admin)
        self.assertEqual(self.client.get(BASE).status_code, 403)

    def test_provider_price_must_be_an_integer_rial_amount_without_truncation(self):
        self.connect()
        row = self.ready_draft()
        self.action(row, 'submit', confirmed=True)
        for invalid in [True, 1.5, '1.5', '-1', None]:
            with self.subTest(price=invalid):
                def provider(method, path, **options):
                    if path.endswith('/pricing'):
                        return {'submit': {'available': True, 'cost_rials': invalid}}
                    return self.provider(method, path, **options)
                self.remote.side_effect = provider
                self.action(row, 'quote', 502)
        self.assertEqual(DivarListing.objects.get(pk=row['id']).status, 'payment_due')

    def test_malformed_upload_metadata_returns_to_editable_draft_before_post_creation(self):
        self.connect()
        self.file.data['images'] = ['/media/properties/fixture/house.jpg']
        self.file.save(update_fields=['data'])
        row = self.ready_draft()
        def provider(method, path, **options):
            if path == '/v2/open-platform/post/upload-urls':
                return {'image': {'url': {'malformed': True}, 'http_method': 'POST'}}
            return self.provider(method, path, **options)
        self.remote.side_effect = provider
        self.action(row, 'submit', 502, confirmed=True)
        self.assertEqual(DivarListing.objects.get(pk=row['id']).status, 'draft')
        self.assertFalse(any(call.args[1].endswith('user-posts/new') for call in self.remote.call_args_list))


class KenarHttpTests(SimpleTestCase):
    @patch.dict('os.environ', {'DIVAR_APP_SLUG': 'fixture', 'DIVAR_CLIENT_SECRET': 'fixture', 'DIVAR_API_KEY': 'fixture-key'})
    def test_selected_photo_is_optimized_and_uploaded_using_official_binary_contract(self):
        with TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            name = 'properties/fixture/test.png'
            target = Path(folder) / name
            target.parent.mkdir(parents=True)
            Image.new('RGBA', (2000, 1000), (12, 34, 56, 120)).save(target, 'PNG')
            metadata = {'image': {'url': 'https://open-api.divar.ir/v8/upload/post/live-post-image', 'http_method': 'POST'}}
            with patch.object(divar_client, 'api', return_value=metadata), patch.object(divar_client, 'call', return_value={'path': '/neda/fixture-photo'}) as upload:
                self.assertEqual(divar_client.upload_photos([name]), ['/neda/fixture-photo'])
            self.assertEqual(upload.call_args.args, ('POST', metadata['image']['url']))
            self.assertEqual(upload.call_args.kwargs['headers'], {'x-api-key': 'fixture-key', 'Content-Type': 'image/jpeg'})
            with Image.open(BytesIO(upload.call_args.kwargs['data'])) as picture:
                self.assertEqual((picture.format, picture.mode, picture.size), ('JPEG', 'RGB', (1600, 800)))

    def test_malformed_upload_urls_are_reported_as_provider_errors(self):
        for image in [[], {'url': None}, {'url': {'bad': True}}, {'url': 'https://[broken', 'http_method': 'POST'}, {'url': 'https://other.invalid/upload', 'http_method': 'POST'}]:
            with self.subTest(metadata=image), patch.object(divar_client, 'api', return_value={'image': image}):
                with self.assertRaises(divar_client.DivarError):
                    divar_client.upload_photos(['properties/fixture/test.jpg'])

    @patch.dict('os.environ', {
        'DIVAR_APP_SLUG': 'mlkino-fixture', 'DIVAR_CLIENT_SECRET': 'fixture-secret', 'DIVAR_API_KEY': 'fixture-key',
    })
    @patch('panel.divar_client.requests.request')
    def test_oauth_form_and_bearer_request_follow_official_contract(self, send):
        send.side_effect = [
            Mock(status_code=200, json=Mock(return_value={'access_token': 'fixture-access', 'expires_in': 3600})),
            Mock(status_code=200, json=Mock(return_value={'phone_number': '09120000121'})),
            Mock(status_code=403),
        ]
        token = divar_client.token_exchange('authorization_code', 'fixture-code')['access_token']
        location = divar_client.OAUTH_HOST + '/oauth2/token'
        self.assertEqual(send.call_args.args, ('POST', location))
        self.assertEqual(send.call_args.kwargs['data']['grant_type'], 'authorization_code')
        self.assertEqual(send.call_args.kwargs['data']['client_secret'], 'fixture-secret')
        self.assertFalse(send.call_args.kwargs['allow_redirects'])
        self.assertEqual(divar_client.api('GET', KENAR + 'users', token=token)['phone_number'], '09120000121')
        self.assertEqual(send.call_args.kwargs['headers'], {'x-api-key': 'fixture-key', 'Authorization': 'Bearer fixture-access'})
        with self.assertRaises(divar_client.DivarError) as error:
            divar_client.api('GET', KENAR + 'users', token=token)
        self.assertEqual(error.exception.remote_status, 403)
        self.assertNotIn(token, str(error.exception))
