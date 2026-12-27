import ast
import json
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.core.cache import cache
from django.db import transaction
from django.http import HttpResponse
from django.test import RequestFactory, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.audit_context import current_audit_request
from accounts.middleware import ActivityFailureMiddleware
from accounts.models import ActivityLog, User
from panel.models import AgencyExpertLink, ImpersonationSession, PropertyRecord, WorkflowEvent
from panel.serializers import ActivityLogSerializer
from panel.workflow_audit_labels import WORKFLOW_ACTIVITY_LABELS
from panel.workflow_services import audit


@override_settings(MLKINO_TRUSTED_PROXIES=['127.0.0.1/32'], MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE=False)
class WorkflowAuditTests(TestCase):
    def setUp(self):
        cache.clear()
        self.office = User.objects.create_user('09000300001', role='agency', city='قم', province='قم')
        self.expert = User.objects.create_user('09000300002', role='expert', city='قم', province='قم')
        self.buyer = User.objects.create_user('09000300003', first_name='متقاضی', last_name='آزمایش')
        self.admin = User.objects.create_superuser('09000300004', 'test-password')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.client = APIClient()
        self.headers = {'REMOTE_ADDR': '127.0.0.1', 'HTTP_X_FORWARDED_FOR': '1.1.1.1, 203.0.113.8', 'HTTP_USER_AGENT': 'QA audit browser'}

    def file_payload(self):
        return {'contractType': 'فروش', 'propertyType': 'آپارتمان', 'province': 'قم', 'county': 'قم', 'city': 'قم',
                'address': 'نشانی خصوصی آزمایش', 'area': 90, 'totalPrice': 9000000, 'ownerName': 'مالک آزمایش', 'ownerPhone': '09120000000', 'internalNote': 'secret-body-must-not-log'}

    def assert_http(self, row, path, status, method='POST', ip='203.0.113.8'):
        self.assertEqual(row.path, path)
        self.assertEqual(row.method, method)
        self.assertEqual(row.status_code, status)
        self.assertEqual(row.ip_address, ip)
        self.assertEqual(row.user_agent, 'QA audit browser')
        self.assertIsNotNone(row.duration_ms)
        self.assertGreaterEqual(row.duration_ms, 0)
        self.assertEqual(row.metadata['execution_context'], 'http')

    def test_cookie_authenticated_impersonation_preserves_real_actor_and_http_details(self):
        client = APIClient(enforce_csrf_checks=True)
        login = client.post('/accounts/login/password/', {'phone': self.admin.phone, 'password': 'test-password'}, format='json')
        self.assertEqual(login.status_code, 200, login.data)
        client.get('/panel/impersonation/csrf/')
        headers = {**self.headers, 'HTTP_X_CSRFTOKEN': client.cookies['csrftoken'].value}
        entered = client.post(f'/panel/users/{self.expert.pk}/impersonate/', {}, format='json', **headers)
        self.assertEqual(entered.status_code, 200, entered.data)
        created = client.post('/api/panel/files/', self.file_payload(), format='json', **headers)
        self.assertEqual(created.status_code, 201, created.data)
        row = ActivityLog.objects.get(event='property.created')
        self.assert_http(row, '/api/panel/files/', 201)
        self.assertEqual(row.actor_id, self.expert.pk)
        self.assertEqual(row.real_actor_id, self.admin.pk)
        self.assertIsNotNone(row.impersonation_session_id)
        self.assertEqual(client.get('/api/panel/activity-logs/').status_code, 403)

    def test_file_creation_records_request_context_and_root_log_api_exposes_it(self):
        for role, user in [('agency', self.office), ('expert', self.expert)]:
            with self.subTest(role=role):
                self.client.force_authenticate(user)
                response = self.client.post('/api/panel/files/?token=secret-query-must-not-log', self.file_payload(), format='json', **self.headers)
                self.assertEqual(response.status_code, 201, response.data)
                pk = response.data['data']['id']
                row = ActivityLog.objects.get(event='property.created', metadata__target_id=str(pk))
                self.assert_http(row, '/api/panel/files/', 201)
                self.assertEqual(row.actor_id, user.pk)
                self.assertEqual(row.real_actor_id, user.pk)
                self.assertEqual(row.metadata['record_kind'], 'file')
                self.client.force_authenticate(self.admin)
                result = self.client.get(f'/api/panel/activity-logs/{row.pk}/')
                self.assertEqual(result.status_code, 200, result.data)
                data = result.data['data']
                self.assertEqual(data['action_display'], 'ثبت فایل ملکی')
                self.assertIn('ثبت فایل ملکی', data['description'])
                self.assertNotIn('secret-', json.dumps(data))
                listed = self.client.get('/api/panel/activity-logs/', {'category': 'workflow', 'status': 'success', 'method': 'POST', 'search': 'ثبت فایل ملکی'})
                self.assertIn(row.pk, [r['id'] for r in listed.data['data']['results']])

    def test_request_creation_and_automatic_referral_share_the_originating_request(self):
        self.client.force_authenticate(self.buyer)
        response = self.client.post('/api/panel/requests/', {'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم'}, format='json', **self.headers)
        self.assertEqual(response.status_code, 201, response.data)
        record = PropertyRecord.objects.get(pk=response.data['data']['id'])
        rows = list(ActivityLog.objects.filter(category='workflow', metadata__record_kind='request'))
        self.assertEqual({row.event for row in rows}, {'property.created', 'routing.assigned'})
        self.assertEqual(len({row.request_id for row in rows}), 1)
        for row in rows:
            self.assert_http(row, '/api/panel/requests/', 201)
        self.assertEqual(ActivityLogSerializer(next(row for row in rows if row.event == 'property.created')).data['action_display'], 'ثبت درخواست ملکی')
        ref = record.referrals.get(status='pending')
        self.client.force_authenticate(self.expert)
        path = f'/api/panel/workflows/assignments/{ref.pk}/respond/'
        accepted = self.client.post(path, {'decision': 'accept'}, format='json', **self.headers)
        self.assertEqual(accepted.status_code, 200, accepted.data)
        row = ActivityLog.objects.get(event='routing.responded')
        self.assert_http(row, path, 200)
        self.assertNotEqual(row.request_id, rows[0].request_id)
        self.assertEqual(ActivityLogSerializer(row).data['action_display'], 'پذیرش ارجاع پرونده')

    def test_untrusted_peer_cannot_forge_the_workflow_client_address(self):
        self.client.force_authenticate(self.office)
        headers = {**self.headers, 'REMOTE_ADDR': '198.51.100.4'}
        response = self.client.post('/api/panel/files/', self.file_payload(), format='json', **headers)
        self.assertEqual(response.status_code, 201, response.data)
        self.assert_http(ActivityLog.objects.get(event='property.created'), '/api/panel/files/', 201, ip='198.51.100.4')

    def request(self, path='/api/panel/audit-test/', **headers):
        request = RequestFactory().post(path, **{**self.headers, **headers})
        request.user = self.expert
        return request

    def test_status_comes_from_the_actual_response_and_workflow_failure_is_not_duplicated(self):
        for status in [200, 201, 202, 400, 500]:
            with self.subTest(status=status):
                request = self.request()
                def handle(_request):
                    audit(self.expert, 'routing.responded', 'referral', status, decision='reject')
                    return HttpResponse(status=status)
                result = ActivityFailureMiddleware(handle)(request)
                self.assertEqual(result.status_code, status)
                row = ActivityLog.objects.get(request_id=request.activity_id)
                self.assert_http(row, request.path, status)
                self.assertEqual(row.event, 'routing.responded')
                self.assertIsNone(current_audit_request())

    def test_rolled_back_event_does_not_hide_the_failed_request(self):
        request = self.request()
        def handle(_request):
            try:
                with transaction.atomic():
                    audit(self.expert, 'property.created', 'property', 987)
                    raise ValueError('test rollback')
            except ValueError:
                return HttpResponse(status=400)
        ActivityFailureMiddleware(handle)(request)
        self.assertFalse(WorkflowEvent.objects.exists())
        row = ActivityLog.objects.get(request_id=request.activity_id)
        self.assertEqual(row.event, 'request.failed')
        self.assertEqual(row.status_code, 400)
        self.assertEqual(row.ip_address, '203.0.113.8')
        self.assertFalse(getattr(request, 'business_activity_logged', False))

    def test_background_activity_does_not_inherit_the_previous_http_request(self):
        request = self.request()
        ActivityFailureMiddleware(lambda _request: (audit(self.expert, 'routing.expired', 'referral', 1) or HttpResponse(status=200)))(request)
        audit(None, 'routing.expired', 'referral', 2)
        row = ActivityLog.objects.get(metadata__target_id='2')
        self.assertIsNone(row.actor_id)
        self.assertEqual(row.method, '')
        self.assertEqual(row.path, '')
        self.assertIsNone(row.ip_address)
        self.assertEqual(row.user_agent, '')
        self.assertIsNone(row.status_code)
        self.assertIsNone(row.duration_ms)
        self.assertNotEqual(row.request_id, request.activity_id)
        self.assertEqual(row.metadata['execution_context'], 'background')
        self.assertEqual(ActivityLogSerializer(row).data['action_display'], 'پایان مهلت پاسخ به ارجاع')

    def test_impersonation_uses_current_request_and_never_a_stale_actor_attribute(self):
        session = ImpersonationSession.objects.create(actor=self.admin, target=self.expert, token_hash='a'*64, expires_at=timezone.now()+timedelta(hours=1))
        request = self.request()
        request.impersonation_session = session
        def handle(_request):
            audit(self.expert, 'property.publication', 'property', 1)
            return HttpResponse(status=200)
        ActivityFailureMiddleware(handle)(request)
        row = ActivityLog.objects.get(request_id=request.activity_id)
        self.assertEqual(row.real_actor_id, self.admin.pk)
        self.assertEqual(row.actor_id, self.expert.pk)
        self.assertEqual(row.impersonation_session_id, session.pk)
        self.expert._mlkino_impersonation_session = session
        audit(self.expert, 'property.publication', 'property', 2)
        row = ActivityLog.objects.get(metadata__target_id='2')
        self.assertEqual(row.real_actor_id, self.expert.pk)
        self.assertIsNone(row.impersonation_session_id)

    def test_context_is_reset_on_exception_and_user_agent_and_path_are_bounded(self):
        request = self.request('/api/'+'x'*700+'?token=secret-query', HTTP_USER_AGENT='x'*700)
        def handle(_request):
            audit(self.expert, 'property.created', 'property', 1)
            raise RuntimeError('test exception')
        with self.assertRaises(RuntimeError):
            ActivityFailureMiddleware(handle)(request)
        self.assertIsNone(current_audit_request())
        row = ActivityLog.objects.get(request_id=request.activity_id)
        self.assertEqual(len(row.path), 500)
        self.assertEqual(len(row.user_agent), 500)
        self.assertNotIn('secret', row.path)
        self.assertIsNone(row.status_code)

    def test_response_audit_failure_does_not_change_the_successful_business_response(self):
        def handle(_request):
            audit(self.expert, 'routing.responded', 'referral', 1)
            return HttpResponse(status=201)
        with patch.object(ActivityLog.objects, 'filter', side_effect=RuntimeError('test database failure')):
            with self.assertLogs('accounts.middleware', level='ERROR'):
                response = ActivityFailureMiddleware(handle)(self.request())
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(current_audit_request())
        self.assertIsNone(ActivityLog.objects.get(event='routing.responded').status_code)

    def test_legacy_titles_are_translated_without_inventing_historical_http_context(self):
        row = ActivityLog.objects.create(actor=self.expert, event='routing.assigned', category='workflow', path='')
        data = ActivityLogSerializer(row).data
        self.assertEqual(data['action_display'], 'ارجاع پرونده به کارشناس')
        self.assertEqual(data['path'], '')
        self.assertIsNone(data['ip_address'])
        self.assertIsNone(data['status_code'])
        row.refresh_from_db()
        self.assertEqual(row.metadata, {})

    def test_all_current_workflow_operations_have_explicit_titles(self):
        events = {'routing.assigned', 'routing.market', *('finance.office.'+kind for kind in ['expense', 'invoice', 'payment', 'settlement', 'share_accrual'])}
        modules = ['workflow_services', 'workflow_api', 'property_api', 'estate_activity_api', 'finance_api', 'divar_api']
        for module in modules:
            tree = ast.parse((Path(__file__).parent/(module+'.py')).read_text())
            for call in ast.walk(tree):
                if isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and call.func.id == 'audit' and len(call.args) > 1:
                    if isinstance(call.args[1], ast.Constant):
                        events.add(call.args[1].value)
        self.assertTrue(events <= set(WORKFLOW_ACTIVITY_LABELS), events-set(WORKFLOW_ACTIVITY_LABELS))
