from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import (
    AgencyExpert, AgencyProfile, ExpertOfficeHandover, ExpertProfile, ExpertWorkspaceDeparture,
    OfficeSubscription, ProfessionalProfileChange, RoleApplication, User,
)
from panel.estate_activity_api import visible
from panel.models import AgencyExpertLink, CRMContact, EstateActivity, PropertyRecord, UserBusinessRole
from panel.property_api import scope


class ProfessionalEditsTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.office = User.objects.create_user(phone='09120000641', role='agency', first_name='دفتر آزمایشی')
        self.expert = User.objects.create_user(phone='09120000642', role='expert')
        self.admin = User.objects.create_user(phone='09120000643', role='superadmin')
        self.profile = AgencyProfile.objects.create(manager=self.office, agency_name='نام فعلی', occupancy_type='owner', office_address='قم')
        self.url = '/accounts/professional-profile/'

    def test_logo_is_private_until_an_admin_approves_the_edit(self):
        buffer = BytesIO()
        Image.new('RGB', (32, 32)).save(buffer, 'PNG')
        storage = ProfessionalProfileChange._meta.get_field('logo').storage
        with TemporaryDirectory() as root, override_settings(MEDIA_ROOT=Path(root) / 'media'), patch.object(
            storage, 'base_location', str(Path(root) / 'private'),
        ), patch.object(storage, 'location', str(Path(root) / 'private')):
            self.client.force_authenticate(self.office)
            response = self.client.post(self.url, {'agency_name': 'نام جدید',
                'logo': SimpleUploadedFile('logo.png', buffer.getvalue(), content_type='image/png')})
            self.assertEqual(response.status_code, 201, response.data)
            pk = response.data['id']
            self.profile.refresh_from_db()
            self.assertFalse(self.profile.logo)
            self.assertEqual(self.profile.agency_name, 'نام فعلی')
            self.assertEqual(self.client.post(self.url, {'agency_name': 'تکراری'}).status_code, 400)
            self.assertEqual(self.client.post(f'{self.url}{pk}/decision/', {'decision': 'approve'}).status_code, 403)
            self.assertTrue(self.admin.notifications.filter(title='درخواست ویرایش پروفایل حرفه‌ای').exists())
            self.client.force_authenticate(self.expert)
            self.assertEqual(self.client.get(f'{self.url}{pk}/files/logo/').status_code, 404)
            self.client.force_authenticate(self.admin)
            asset = self.client.get(f'{self.url}{pk}/files/logo/')
            try:
                self.assertEqual(asset.status_code, 200)
                self.assertEqual(asset['Cache-Control'], 'private, no-store')
            finally:
                asset.close()
            result = self.client.post(f'{self.url}{pk}/decision/', {'decision': 'approve'})
            self.assertEqual(result.status_code, 200, result.data)
            self.assertEqual(result.data['status'], 'approved')
            self.assertEqual(self.client.post(f'{self.url}{pk}/decision/', {'decision': 'approve'}).status_code, 400)
            self.profile.refresh_from_db()
            self.assertTrue(self.profile.logo)
            self.assertEqual(self.profile.agency_name, 'نام جدید')
            self.assertEqual(self.office.notifications.filter(title='ویرایش پروفایل حرفه‌ای تأیید شد').count(), 1)

    def test_expert_change_goes_only_to_the_active_office_and_is_applied(self):
        AgencyExpert.objects.create(agency=self.office, expert=self.expert)
        other = User.objects.create_user(phone='09120000644', role='agency')
        profile = ExpertProfile.objects.create(user=self.expert, job_title='عنوان فعلی')
        self.client.force_authenticate(self.expert)
        submitted = self.client.post(self.url, {'job_title': 'عنوان جدید'})
        self.assertEqual(submitted.status_code, 201, submitted.data)
        pk = submitted.data['id']
        decision = f'{self.url}{pk}/decision/'
        detail = f'/api/accounts/professional-review/{pk}/'
        self.assertTrue(self.office.notifications.filter(link=f'/profile-review?change={pk}').exists())
        self.assertFalse(self.admin.notifications.exists())
        for reviewer in (other, self.admin):
            self.client.force_authenticate(reviewer)
            self.assertEqual(self.client.get(detail).status_code, 404)
            self.assertEqual(self.client.post(decision, {'decision': 'approve'}).status_code, 404)
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.get(detail).status_code, 200)
        result = self.client.post(decision, {'decision': 'approve'})
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['applicant_profile']['expert_profile']['job_title'], 'عنوان جدید')
        profile.refresh_from_db()
        self.assertEqual(profile.job_title, 'عنوان جدید')
        self.assertTrue(self.expert.notifications.filter(link=f'/profile?tab=professional&change={pk}').exists())

    def test_expert_change_rejection_requires_reason_and_keeps_current_values(self):
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        profile = ExpertProfile.objects.create(user=self.expert, job_title='کارشناس فعلی', specialties=['فروش'])
        self.client.force_authenticate(self.expert)
        self.assertEqual(self.client.post(self.url, {'commission_share_rate': '20'}).status_code, 400)
        request = self.client.post(self.url, {'specialties': '["اجاره"]', 'experience_years': '۴'})
        self.assertEqual(request.status_code, 201, request.data)
        decision = f'{self.url}{request.data["id"]}/decision/'
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.post(decision, {'decision': 'reject', 'reason': '  '}).status_code, 400)
        self.assertEqual(self.client.post(decision, {'decision': 'reject', 'reason': 'مدارک کامل نیست.'}).status_code, 200)
        profile.refresh_from_db()
        self.assertEqual(profile.specialties, ['فروش'])
        self.assertIn('مدارک کامل نیست.', self.expert.notifications.get().body)


class ExpertDepartureTests(TestCase):
    password = 'fixture-password-123'

    def setUp(self):
        users = [
            User.objects.create_user(f'0912000065{index}', self.password, role=role, first_name=name)
            for index, (role, name) in enumerate((
                ('agency', 'دفتر اول'), ('agency', 'دفتر مقصد'), ('expert', 'کارشناس اول'), ('expert', 'کارشناس دوم'),
            ))
        ]
        self.office, self.destination, self.expert, self.successor = users
        User.objects.filter(pk=self.expert.pk).update(
            last_name='آزمایشی', email='expert@example.test', birth_date='1990-02-20', avatar='test/avatar.webp',
            national_code='1234567890', national_code_verified=True, city='قم', province='قم',
            postal_code='1234567890', address='نشانی نمونه',
        )
        self.expert.refresh_from_db()
        for expert in (self.expert, self.successor):
            AgencyExpert.objects.create(agency=self.office, expert=expert)
            AgencyExpertLink.objects.create(agency=self.office, expert=expert)
        self.subscription = OfficeSubscription.objects.create(office=self.office)
        self.target = OfficeSubscription.objects.create(office=self.destination)
        ExpertProfile.objects.create(user=self.expert, specialties=['فروش'], job_title='مشاور ملک')
        self.file = PropertyRecord.objects.create(kind='file', created_by=self.expert, office=self.office,
                                               assigned_expert=self.expert, data={'title': 'فایل نمونه', 'documents': ['document']})
        self.request = PropertyRecord.objects.create(kind='request', created_by=self.expert, office=self.office,
                                                  assigned_expert=self.expert)
        self.activity = EstateActivity.objects.create(kind='follow-ups', created_by=self.expert, office=self.office,
                                                    assigned_expert=self.expert, property=self.file)
        self.contact = CRMContact.objects.create(workspace=self.office, expert=self.expert,
                                                phone='09120000659', name='مخاطب دفتر')
        self.contact.properties.add(self.file)
        self.activity.parties.add(self.contact)
        self.client = APIClient()
        self.applications = '/api/accounts/role-applications/'
        self.revoke = f'/api/accounts/office-experts/{self.expert.pk}/access/'

    def apply(self, client, code):
        return client.post(self.applications, {
            'kind': 'expert', 'code': code, 'confirm_office': True, 'reuse_profile': True,
        }, format='json')

    def test_retained_archive_can_be_assigned_after_expert_returns_as_new_applicant(self):
        self.client.force_authenticate(self.destination)
        self.assertEqual(self.client.post(self.revoke, {'mode': 'retain'}).status_code, 403)
        UserBusinessRole.objects.create(user=self.expert, workspace=self.office, role='finance')
        unfinished = RoleApplication.objects.create(applicant=self.expert, kind='office', details={'applicant_role': 'expert'})
        self.client.force_authenticate(self.office)
        result = self.client.post(self.revoke, {'mode': 'retain', 'title': 'پرونده‌های دفتر ۱'})
        self.assertEqual(result.status_code, 200, result.data)
        self.expert.refresh_from_db()
        self.assertEqual(self.expert.role, 'user')
        unfinished.refresh_from_db()
        self.assertEqual(unfinished.status, 'fix')
        self.assertFalse(self.expert.business_roles.exists())
        self.assertFalse(scope(self.expert).filter(pk__in=[self.file.pk, self.request.pk]).exists())
        self.assertTrue(scope(self.office).filter(pk=self.file.pk).exists())
        handover = ExpertOfficeHandover.objects.get()
        self.assertEqual(handover.departure.title, 'پرونده‌های دفتر ۱')
        self.client.force_authenticate(self.expert)
        submission = self.apply(self.client, self.subscription.collaboration_code)
        self.assertEqual(submission.status_code, 201, submission.data)
        self.expert.refresh_from_db()
        self.assertEqual(self.expert.role, 'user')
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.post(f'{self.applications}{submission.data["id"]}/decision/', {'decision': 'approve'}).status_code, 200)
        self.expert.refresh_from_db()
        self.assertEqual(self.expert.role, 'expert')
        self.assertFalse(scope(self.expert).filter(pk=self.file.pk).exists())
        result = self.client.post(f'/api/accounts/office-handovers/{handover.pk}/', {'expert_id': self.successor.pk})
        self.assertEqual(result.status_code, 200, result.data)
        self.file.refresh_from_db()
        self.assertEqual(self.file.assigned_expert, self.successor)
        self.assertEqual(self.file.data['documents'], ['document'])
        self.assertTrue(visible(self.successor).filter(pk=self.activity.pk).exists())
        self.assertTrue(self.activity.parties.filter(pk=self.contact.pk).exists())

    def test_portable_records_move_only_when_new_office_approves_membership(self):
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.post(self.revoke, {'mode': 'portable'}).status_code, 200)
        self.assertFalse(ExpertOfficeHandover.objects.exists())
        self.client.force_authenticate(self.expert)
        result = self.apply(self.client, self.target.collaboration_code)
        self.assertEqual(result.status_code, 201, result.data)
        self.file.refresh_from_db()
        self.assertEqual(self.file.office, self.expert)
        self.assertFalse(scope(self.office).filter(pk=self.file.pk).exists())
        self.assertFalse(scope(self.expert).filter(pk=self.file.pk).exists())
        self.client.force_authenticate(self.destination)
        response = self.client.post(f'{self.applications}{result.data["id"]}/decision/', {'decision': 'approve'})
        self.assertEqual(response.status_code, 200, response.data)
        for row in (self.file, self.request, self.activity):
            row.refresh_from_db()
            self.assertEqual(row.office, self.destination)
            self.assertEqual(row.assigned_expert, self.expert)
        self.assertFalse(scope(self.office).filter(pk=self.file.pk).exists())
        self.assertTrue(self.file.crm_contacts.filter(workspace=self.destination).exists())
        self.assertTrue(self.activity.parties.filter(workspace=self.destination).exists())
        self.assertTrue(CRMContact.objects.filter(pk=self.contact.pk, workspace=self.office).exists())

    def test_paused_expert_cannot_work_but_can_resume_after_destination_approves(self):
        agent = APIClient()
        result = agent.post('/api/accounts/login/password/', {'phone': self.expert.phone, 'password': self.password}, format='json')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(self.apply(agent, self.target.collaboration_code).status_code, 403)
        self.subscription.paused_at = timezone.now()
        self.subscription.save(update_fields=['paused_at'])
        self.assertEqual(agent.get('/api/panel/files/').status_code, 403)
        self.assertEqual(agent.get('/api/accounts/profile/').status_code, 200)
        lookup = agent.get('/api/accounts/office-lookup/', {'code': self.target.collaboration_code})
        self.assertEqual(lookup.status_code, 200, lookup.data)
        result = self.apply(agent, self.target.collaboration_code)
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(ExpertWorkspaceDeparture.objects.count(), 0)
        self.client.force_authenticate(self.destination)
        decision = f'{self.applications}{result.data["id"]}/decision/'
        self.subscription.paused_at = None
        self.subscription.save(update_fields=['paused_at'])
        self.assertEqual(self.client.post(decision, {'decision': 'approve'}).status_code, 400)
        self.assertEqual(RoleApplication.objects.get(pk=result.data['id']).status, 'pending')
        self.subscription.paused_at = timezone.now()
        self.subscription.save(update_fields=['paused_at'])
        response = self.client.post(decision, {'decision': 'approve'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(AgencyExpert.objects.filter(expert=self.expert, agency=self.destination, is_active=True).exists())
        self.assertTrue(ExpertWorkspaceDeparture.objects.filter(expert=self.expert, office=self.office, destination=self.destination).exists())
        self.assertFalse(agent.get('/api/accounts/profile/').data['data']['office_paused'])
        self.assertEqual(agent.get('/api/panel/files/').status_code, 200)
        self.file.refresh_from_db()
        self.assertEqual(self.file.office, self.destination)
