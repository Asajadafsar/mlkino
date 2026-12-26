import importlib.util
import os
from pathlib import Path
from unittest.mock import patch

from django.core.cache import cache
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.client_ip import get_client_ip
from accounts.models import ActivityLog, User
from accounts.utils import get_client_ip as legacy_client_ip
from panel.models import ImportantTask, TaskAssignment


def proxy_settings(filename='production_settings.py', **environment):
    values = {**os.environ, 'DJANGO_SECRET_KEY': 'test-only-key', 'MLKINO_DB_PASSWORD': 'test-only-password'}
    values.pop('MLKINO_TRUSTED_PROXIES', None)
    values.pop('MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE', None)
    values.update(environment)
    spec = importlib.util.spec_from_file_location('mlkino._proxy_test_settings', Path(__file__).parents[1] / 'mlkino' / filename)
    module = importlib.util.module_from_spec(spec)
    with patch.dict(os.environ, values, clear=True):
        spec.loader.exec_module(module)
    return module


def production_proxy_settings(**environment):
    return proxy_settings(**environment)


class TaskDeletionRegressionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09125552301', role='agency')
        self.admin = User.objects.create_superuser('09125552302', 'test-password')
        self.expert = User.objects.create_user('09125552303', role='expert')
        self.other = User.objects.create_user('09125552304', role='agency')
        self.member = User.objects.create_user('09125552305', role='user')
        self.client = APIClient()

    def task(self, creator):
        task = ImportantTask.objects.create(created_by=creator, title='وظیفهٔ تکمیل‌شده', due_date=timezone.localdate())
        TaskAssignment.objects.create(task=task, assignee=self.expert, status='done', completed_at=timezone.now())
        return task

    def test_creators_can_delete_completed_tasks_and_audit_keeps_the_deleted_id(self):
        for creator in [self.agency, self.admin]:
            with self.subTest(role=creator.role):
                task = self.task(creator)
                task_id = task.pk
                self.client.force_authenticate(creator)
                for path in [f'/panel/tasks/{task_id}/', '/panel/tasks/?period=all', '/panel/dashboard/']:
                    response = self.client.get(path)
                    self.assertEqual(response.status_code, 200, response.data)
                    data = response.data['data']
                    if path == '/panel/dashboard/':
                        data = data['important_tasks']['results'][0]
                    elif 'results' in data:
                        data = next(row for row in data['results'] if row['id'] == task_id)
                    self.assertTrue(data['can_delete'])
                response = self.client.delete(f'/panel/tasks/{task_id}/')
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['data']['deleted_id'], task_id)
                self.assertFalse(ImportantTask.objects.filter(pk=task_id).exists())
                self.assertFalse(TaskAssignment.objects.filter(task_id=task_id).exists())
                audit = ActivityLog.objects.filter(event='task.delete', actor=creator).latest('pk')
                self.assertEqual(audit.metadata['target_id'], task_id)

    def test_receivers_and_other_managers_cannot_delete_someone_elses_task(self):
        task = self.task(self.agency)
        for viewer in [self.expert, self.other, self.admin, self.member]:
            with self.subTest(role=viewer.role):
                self.client.force_authenticate(viewer)
                response = self.client.get(f'/panel/tasks/{task.pk}/')
                if response.status_code == 200:
                    self.assertFalse(response.data['data']['can_delete'])
                self.assertEqual(self.client.delete(f'/panel/tasks/{task.pk}/').status_code, 403)
                self.assertTrue(ImportantTask.objects.filter(pk=task.pk).exists())

    def test_legacy_task_created_by_a_non_manager_does_not_grant_deletion(self):
        task = self.task(self.member)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.delete(f'/panel/tasks/{task.pk}/').status_code, 403)


class ProductionProxyDefaultsTests(SimpleTestCase):
    def test_retained_production_settings_inherit_loopback_trust_from_shared_settings(self):
        # Manual deployment retains production_settings.py from the previous
        # release. Older copies import settings.py but do not define proxy trust.
        module = proxy_settings('settings.py')
        self.assertEqual(getattr(module, 'MLKINO_TRUSTED_PROXIES', None), ['127.0.0.1/32', '::1/128'])
        self.assertIs(getattr(module, 'MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE', None), False)

    def test_shared_settings_preserve_explicit_environment_configuration(self):
        for configured, expected in [('', []), ('10.1.2.3/32, ::1/128', ['10.1.2.3/32', '::1/128'])]:
            with self.subTest(configured=configured):
                module = proxy_settings('settings.py', MLKINO_TRUSTED_PROXIES=configured)
                self.assertEqual(getattr(module, 'MLKINO_TRUSTED_PROXIES', None), expected)

    def test_active_production_settings_trust_only_loopback_by_default(self):
        module = production_proxy_settings()
        self.assertEqual(module.MLKINO_TRUSTED_PROXIES, ['127.0.0.1/32', '::1/128'])
        self.assertFalse(module.MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE)

    def test_explicit_environment_configuration_is_preserved_including_empty_trust(self):
        self.assertEqual(production_proxy_settings(MLKINO_TRUSTED_PROXIES='').MLKINO_TRUSTED_PROXIES, [])
        module = production_proxy_settings(MLKINO_TRUSTED_PROXIES='10.1.2.3/32, ::1/128')
        self.assertEqual(module.MLKINO_TRUSTED_PROXIES, ['10.1.2.3/32', '::1/128'])


@override_settings(MLKINO_TRUSTED_PROXIES=['127.0.0.1/32', '::1/128'], MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE=False)
class ClientIPRegressionTests(SimpleTestCase):
    def test_both_audit_resolvers_ignore_forged_prefix_and_untrusted_forwarders(self):
        for resolver in [get_client_ip, legacy_client_ip]:
            for peer, chain, expected in [
                ('127.0.0.1', '1.1.1.1, 203.0.113.8', '203.0.113.8'),
                ('::1', '2001:db8::8', '2001:db8::8'),
                ('127.0.0.1', '203.0.113.8, ::1', '203.0.113.8'),
                ('198.51.100.4', '1.1.1.1', '198.51.100.4'),
                ('127.0.0.1', 'invalid, 203.0.113.8', '203.0.113.8'),
                ('127.0.0.1', '203.0.113.8,', '127.0.0.1'),
                ('127.0.0.1', '', '127.0.0.1'),
            ]:
                with self.subTest(resolver=resolver.__module__, peer=peer, chain=chain):
                    request = RequestFactory().get('/', REMOTE_ADDR=peer, HTTP_X_FORWARDED_FOR=chain, HTTP_X_REAL_IP='1.1.1.1')
                    self.assertEqual(resolver(request), expected)

    def test_explicit_settings_cannot_be_bypassed_by_an_environment_flag(self):
        with patch.dict(os.environ, {'MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE': '1'}):
            self.assertIsNone(get_client_ip(RequestFactory().get('/', REMOTE_ADDR='', HTTP_X_REAL_IP='1.1.1.1')))
        with override_settings(MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE=True):
            self.assertEqual(get_client_ip(RequestFactory().get('/', REMOTE_ADDR='', HTTP_X_REAL_IP='203.0.113.8')), '203.0.113.8')
            self.assertIsNone(get_client_ip(RequestFactory().get('/', REMOTE_ADDR='invalid', HTTP_X_REAL_IP='1.1.1.1')))


class ProxyAuditRegressionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser('09125552501', 'test-password')
        self.member = User.objects.create_user('09125552502')
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def test_active_production_proxy_defaults_reach_business_and_panel_audits(self):
        module = production_proxy_settings()
        with override_settings(MLKINO_TRUSTED_PROXIES=module.MLKINO_TRUSTED_PROXIES):
            headers = {'REMOTE_ADDR': '127.0.0.1', 'HTTP_X_FORWARDED_FOR': '1.1.1.1, 203.0.113.8'}
            response = self.client.post('/api/accounts/activity/event/', {'event': 'dashboard.open'}, format='json', **headers)
            self.assertEqual(response.status_code, 200, response.data)
            response = self.client.patch(f'/panel/users/{self.member.pk}/', {'first_name': 'تازه'}, format='json', **headers)
            self.assertEqual(response.status_code, 200, response.data)
        for event in ['dashboard.open', 'user.update']:
            self.assertEqual(ActivityLog.objects.filter(event=event).latest('pk').ip_address, '203.0.113.8')

    def test_retained_production_settings_resolve_the_client_in_all_audit_paths(self):
        from accounts.sessions import create_device_session
        from rest_framework_simplejwt.tokens import RefreshToken

        module = proxy_settings('settings.py')
        # These are the effective values when the retained production file has
        # only `from .settings import *` and no proxy-specific overrides.
        with override_settings(
            MLKINO_TRUSTED_PROXIES=getattr(module, 'MLKINO_TRUSTED_PROXIES', []),
            MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE=getattr(module, 'MLKINO_TRUST_PROXY_HEADERS_WITHOUT_REMOTE', False),
        ):
            headers = {'REMOTE_ADDR': '127.0.0.1', 'HTTP_X_FORWARDED_FOR': '1.1.1.1, 203.0.113.8'}
            response = self.client.post('/api/accounts/activity/event/', {'event': 'dashboard.open'}, format='json', **headers)
            self.assertEqual(response.status_code, 200, response.data)
            response = self.client.patch(f'/panel/users/{self.member.pk}/', {'first_name': 'تازه'}, format='json', **headers)
            self.assertEqual(response.status_code, 200, response.data)
            # A rejected mutation uses ActivityFailureMiddleware instead of the
            # business-action logger.
            response = self.client.post('/api/accounts/activity/event/', {}, format='json', **headers)
            self.assertEqual(response.status_code, 400, response.data)
            request = RequestFactory().post('/api/accounts/login/', **headers)
            session = create_device_session(self.admin, RefreshToken.for_user(self.admin), request)
        for event in ['dashboard.open', 'user.update', 'request.failed', 'session.created']:
            with self.subTest(event=event):
                self.assertEqual(ActivityLog.objects.filter(event=event).latest('pk').ip_address, '203.0.113.8')
        self.assertEqual(session.ip_address, '203.0.113.8')
