import base64
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from django.test import SimpleTestCase, TestCase, override_settings
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import AgencyExpert, ExpertProfile, OfficeSubscription, User
from accounts.plan_catalog import initial_catalog
from .models import PropertyRecord
from .settings_models import PanelSettings


class PlatformSettingsTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser('09120007100', 'sample-password')
        self.office = User.objects.create_user('09120007101', role=User.Role.AGENCY)
        self.expert = User.objects.create_user('09120007102', role=User.Role.EXPERT, first_name='کارشناس')
        self.member = User.objects.create_user('09120007103')
        self.client = APIClient()

    def test_scoped_geography_in_panel_and_public_api_uses_admin_districts(self):
        from .geography_api import catalog

        qom = next(province for province in catalog('provinces') if province['name'] == 'قم')
        city = next(city for city in catalog('cities-filtered') if city['province_id'] == qom['id'] and city['name'] == 'قم')
        PanelSettings.objects.update_or_create(pk=1, defaults={'data': {'geography': {
            str(city['id']): {'districts': ['منطقه آزمایش قم'], 'neighborhoods': []},
        }}})
        self.client.force_authenticate(self.member)
        for endpoint in ('/api/panel/locations/', '/api/panel/public/locations/'):
            response = self.client.get(endpoint, {'level': 'city', 'province': 'قم', 'all': 'true'})
            self.assertEqual(response.status_code, 200, response.data)
            rows = response.data['data']['results']
            self.assertTrue(rows)
            self.assertEqual({row['province_id'] for row in rows}, {qom['id']})
            self.assertEqual(self.client.get(endpoint, {'level': 'city', 'province': 'قم', 'county': 'تهران'}).data['data']['results'], [])
            districts = self.client.get(endpoint, {'level': 'district', 'province': 'قم', 'city': 'قم'})
            self.assertEqual([row['name'] for row in districts.data['data']['results']], ['منطقه آزمایش قم'])

    def test_paid_and_expired_plans_change_api_permissions_and_promotion_quota(self):
        plans = initial_catalog()
        plans['capabilities'] += [
            {'id': 3, 'code': 'requests_manage', 'is_active': True, 'access_type': 'toggle'},
            {'id': 4, 'code': 'files_limit', 'is_active': True, 'access_type': 'limit'},
        ]
        plans['plans'][1]['accesses'] += [
            {'capability': 3, 'enabled': True, 'limit': None},
            {'capability': 4, 'enabled': True, 'limit': 1},
        ]
        plans['plans'][1]['accesses'][0]['limit'] = 1
        PanelSettings.objects.update_or_create(pk=1, defaults={'data': {'plan_catalog': plans}})
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.get('/api/panel/requests/').status_code, 403)
        subscription = OfficeSubscription.objects.create(office=self.office, tier='pro',
                                                          paid_until=timezone.now() + timedelta(days=30))
        self.assertEqual(self.client.get('/api/panel/requests/').status_code, 200)
        self.assertTrue(self.client.get('/api/panel/appearance/').data['data']['features']['requests'])
        payload = {'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم', 'address': 'نشانی',
                   'area': 90, 'totalPrice': 9000000, 'ownerName': 'مالک نمونه', 'ownerPhone': '09120007199'}
        self.assertEqual(self.client.post('/api/panel/files/', payload, format='json').status_code, 201)
        self.assertEqual(self.client.post('/api/panel/files/', payload, format='json').status_code, 403)
        rows = [PropertyRecord.objects.create(office=self.office, created_by=self.office, kind='file',
                                             publication_state='published', data=payload) for _ in range(2)]
        subscription.promoted_files.add(*rows)
        listing = self.client.get('/api/panel/public/catalog/', {'featured': '1'}).data['data']
        self.assertEqual([row['id'] for row in listing['results']], [rows[0].pk])
        subscription.paid_until = timezone.now() - timedelta(seconds=1)
        subscription.save(update_fields=['paid_until'])
        self.assertEqual(self.client.get('/api/panel/requests/').status_code, 403)
        self.assertFalse(self.client.get('/api/panel/appearance/').data['data']['features']['requests'])
        self.assertEqual(self.client.get('/api/panel/public/catalog/', {'featured': '1'}).data['data']['results'], [])

    def test_professional_profile_does_not_expose_private_identity(self):
        AgencyExpert.objects.create(expert=self.expert, agency=self.office)
        ExpertProfile.objects.create(user=self.expert, job_title='مشاور ملک', specialties=['ارزیابی'])
        url = f'/api/panel/expert-profile/{self.expert.pk}/'
        for viewer in (self.member, self.office, self.admin):
            self.client.force_authenticate(viewer)
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200, response.data)
            profile = response.data['data']
            self.assertEqual(profile['job_title'], 'مشاور ملک')
            self.assertTrue({'national_code', 'phone', 'professional_document', 'job_details'}.isdisjoint(profile))
        self.expert.is_active = False
        self.expert.save(update_fields=['is_active'])
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_authenticate(self.office)
        self.assertEqual(self.client.get(url).status_code, 200)

    def test_landing_appearance_is_persisted_without_exposing_panel_labels(self):
        self.client.force_authenticate(self.admin)
        update = {
            'theme': {'sidebarBackground': '#123abc', 'paper': '#cccccc'},
            'landingTheme': {'paper': '#eeeeee'},
            'branding': {'heroImage': 'https://mlkino.com/media/hero.webp'},
            'presentation': {'labels': {'landing.home.title': 'ملک در قم', 'panel.nav.owners': 'مالکان'}},
            'typography': {'heading': 120, 'family': 'vazirmatn'},
        }
        response = self.client.patch('/api/panel/settings/', update, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        public = APIClient().get('/api/panel/public/config/').data['data']
        self.assertEqual(public['branding']['heroImage'], update['branding']['heroImage'])
        self.assertEqual(public['theme']['paper'], '#eeeeee')
        self.assertEqual(public['typography']['heading'], 120)
        self.assertEqual(public['typography']['family'], 'vazirmatn')
        self.assertEqual(public['labels'], {'landing.home.title': 'ملک در قم'})


    def test_public_appearance_bootstrap_preserves_existing_colors_and_normalizes_old_brand(self):
        PanelSettings.objects.update_or_create(pk=1, defaults={'data': {
            'general': {'shortName': 'تن‌شهروندان'}, 'theme': {'primary': '#a12432', 'paper': '#123abc'},
        }})
        from .settings_runtime import system_settings
        cache.clear()
        system_settings()
        url = '/api/panel/public/appearance/'
        with self.assertNumQueries(1):
            initial = APIClient().get(url)
        self.assertEqual(initial['Cache-Control'], 'no-store')
        self.assertEqual(initial.data['data']['brand_name'], 'ملکینو')
        self.assertEqual(initial.data['data']['theme']['primary'], '#a12432')
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.patch('/api/panel/settings/', {'theme':{'primary':'#345678'}}, format='json').status_code, 200)
        updated = APIClient().get(url).data['data']
        self.assertEqual(updated['theme']['primary'], '#a12432')
        self.assertEqual(self.client.get('/api/panel/settings/').data['data']['theme']['primary'], '#345678')
        self.assertEqual(self.client.patch('/api/panel/settings/', {'landingTheme':{'primary':'#336699'}}, format='json').status_code, 200)
        self.assertEqual(APIClient().get(url).data['data']['theme']['primary'], '#336699')
        self.assertEqual(self.client.get('/api/panel/settings/').data['data']['theme']['primary'], '#345678')

    def test_web_font_is_validated_written_and_activated_by_the_superadmin(self):
        url = '/api/panel/settings/'
        raw = (Path(__file__).resolve().parents[1] / 'landing/public/fonts/Samim-FD.woff2').read_bytes()
        encoded = 'data:font/woff2;base64,' + base64.b64encode(raw).decode('ascii')
        request = {'typography': {'family': 'custom', 'customFont': encoded}}
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.patch(url, request, format='json').status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.patch(url, {'typography': {'family': 'custom'}}, format='json').status_code, 400)
        with TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root, MEDIA_URL='/media/'):
            bad = {'typography':{'family':'custom','customFont':'data:font/woff2;base64,PGh0bWw+'}}
            self.assertEqual(self.client.patch(url, bad, format='json').status_code, 400)
            self.assertEqual(self.client.patch(url, {'typography':{'customFont':'https://elsewhere.test/unknown.woff2'}}, format='json').status_code, 400)
            uploaded = self.client.patch(url, request, format='json')
            self.assertEqual(uploaded.status_code, 200, uploaded.data)
            saved = uploaded.data['data']['typography']['customFont']
            self.assertRegex(saved, r'^/media/panel-settings/fonts/[a-f0-9]{32}\.woff2$')
            self.assertEqual((Path(root) / saved.removeprefix('/media/')).read_bytes(), raw)
            self.assertEqual(APIClient().get('/api/panel/public/appearance/').data['data']['typography']['customFont'], saved)
            self.client.force_authenticate(self.member)
            self.assertEqual(self.client.get('/api/panel/appearance/').data['data']['typography']['customFont'], saved)


class PlatformMigrationTests(SimpleTestCase):
    def test_only_the_reviewed_uniqueness_to_index_change_is_allowed(self):
        from copy import copy
        from django.db.migrations.loader import MigrationLoader
        from deployment.ci.migrate import allowed_identity_index_change, allowed_operation

        loader = MigrationLoader(None)
        migration = loader.disk_migrations['accounts', '0023_allow_verified_shared_national_code']
        state = loader.project_state(migration.dependencies)
        operation = migration.operations[0]
        self.assertTrue(allowed_identity_index_change(migration, operation, state))
        changed = copy(operation)
        changed.field = copy(operation.field)
        changed.field.max_length = 20
        self.assertFalse(allowed_identity_index_change(migration, changed, state))
        additions = loader.disk_migrations['accounts', '0028_office_reopening_and_logo']
        self.assertTrue(all(allowed_operation(operation) for operation in additions.operations))
