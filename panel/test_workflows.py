from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch
from django.test import TestCase
from django.utils import timezone
from django.core.cache import cache
from django.core.management import call_command
from io import StringIO
from rest_framework.test import APIClient
from accounts.models import AgencyExpert, AgencyProfile, User,AccountNotification
from .models import (PropertyRecord,AgencyExpertLink,PropertyReferral,CRMContact,ExpertPermission,PropertyPin,VisitSlot,PropertyVisit,VisitAssignment,FinancialDocument,FinancialRateVersion,UserBusinessRole)
from .workflow_services import dispatch,respond,expire_due,expire_visit_due

class WorkflowTests(TestCase):
    def setUp(self):
        cache.clear();self.client=APIClient()
        self.admin=User.objects.create_superuser('09000001001','test-password')
        self.agency=User.objects.create_user('09000001002','test-password',role='agency',city='قم',province='قم')
        self.expert=User.objects.create_user('09000001003','test-password',role='expert',city='قم',province='قم')
        self.next=User.objects.create_user('09000001004','test-password',role='expert',city='تهران',province='تهران')
        self.owner=User.objects.create_user('09000001005','test-password',first_name='مالک',last_name='تست')
        self.buyer=User.objects.create_user('09000001006','test-password',first_name='خریدار',last_name='تستی')
        AgencyExpertLink.objects.create(agency=self.agency,expert=self.expert)
        self.row=PropertyRecord.objects.create(kind='file',created_by=self.owner,data={'ownerSubmission':True,'requesterType':'owner','propertyType':'آپارتمان','contractType':'فروش','province':'قم','county':'قم','city':'قم','title':'ملک آزمایشی','area':100,'totalPrice':100000,'ownerPhone':'09000001005','ownerName':'محرمانه','internalNote':'راز','address':'نشانی خصوصی','latitude':34.64,'longitude':50.87})
    def login(self,user):self.client.force_authenticate(user)
    def post(self,path,data,user=None):
        if user:self.login(user)
        return self.client.post('/panel/'+path,data,format='json')
    def test_publication_requires_real_permission_and_public_projection_hides_pii(self):
        r=self.client.get('/panel/public/catalog/');self.assertEqual(r.data['data']['total_results'],0)
        self.assertEqual(self.post(f'workflows/properties/{self.row.pk}/publish/',{'publish':True},self.buyer).status_code,403)
        self.assertEqual(self.post(f'workflows/properties/{self.row.pk}/publish/',{'publish':True},self.admin).status_code,403)
        self.row.assigned_expert=self.expert;self.row.office=self.agency;self.row.save()
        publish = f'workflows/properties/{self.row.pk}/publish/'
        self.assertEqual(self.post(publish, {'publish': True}, self.agency).status_code, 200)
        r=self.client.get(f'/panel/public/catalog/{self.row.pk}/');d=r.data['data'];self.assertEqual(r.status_code,200)
        for key in ('ownerPhone','ownerName','internalNote','address','requesterPhone'):self.assertNotIn(key,d)
        self.assertEqual(self.client.get('/panel/public/catalog/',{'areaFrom':'200','areaTo':'100'}).status_code,400)
        self.assertEqual(self.client.get('/panel/public/catalog/',{'bbox':'bad'}).status_code,400)
        self.assertEqual(self.client.get('/panel/public/catalog/',{'city':'تهران'}).data['data']['total_results'],0)
    def test_routing_geographic_accept_and_crm_are_idempotent(self):
        ref=dispatch(self.row.pk,self.owner);self.assertEqual(ref.expert_id,self.expert.pk)
        self.assertEqual(dispatch(self.row.pk).pk,ref.pk)
        self.row.data['workPhone'] = self.expert.phone
        self.row.save(update_fields=['data'])
        accepted=respond(ref.pk,self.expert,'accept',True);self.assertEqual(accepted.status,'accepted')
        respond(ref.pk,self.expert,'accept',True)
        self.row.refresh_from_db();self.assertEqual(self.row.office_id,self.agency.pk);self.assertEqual(self.row.publication_state,'published');self.assertEqual(CRMContact.objects.count(),1)
        self.assertEqual(self.post(f'workflows/assignments/{ref.pk}/respond/',{'decision':'reject'},self.buyer).status_code,404)
    def test_rejection_and_expiry_advance_once(self):
        AgencyExpertLink.objects.create(agency=self.agency, expert=self.next)
        ref=dispatch(self.row.pk);respond(ref.pk,self.expert,'reject');second=PropertyReferral.objects.get(property=self.row,status='pending');self.assertEqual(second.expert_id,self.next.pk)
        PropertyReferral.objects.filter(pk=second.pk).update(expires_at=timezone.now()-timedelta(seconds=1))
        self.assertEqual(expire_due(),1);self.assertEqual(expire_due(),0);self.assertEqual(PropertyReferral.objects.filter(property=self.row,status='market').count(),1)
    def test_market_can_claim_both_submission_kinds_without_exposing_applicant(self):
        market = User.objects.create_user('09000001300', role='agency', first_name='بازار')
        AgencyProfile.objects.create(manager=market, agency_name='بازار املاک ملکینو')
        settings = '/panel/workflows/settings/'
        self.login(self.admin)
        self.assertEqual(self.client.put(settings, {'mode':'market'}, format='json').status_code, 400)
        response = self.client.put(settings, {'mode':'market', 'market_office_id':market.pk, 'response_minutes':60}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

        for path, author, role, kind, immediately in (
            ('workflows/owner-submissions/', self.owner, 'landlord', 'file', False),
            ('requests/', self.buyer, 'tenant', 'request', True),
        ):
            with self.subTest(kind=kind):
                data = {'propertyType':'آپارتمان', 'contractType':'رهن و اجاره', 'province':'قم', 'county':'قم',
                        'city':'قم', 'area':100, 'mortgagePrice':1000, 'address':'آدرس خصوصی آزمایشی'}
                created = self.post(path, data, author)
                self.assertEqual(created.status_code, 201, created.data)
                pk = created.data['data']['id']
                referral = PropertyReferral.objects.get(property_id=pk)
                self.assertEqual(referral.status, 'market')
                self.assertIsNone(referral.expires_at)
                self.assertFalse(CRMContact.objects.filter(user=author).exists())
                self.assertEqual(self.client.get(f'/panel/public/catalog/{pk}/').status_code, 404)
                self.assertTrue(market.notifications.filter(link=f'/assignments?referral={referral.pk}').exists())

                respond_to = f'workflows/assignments/{referral.pk}/respond/'
                self.assertEqual(self.post(respond_to, {'decision':'accept'}, self.agency).status_code, 404)
                self.assertEqual(self.post(respond_to, {'decision':'accept'}, self.admin).status_code, 403)
                self.login(market)
                listing = self.client.get('/panel/workflows/assignments/', {'referral': referral.pk}).data['data']['results'][0]
                self.assertTrue(listing['can_accept'])
                self.assertFalse(listing['can_open_property'])
                self.assertNotContains(self.client.get('/panel/workflows/assignments/'), author.phone)
                self.assertEqual(self.client.get(f'/panel/{kind}s/{pk}/').status_code, 404)

                decision = self.post(respond_to, {'decision':'accept', 'publish':immediately})
                self.assertEqual(decision.status_code, 200, decision.data)
                self.assertEqual(decision.data['data']['status'], 'accepted')
                self.assertEqual(self.post(respond_to, {'decision':'accept', 'publish':immediately}).status_code, 200)
                row = PropertyRecord.objects.get(pk=pk)
                self.assertEqual(row.office, market)
                self.assertEqual(row.created_by, author)
                self.assertIsNone(row.assigned_expert)
                contact = CRMContact.objects.get(workspace=market, user=author)
                self.assertIn(role, contact.roles)
                self.assertEqual(list(contact.properties.all()), [row])
                if not immediately:
                    self.assertEqual(self.client.get(f'/panel/public/catalog/{pk}/').status_code, 404)
                    publication = self.post(f'workflows/properties/{pk}/publish/', {'publish':True})
                    self.assertEqual(publication.status_code, 200, publication.data)
                public = self.client.get(f'/panel/public/catalog/{pk}/').data['data']
                self.assertEqual(public['expert']['name'], 'بازار املاک ملکینو')
                self.assertNotIn('ownerPhone', public)
                self.assertNotIn('requesterPhone', public)
                self.login(author)
                own = self.client.get(f'/panel/{kind}s/{pk}/')
                self.assertEqual(own.status_code, 200)
                self.assertFalse(own.data['data']['can_edit'])
                self.assertEqual(self.client.patch(f'/panel/{kind}s/{pk}/', {'publicationStatus':'pending'}, format='json').status_code, 403)

    def test_self_service_file_tries_local_experts_then_reaches_market(self):
        market = User.objects.create_user('09000001301', role='agency', first_name='بازار ملکینو')
        outside = User.objects.create_user('09000001302', role='agency', province='تهران', city='تهران')
        AgencyExpertLink.objects.create(agency=outside, expert=self.next)
        AgencyProfile.objects.create(manager=self.agency, agency_name='دفتر قم', office_province='قم',
                                     office_city='قم', office_district='۳', office_neighborhood='شهرک امام حسن')
        self.login(self.admin)
        result = self.client.put('/panel/workflows/settings/', {'market_office_id': market.pk, 'response_minutes': 60}, format='json')
        self.assertEqual(result.status_code, 200, result.data)
        self.row.data.update(district='منطقه ۳', neighborhood='شهرک امام حسن')
        self.row.save(update_fields=['data'])
        offer = dispatch(self.row.pk)
        self.assertEqual(offer.expert, self.expert)
        self.assertAlmostEqual((offer.expires_at - offer.created_at).total_seconds(), 3600, delta=2)
        with patch('panel.workflow_services.timezone.now', return_value=offer.expires_at):
            self.assertEqual(expire_due(), 1)
            self.assertEqual(expire_due(), 0)
        self.assertEqual(list(self.row.referrals.order_by('attempt').values_list('status', flat=True)), ['expired', 'market'])
        self.assertFalse(self.row.referrals.filter(expert=self.next).exists())

    def test_owner_draft_does_not_dispatch_and_submit_does(self):
        data={'propertyType':'آپارتمان','contractType':'فروش','province':'قم','county':'قم','city':'قم','publicationStatus':'draft'}
        r=self.post('workflows/owner-submissions/',data,self.owner);self.assertEqual(r.status_code,201,r.data);pk=r.data['data']['id'];self.assertFalse(PropertyReferral.objects.filter(property_id=pk).exists())
        self.assertEqual(self.client.patch(f'/panel/files/{pk}/', {'publicationStatus': 'pending'}, format='json').status_code, 400)
        details = {key: self.row.data[key] for key in ('ownerName', 'ownerPhone', 'address', 'area', 'totalPrice')}
        r=self.client.patch(f'/panel/files/{pk}/',details | {'publicationStatus':'pending'},format='json');self.assertEqual(r.status_code,200,r.data);self.assertTrue(PropertyReferral.objects.filter(property_id=pk).exists())
    def test_favorites_persist_deduplicate_and_do_not_expose_drafts(self):
        self.row.publication_state='published';self.row.save()
        first=self.post('workflows/favorites/',{'property_id':self.row.pk},self.buyer);self.assertEqual(first.status_code,201)
        self.assertEqual(self.post('workflows/favorites/',{'property_id':self.row.pk}).status_code,200)
        self.assertEqual(self.client.get('/panel/workflows/favorites/').data['data']['total_results'],1)
        self.login(self.owner);self.assertEqual(self.client.get('/panel/workflows/favorites/').data['data']['total_results'],0)
        self.row.publication_state='draft';self.row.save();self.login(self.buyer);self.assertEqual(self.client.get('/panel/workflows/favorites/').data['data']['total_results'],0)
    def test_agency_permissions_are_server_enforced_and_version_expert_share(self):
        self.login(self.agency)
        permissions={'can_manage_files':False,'can_manage_requests':True,'can_manage_visits':True,'can_manage_contacts':True,'can_manage_followups':True,'can_manage_finance':False,'can_publish':False}
        response=self.client.patch(f'/panel/workflows/expert-permissions/{self.expert.pk}/',{'permissions':permissions,'expert_share_percent':'35'},format='json')
        self.assertEqual(response.status_code,200,response.data)
        self.login(self.expert)
        self.assertIn(self.client.post(f'/panel/workflows/properties/{self.row.pk}/pin/',{},format='json').status_code,(403,404))
        profile=self.client.get('/accounts/profile/').data['data']
        self.assertFalse(profile['permissions']['can_manage_files'])
        self.assertTrue(ExpertPermission.objects.filter(workspace=self.agency,expert=self.expert).exists())
        from .models import ExpertShareAgreement
        self.assertEqual(ExpertShareAgreement.objects.get(workspace=self.agency,expert=self.expert).share_percent,Decimal('35'))
    def test_contacts_are_created_from_properties_by_phone(self):
        self.login(self.expert)
        self.assertEqual(self.post('workflows/contacts/', {'name':'مالک','phone':self.owner.phone,'roles':['owner']}).status_code, 400)
        data = dict(self.row.data, ownerNationalCode='1000000001')
        first = self.post('files/', data)
        self.assertEqual(first.status_code, 201, first.data)
        second = self.post('files/', dict(data, ownerNationalCode='1234567891'))
        self.assertEqual(second.status_code, 201, second.data)
        contact = CRMContact.objects.get(workspace=self.agency, phone=self.owner.phone)
        self.assertEqual(contact.user_id, self.owner.pk)
        self.assertIsNone(contact.national_code)
        self.assertEqual(contact.properties.count(), 2)

    def test_multipart_images_and_private_documents_have_separate_visibility(self):
        import json
        from io import BytesIO
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from PIL import Image

        def photo():
            buffer = BytesIO()
            Image.new('RGB', (48, 48), 'blue').save(buffer, 'PNG')
            return SimpleUploadedFile('test.png', buffer.getvalue(), content_type='image/png')

        with TemporaryDirectory() as workspace, override_settings(MEDIA_ROOT=Path(workspace) / 'media'):
            self.login(self.expert)
            response = self.client.post('/panel/files/', {'payload': json.dumps(self.row.data), 'images': photo()}, format='multipart')
            self.assertEqual(response.status_code, 201, response.data)
            record = response.data['data']
            self.assertEqual(len(record['images']), 1)
            url = f"/panel/files/{record['id']}/"
            updated = self.client.patch(url, {'description': 'ویرایش بدون تغییر تصویر'}, format='json')
            self.assertEqual(updated.data['data']['images'], record['images'])
            documents = f"/panel/workflows/properties/{record['id']}/documents/"
            attached = self.client.post(documents, {'document': photo()}, format='multipart')
            self.assertEqual(attached.status_code, 201, attached.data)
            self.assertEqual(self.client.get(documents + '0/').status_code, 200)
            self.assertNotIn('privateDocuments', self.client.get(url).data['data'])
            self.assertTrue(any((Path(workspace) / 'media-private').rglob('*.webp')))
            self.assertFalse(any(path.name == 'property-documents' for path in (Path(workspace) / 'media').rglob('*')))
            for user in (self.buyer, self.next):
                self.login(user)
                self.assertIn(self.client.get(documents + '0/').status_code, (403, 404))
            self.login(self.expert)
            self.assertEqual(self.post(f"workflows/properties/{record['id']}/publish/", {'publish': True}).status_code, 200)
            self.login(None)
            self.assertNotIn('privateDocuments', self.client.get(f"/panel/public/catalog/{record['id']}/").data['data'])

    def test_pin_is_private_per_user(self):
        self.row.office=self.agency;self.row.assigned_expert=self.expert;self.row.save()
        self.login(self.expert);self.assertEqual(self.client.post(f'/panel/workflows/properties/{self.row.pk}/pin/',{},format='json').status_code,201)
        self.assertTrue(PropertyPin.objects.filter(user=self.expert,property=self.row).exists())
        self.login(self.agency);self.assertFalse(PropertyPin.objects.filter(user=self.agency,property=self.row).exists())
    def test_visit_slot_batch_is_atomic_and_visible_in_public_catalog(self):
        self.row.assigned_expert = self.expert
        self.row.office = self.agency
        self.row.publication_state = 'published'
        self.row.save()
        now = timezone.now()
        slots = [
            {'starts_at': (now + timedelta(days=day)).isoformat(),
             'ends_at': (now + timedelta(days=day, hours=1)).isoformat()}
            for day in (1, 2)
        ]
        body = {'property_id': self.row.pk, 'slots': slots}
        rejected = self.post('workflows/visit-slots/', {**body, 'slots': [slots[0], slots[0]]}, self.expert)
        self.assertEqual(rejected.status_code, 400, rejected.data)
        self.assertFalse(VisitSlot.objects.filter(property=self.row).exists())
        response = self.post('workflows/visit-slots/', body, self.expert)
        self.assertEqual(response.status_code, 201, response.data)
        self.client.force_authenticate(None)
        public = self.client.get(f'/api/panel/public/catalog/{self.row.pk}/visit-slots/')
        self.assertEqual(public.status_code, 200, public.data)
        self.assertEqual(len(public.data['data']['results']), 2)

    def test_visit_slot_edit_updates_public_times_and_preserves_pending_booking(self):
        self.row.assigned_expert = self.expert
        self.row.office = self.agency
        self.row.publication_state = 'published'
        self.row.save()
        start = timezone.now() + timedelta(days=2)
        slot = self.post('workflows/visit-slots/', {
            'property_id': self.row.pk,
            'starts_at': start.isoformat(),
            'ends_at': (start + timedelta(hours=1)).isoformat(),
        }, self.expert)
        slot_id = slot.data['data']['id']
        detail = f'/panel/workflows/visit-slots/{slot_id}/'
        public = f'/panel/public/catalog/{self.row.pk}/'
        new_start = start + timedelta(days=1)
        payload = {'starts_at': new_start.isoformat(), 'ends_at': (new_start + timedelta(hours=1)).isoformat()}
        self.login(self.buyer)
        self.assertEqual(self.client.patch(detail, payload, format='json').status_code, 403)
        self.login(self.expert)
        changed = self.client.patch(detail, payload, format='json')
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(self.client.get(public + 'visit-slots/').data['data']['results'][0]['starts_at'], new_start.isoformat())
        self.login(self.buyer)
        self.assertEqual(self.client.post(public + 'visits/', {'slot_id': slot_id}, format='json').status_code, 201)
        self.login(self.expert)
        update = {'starts_at': start.isoformat(), 'ends_at': (start + timedelta(hours=1)).isoformat()}
        self.assertEqual(self.client.patch(detail, update, format='json').status_code, 400)
        self.assertEqual(VisitSlot.objects.get(pk=slot_id).starts_at, new_start)

    def test_visit_capacity_conflict_permissions_cancel(self):
        self.row.assigned_expert=self.expert;self.row.office=self.agency;self.row.publication_state='published';self.row.save()
        start=timezone.now()+timedelta(days=1);payload={'property_id':self.row.pk,'starts_at':start.isoformat(),'ends_at':(start+timedelta(hours=1)).isoformat(),'capacity':1}
        slot=self.post('workflows/visit-slots/',payload,self.expert);self.assertEqual(slot.status_code,201,slot.data);sid=slot.data['data']['id']
        self.assertEqual(self.post('workflows/visit-slots/',payload).status_code,400)
        booking=self.post('workflows/visits/',{'slot_id':sid,'preferred_days':['روز دلخواه'],'preferred_time':'03:00'},self.buyer);self.assertEqual(booking.status_code,201);bid=booking.data['data']['id']
        booked=PropertyVisit.objects.get(pk=bid);self.assertEqual(booked.preferred_days,[timezone.localtime(start).date().isoformat()]);self.assertEqual(booked.preferred_time,f'{timezone.localtime(start):%H:%M}-{timezone.localtime(start+timedelta(hours=1)):%H:%M}')
        self.assertEqual(self.post('workflows/visits/',{'slot_id':sid},self.owner).status_code,400)
        self.login(self.buyer);self.assertEqual(self.client.patch(f'/panel/workflows/visits/{bid}/',{'status':'confirmed'},format='json').status_code,403)
        self.login(self.expert);self.assertEqual(self.client.patch(f'/panel/workflows/visits/{bid}/',{'status':'confirmed'},format='json').status_code,200)
        self.login(self.buyer);self.assertEqual(self.client.patch(f'/panel/workflows/visits/{bid}/',{'status':'cancelled'},format='json').status_code,200)
        self.assertEqual(self.post('workflows/visits/',{'slot_id':sid},self.owner).status_code,201)

    def test_landing_books_only_available_public_slots_for_the_selected_file(self):
        self.row.assigned_expert = self.expert
        self.row.office = self.agency
        self.row.publication_state = 'published'
        self.row.save()
        start = timezone.now() + timedelta(days=2)
        end = start + timedelta(hours=1)
        slot_data = {'property_id': self.row.pk, 'starts_at': start.isoformat(), 'ends_at': end.isoformat()}
        scheduled = self.post('workflows/visit-slots/', slot_data, self.expert)
        slot_id = scheduled.data['data']['id']
        other = PropertyRecord.objects.create(kind='file', created_by=self.agency, publication_state='published')
        different = VisitSlot.objects.create(property=other, expert=self.expert, starts_at=start, ends_at=end)
        private = VisitSlot.objects.create(property=self.row, expert=self.expert, starts_at=start, ends_at=end, is_public=False)
        prefix = f'/panel/public/catalog/{self.row.pk}/'
        self.client.force_authenticate(None)
        listed = self.client.get(prefix + 'visit-slots/')
        self.assertEqual(listed.data['data']['results'], [{'id': slot_id, 'starts_at': start.isoformat(), 'ends_at': end.isoformat()}])
        self.assertIn(self.client.post(prefix + 'visits/', {'slot_id': slot_id}, format='json').status_code, (401, 403))
        self.login(self.buyer)
        for invalid, status in [({'starts_at': start.isoformat()}, 400), ({'slot_id': private.pk}, 404), ({'slot_id': different.pk}, 404)]:
            self.assertEqual(self.client.post(prefix + 'visits/', invalid, format='json').status_code, status)
        booked = self.client.post(prefix + 'visits/', {'slot_id': slot_id, 'preferred_time': '03:00'}, format='json')
        self.assertEqual(booked.status_code, 201, booked.data)
        self.assertEqual(booked.data['data']['preferred_time'], f'{timezone.localtime(start):%H:%M}-{timezone.localtime(end):%H:%M}')
        self.assertEqual(self.client.get(prefix + 'visit-slots/').data['data']['results'], [])
        self.login(self.owner)
        self.assertEqual(self.client.post(prefix + 'visits/', {'slot_id': slot_id}, format='json').status_code, 400)
        self.row.publication_state = 'draft'
        self.row.save(update_fields=['publication_state'])
        self.assertEqual(self.client.get(prefix + 'visit-slots/').status_code, 404)

    def test_superadmin_views_other_workspaces_without_creating_or_editing_records(self):
        contact = CRMContact.objects.create(workspace=self.agency, name='مالک', phone='09121112233', roles=['owner'])
        request = PropertyRecord.objects.create(kind='request', created_by=self.buyer, data=self.row.data)
        self.login(self.admin)
        for resource, pk in [('files', self.row.pk), ('requests', request.pk), ('workflows/contacts', contact.pk)]:
            with self.subTest(resource=resource):
                self.assertEqual(self.client.get(f'/panel/{resource}/{pk}/').status_code, 200)
                self.assertEqual(self.client.post(f'/panel/{resource}/', {}, format='json').status_code, 403)
                self.assertEqual(self.client.patch(f'/panel/{resource}/{pk}/', {}, format='json').status_code, 403)
    def test_financial_balancing_posting_reversal_and_decimal_snapshot(self):
        import uuid
        data={'kind':'invoice','amount':'100.01','direction':'debit','entries':[{'account':'cash','debit':'100.01','credit':'0'},{'account':'income','credit':'100.01','debit':'0'}]}
        self.assertEqual(self.post('workflows/finance/',data,self.owner).status_code,403)
        bad={**data,'entries':[{'account':'cash','debit':'100','credit':'0'},{'account':'income','credit':'99','debit':'0'}]};self.assertEqual(self.post('workflows/finance/',bad,self.agency).status_code,400)
        r=self.post('workflows/finance/',{**data,'metadata':{'payment_date':None}});self.assertEqual(r.status_code,201,r.data);pk=r.data['data']['id']
        self.assertEqual(self.post(f'workflows/finance/{pk}/post/',{}).status_code,200);self.assertEqual(self.post(f'workflows/finance/{pk}/post/',{}).status_code,200)
        original=FinancialDocument.objects.get(pk=pk);self.assertEqual(original.amount,Decimal('100.01'))
        reverse=self.post('workflows/finance/',{'kind':'reversal','amount':'1','reverses_id':pk,'idempotency_key':str(uuid.uuid4())});self.assertEqual(reverse.status_code,201,reverse.data)
        self.assertEqual(self.post(f'workflows/finance/{reverse.data["data"]["id"]}/post/',{}).status_code,200)
        original.refresh_from_db();self.assertEqual(original.status,'reversed');ledger=self.client.get('/panel/workflows/ledger/').data['data']['results'];self.assertTrue(all(Decimal(r['balance'])==0 for r in ledger))
        self.login(self.owner);self.assertEqual(self.client.get(f'/panel/workflows/finance/{pk}/').status_code,404)
    def test_financial_rate_versions_and_idempotency(self):
        import uuid
        rate=self.post('workflows/financial-settings/',{'effective_from':str(timezone.localdate()),'mode':'agreed','commission_rate':'2.50','tax_rate':'10','expert_share_rate':'40','deductions':'0'},self.agency);self.assertEqual(rate.status_code,201,rate.data)
        calculation=self.post('workflows/commission/calculate/',{'rate_version_id':rate.data['data']['id'],'transaction_amount':'100000'});self.assertEqual(calculation.data['data']['expert_share'],'1000.00');self.assertEqual(calculation.data['data']['office_share'],'1500.00')
        key=str(uuid.uuid4());payload={'kind':'payment','amount':'100','idempotency_key':key}
        first=self.post('workflows/finance/',payload);again=self.post('workflows/finance/',payload);self.assertEqual(first.data['data']['id'],again.data['data']['id'])
        self.assertEqual(self.post('workflows/finance/',{'kind':'payment','amount':'100'}).status_code,400)
    def test_supplemental_finance_role_scoped_to_office(self):
        r=self.post('workflows/roles/',{'user_id':self.buyer.pk,'workspace_id':self.agency.pk,'roles':['finance']},self.admin);self.assertEqual(r.status_code,200)
        self.assertEqual(self.post('workflows/finance/',{'kind':'invoice','amount':'20'},self.buyer).status_code,201)
        self.assertEqual(self.post('workflows/finance/',{'kind':'invoice','amount':'20','workspace_id':self.next.pk}).status_code,403)
        UserBusinessRole.objects.filter(user=self.buyer).delete()
        self.assertEqual(self.client.get('/panel/workflows/finance/').data['data']['total_results'],0)
        self.assertEqual(self.post('workflows/finance/',{'kind':'invoice','amount':'20'}).status_code,403)
    def test_expert_share_versions_preserve_original_calculations(self):
        from accounts.models import ExpertProfile
        from .models import ExpertShareAgreement
        profile=ExpertProfile.objects.create(user=self.expert,commission_share_rate=Decimal('35.1234'))
        rate=self.post('workflows/financial-settings/',{'effective_from':str(timezone.localdate()),'commission_rate':'2','expert_share_rate':'10','mode':'agreed'},self.agency)
        payload={'rate_version_id':rate.data['data']['id'],'transaction_amount':'100000','expert_id':self.expert.pk}
        first=self.post('workflows/commission/calculate/',payload);self.assertEqual(first.status_code,200,first.data)
        self.assertEqual(first.data['data']['expert_share'],'702.47')
        first_version=first.data['data']['agreement_version']
        profile.commission_share_rate=Decimal('50');profile.save()
        second=self.post('workflows/commission/calculate/',payload)
        self.assertEqual(second.data['data']['expert_share'],'1000.00')
        self.assertNotEqual(first_version,second.data['data']['agreement_version'])
        self.assertEqual(ExpertShareAgreement.objects.get(pk=first_version).share_percent,Decimal('35.1234'))
        self.assertEqual(self.post('workflows/commission/calculate/',{**payload,'rate_version_id':'invalid'}).status_code,400)
    def test_contact_requires_login_and_public_catalog_never_exposes_work_phone(self):
        self.row.publication_state='published';self.row.assigned_expert=self.expert
        self.row.data['workPhone']=self.expert.phone;self.row.save()
        public = self.client.get(f'/panel/public/catalog/{self.row.pk}/').data['data']
        self.assertIsNone(public['workPhone'])
        self.assertIsNone(public['expert']['work_phone'])
        self.assertNotContains(self.client.get('/panel/public/catalog/'), self.expert.phone)
        self.assertNotIn('ownerPhone', public)
        self.assertIn(self.client.get(f'/panel/workflows/properties/{self.row.pk}/contact/').status_code,(401,403))
        self.login(self.buyer)
        response=self.client.get(f'/panel/workflows/properties/{self.row.pk}/contact/')
        self.assertEqual(response.status_code,200,response.data);self.assertEqual(response.data['data']['phone'],self.expert.phone)
        self.assertIn('no-store',response['Cache-Control'])

    def test_published_request_contact_requires_login_and_returns_responsible_expert(self):
        row = PropertyRecord.objects.create(kind='request', created_by=self.buyer,
            assigned_expert=self.expert, office=self.agency, publication_state='published',
            data={'propertyType':'آپارتمان','contractType':'فروش','customerPhone':self.buyer.phone})
        path = f'/panel/workflows/properties/{row.pk}/contact/'
        public = self.client.get(f'/panel/public/catalog/{row.pk}/')
        self.assertEqual(public.status_code, 200)
        self.assertIsNone(public.data['data']['expert']['work_phone'])
        self.assertNotContains(public, self.buyer.phone)
        self.assertNotContains(public, self.expert.phone)
        self.assertNotContains(self.client.get('/panel/public/catalog/', {'kind':'request'}), self.expert.phone)
        self.assertIn(self.client.get(path).status_code, (401, 403))
        self.login(self.owner)
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['phone'], self.expert.phone)
        self.assertIn('no-store', response['Cache-Control'])

    def test_request_contact_uses_office_and_never_falls_back_to_applicant(self):
        row = PropertyRecord.objects.create(kind='request', created_by=self.buyer,
            office=self.agency, publication_state='published', data={'selfServiceRequest':True})
        path = f'/panel/workflows/properties/{row.pk}/contact/'
        self.login(self.owner)
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['phone'], self.agency.phone)
        row.office = None
        row.save(update_fields=['office'])
        response = self.client.get(path)
        self.assertEqual(response.status_code, 400)
        self.assertNotContains(response, self.buyer.phone, status_code=400)

    def test_contact_does_not_expose_unpublished_record_to_other_users(self):
        self.row.assigned_expert = self.expert
        self.row.save(update_fields=['assigned_expert'])
        self.login(self.buyer)
        response = self.client.get(f'/panel/workflows/properties/{self.row.pk}/contact/')
        self.assertEqual(response.status_code, 403)
        self.assertNotContains(response, self.expert.phone, status_code=403)
    def test_workflow_pagination_search_role_and_favorite_ids(self):
        from .models import PropertyFavorite
        CRMContact.objects.bulk_create([CRMContact(workspace=self.agency,name=f'مخاطب {i}',phone=f'0900001{i:04}',roles=['owner' if i%2 else 'buyer']) for i in range(30)])
        self.login(self.agency)
        owners=self.client.get('/panel/workflows/contacts/',{'role':'owner'})
        self.assertEqual(owners.data['data']['total_results'],15)
        FinancialDocument.objects.bulk_create([FinancialDocument(workspace=self.agency,created_by=self.agency,kind='invoice',direction='debit',amount='100',status='posted',description=f'سند تست {i}') for i in range(30)])
        first=self.client.get('/panel/workflows/finance/',{'page':1,'page_size':10}).data['data']
        second=self.client.get('/panel/workflows/finance/',{'page':2,'page_size':10}).data['data']
        self.assertEqual(first['total_results'],30);self.assertEqual(len(second['results']),10)
        self.assertFalse({x['id'] for x in first['results']}&{x['id'] for x in second['results']})
        self.assertEqual(Decimal(first['summary']['debit']),Decimal('3000'))
        self.assertEqual(self.client.get('/panel/workflows/finance/',{'search':'تست 29'}).data['data']['total_results'],1)
        self.assertEqual(self.client.get('/panel/workflows/finance/',{'page_size':500}).status_code,400)
        rows=PropertyRecord.objects.bulk_create([PropertyRecord(kind='file',created_by=self.expert,publication_state='published',data={'city':'قم','propertyType':'آپارتمان'}) for _ in range(30)])
        PropertyFavorite.objects.bulk_create([PropertyFavorite(property=row,user=self.buyer) for row in rows]);self.login(self.buyer)
        self.assertEqual(len(self.client.get('/panel/workflows/favorites/').data['data']['results']),24)
        self.assertEqual(len(self.client.get('/panel/workflows/favorites/',{'ids':'true'}).data['data']['ids']),30)
    def test_commission_invoice_has_separate_tax_and_immutable_snapshot(self):
        rate=self.post('workflows/financial-settings/',{'effective_from':str(timezone.localdate()),'commission_rate':'2','tax_rate':'10','expert_share_rate':'40','mode':'agreed'},self.agency).data['data']['id']
        payload={'kind':'invoice','amount':'2200','rate_version_id':rate,'transaction_amount':'100000','description':'کمیسیون معامله'}
        response=self.post('workflows/finance/',payload);self.assertEqual(response.status_code,201,response.data)
        row=response.data['data'];self.assertEqual(row['calculation']['invoice_total'],'2200.00')
        self.assertEqual(next(e['credit'] for e in row['entries'] if e['account']=='tax_payable'),'200.00')
        self.assertEqual(self.post('workflows/finance/',{**payload,'amount':'2000'}).status_code,400)
        self.assertEqual(self.post('workflows/commission/calculate/',{'rate_version_id':rate,'transaction_amount':'100000','date':'2026-99-99'}).status_code,400)
    def test_role_downgrade_revokes_business_access_without_deleting_records(self):
        from accounts.models import ExpertProfile
        profile=ExpertProfile.objects.create(user=self.expert,job_details='اطلاعات حفظ‌شده')
        self.row.assigned_expert=self.expert;self.row.office=self.agency;self.row.publication_state='published';self.row.save()
        professional=PropertyRecord.objects.create(kind='file',created_by=self.expert,data={'requesterType':'owner'})
        CRMContact.objects.create(workspace=self.agency,expert=self.expert,name='مخاطب',phone=self.owner.phone,roles=['owner'])
        ref=PropertyReferral.objects.create(property=self.row,expert=self.expert,expires_at=timezone.now()+timedelta(minutes=20))
        slot=VisitSlot.objects.create(property=self.row,expert=self.expert,starts_at=timezone.now()+timedelta(days=1),ends_at=timezone.now()+timedelta(days=1,hours=1))
        visit=PropertyVisit.objects.create(slot=slot,visitor=self.buyer)
        self.expert.role='user';self.expert.save();self.login(self.expert)
        self.assertEqual(self.client.get(f'/panel/files/{self.row.pk}/').status_code,404)
        self.assertEqual(self.client.get(f'/panel/files/{professional.pk}/').status_code,404)
        self.assertEqual(self.client.get('/panel/workflows/contacts/').data['data']['total_results'],0)
        self.assertEqual(self.client.get('/panel/workflows/assignments/').data['data']['total_results'],0)
        self.assertEqual(self.client.get('/panel/workflows/visits/').data['data']['total_results'],0)
        self.assertEqual(self.post(f'workflows/properties/{self.row.pk}/publish/',{'publish':True}).status_code,403)
        self.assertIn(self.post(f'workflows/assignments/{ref.pk}/respond/',{'decision':'accept'}).status_code,(403,404))
        self.assertEqual(self.client.patch(f'/panel/workflows/visits/{visit.pk}/',{'status':'confirmed'},format='json').status_code,404)
        self.assertEqual(self.client.get(f'/panel/public/catalog/{self.row.pk}/').status_code,404)
        self.expert.role='expert';self.expert.save();self.login(self.expert)
        self.assertEqual(self.client.get(f'/panel/files/{self.row.pk}/').status_code,200)
        self.assertEqual(self.client.get('/panel/workflows/contacts/').data['data']['total_results'],1)
        self.assertEqual(ExpertProfile.objects.get(pk=profile.pk).job_details,'اطلاعات حفظ‌شده')
        self.assertEqual(self.client.get(f'/panel/public/catalog/{self.row.pk}/').status_code,200)
    def test_customer_request_rotates_by_geography_then_assigns_on_acceptance(self):
        from .settings_models import PanelSettings

        def office_expert(phone, expert_phone, province, city, district, neighborhood):
            office = User.objects.create_user(phone, role='agency')
            expert = User.objects.create_user(expert_phone, role='expert')
            AgencyProfile.objects.create(manager=office, agency_name=phone, office_province=province,
                                         office_city=city, office_district=district, office_neighborhood=neighborhood)
            AgencyExpert.objects.create(agency=office, expert=expert)
            AgencyExpertLink.objects.create(agency=office, expert=expert)
            return office, expert

        local, local_expert = office_expert('09000001201', '09000001211', 'قم', 'قم', '۳', 'شهرک امام حسن')
        nearby, nearby_expert = office_expert('09000001202', '09000001212', 'قم', 'قم', 'منطقه ۳', 'محله دیگر')
        internal, internal_expert = office_expert('09000001203', '09000001213', 'تهران', 'تهران', '۳', 'شهرک امام حسن')
        blocked, blocked_expert = office_expert('09000001204', '09000001214', 'قم', 'قم', '۳', 'شهرک امام حسن')
        ExpertPermission.objects.create(workspace=blocked, expert=blocked_expert, updated_by=blocked, permissions={'can_manage_requests': False})

        self.login(self.buyer)
        setting_url = '/panel/workflows/settings/'
        self.assertEqual(self.client.put(setting_url, {'request_preferred_office_id': internal.pk}, format='json').status_code, 403)
        self.login(self.admin)
        response = self.client.put(setting_url, {'request_preferred_office_id': internal.pk, 'response_minutes': 5, 'max_attempts': 1}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIn(internal.pk, [office['id'] for office in response.data['data']['office_options']])
        self.assertEqual(PanelSettings.objects.get().data['workflow']['routing']['request_preferred_office_id'], internal.pk)

        submitted = self.post('requests/', {'contractType': 'فروش', 'propertyType': 'آپارتمان', 'province': 'قم', 'county': 'قم',
                                                'city': 'قم', 'district': ['منطقه ۳'], 'neighborhood': ['شهرک امام حسن']}, self.buyer)
        self.assertEqual(submitted.status_code, 201, submitted.data)
        row = PropertyRecord.objects.get(pk=submitted.data['data']['id'])
        first = row.referrals.get(status='pending')
        self.assertEqual(first.expert_id, internal_expert.pk)
        self.assertAlmostEqual((first.expires_at - first.created_at).total_seconds(), 300, delta=2)
        with patch('panel.workflow_services.timezone.now', return_value=first.expires_at-timedelta(seconds=1)):
            call_command('process_referrals', stdout=StringIO())
        self.assertEqual(row.referrals.get(status='pending').pk, first.pk)
        with patch('panel.workflow_services.timezone.now', return_value=first.expires_at):
            call_command('process_referrals', stdout=StringIO())
        first.refresh_from_db()
        self.assertEqual(first.status, 'expired')
        second = row.referrals.get(status='pending')
        self.assertEqual(second.expert_id, local_expert.pk)

        self.login(local_expert)
        overview = self.client.get('/panel/workflows/assignments/', {'referral': second.pk}).data['data']['results']
        self.assertEqual(overview[0]['property_kind'], 'request')
        self.assertEqual(overview[0]['location']['neighborhood'], ['شهرک امام حسن'])
        self.assertNotIn('requesterPhone', overview[0])
        self.assertEqual(self.post(f'workflows/assignments/{second.pk}/respond/', {'decision': 'reject'}).status_code, 200)
        third = row.referrals.get(status='pending')
        self.assertEqual(third.expert_id, nearby_expert.pk)
        self.assertEqual(self.post(f'workflows/assignments/{third.pk}/respond/', {'decision': 'accept'}, self.admin).status_code, 403)
        self.assertEqual(self.post(f'workflows/assignments/{third.pk}/respond/', {'decision': 'accept'}, nearby_expert).status_code, 200)
        row.refresh_from_db()
        self.assertEqual((row.assigned_expert_id, row.office_id), (nearby_expert.pk, nearby.pk))
        self.assertEqual(self.client.get(f'/panel/requests/{row.pk}/').status_code, 200)
        self.assertFalse(row.referrals.filter(status='pending').exists())
        self.assertEqual(row.referrals.count(), 3)

        self.login(self.admin)
        self.assertEqual(self.client.put(setting_url, {'request_preferred_office_id': None}, format='json').status_code, 200)
        direct = PropertyRecord.objects.create(kind='request', created_by=self.buyer, data=row.data)
        self.assertEqual(dispatch(direct.pk).expert_id, local_expert.pk)

    def test_rental_acceptance_links_landlord_and_tenant_crm_roles(self):
        self.row.data['contractType']='رهن و اجاره';self.row.save()
        ref=dispatch(self.row.pk);respond(ref.pk,self.expert,'accept')
        self.assertEqual(set(CRMContact.objects.get(user=self.owner).roles),{'owner','landlord'})
        request=PropertyRecord.objects.create(kind='request',created_by=self.buyer,data={'contractType':'رهن و اجاره','province':'قم','county':'قم','city':'قم','requesterType':'customer'})
        ref=dispatch(request.pk);respond(ref.pk,self.expert,'accept')
        self.assertEqual(CRMContact.objects.get(user=self.buyer).roles,['tenant'])
    def test_new_agency_cannot_inherit_an_experts_previous_office_records(self):
        from .models import EstateActivity
        other=User.objects.create_user('09000001009','test-password',role='agency')
        AgencyExpertLink.objects.create(agency=other,expert=self.expert)
        self.row.office=self.agency;self.row.assigned_expert=self.expert;self.row.publication_state='published';self.row.save()
        contract=EstateActivity.objects.create(kind='contracts',created_by=self.expert,assigned_expert=self.expert,office=self.agency,data={'file_name':'قرارداد دفتر قبلی'})
        CRMContact.objects.create(workspace=self.agency,expert=self.expert,name='مخاطب دفتر قبلی',phone=self.owner.phone,roles=['owner'])
        self.login(other)
        self.assertEqual(self.client.get(f'/panel/files/{self.row.pk}/').status_code,404)
        self.assertEqual(self.client.get(f'/panel/contracts/{contract.pk}/').status_code,404)
        self.assertEqual(self.post(f'workflows/properties/{self.row.pk}/publish/',{'publish':True}).status_code,403)
        AgencyExpertLink.objects.filter(agency=self.agency,expert=self.expert).delete();self.login(self.expert)
        self.assertEqual(self.client.get(f'/panel/files/{self.row.pk}/').status_code,404)
        self.assertEqual(self.client.get('/panel/workflows/contacts/').data['data']['total_results'],0)
        self.assertEqual(self.client.get(f'/panel/public/catalog/{self.row.pk}/').status_code,404)
        AgencyExpertLink.objects.create(agency=self.agency,expert=self.expert)
        self.assertEqual(self.client.get(f'/panel/files/{self.row.pk}/').status_code,200)
    def test_expert_settlement_uses_real_scoped_payee_and_is_visible_only_to_recipient(self):
        import uuid
        self.login(self.agency)
        people=self.client.get('/panel/workflows/finance/',{'experts':'true'}).data['data']['results']
        self.assertEqual([p['id'] for p in people],[self.expert.pk])
        payload={'kind':'settlement','amount':'50','expert_id':self.expert.pk,'idempotency_key':str(uuid.uuid4()),'description':'تسویه سهم کارشناس'}
        result=self.post('workflows/finance/',payload);self.assertEqual(result.status_code,201,result.data)
        pk=result.data['data']['id'];self.assertEqual(result.data['data']['payee_expert_id'],self.expert.pk)
        self.assertEqual(CRMContact.objects.get(pk=result.data['data']['party_id']).user_id,self.expert.pk)
        self.assertEqual(self.post('workflows/finance/',payload).data['data']['id'],pk)
        self.assertEqual(self.post('workflows/finance/',{**payload,'expert_id':self.next.pk,'idempotency_key':str(uuid.uuid4())}).status_code,404)
        self.login(self.expert);self.assertEqual(self.client.get(f'/panel/workflows/finance/{pk}/').status_code,200)
        self.assertEqual(self.post(f'workflows/finance/{pk}/post/',{}).status_code,403)
        self.login(self.next);self.assertEqual(self.client.get(f'/panel/workflows/finance/{pk}/').status_code,404)
    def test_chat_context_and_archive_are_scoped(self):
        self.row.publication_state='published';self.row.assigned_expert=self.expert;self.row.save()
        first=self.post(f'workflows/properties/{self.row.pk}/chat/',{},self.buyer);self.assertEqual(first.status_code,200,first.data)
        again=self.post(f'workflows/properties/{self.row.pk}/chat/',{});self.assertEqual(first.data['data']['chat_id'],again.data['data']['chat_id'])
        self.assertEqual(self.post('workflows/archive/',{'entity_type':'property','id':self.row.pk,'archived':True},self.buyer).status_code,404)
        self.assertEqual(self.post('workflows/archive/',{'entity_type':'property','id':self.row.pk,'archived':True},self.owner).status_code,200)
        self.assertEqual(self.client.get(f'/panel/public/catalog/{self.row.pk}/').status_code,404)
    def test_expert_can_disable_file_chat_without_disabling_authenticated_contact(self):
        self.row.publication_state = 'published'
        self.row.assigned_expert = self.expert
        self.row.office = self.agency
        self.row.data['work_phone'] = self.next.phone
        self.row.save()
        self.login(self.expert)
        path = f'/panel/files/{self.row.pk}/'
        response = self.client.patch(path, {'allowOnlineChat': False}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        updated = self.client.patch(path, {'workPhone': self.next.phone}, format='json')
        self.assertEqual(updated.data['data']['workPhone'], self.expert.phone)
        self.login(self.buyer)
        public = self.client.get(f'/panel/public/catalog/{self.row.pk}/').data['data']
        self.assertIs(public['allowOnlineChat'], False)
        self.assertIsNone(public['expert']['work_phone'])
        contact = self.client.get(f'/panel/workflows/properties/{self.row.pk}/contact/')
        self.assertEqual(contact.status_code, 200, contact.data)
        self.assertEqual(contact.data['data']['phone'], self.expert.phone)
        self.assertEqual(self.post(f'workflows/properties/{self.row.pk}/chat/', {}).status_code, 403)
        self.login(self.expert)
        self.assertEqual(self.client.patch(path, {'allowOnlineChat': True}, format='json').status_code, 200)
        self.assertEqual(self.post(f'workflows/properties/{self.row.pk}/chat/', {}, self.buyer).status_code, 200)

    def test_file_specs_are_optional_and_owner_is_linked_by_normalized_phone(self):
        base = {key: self.row.data[key] for key in (
            'propertyType', 'contractType', 'province', 'county', 'city', 'ownerName', 'ownerPhone', 'address', 'area', 'totalPrice',
        )}
        for key in ('propertyType', 'area', 'totalPrice', 'ownerName', 'ownerPhone', 'address'):
            response = self.post('files/', {**base, key: ''}, self.expert)
            self.assertEqual(response.status_code, 400, (key, response.data))
        created = self.post('files/', base, self.expert)
        self.assertEqual(created.status_code, 201, created.data)
        record = PropertyRecord.objects.get(pk=created.data['data']['id'])
        self.assertEqual(record.crm_contacts.get().user_id, self.owner.pk)
        edited = self.client.patch(f'/panel/files/{record.pk}/', {
            'ownerPhone': '۰۹۰۰۹۰۰۹۰۰۹', 'ownerName': 'مالک جدید',
            'propertyType': 'باغ ویلا', 'technical': {'waterHours': '2', 'waterMinutes': '15', 'utilities': ['آب'], 'pool': False},
            'documentType': 'سایر', 'documentTypeOther': 'سند آزمایشی',
        }, format='json')
        self.assertEqual(edited.status_code, 200, edited.data)
        self.assertEqual(edited.data['data']['technical']['waterMinutes'], 15)
        contact = record.crm_contacts.get()
        self.assertEqual(contact.phone, '09009009009')
        self.assertIsNone(contact.user_id)
        self.assertIn('owner', contact.roles)
        malformed = self.client.patch(f'/panel/files/{record.pk}/', {
            'technical': {'waterMinutes': 60},
        }, format='json')
        self.assertEqual(malformed.status_code, 400, malformed.data)

    def test_whole_building_price_can_be_calculated_from_all_floor_prices(self):
        data = {key: self.row.data[key] for key in (
            'contractType', 'province', 'county', 'city', 'ownerName', 'ownerPhone', 'address', 'area',
        )}
        response = self.post('files/', data | {
            'propertyType': 'ساختمان یکجا', 'totalFloor': 2,
            'technical': {'floorPrices': [1200, 1700], 'unitCount': 3, 'unitAreas': [{'area': 110, 'count': 2}]},
        }, self.expert)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['data']['totalPrice'], 2900)
        self.assertEqual(response.data['data']['technical']['unitAreas'], [{'area': 110.0, 'count': 2}])
        pk = response.data['data']['id']
        update = self.client.patch(f'/panel/files/{pk}/', {
            'technical': {'priceMode': 'floor', 'floorPrices': [1800, 2200]},
        }, format='json')
        self.assertEqual(update.status_code, 200, update.data)
        self.assertEqual(update.data['data']['totalPrice'], 4000)


    def test_disabled_feature_blocks_backend_not_just_menu(self):
        from .settings_models import PanelSettings
        PanelSettings.objects.create(pk=1,data={'features':{'favorites':False}});cache.clear()
        self.assertEqual(self.post('workflows/favorites/',{'property_id':self.row.pk},self.buyer).status_code,403)

    def test_invoice_partial_payment_overpayment_and_immutable_receipt(self):
        import uuid
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from tempfile import TemporaryDirectory
        self.login(self.agency)
        invoice=self.post('workflows/finance/',{'kind':'invoice','amount':'1000'}).data['data']['id']
        self.post(f'workflows/finance/{invoice}/post/',{})
        payment=self.post('workflows/finance/',{'kind':'payment','amount':'400','invoice_id':invoice,'idempotency_key':str(uuid.uuid4())}).data['data']['id']
        self.post(f'workflows/finance/{payment}/post/',{})
        d=self.client.get(f'/panel/workflows/finance/{invoice}/').data['data'];self.assertEqual(d['payment_status'],'partial');self.assertEqual(Decimal(d['outstanding']),Decimal('600'))
        second=self.post('workflows/finance/',{'kind':'payment','amount':'700','invoice_id':invoice,'idempotency_key':str(uuid.uuid4())}).data['data']['id']
        self.assertEqual(self.post(f'workflows/finance/{second}/post/',{}).status_code,400)
        with TemporaryDirectory() as media,override_settings(MEDIA_ROOT=media):
            bad=SimpleUploadedFile('malware.html',b'<script>alert(1)</script>',content_type='text/html')
            self.assertEqual(self.client.post(f'/panel/workflows/finance/{second}/receipt/',{'receipt':bad},format='multipart').status_code,400)
            pdf=SimpleUploadedFile('receipt.pdf',b'%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF',content_type='application/pdf')
            r=self.client.post(f'/panel/workflows/finance/{second}/receipt/',{'receipt':pdf},format='multipart');self.assertEqual(r.status_code,200,r.data)
            self.login(self.owner);self.assertEqual(self.client.get(f'/panel/workflows/finance/{second}/receipt/').status_code,404)
            self.login(self.agency);r=self.client.get(f'/panel/workflows/finance/{second}/receipt/');self.assertEqual(r.status_code,200);self.assertIn('no-store',r['Cache-Control']);self.assertTrue(b''.join(r.streaming_content).startswith(b'%PDF'))
    def test_saved_filter_owner_scope_and_activity_links(self):
        payload={'name':'قم','report':'operations','filters':{'city':'قم'}}
        one=self.post('workflows/saved-filters/',payload,self.agency);self.assertEqual(one.status_code,201)
        self.assertEqual(self.post('workflows/saved-filters/',payload).data['data']['id'],one.data['data']['id'])
        self.login(self.owner);self.assertEqual(self.client.delete(f'/panel/workflows/saved-filters/{one.data["data"]["id"]}/').status_code,404)
        self.row.assigned_expert=self.expert;self.row.office=self.agency;self.row.save()
        contact=CRMContact.objects.create(workspace=self.agency,name='مالک',phone='09000001005',roles=['owner'])
        activity=self.post('contracts/',{'file_name':'قرارداد متصل','status':'نهایی','agreed_price':'123.45','property_id':self.row.pk,'party_id':contact.pk,'expert_id':self.expert.pk},self.agency)
        self.assertEqual(activity.status_code,201,activity.data);self.assertEqual(activity.data['data']['property_id'],self.row.pk);self.assertEqual(activity.data['data']['party_ids'],[contact.pk]);self.assertEqual(activity.data['data']['agreed_price'],'123.45')
    def test_owner_partial_draft_can_save_without_city(self):
        response=self.post('workflows/owner-submissions/',{'propertyType':'آپارتمان','contractType':'فروش','publicationStatus':'draft'},self.owner)
        self.assertEqual(response.status_code,201,response.data);pk=response.data['data']['id']
        self.assertFalse(PropertyReferral.objects.filter(property_id=pk).exists())
        self.assertEqual(self.client.patch(f'/panel/files/{pk}/',{'publicationStatus':'pending'},format='json').status_code,400)
