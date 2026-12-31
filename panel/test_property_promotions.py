from datetime import datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import OfficeSubscription, PaymentGatewayConfiguration, User
from accounts.plan_catalog import initial_catalog
from accounts.zibal import GatewayUnavailable, encrypt
from .models import AgencyExpertLink, PropertyPromotion, PropertyPromotionPayment, PropertyRecord
from .property_promotions import effective_featured, week_bounds, with_promotions
from .settings_models import PanelSettings


class PropertyPromotionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.office = User.objects.create_user('09120008101', role='agency')
        self.expert = User.objects.create_user('09120008102', role='expert')
        self.owner = User.objects.create_user('09120008103')
        self.other = User.objects.create_user('09120008104', role='agency')
        self.admin = User.objects.create_superuser('09120008105', 'test-password')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.rows = [self.file() for _ in range(5)]
        self.own = self.file(created_by=self.owner, office=None, data={'ownerSubmission': True, 'title':'ملک مالک'})

    def file(self, **kw):
        return PropertyRecord.objects.create(**{'created_by':self.office, 'office':self.office, 'kind':'file',
            'publication_state':'published', 'data':{'title':'ملک آزمایش'}, **kw})

    def as_user(self, user):
        self.client.force_authenticate(user)
        return self.client

    def url(self, row=None):
        return f'/api/panel/files/{(row or self.rows[0]).pk}/featured/'

    def activate(self, row=None, user=None, active=True):
        return self.as_user(user or self.office).post(self.url(row), {'active':active}, format='json')

    def featured_ids(self):
        return {r['id'] for r in self.client.get('/api/panel/public/catalog/', {'featured':'1'}).data['data']['results']}

    def configure(self, price=125000):
        PanelSettings.objects.update_or_create(pk=1, defaults={'data':{'featured_policy':{'owner_price_toman':price}}})
        PaymentGatewayConfiguration.objects.update_or_create(pk=1, defaults={'provider':'zibal','encrypted_merchant':encrypt('fixture-only-merchant')})

    def checkout(self, **extra):
        return self.as_user(self.owner).post(self.url(self.own)+'checkout/', {'expected_price_toman':125000, **extra}, format='json')

    def callback(self, payment=None, **query):
        p = payment or PropertyPromotionPayment.objects.get()
        return self.client.get(reverse('panel:featured-payment-callback', args=[p.public_id]),
                               {'trackId':p.track_id,'success':'1', **query})

    def receipt(self, **extra):
        p = PropertyPromotionPayment.objects.get()
        return {'result':100, 'status':1, 'amount':p.amount, 'orderId':str(p.public_id), **extra}

    def start_checkout(self):
        self.configure()
        with patch('panel.promotion_api.provider_request', return_value={'result':100,'trackId':123456}):
            response = self.checkout()
        self.assertEqual(response.status_code, 200, response.data)
        return PropertyPromotionPayment.objects.get()

    def test_free_office_has_three_per_week_and_fourth_is_rejected(self):
        for row in self.rows[:3]:
            self.assertEqual(self.activate(row).status_code, 200)
        response = self.activate(self.rows[3])
        self.assertEqual(response.status_code, 400)
        self.assertIn('سهمیه', str(response.data))
        self.assertEqual(PropertyPromotion.objects.count(), 3)
        self.assertEqual(self.featured_ids(), {r.pk for r in self.rows[:3]})

    def test_expiry_is_exactly_seven_days_and_all_read_paths_expire(self):
        self.activate()
        grant = PropertyPromotion.objects.get()
        self.assertEqual(grant.expires_at-grant.activated_at, timedelta(days=7))
        self.assertTrue(with_promotions(PropertyRecord.objects.all()).get(pk=self.rows[0].pk).paid_promotion)
        with patch('django.utils.timezone.now', return_value=grant.expires_at):
            self.assertNotIn(self.rows[0].pk, self.featured_ids())
            response = self.as_user(self.office).get(f'/api/panel/files/{self.rows[0].pk}/')
            self.assertFalse(response.data['data']['featured'])
            status = self.client.get(self.url()).data
            self.assertFalse(status['featured'])
            dashboard = self.client.get('/api/panel/dashboard/estate-overview/', {'include_featured':'1'})
            self.assertEqual(dashboard.data['data']['featured_files'], [])

    def test_remove_does_not_refund_and_reactivate_keeps_original_expiry(self):
        self.activate()
        grant = PropertyPromotion.objects.get()
        for row in self.rows[1:3]: self.activate(row)
        self.activate(active=False)
        self.assertEqual(self.client.get(self.url()).data['weekly_remaining'], 0)
        self.assertEqual(self.activate(self.rows[3]).status_code, 400)
        self.assertEqual(self.activate().status_code, 200)
        grant.refresh_from_db()
        self.assertIsNone(grant.revoked_at)
        self.assertTrue(effective_featured(self.rows[0]))
        self.assertEqual(PropertyPromotion.objects.count(), 3)
        before = grant.expires_at
        self.activate()
        grant.refresh_from_db()
        self.assertEqual(grant.expires_at, before)

    def test_saturday_boundary_uses_tehran_not_utc_and_new_week_has_new_quota(self):
        friday = datetime(2026,12,25,20,29,59,tzinfo=dt_timezone.utc)
        saturday = friday+timedelta(seconds=1)
        self.assertEqual(week_bounds(friday)[0].isoformat(), '2026-12-19')
        self.assertEqual(week_bounds(saturday)[0].isoformat(), '2026-12-26')
        with patch('django.utils.timezone.now', return_value=friday):
            for row in self.rows[:3]: self.activate(row)
        with patch('django.utils.timezone.now', return_value=saturday):
            self.assertEqual(self.activate(self.rows[3]).status_code, 200)
            self.assertEqual(self.client.get(self.url()).data['weekly_used'], 1)
            self.assertTrue(effective_featured(self.rows[0]))

    def test_plan_increases_total_weekly_limit_and_expiry_never_removes_history(self):
        OfficeSubscription.objects.create(office=self.office, tier='pro-plus', paid_until=timezone.now()+timedelta(days=30))
        for row in self.rows: self.assertEqual(self.activate(row).status_code, 200)
        self.assertEqual(self.client.get(self.url()).data['weekly_limit'], 10)
        sub = OfficeSubscription.objects.get(office=self.office)
        sub.paid_until = timezone.now()-timedelta(seconds=1)
        sub.save()
        self.assertTrue(effective_featured(self.rows[0])) # purchased allocation retains its seven days
        self.assertEqual(self.client.get(self.url()).data['weekly_remaining'], 0)
        self.assertEqual(self.activate(self.file()).status_code, 400)

    def test_plan_toggle_cannot_remove_base_free_three(self):
        plans = initial_catalog()
        plans['capabilities'].append({'id':3,'code':'files_featured','is_active':True,'access_type':'toggle'})
        plans['plans'][0]['accesses'].append({'capability':3,'enabled':False,'limit':None})
        PanelSettings.objects.create(pk=1,data={'plan_catalog':plans})
        self.assertEqual(self.activate().data['weekly_limit'], 3)

    def test_expert_ordinary_and_other_office_cannot_use_unpaid_activation(self):
        for user in (self.expert,self.owner,self.other):
            with self.subTest(role=user.role):
                self.assertEqual(self.activate(user=user).status_code, 403)
        self.assertEqual(self.activate(self.own,user=self.owner).status_code, 403)
        self.assertEqual(self.as_user(self.expert).get(self.url()).status_code, 403)
        self.assertEqual(self.as_user(self.other).get(self.url()).status_code, 403)
        self.assertFalse(PropertyPromotion.objects.exists())

    def test_office_legacy_unassigned_expert_file_is_its_own(self):
        row = self.file(office=None,created_by=self.expert)
        self.assertEqual(self.activate(row).status_code, 200)

    def test_admin_any_file_unlimited_and_requests_still_rejected(self):
        for row in self.rows+[self.own]: self.assertEqual(self.activate(row,self.admin).status_code, 200)
        self.assertEqual(PropertyPromotion.objects.filter(source='admin').count(), 6)
        self.assertEqual(self.client.get(self.url()).data['mode'], 'admin')
        grant=PropertyPromotion.objects.first()
        self.assertEqual(grant.expires_at-grant.activated_at,timedelta(days=7))
        request=self.file(kind='request')
        self.assertEqual(self.activate(request,self.admin).status_code,404)

    def test_cancelled_archived_draft_and_paused_do_not_become_public(self):
        for state in ('cancelled','archived','draft','paused'):
            with self.subTest(state=state):
                row=self.file()
                if state=='cancelled':row.data['status']='کنسل شد'
                elif state=='archived':row.archived_at=timezone.now()
                elif state=='draft':row.publication_state='draft'
                else:
                    OfficeSubscription.objects.update_or_create(office=self.office,defaults={'paused_at':timezone.now()})
                row.save()
                self.assertIn(self.activate(row).status_code,(400,403))
                self.assertEqual(self.activate(row,self.admin).status_code,200)
                self.assertNotIn(row.pk,self.featured_ids())

    def test_old_office_endpoint_uses_weekly_quota_and_new_status(self):
        self.as_user(self.office)
        for row in self.rows[:3]:
            response=self.client.post('/accounts/office-promotions/', {'file_id':row.pk})
            self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(self.client.post('/accounts/office-promotions/', {'file_id':self.rows[3].pk}).status_code,400)
        self.assertEqual(response.data['weekly_remaining'],0)
        self.assertEqual(len(response.data['promoted_files']),3)
        self.assertEqual(OfficeSubscription.objects.filter(office=self.office).count(),0)

    def test_new_history_prevents_legacy_flag_resurrection_after_expiry(self):
        sub=OfficeSubscription.objects.create(office=self.office,tier='diamond',paid_until=timezone.now()+timedelta(days=30))
        self.activate()
        sub.promoted_files.add(self.rows[0]) # legacy/untrusted stale entry
        PropertyPromotion.objects.update(expires_at=timezone.now()-timedelta(seconds=1))
        self.assertFalse(effective_featured(self.rows[0]))

    def test_policy_admin_only_positive_or_unconfigured_and_preserved_on_general_save(self):
        url='/api/panel/featured-policy/'
        for user in (self.owner,self.office,self.expert):
            self.assertEqual(self.as_user(user).get(url).status_code,403)
            self.assertEqual(self.client.patch(url,{'owner_price_toman':1000},format='json').status_code,403)
        self.as_user(self.admin)
        for invalid in (0,-1,'bad',10**12+1):
            self.assertEqual(self.client.patch(url,{'owner_price_toman':invalid},format='json').status_code,400)
        self.assertEqual(self.client.patch(url,{'owner_price_toman':250000},format='json').status_code,200)
        self.assertEqual(self.client.patch('/api/panel/settings/',{'general':{'panelName':'ملکینو'}},format='json').status_code,200)
        self.assertEqual(self.client.get(url).data['owner_price_toman'],250000)
        self.assertEqual(self.client.patch(url,{'owner_price_toman':None},format='json').status_code,200)
        self.assertIsNone(self.client.get(url).data['owner_price_toman'])

    def test_missing_fee_or_gateway_never_gives_owner_free_promotion(self):
        self.assertEqual(self.checkout().status_code,400)
        self.configure(price=None)
        self.assertFalse(self.client.get(self.url(self.own)).data['payment_available'])
        self.assertEqual(self.checkout().status_code,400)
        self.configure()
        PaymentGatewayConfiguration.objects.update(provider='manual')
        self.assertEqual(self.checkout().status_code,400)
        self.assertFalse(PropertyPromotion.objects.exists())

    def test_owner_payment_snapshots_rial_amount_and_reuses_pending_checkout(self):
        self.configure()
        with patch('panel.promotion_api.provider_request',return_value={'result':100,'trackId':123456}) as provider:
            self.assertEqual(self.checkout(amount=1,duration_days=1000).status_code,200)
            self.assertEqual(self.checkout().data['url'],'https://gateway.zibal.ir/start/123456')
        self.assertEqual(provider.call_count,1)
        self.assertEqual(provider.call_args.args[1]['amount'],1250000)
        p=PropertyPromotionPayment.objects.get()
        self.assertEqual(p.amount,1250000)
        self.assertEqual(p.duration_days,7)
        self.assertFalse(PropertyPromotion.objects.exists())
        self.assertNotIn('fixture-only-merchant',p.encrypted_merchant)

    def test_owner_payment_verified_exactly_once_and_survives_price_change(self):
        p=self.start_checkout()
        self.configure(price=999000)
        with patch('panel.promotion_api.provider_request',return_value=self.receipt()) as provider:
            self.assertIn('verified',self.callback()['Location'])
            self.assertIn('verified',self.callback()['Location'])
        self.assertEqual(provider.call_count,1)
        self.assertEqual(PropertyPromotion.objects.count(),1)
        grant=PropertyPromotion.objects.get()
        self.assertEqual(grant.expires_at-grant.activated_at,timedelta(days=7))
        self.assertEqual(grant.payment_id,p.pk)
        self.assertIn(self.own.pk,self.featured_ids())
        with patch('django.utils.timezone.now',return_value=grant.expires_at):
            self.assertNotIn(self.own.pk,self.featured_ids())

    def test_verified_provider_201_requires_authoritative_inquiry(self):
        self.start_checkout()
        with patch('panel.promotion_api.provider_request',side_effect=[{'result':201},self.receipt()]) as provider:
            self.assertIn('verified',self.callback()['Location'])
        self.assertEqual([c.args[0] for c in provider.call_args_list],['verify','inquiry'])
        self.assertEqual(PropertyPromotion.objects.count(),1)

    def test_callback_amount_order_status_mismatch_never_grants(self):
        p=self.start_checkout()
        for invalid in ({'amount':1},{'orderId':'other-order'},{'status':2}):
            with self.subTest(invalid=invalid):
                PropertyPromotionPayment.objects.filter(pk=p.pk).update(review_required_at=None,review_reason='')
                with patch('panel.promotion_api.provider_request',return_value=self.receipt(**invalid)):
                    self.assertIn('review',self.callback()['Location'])
                self.assertFalse(PropertyPromotion.objects.exists())

    def test_forged_failed_and_network_error_callbacks_cannot_activate(self):
        p=self.start_checkout()
        with patch('panel.promotion_api.provider_request') as provider:
            self.assertEqual(self.callback(trackId=9999).status_code,400)
            self.assertIn('incomplete',self.callback(success='0')['Location'])
            provider.assert_not_called()
        with patch('panel.promotion_api.provider_request',return_value={'result':202}):
            self.assertIn('incomplete',self.callback()['Location'])
        with patch('panel.promotion_api.provider_request',side_effect=GatewayUnavailable()):
            self.assertIn('retry',self.callback()['Location'])
        self.assertFalse(PropertyPromotion.objects.exists())
        p.refresh_from_db();self.assertIsNone(p.verified_at)

    def test_paid_ineligible_file_keeps_receipt_for_review_without_publishing(self):
        p=self.start_checkout()
        self.own.archived_at=timezone.now();self.own.save()
        with patch('panel.promotion_api.provider_request',return_value=self.receipt()):
            self.assertIn('review',self.callback()['Location'])
        p.refresh_from_db()
        self.assertIsNotNone(p.verified_at)
        self.assertEqual(p.review_reason,'property_not_eligible')
        self.assertFalse(PropertyPromotion.objects.exists())
        self.assertEqual(self.checkout().status_code,400)

    def test_other_owner_expert_and_agency_cannot_pay_for_foreign_property(self):
        self.configure()
        for user in (self.office,self.expert,self.other,self.owner):
            self.as_user(user)
            self.assertEqual(self.client.post(self.url()+'checkout/',{}).status_code,403)
        self.assertFalse(PropertyPromotionPayment.objects.exists())

    def test_owner_phone_recorded_by_office_can_pay_but_cannot_forge_ownership(self):
        self.configure()
        row=self.file(data={'ownerPhone':self.owner.phone})
        self.as_user(self.owner)
        self.assertEqual(self.client.get(self.url(row)).status_code,200)
        self.assertEqual(self.client.get(self.url()).status_code,403)
        self.assertEqual(self.client.post(self.url()+'checkout/',{'ownerPhone':self.owner.phone}).status_code,403)

    def test_invalid_provider_start_never_creates_receipt_or_free_feature(self):
        self.configure()
        for result in ({'result':100,'trackId':None},{'result':102,'trackId':123},{'result':100,'trackId':-5}):
            with patch('panel.promotion_api.provider_request',return_value=result):
                self.assertEqual(self.checkout().status_code,502)
        self.assertFalse(PropertyPromotionPayment.objects.exists())
        self.assertFalse(PropertyPromotion.objects.exists())

    def test_anonymous_cannot_read_or_manage_private_policy_and_promotions(self):
        for url in (self.url(),'/api/panel/featured-policy/',self.url(self.own)+'checkout/'):
            self.assertIn(self.client.get(url).status_code,(401,403,405))
            self.assertIn(self.client.post(url,{}).status_code,(401,403,405))

    def test_owner_must_confirm_current_fee_and_price_changes_are_not_silent(self):
        self.configure()
        with patch('panel.promotion_api.provider_request') as provider:
            self.assertEqual(self.checkout(expected_price_toman=1).status_code,400)
            self.assertEqual(self.checkout(expected_price_toman=None).status_code,400)
            provider.assert_not_called()
        self.assertFalse(PropertyPromotionPayment.objects.exists())

    def test_pending_payment_quote_survives_price_change_without_new_charge(self):
        p=self.start_checkout()
        self.configure(price=999000)
        status=self.as_user(self.owner).get(self.url(self.own)).data
        self.assertEqual(status['owner_price_toman'],125000)
        self.assertTrue(status['checkout_pending'])
        with patch('panel.promotion_api.provider_request') as provider:
            self.assertEqual(self.checkout().data['url'],f'https://gateway.zibal.ir/start/{p.track_id}')
            provider.assert_not_called()

    def test_legacy_manual_selection_can_be_converted_to_seven_day_grant(self):
        row=self.rows[0]
        row.featured=True;row.save()
        self.assertEqual(self.activate(row,self.admin).status_code,200)
        row.refresh_from_db()
        self.assertFalse(row.featured)
        self.assertEqual(PropertyPromotion.objects.get().source,'admin')

    def test_legacy_flags_and_m2m_expire_seven_days_after_upgrade_not_after_edits(self):
        from django.db.migrations.recorder import MigrationRecorder
        from .property_promotions import LEDGER_MIGRATION
        migration=MigrationRecorder.Migration.objects.get(app='panel',name=LEDGER_MIGRATION)
        manual=self.rows[0];manual.featured=True;manual.save()
        sub=OfficeSubscription.objects.create(office=self.office,tier='diamond',paid_until=timezone.now()+timedelta(days=30))
        sub.promoted_files.add(self.rows[1])
        self.assertIn(manual.pk,self.featured_ids())
        self.assertIn(self.rows[1].pk,self.featured_ids())
        with patch('django.utils.timezone.now',return_value=migration.applied+timedelta(days=7)):
            self.assertNotIn(manual.pk,self.featured_ids())
            self.assertNotIn(self.rows[1].pk,self.featured_ids())
            manual.data['title']='ویرایش نباید اعتبار ویژه را تمدید کند';manual.save()
            self.assertFalse(effective_featured(manual))
        manual.refresh_from_db()
        self.assertTrue(manual.featured) # compatibility flag retained; not public forever

    def test_impersonation_cannot_change_policy_feature_or_start_owner_payment(self):
        with patch('panel.promotion_api.active_impersonation',return_value=object()):
            self.assertEqual(self.activate(user=self.admin).status_code,403)
            self.assertEqual(self.checkout().status_code,403)
            self.as_user(self.admin)
            self.assertEqual(self.client.patch('/api/panel/featured-policy/',{'owner_price_toman':1000},format='json').status_code,403)
        self.assertFalse(PropertyPromotion.objects.exists())

    def change_policy(self, **values):
        response = self.as_user(self.admin).patch('/api/panel/featured-policy/', values, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def test_policy_partial_updates_preserve_siblings_and_other_settings(self):
        self.configure()
        row = PanelSettings.objects.get(pk=1)
        row.data['unrelated'] = {'keep': True}
        row.data['featured_policy']['future_setting'] = 'keep'
        row.save()
        self.assertEqual(self.change_policy(base_weekly_limit=5, duration_days=14), {
            'owner_price_toman':125000, 'base_weekly_limit':5, 'duration_days':14})
        self.change_policy(owner_price_toman=None)
        row.refresh_from_db()
        self.assertEqual(row.data['unrelated'], {'keep':True})
        self.assertEqual(row.data['featured_policy'], {
            'owner_price_toman':None, 'base_weekly_limit':5, 'duration_days':14, 'future_setting':'keep'})
        self.assertIn('no-store', self.as_user(self.admin).get('/api/panel/featured-policy/')['Cache-Control'])

    def test_policy_rejects_invalid_terms_without_partial_writes(self):
        self.change_policy(base_weekly_limit=4, duration_days=10)
        before = PanelSettings.objects.get(pk=1).data
        invalid = [{}, {'unknown':1}]
        for key, values in [('base_weekly_limit', [-1,10001,1.5,True,None,'bad']),
                            ('duration_days', [0,-1,366,2.5,False,None]),
                            ('owner_price_toman', [0,-1,10**12+1,True])]:
            invalid.extend({key:value} for value in values)
        for payload in invalid:
            with self.subTest(payload=payload):
                r = self.as_user(self.admin).patch('/api/panel/featured-policy/', payload, format='json')
                self.assertEqual(r.status_code, 400, r.data)
                self.assertEqual(PanelSettings.objects.get(pk=1).data, before)

    def test_policy_boundaries_allow_zero_base_and_validate_roles(self):
        self.change_policy(base_weekly_limit=0, duration_days=1)
        self.assertEqual(self.activate().status_code, 400)
        for user in (self.office,self.expert,self.owner,self.other):
            for method in ('get','patch'):
                with self.subTest(role=user.role,method=method):
                    self.as_user(user)
                    r = getattr(self.client,method)('/api/panel/featured-policy/', {'duration_days':5}, format='json')
                    self.assertEqual(r.status_code, 403)
        self.change_policy(base_weekly_limit=10000, duration_days=365)

    def test_quota_increase_and_decrease_do_not_remove_allocated_files(self):
        self.change_policy(base_weekly_limit=1)
        self.assertEqual(self.activate().status_code, 200)
        self.assertEqual(self.activate(self.rows[1]).status_code, 400)
        self.change_policy(base_weekly_limit=2)
        self.assertEqual(self.activate(self.rows[1]).status_code, 200)
        self.change_policy(base_weekly_limit=0)
        status = self.as_user(self.office).get(self.url()).data
        self.assertEqual((status['weekly_limit'],status['weekly_used'],status['weekly_remaining']), (0,2,0))
        self.assertTrue(status['featured'])
        self.assertEqual(self.featured_ids(), {self.rows[0].pk,self.rows[1].pk})

    def test_new_office_and_admin_durations_apply_without_rewriting_existing_expiry(self):
        self.activate()
        original = PropertyPromotion.objects.get()
        self.change_policy(duration_days=14)
        self.activate(self.rows[1])
        self.activate(self.rows[2], self.admin)
        for row in self.rows[1:3]:
            grant = PropertyPromotion.objects.get(property=row)
            self.assertEqual(grant.expires_at-grant.activated_at, timedelta(days=14))
        self.activate(active=False)
        status = self.as_user(self.office).get(self.url()).data
        self.assertEqual(status['reactivation_expires_at'], original.expires_at.isoformat())
        self.assertEqual(self.activate().status_code, 200)
        original.refresh_from_db()
        self.assertEqual(original.expires_at-original.activated_at, timedelta(days=7))

    def test_short_duration_expiry_in_same_week_does_not_offer_unusable_activation(self):
        saturday = datetime(2026,12,26,1,tzinfo=dt_timezone.utc)
        self.change_policy(duration_days=1)
        with patch('django.utils.timezone.now', return_value=saturday):
            self.activate()
        with patch('django.utils.timezone.now', return_value=saturday+timedelta(days=1)):
            status = self.as_user(self.office).get(self.url()).data
            self.assertTrue(status['weekly_file_expired'])
            self.assertFalse(status['can_activate'])
            self.assertFalse(status['featured'])
            self.assertIsNone(status['reactivation_expires_at'])
            self.assertEqual(self.activate().status_code, 400)
            self.assertEqual(self.activate(self.rows[1]).status_code, 200)

    def test_owner_confirms_duration_and_pending_payment_keeps_original_terms(self):
        self.configure()
        self.change_policy(duration_days=14)
        with patch('panel.promotion_api.provider_request', return_value={'result':100,'trackId':123456}) as provider:
            # An old client only confirmed seven days; never silently charge new terms.
            self.assertEqual(self.checkout().status_code, 400)
            self.assertEqual(self.checkout(expected_duration_days=7).status_code, 400)
            provider.assert_not_called()
            self.assertEqual(self.checkout(expected_duration_days=14).status_code, 200)
        payment = PropertyPromotionPayment.objects.get()
        self.assertEqual(payment.duration_days, 14)
        self.change_policy(duration_days=2, owner_price_toman=250000)
        status = self.as_user(self.owner).get(self.url(self.own)).data
        self.assertEqual(status['duration_days'], 14)
        self.assertEqual(status['owner_price_toman'], 125000)
        with patch('panel.promotion_api.provider_request') as provider:
            self.assertEqual(self.checkout(expected_duration_days=14).status_code, 200)
            provider.assert_not_called()
        with patch('panel.promotion_api.provider_request', return_value=self.receipt()):
            self.assertEqual(self.callback().status_code, 302)
        grant = PropertyPromotion.objects.get(payment=payment)
        self.assertEqual(grant.expires_at-grant.activated_at, timedelta(days=14))

    def test_custom_duration_cannot_revive_legacy_featured_flags(self):
        from django.db.migrations.recorder import MigrationRecorder
        from .property_promotions import LEDGER_MIGRATION
        MigrationRecorder.Migration.objects.update_or_create(app='panel',name=LEDGER_MIGRATION,
            defaults={'applied':timezone.now()-timedelta(days=8)})
        self.rows[0].featured = True
        self.rows[0].save()
        self.change_policy(duration_days=365)
        self.assertFalse(effective_featured(self.rows[0]))


    def test_office_and_plan_metadata_use_configured_base_and_duration(self):
        self.change_policy(base_weekly_limit=6, duration_days=12)
        response = self.as_user(self.office).get('/accounts/role-applications/')
        self.assertEqual(response.status_code, 200, response.data)
        sub = response.data['subscription']
        self.assertEqual((sub['promotion_limit'],sub['weekly_limit'],sub['promotion_duration_days']), (6,6,12))
        self.assertEqual(response.data['plans'][0]['promotions'], 6)
        subscription = OfficeSubscription.objects.get(office=self.office)
        subscription.tier='pro-plus'
        subscription.paid_until=timezone.now()+timedelta(days=30)
        subscription.save()
        response = self.as_user(self.office).get('/accounts/role-applications/')
        self.assertEqual(response.data['subscription']['promotion_limit'], 10)
        self.change_policy(base_weekly_limit=15)
        response = self.as_user(self.office).get('/accounts/role-applications/')
        self.assertEqual(response.data['subscription']['weekly_limit'], 15)

    def test_general_settings_save_cannot_reset_configured_policy(self):
        expected=self.change_policy(base_weekly_limit=8, duration_days=21, owner_price_toman=50000)
        response=self.as_user(self.admin).patch('/api/panel/settings/', {'general':{'panelName':'ملکینو'}}, format='json')
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(self.client.get('/api/panel/featured-policy/').data,expected)
