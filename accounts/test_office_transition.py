from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import urlsplit

import requests
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import (
    AccountNotification, AgencyExpert, ExpertOfficeHandover, OfficePayment, OfficeSubscription,
    PaymentGatewayConfiguration, RoleApplication, User, ZibalCheckout,
)
from panel.estate_activity_api import visible
from panel.models import AgencyExpertLink, CRMContact, EstateActivity, FinancialDocument, PropertyRecord, PropertyVisit, VisitSlot
from panel.property_api import property_contact, scope
from panel.public_api import public_rows, bookable_office_slots
from panel.workflow_api import contact_scope


class OfficeTransitionTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.former = User.objects.create_user(phone='09120000141', role='expert')
        self.office = User.objects.create_user(phone='09120000142', role='agency')
        self.replacement = User.objects.create_user(phone='09120000143', role='expert', first_name='کارشناس جایگزین')
        self.admin = User.objects.create_user(phone='09120000144', role='superadmin')
        self.outside = User.objects.create_user(phone='09120000145', role='agency')
        for expert in (self.former, self.replacement):
            AgencyExpert.objects.create(agency=self.office, expert=expert)
            AgencyExpertLink.objects.create(agency=self.office, expert=expert)

    def test_paid_approval_moves_legacy_data_and_office_assigns_it_to_an_active_member(self):
        file = PropertyRecord.objects.create(kind='file', created_by=self.former, assigned_expert=self.former,
                                             publication_state='published', data={'title': 'فایل نمونه', 'documents': ['شیء ذخیره‌شده']})
        request = PropertyRecord.objects.create(kind='request', created_by=self.former, office=self.office)
        outside = PropertyRecord.objects.create(kind='file', created_by=self.former, office=self.outside)
        contact = CRMContact.objects.create(workspace=self.former, phone='09220000101', expert=self.former, name='طرف حساب')
        contact.properties.add(file)
        followup = EstateActivity.objects.create(kind='follow-ups', created_by=self.former, data={'file_name': 'ملک', 'expert_id': self.former.pk})
        followup.parties.add(contact)
        record = FinancialDocument.objects.create(workspace=self.former, created_by=self.former, kind='receipt', amount=30, party=contact)
        start = timezone.now() + timedelta(days=1)
        slot = VisitSlot.objects.create(property=file, expert=self.former, starts_at=start, ends_at=start + timedelta(hours=1))
        visit = PropertyVisit.objects.create(slot=slot, assigned_expert=self.former, status='confirmed')
        application = RoleApplication.objects.create(applicant=self.former, kind='office', tier='pro',
                                                     details={'applicant_role': 'expert', 'monthly_price': 299000})
        self.client.force_authenticate(self.admin)
        result = self.client.post(f'/accounts/role-applications/{application.pk}/decision/', {'decision': 'approve'})
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['status'], 'await_pay')
        self.former.refresh_from_db()
        self.assertEqual(self.former.role, 'agency')
        self.assertEqual(OfficeSubscription.objects.get(office=self.former).active_tier, 'free')
        self.assertFalse(scope(self.former).exists())
        self.assertFalse(visible(self.former).exists())
        self.assertFalse(contact_scope(self.former).exists())
        self.assertTrue(scope(self.office).filter(pk=file.pk).exists())
        self.assertTrue(public_rows().filter(pk=file.pk).exists())
        self.assertFalse(bookable_office_slots(VisitSlot.objects.all()).filter(pk=slot.pk).exists())
        file.refresh_from_db()
        self.assertEqual(property_contact(file), self.office)
        record.refresh_from_db()
        self.assertEqual(record.workspace, self.office)
        self.assertTrue(AccountNotification.objects.filter(user=self.office, kind='office_handover').exists())

        handover = ExpertOfficeHandover.objects.get()
        url = f'/accounts/office-handovers/{handover.pk}/'
        self.client.force_authenticate(self.outside)
        self.assertEqual(self.client.post(url, {'expert_id': self.replacement.pk}).status_code, 404)
        self.client.force_authenticate(self.office)
        listed = self.client.get('/accounts/office-handovers/').data
        self.assertEqual(listed['experts'], [{'id': self.replacement.pk, 'name': self.replacement.full_name}])
        other_expert = User.objects.create_user(phone='09120000146', role='expert')
        self.assertEqual(self.client.post(url, {'expert_id': other_expert.pk}).status_code, 400)
        for _ in range(2):
            self.assertEqual(self.client.post(url, {'expert_id': self.replacement.pk}).status_code, 200)

        for item in (file, request, outside, followup, contact, slot, visit):
            item.refresh_from_db()
        self.assertEqual(file.data['documents'], ['شیء ذخیره‌شده'])
        self.assertEqual(file.created_by, self.former)
        self.assertEqual(file.office, self.office)
        self.assertEqual(file.assigned_expert, self.replacement)
        self.assertEqual(request.assigned_expert, self.replacement)
        self.assertEqual(outside.office, self.outside)
        self.assertIsNone(outside.assigned_expert)
        self.assertEqual(contact.expert, self.replacement)
        self.assertEqual(followup.assigned_expert, self.replacement)
        self.assertTrue(followup.parties.filter(pk=contact.pk).exists())
        self.assertEqual(slot.expert, self.replacement)
        self.assertEqual(visit.assigned_expert, self.replacement)
        self.assertTrue(bookable_office_slots(VisitSlot.objects.all()).filter(pk=slot.pk).exists())
        self.assertTrue(scope(self.replacement).filter(pk=file.pk).exists())
        self.assertEqual(AccountNotification.objects.filter(user=self.replacement, kind='office_handover').count(), 1)

    def test_approval_is_atomic_when_the_previous_office_cannot_be_identified(self):
        AgencyExpertLink.objects.filter(expert=self.former).delete()
        AgencyExpert.objects.filter(expert=self.former).delete()
        file = PropertyRecord.objects.create(kind='file', created_by=self.former)
        app = RoleApplication.objects.create(applicant=self.former, kind='office',
                                             details={'applicant_role': 'expert', 'monthly_price': 0})
        self.client.force_authenticate(self.admin)
        response = self.client.post(f'/accounts/role-applications/{app.pk}/decision/', {'decision': 'approve'})
        self.assertEqual(response.status_code, 400, response.data)
        self.former.refresh_from_db()
        app.refresh_from_db()
        file.refresh_from_db()
        self.assertEqual(self.former.role, 'expert')
        self.assertEqual(app.status, 'pending')
        self.assertIsNone(file.office_id)
        self.assertFalse(OfficeSubscription.objects.filter(office=self.former).exists())

    def test_rules_are_admin_only_versioned_and_captured_on_submission(self):
        url = '/accounts/office-transition-rules/'
        applications = '/accounts/role-applications/'
        self.client.force_authenticate(self.former)
        previous = self.client.get(applications).data['office_transition']['version']
        self.assertEqual(self.client.put(url, {'rules': ['تغییر غیرمجاز']}, format='json').status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.put(url, {'rules': []}, format='json').status_code, 400)
        new_rules = ['پرونده‌ها در دفتر قبلی می‌ماند.', 'دفتر جدید مستقل است.']
        version = self.client.put(url, {'rules': new_rules}, format='json').data['version']
        self.assertNotEqual(previous, version)
        self.client.force_authenticate(self.former)
        payload = {'kind': 'office', 'tier': 'free', 'accept_terms': 'true', 'agency_name': 'دفتر تازه',
                   'occupancy_type': 'owner', 'landline': '02112345678', 'office_address': 'تهران خیابان نمونه',
                   'office_district': '۱', 'office_neighborhood': 'محله نمونه'}
        for acceptance in ({}, {'accept_transition_terms': 'true', 'transition_rules_version': previous}):
            self.assertIn('transition_rules', self.client.post(applications, {**payload, **acceptance}).data)
        image = BytesIO()
        Image.new('RGB', (40, 40), 'white').save(image, 'PNG')
        with TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            result = self.client.post(applications, {
                **payload, 'accept_transition_terms': 'true', 'transition_rules_version': version,
                'logo': SimpleUploadedFile('logo.png', image.getvalue(), content_type='image/png'),
            })
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data['details']['office_transition_rules'], new_rules)
        self.assertTrue(result.data['terms_accepted_at'])
        reviewer_notice = AccountNotification.objects.get(user=self.admin, kind='role_application_review')
        office_notice = AccountNotification.objects.get(user=self.office, kind='role_application_review')
        self.assertEqual(reviewer_notice.link, f'/role-applications?application={result.data["id"]}')
        self.assertEqual(office_notice.title, 'کارشناس دفتر درخواست تبدیل به املاکی داد')
        self.assertFalse(AccountNotification.objects.filter(user=self.outside).exists())
        self.client.force_authenticate(self.office)
        counts = self.client.get('/accounts/notifications/', {'view': 'role-decisions'}).data['data']
        self.assertEqual(counts['review_pending_count'], 0)


class ZibalPaymentTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.office = User.objects.create_user(phone='09120000151', role='agency')
        self.admin = User.objects.create_user(phone='09120000152', role='superadmin')
        self.application = RoleApplication.objects.create(
            applicant=self.office, kind='upgrade', tier='pro', status='await_pay',
            details={'applicant_role': 'agency', 'monthly_price': 299000},
        )
        self.options = {'provider': 'zibal', 'enabled': False, 'title': 'درگاه نمونه', 'default_result': 'success'}
        self.settings_url = '/accounts/gateway-settings/'
        self.start_url = f'/accounts/role-applications/{self.application.pk}/zibal/'

    def configure(self, merchant='merchant-fixture'):
        self.client.force_authenticate(self.admin)
        response = self.client.put(self.settings_url, {**self.options, 'merchant': merchant}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.client.force_authenticate(self.office)
        return response

    def test_superadmin_can_save_change_and_hide_merchant(self):
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.get(self.settings_url).status_code, 403)
        self.client.force_authenticate(self.admin)
        with patch.dict('os.environ', {'ZIBAL_MERCHANT': ''}):
            self.assertEqual(self.client.put(self.settings_url, self.options, format='json').status_code, 400)
        response = self.configure()
        self.assertTrue(response.data['merchant_configured'])
        self.assertNotIn('merchant', response.data)
        self.assertNotIn('merchant-fixture', PaymentGatewayConfiguration.objects.get().encrypted_merchant)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.put(self.settings_url, {**self.options, 'provider': 'manual'}, format='json').data['provider'], 'manual')
        self.assertTrue(self.client.put(self.settings_url, self.options, format='json').data['merchant_configured'])

    def test_new_configuration_defaults_to_zibal_without_overwriting_saved_provider(self):
        from .zibal import gateway_configuration
        PaymentGatewayConfiguration.objects.all().delete()
        self.assertEqual(gateway_configuration().provider, 'zibal')
        self.assertFalse(PaymentGatewayConfiguration.objects.exists())
        PaymentGatewayConfiguration.objects.create(pk=1, provider='manual')
        self.assertEqual(gateway_configuration().provider, 'manual')

    def test_merchant_can_be_corrected_and_blank_preserves_the_saved_code(self):
        from .zibal import configured_merchant, gateway_configuration
        self.configure('first-fixture-merchant')
        self.client.force_authenticate(self.admin)
        changed = self.client.put(self.settings_url, {**self.options, 'merchant': 'second-fixture-merchant'}, format='json')
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(configured_merchant(gateway_configuration()), 'second-fixture-merchant')
        kept = self.client.put(self.settings_url, {**self.options, 'merchant': ''}, format='json')
        self.assertEqual(kept.status_code, 200)
        self.assertEqual(configured_merchant(gateway_configuration()), 'second-fixture-merchant')
        self.assertNotIn('second-fixture-merchant', str(kept.data))

    def test_first_save_uses_zibal_when_provider_is_omitted(self):
        PaymentGatewayConfiguration.objects.all().delete()
        self.client.force_authenticate(self.admin)
        values = {key: value for key, value in self.options.items() if key != 'provider'}
        response = self.client.put(self.settings_url, {**values, 'merchant': 'fixture-first-merchant'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['provider'], 'zibal')

    def start(self, post):
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'result': 100, 'trackId': 10442}
        response = self.client.post(self.start_url, {'amount': 10})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['url'], 'https://gateway.zibal.ir/start/10442')
        self.assertEqual(post.call_args.args[0], 'https://gateway.zibal.ir/v1/request')
        data = post.call_args.kwargs['json']
        self.assertEqual(data['amount'], 2990000)
        self.assertEqual(data['merchant'], 'merchant-fixture')
        self.assertFalse(post.call_args.kwargs['allow_redirects'])
        self.assertEqual(self.client.post(self.start_url).data, response.data)
        self.assertEqual(post.call_count, 1)
        self.client.force_authenticate(None)
        return urlsplit(data['callbackUrl']).path

    @patch('accounts.zibal.requests.post')
    def test_zibal_verifies_once_with_original_merchant_and_records_receipt(self, post):
        self.configure()
        callback = self.start(post)
        self.configure('rotated-merchant')
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(callback, {'success': '1', 'trackId': 10443}).status_code, 400)
        self.assertIn('incomplete', self.client.get(callback, {'success': '0', 'trackId': 10442})['Location'])
        self.assertEqual(post.call_count, 1)
        post.side_effect = requests.Timeout
        self.assertIn('retry', self.client.get(callback, {'success': '1', 'trackId': 10442})['Location'])
        post.side_effect = None
        post.return_value.json.return_value = {'result': 100, 'amount': 2990000, 'refNumber': 'receipt-fixture'}
        for _ in range(2):
            self.assertIn('verified', self.client.get(callback, {'success': '1', 'trackId': 10442})['Location'])
        self.assertEqual(post.call_count, 3)
        self.assertEqual(post.call_args.args[0], 'https://gateway.zibal.ir/v1/verify')
        self.assertEqual(post.call_args.kwargs['json'], {'merchant': 'merchant-fixture', 'trackId': 10442})
        self.assertFalse(OfficePayment.objects.exists())
        self.client.force_authenticate(self.admin)
        response = self.client.post(f'/accounts/role-applications/{self.application.pk}/decision/',
                                    {'decision': 'confirm_payment', 'payment_reference': 'ZIBAL-10442'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(OfficePayment.objects.get().amount, 299000)

    @patch('accounts.zibal.requests.post')
    def test_wrong_amount_requires_review_and_cannot_be_replaced_with_manual_receipt(self, post):
        self.configure()
        callback = self.start(post)
        post.return_value.json.return_value = {'result': 100, 'amount': 100}
        self.assertIn('review', self.client.get(callback, {'success': '1', 'trackId': 10442})['Location'])
        self.assertTrue(ZibalCheckout.objects.get().review_required_at)
        self.assertFalse(OfficePayment.objects.exists())
        self.client.force_authenticate(self.office)
        response = self.client.post(f'/accounts/role-applications/{self.application.pk}/payment/', {'payment_reference': 'other'})
        self.assertEqual(response.status_code, 400)
