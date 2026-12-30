import tempfile
from contextlib import closing
from datetime import timedelta
from io import BytesIO, StringIO
from unittest.mock import AsyncMock, patch
from urllib.parse import urlsplit

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import AccountNotification, AgencyExpert, AgencyProfile, OfficePayment, OfficeSubscription, PaymentGatewayConfiguration, RoleApplication, User
from panel.models import AgencyExpertLink, PropertyRecord
from panel.public_api import public_rows


class OfficeOnboardingTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(phone='09120000101', password='test-password', is_staff=True)
        self.office = User.objects.create_user(phone='09120000102', role='agency')
        self.other = User.objects.create_user(phone='09120000103', role='agency')
        self.admin = User.objects.create_user(phone='09120000104', role='superadmin')
        AgencyProfile.objects.create(manager=self.office, agency_name='دفتر نمونه', office_address='تهران', occupancy_type='owner')
        self.subscription = OfficeSubscription.objects.create(office=self.office)
        self.url = '/accounts/role-applications/'

    def as_user(self, user):
        self.client.force_authenticate(user)

    def decision(self, application, **data):
        return self.client.post(f'{self.url}{application}/decision/', {'decision': 'approve', **data}, format='json')

    def applicant_session(self):
        client = APIClient()
        login = client.post('/api/accounts/login/password/', {
            'phone': self.user.phone, 'password': 'test-password',
        }, format='json')
        self.assertEqual(login.status_code, 200, login.data)
        return client

    def test_numbered_code_is_stable_and_legacy_lookup_still_works(self):
        original = str(self.subscription.code)
        code = self.subscription.collaboration_code
        self.assertEqual(OfficeSubscription(pk=1).collaboration_code, '0001')
        self.assertEqual(OfficeSubscription(pk=10000).collaboration_code, '10000')
        self.as_user(self.user)
        self.assertEqual(self.client.post('/accounts/office-code/').status_code, 403)
        self.as_user(self.office)
        response = self.client.post('/accounts/office-code/', {'office_id': self.other.pk})
        self.assertEqual(response.status_code, 200, response.data)
        self.subscription.refresh_from_db()
        self.assertEqual(response.data['code'], code)
        self.assertEqual(str(self.subscription.code), original)
        self.assertFalse(OfficeSubscription.objects.filter(office=self.other).exists())
        self.as_user(self.user)
        fa_code = code.translate(str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹'))
        for value in (code, fa_code, original):
            self.assertEqual(self.client.get('/accounts/office-lookup/', {'code': value}).data['name'], 'دفتر نمونه')

    def test_existing_offices_get_stable_codes_and_can_be_found_without_an_office_profile(self):
        second_legacy = User.objects.create_user(phone='09120000105', role='agency')
        self.other.first_name = 'مدیر دفتر'
        self.other.last_name = 'قدیمی'
        self.other.address = 'نشانی خصوصی'
        self.other.save(update_fields=['first_name', 'last_name', 'address'])
        first_run = StringIO()
        call_command('backfill_office_codes', stdout=first_run)
        self.assertTrue(first_run.getvalue().strip().endswith('2'))
        code = OfficeSubscription.objects.get(office=self.other).collaboration_code
        second_code = OfficeSubscription.objects.get(office=second_legacy).collaboration_code
        self.assertEqual(int(second_code), int(code) + 1)
        second_run = StringIO()
        call_command('backfill_office_codes', stdout=second_run)
        self.assertTrue(second_run.getvalue().strip().endswith('0'))
        self.assertEqual(OfficeSubscription.objects.get(office=self.office).code, self.subscription.code)
        self.assertEqual(OfficeSubscription.objects.get(office=self.other).collaboration_code, code)
        self.assertEqual(OfficeSubscription.objects.get(office=second_legacy).collaboration_code, second_code)
        self.assertFalse(OfficeSubscription.objects.filter(office=self.user).exists())
        self.as_user(self.other)
        self.assertEqual(str(self.client.get('/accounts/profile/').data['data']['office_code']), code)
        self.as_user(self.user)
        self.assertNotIn('office_code', self.client.get('/accounts/profile/').data['data'])
        lookup = {'code': f'  {code}  '}
        response = self.client.get('/accounts/office-lookup/', lookup)
        self.assertEqual(response.data['name'], self.other.full_name)
        self.assertEqual(response.data['address'], '')
        self.other.is_active = False
        self.other.save(update_fields=['is_active'])
        self.assertEqual(self.client.get('/accounts/office-lookup/', lookup).status_code, 404)

    def notice_summary(self):
        return self.client.get('/api/accounts/notifications/', {'view': 'role-decisions'}).data['data']

    def test_only_selected_office_can_approve_collaboration(self):
        session = self.applicant_session()
        self.as_user(self.user)
        code = self.subscription.collaboration_code
        preview = self.client.get('/accounts/office-lookup/', {'code': code})
        self.assertEqual(preview.data['name'], 'دفتر نمونه')
        self.assertEqual(preview.data['active_experts'], 0)
        resume = {'kind': 'expert', 'code': code, 'confirm_office': True, 'job_title': 'مشاور', 'specialties': ['فروش'],
                  'experience_years': 2, 'job_details': 'سابقه کار در فروش املاک'}
        self.assertEqual(self.client.post(self.url, {**resume, 'confirm_office': False}, format='json').status_code, 400)
        with patch('accounts.notices.get_channel_layer') as layer:
            layer.return_value.group_send = AsyncMock()
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.post(self.url, resume, format='json')
            self.assertEqual({call.args[0] for call in layer.return_value.group_send.await_args_list},
                             {f'inbox_{self.office.pk}', f'inbox_{self.admin.pk}'})
        self.assertEqual(response.status_code, 201, response.data)
        application = response.data['id']
        self.assertEqual(self.client.post(self.url, resume, format='json').status_code, 400)
        for reviewer in (self.user, self.other, self.admin):
            self.as_user(reviewer)
            self.assertEqual(self.decision(application).status_code, 404)
        self.assertEqual(self.notice_summary()['review_pending_count'], 0)
        self.assertEqual(self.notice_summary()['latest']['title'], 'درخواست جدید تبدیل به کارشناس')
        summary = self.client.get(self.url).data['incoming'][0]
        self.assertTrue(summary['awaiting_office_review'])
        self.assertFalse(summary['review_actions'])
        self.assertEqual(summary['details']['specialties'], ['فروش'])
        detail = self.client.get(f'{self.url}{application}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data['phone'], self.user.phone)
        self.as_user(self.office)
        self.assertEqual(self.notice_summary()['review_pending_count'], 1)
        self.assertEqual(self.notice_summary()['latest']['link'], f'/role-applications?application={application}')
        self.assertEqual(self.client.patch('/accounts/notifications/', {}, format='json').status_code, 200)
        self.assertIsNone(self.notice_summary()['latest'])
        self.assertEqual(self.notice_summary()['review_pending_count'], 1)
        self.assertEqual(self.client.get(self.url).data['incoming'][0]['details']['specialties'], ['فروش'])
        with patch('accounts.notices.get_channel_layer') as layer:
            layer.return_value.group_send = AsyncMock()
            with self.captureOnCommitCallbacks(execute=True):
                self.assertEqual(self.decision(application).status_code, 200)
            group, message = layer.return_value.group_send.await_args.args
        self.assertEqual(group, f'inbox_{self.user.pk}')
        self.assertEqual(message['event'], 'account.notification')
        self.assertEqual(message['data']['kind'], 'role_application')
        self.assertEqual(self.decision(application).status_code, 400)
        self.assertEqual(self.notice_summary()['review_pending_count'], 0)
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'expert')
        self.assertTrue(AgencyExpert.objects.filter(agency=self.office, expert=self.user, is_active=True).exists())
        self.assertTrue(AgencyExpertLink.objects.filter(agency=self.office, expert=self.user).exists())
        profile = session.get('/api/accounts/profile/').data['data']
        self.assertEqual(profile['role'], 'expert')
        self.assertEqual(profile['expert_profile']['agency_name'], 'دفتر نمونه')
        self.assertEqual(profile['expert_profile']['job_title'], resume['job_title'])
        self.assertIsNotNone(profile['profile_updated_at'])
        summary = session.get('/api/accounts/notifications/', {'view': 'role-decisions'})
        self.assertEqual(summary['Cache-Control'], 'private, no-store')
        self.assertEqual(summary.data['data']['role'], 'expert')
        self.assertEqual(summary.data['data']['latest']['title'], 'درخواست همکاری تأیید شد')
        self.as_user(self.user)
        results = self.client.get('/accounts/notifications/').data['data']['results']
        self.assertEqual([row['title'] for row in results], ['درخواست همکاری تأیید شد'])
        self.as_user(self.other)
        self.assertEqual(self.client.get('/accounts/notifications/').data['data']['results'], [])
        self.assertIsNone(self.client.get('/api/accounts/notifications/', {'view': 'role-decisions'}).data['data']['latest'])

    def test_expert_rejection_is_a_private_notice_with_reason(self):
        row = RoleApplication.objects.create(applicant=self.user, office=self.office, kind='expert')
        self.as_user(self.office)
        self.assertEqual(self.decision(row.pk, decision='reject', review_note='  ').status_code, 400)
        self.assertEqual(self.notice_summary()['review_pending_count'], 1)
        self.assertFalse(self.user.notifications.exists())
        self.assertEqual(self.decision(row.pk, decision='reject', review_note='توضیح دفتر').status_code, 200)
        self.assertEqual(self.notice_summary()['review_pending_count'], 0)
        self.as_user(self.user)
        notices = self.client.get('/accounts/notifications/').data['data']['results']
        self.assertEqual(notices[0]['title'], 'درخواست همکاری رد شد')
        self.assertIn('توضیح دفتر', notices[0]['body'])
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'user')

    def test_office_to_expert_requires_destination_then_superadmin(self):
        self.as_user(self.office)
        destination = self.other
        AgencyProfile.objects.create(manager=destination, agency_name='دفتر مقصد', office_address='تهران', occupancy_type='owner')
        code = OfficeSubscription.objects.create(office=destination).code
        params = {'kind': 'expert', 'code': str(code), 'confirm_office': True, 'job_title': 'مشاور',
                  'specialties': ['فروش'], 'experience_years': 2, 'job_details': 'سابقه فروش ملک'}
        storage = RoleApplication._meta.get_field('resume').storage
        with tempfile.TemporaryDirectory() as root, patch.object(storage, 'base_location', root), patch.object(storage, 'location', root):
            pdf = b'%PDF-1.4\n%%EOF\n'
            response = self.client.post(self.url, {
                **params, 'confirm_office': 'true', 'specialties': 'فروش',
                'resume': SimpleUploadedFile('resume.pdf', pdf, content_type='application/pdf'),
            })
            self.assertEqual(response.status_code, 201, response.data)
            pk = response.data['id']
            resume_url = urlsplit(response.data['documents']['resume']).path
            self.assertTrue(resume_url.startswith('/api/accounts/'))
            self.as_user(self.admin)
            with closing(self.client.get(resume_url)) as download:
                self.assertEqual(download.status_code, 200)
                self.assertEqual(b''.join(download.streaming_content), pdf)
            self.assertEqual(self.decision(pk).status_code, 404)
            self.as_user(destination)
            office_queue = self.client.get(self.url).data['incoming']
            self.assertIn('approve', office_queue[0]['review_actions'])
            self.assertEqual(self.notice_summary()['review_pending_count'], 1)
            with closing(self.client.get(resume_url)) as download:
                self.assertEqual(b''.join(download.streaming_content), pdf)
            self.assertEqual(self.decision(pk).data['status'], 'pending')
            self.assertFalse(self.client.get(self.url).data['incoming'][0]['review_actions'])
            self.assertEqual(self.notice_summary()['review_pending_count'], 0)
            self.office.refresh_from_db()
            self.assertEqual(self.office.role, 'agency')
            self.as_user(self.admin)
            admin_queue = self.client.get(self.url).data['incoming']
            self.assertEqual(self.notice_summary()['review_pending_count'], 1)
            self.assertEqual(self.notice_summary()['latest']['title'], 'درخواست کارشناسی آمادهٔ بررسی نهایی است')
            self.assertIn('approve', admin_queue[0]['review_actions'])
            with closing(self.client.get(resume_url)) as download:
                self.assertEqual(download.status_code, 200)
                self.assertEqual(download['Cache-Control'], 'private, no-store')
                self.assertEqual(b''.join(download.streaming_content), pdf)
            self.assertEqual(self.decision(pk).data['status'], 'approved')
            self.assertEqual(self.notice_summary()['review_pending_count'], 0)
        self.office.refresh_from_db()
        self.assertEqual(self.office.role, 'expert')
        self.assertTrue(AgencyExpert.objects.filter(expert=self.office, agency=destination, is_active=True).exists())
        self.assertTrue(OfficeSubscription.objects.filter(office=self.office).exists())

    def test_free_office_approval_activates_without_payment(self):
        self.user.role = 'expert'
        self.user.save(update_fields=['role'])
        AgencyExpert.objects.create(expert=self.user, agency=self.office)
        AgencyExpertLink.objects.create(expert=self.user, agency=self.office)
        row = RoleApplication.objects.create(applicant=self.user, kind='office', tier='free',
                                              details={'applicant_role': 'expert', 'monthly_price': 0})
        self.as_user(self.admin)
        response = self.decision(row.pk)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'approved')
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'agency')
        self.assertEqual(OfficeSubscription.objects.get(office=self.user).active_tier, 'free')
        self.assertFalse(AgencyExpert.objects.get(expert=self.user).is_active)
        self.as_user(self.user)
        published_code = str(self.client.get('/accounts/profile/').data['data']['office_code'])
        self.assertEqual(published_code, OfficeSubscription.objects.get(office=self.user).collaboration_code)
        notices = self.client.get('/accounts/notifications/').data['data']['results']
        self.assertEqual(notices[0]['title'], 'درخواست املاکی تأیید شد')

    def test_office_review_with_multipart_profile_and_terms(self):
        buffer = BytesIO()
        Image.new('RGB', (48, 48)).save(buffer, format='PNG')
        self.as_user(self.user)
        with tempfile.TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            application_data = {
                'kind': 'office', 'tier': 'free', 'accept_terms': 'true', 'agency_name': 'دفتر جدید',
                'occupancy_type': 'owner', 'landline': '02112345678', 'office_address': 'تهران خیابان نمونه',
                'office_district': '۱', 'office_neighborhood': 'محله نمونه',
                'logo': SimpleUploadedFile('logo.png', buffer.getvalue(), content_type='image/png'),
                'has_business_license': 'false',
            }
            self.assertEqual(self.client.post(self.url, {**application_data, 'accept_terms': 'false'}).status_code, 400)
            application_data['tier'] = 'pro'
            application_data['logo'].seek(0)
            application_data.update({
                'has_business_license': 'true', 'license_number': 'license-7', 'license_expires_at': '2030-01-01',
                'license_image': SimpleUploadedFile('license.png', buffer.getvalue(), content_type='image/png'),
            })
            response = self.client.post(self.url, application_data)
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(response.data['completion_percent'], 100)
            self.assertEqual(self.client.get(self.url).data['own'][0]['completion_percent'], 100)
            application = response.data['id']
            self.assertNotIn('office_submission', response.data['details'])
            urls = {kind: urlsplit(url).path for kind, url in response.data['documents'].items()}
            self.assertEqual(set(urls), {'logo', 'license'})
            self.as_user(self.office)
            self.assertEqual(self.decision(application).status_code, 404)
            self.assertEqual(self.client.get(urls['license']).status_code, 404)
            self.as_user(self.admin)
            self.assertEqual(self.notice_summary()['review_pending_count'], 1)
            self.assertEqual(self.notice_summary()['latest']['title'], 'درخواست جدید تبدیل به املاکی')
            self.assertEqual(self.notice_summary()['latest']['link'], f'/role-applications?application={application}')
            submitted = self.client.get(self.url).data['incoming'][0]
            self.assertEqual(submitted['completion_percent'], 100)
            self.assertEqual(submitted['profile']['agency_name'], 'دفتر جدید')
            self.assertIn('approve', submitted['review_actions'])
            # Keep reviewing the original submission after the office profile changes.
            AgencyProfile.objects.filter(manager=self.user).update(agency_name='نام فعلی', logo=None, license_image=None)
            for url in urls.values():
                with closing(self.client.get(url)) as download:
                    self.assertEqual(download.status_code, 200)
                    self.assertEqual(download['Content-Type'], 'image/webp')
                    self.assertIn('inline', download['Content-Disposition'])
                    self.assertEqual(download['Cache-Control'], 'private, no-store')
                    self.assertTrue(b''.join(download.streaming_content).startswith(b'RIFF'))
            self.assertEqual(self.client.get(self.url).data['incoming'][0]['profile']['agency_name'], 'دفتر جدید')
            self.assertEqual(self.decision(application).data['status'], 'await_pay')
            self.assertEqual(self.notice_summary()['review_pending_count'], 0)
            self.assertEqual(self.decision(application, decision='reject', review_note='نتیجه بررسی').status_code, 200)
            self.assertEqual(self.client.get(self.url).data['reviewed'][0]['completion_percent'], 100)
            self.as_user(self.user)
            notice = self.client.get('/accounts/notifications/').data['data']['results'][0]
            self.assertEqual(notice['title'], 'پرداخت اشتراک املاکی رد شد')
            self.assertIn('نتیجه بررسی', notice['body'])
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'agency')
        self.assertEqual(self.user.office_subscription.active_tier, 'free')

    def test_paid_upgrade_requires_unique_confirmation_and_expires(self):
        PaymentGatewayConfiguration.objects.create(pk=1, provider='manual')
        self.as_user(self.office)
        response = self.client.post(self.url, {'kind': 'upgrade', 'tier': 'pro', 'accept_terms': True}, format='json')
        application = response.data['id']
        self.as_user(self.admin)
        self.assertEqual(self.decision(application).data['status'], 'await_pay')
        self.assertEqual(self.decision(application, decision='confirm_payment').status_code, 400)
        self.as_user(self.office)
        self.assertEqual(self.client.post(f'{self.url}{application}/payment/', {'payment_reference': 'bank-id-001'}).status_code, 200)
        self.as_user(self.admin)
        self.assertEqual(self.decision(application, decision='confirm_payment', payment_reference='bank-id-001').status_code, 200)
        self.assertEqual(OfficePayment.objects.get().amount, 299_000)
        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.active_tier, 'pro')
        file = PropertyRecord.objects.create(created_by=self.office, office=self.office, kind='file', publication_state='published')
        self.as_user(self.office)
        self.assertEqual(self.client.post('/accounts/office-promotions/', {'file_id': file.id}).status_code, 200)
        self.assertTrue(public_rows().get(pk=file.pk).paid_promotion)
        self.subscription.paid_until = timezone.now() - timedelta(seconds=1)
        self.subscription.save(update_fields=['paid_until'])
        self.assertTrue(public_rows().get(pk=file.pk).paid_promotion)  # its seven-day grant survives plan expiry
        self.assertEqual(self.client.post('/accounts/office-promotions/', {'file_id': file.id}).status_code, 200)  # removal stays available
        self.assertEqual(self.client.post('/accounts/diamond-ad-copy/', {'facts': 'آپارتمان دو خوابه'}).status_code, 403)
        response = self.client.post(self.url, {'kind': 'upgrade', 'tier': 'pro', 'accept_terms': True}, format='json')
        self.as_user(self.admin)
        renewal = response.data['id']
        self.assertEqual(self.decision(renewal).data['status'], 'await_pay')
        self.as_user(self.office)
        self.assertEqual(self.client.post(f'{self.url}{renewal}/payment/', {'payment_reference': 'bank-id-001'}).status_code, 400)
        self.assertEqual(file.promotions.count(), 1)  # history is retained even after removal
        self.assertEqual(self.subscription.promoted_files.count(), 0)
        self.office.refresh_from_db()
        self.assertEqual(self.office.role, 'agency')

    def test_demo_gateway_is_configurable_only_by_admin_and_cannot_activate_subscription(self):
        options = {'enabled': True, 'title': 'درگاه نمونه', 'default_result': 'failure', 'provider': 'manual'}
        config = '/accounts/gateway-settings/'
        checkout = '/accounts/demo-checkout/'
        self.as_user(self.office)
        self.assertEqual(self.client.put(config, options, format='json').status_code, 403)
        self.as_user(self.admin)
        self.assertEqual(self.client.put(config, options, format='json').status_code, 200)
        self.as_user(self.office)
        self.assertEqual(self.client.post(checkout, {'tier': 'pro'}, format='json').data['result'], 'failure')
        receipt = self.client.post(checkout, {'tier': 'pro', 'result': 'success'}, format='json').data
        self.assertTrue(receipt['reference'].startswith('DEMO-'))
        response = self.client.post(self.url, {'kind': 'upgrade', 'tier': 'pro', 'accept_terms': True}, format='json')
        self.as_user(self.admin)
        application = response.data['id']
        self.assertEqual(self.decision(application).data['status'], 'await_pay')
        self.as_user(self.office)
        self.assertEqual(self.client.post(f'{self.url}{application}/payment/', {'payment_reference': receipt['reference']}).status_code, 400)
        self.as_user(self.admin)
        self.assertFalse(OfficePayment.objects.exists())
        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.active_tier, 'free')
        self.client.put(config, {**options, 'enabled': False}, format='json')
        self.assertEqual(self.client.post(checkout, {'tier': 'pro'}, format='json').status_code, 403)

    def test_office_rejection_requires_reason_and_notifies_applicant_once(self):
        row = RoleApplication.objects.create(applicant=self.user, kind='office', tier='diamond')
        self.as_user(self.admin)
        self.assertEqual(self.decision(row.pk, decision='reject').status_code, 400)
        reason = 'تصویر مجوز خوانا نیست'
        response = self.decision(row.pk, decision='reject', review_note=reason)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.decision(row.pk, decision='reject', review_note=reason).status_code, 400)
        self.assertEqual(AccountNotification.objects.filter(kind='role_application').count(), 1)
        notice = AccountNotification.objects.get(user=self.user, kind='role_application')
        self.assertIn(reason, notice.body)
        self.assertIn(str(row.pk), notice.body)
        self.as_user(self.other)
        self.assertNotIn(reason, str(self.client.get('/accounts/notifications/').data))
        self.as_user(self.user)
        self.assertIn(reason, str(self.client.get('/accounts/notifications/').data))

    def test_paid_office_role_and_code_activate_before_paid_entitlements(self):
        PaymentGatewayConfiguration.objects.create(pk=1, provider='manual')
        session = self.applicant_session()
        profile = AgencyProfile.objects.create(manager=self.user, agency_name='دفتر اشتراکی', occupancy_type='owner', office_address='قم')
        row = RoleApplication.objects.create(applicant=self.user, kind='office', tier='diamond', details={'monthly_price': 999_000})
        self.as_user(self.user)
        url = f'{self.url}{row.pk}/payment/'
        self.assertEqual(self.client.post(url, {'payment_reference': 'receipt-office'}).status_code, 404)
        self.as_user(self.admin)
        self.assertEqual(self.decision(row.pk).data['status'], 'await_pay')
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'agency')
        subscription = OfficeSubscription.objects.get(office=self.user)
        self.assertEqual(subscription.active_tier, 'free')
        self.assertFalse(OfficePayment.objects.filter(application=row).exists())
        self.assertEqual(session.get('/api/accounts/profile/').data['data']['office_code'], subscription.collaboration_code)
        waiting = session.get('/api/accounts/notifications/', {'view': 'role-decisions'}).data['data']
        self.assertEqual(waiting['role'], 'agency')
        self.assertIn('در انتظار پرداخت', waiting['latest']['title'])
        self.as_user(self.other)
        self.assertEqual(self.client.post(url, {'payment_reference': 'receipt-office'}).status_code, 404)
        self.as_user(self.user)
        self.assertEqual(self.client.post(url, {'payment_reference': 'receipt-office'}).status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'agency')
        self.assertEqual(OfficeSubscription.objects.get(office=self.user).active_tier, 'free')
        self.as_user(self.admin)
        self.assertEqual(self.decision(row.pk, decision='confirm_payment', payment_reference='wrong').status_code, 400)
        self.assertEqual(self.decision(row.pk, decision='confirm_payment', payment_reference='receipt-office').data['status'], 'approved')
        self.assertEqual(self.decision(row.pk, decision='confirm_payment', payment_reference='receipt-office').status_code, 400)
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, 'agency')
        refreshed = session.get('/api/accounts/profile/').data['data']
        self.assertEqual(refreshed['role'], 'agency')
        self.assertEqual(refreshed['agency_profile']['agency_name'], profile.agency_name)
        self.assertIsNotNone(refreshed['profile_updated_at'])
        self.assertTrue(refreshed['office_code'])
        subscription = self.user.office_subscription
        self.assertEqual(subscription.active_tier, 'diamond')
        self.assertEqual(AccountNotification.objects.filter(user=self.user, kind='role_application').count(), 2)
        subscription.paid_until = timezone.now() - timedelta(days=1)
        subscription.save(update_fields=['paid_until'])
        self.assertEqual(subscription.active_tier, 'free')
        self.assertEqual(AgencyProfile.objects.get(manager=self.user).id, profile.id)

    def test_backfill_recovers_previous_office_approval_without_charging_or_reapplying(self):
        row = RoleApplication.objects.create(
            applicant=self.user, kind='office', tier='pro', status='await_pay',
            reviewer=self.admin, reviewed_at=timezone.now(), details={
                'applicant_role': 'user', 'monthly_price': 299_000, 'payment_reference': 'existing-receipt',
            },
        )
        pending = User.objects.create_user(phone='09120000106')
        RoleApplication.objects.create(applicant=pending, kind='office', tier='pro')
        for _ in range(2):
            call_command('backfill_office_codes', stdout=StringIO())
        self.user.refresh_from_db()
        row.refresh_from_db()
        pending.refresh_from_db()
        self.assertEqual(pending.role, 'user')
        self.assertEqual(self.user.role, 'agency')
        self.assertEqual(self.user.office_subscription.active_tier, 'free')
        self.assertEqual(row.status, 'await_pay')
        self.assertEqual(row.details['applicant_role'], 'agency')
        self.assertFalse(OfficePayment.objects.filter(application=row).exists())
        self.assertEqual(self.user.notifications.filter(kind='role_application').count(), 1)
        self.as_user(self.admin)
        self.assertEqual(self.decision(row.pk, decision='confirm_payment', payment_reference='existing-receipt').status_code, 200)

    def test_resume_download_is_limited_to_applicant_and_selected_office(self):
        from unittest.mock import patch

        storage = RoleApplication._meta.get_field('resume').storage
        self.as_user(self.user)
        with tempfile.TemporaryDirectory() as root, patch.object(storage, 'base_location', root), patch.object(storage, 'location', root):
            resume = SimpleUploadedFile('cv.pdf', b'%PDF-1.4\n%%EOF\n', content_type='application/pdf')
            response = self.client.post(self.url, {
                'kind': 'expert', 'code': str(self.subscription.code), 'confirm_office': 'true',
                'job_title': 'مشاور', 'specialties': 'فروش|مذاکره', 'experience_years': 2,
                'job_details': 'مشاور فروش ملک', 'resume': resume,
            })
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(response.data['details']['specialties'], ['فروش', 'مذاکره'])
            url = f"{self.url}{response.data['id']}/resume/"
            self.as_user(self.other)
            self.assertEqual(self.client.get(url).status_code, 404)
            self.as_user(self.office)
            download = self.client.get(url)
            self.assertEqual(download.status_code, 200)
            self.assertIn('attachment', download['Content-Disposition'])
            self.assertEqual(b''.join(download.streaming_content), b'%PDF-1.4\n%%EOF\n')
            download.close()
