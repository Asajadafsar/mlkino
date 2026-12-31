"""A chosen publication state must control actual public visibility, not only JSON."""
import json
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, ExpertPermission, PropertyRecord, PropertyReferral, WorkflowEvent
from .settings_models import PanelSettings


class ProfessionalFilePublicationTests(TestCase):
    payload = {'propertyType':'آپارتمان', 'contractType':'فروش', 'province':'قم', 'county':'قم', 'city':'قم',
               'address':'نشانی خصوصی فایل تست', 'area':120, 'totalPrice':3500000000,
               'ownerName':'مالک تست', 'ownerPhone':'09120004999', 'internalNote':'یادداشت خصوصی', 'status':'فعال'}

    def setUp(self):
        cache.clear()
        self.client=APIClient()
        self.office=User.objects.create_user('09120004981',role='agency')
        self.expert=User.objects.create_user('09120004982',role='expert')
        self.owner=User.objects.create_user('09120004983')
        self.admin=User.objects.create_superuser('09120004984','test-only')
        self.other=User.objects.create_user('09120004985',role='agency')
        AgencyExpertLink.objects.create(agency=self.office,expert=self.expert)

    def create(self,user=None,**fields):
        self.client.force_authenticate(user or self.office)
        return self.client.post('/api/panel/files/',{**self.payload,**fields},format='json')

    def edit(self,row,user=None,**fields):
        self.client.force_authenticate(user or self.office)
        return self.client.patch(f'/api/panel/files/{row.pk}/',fields,format='json')

    def assert_public(self,row,visible):
        detail=self.client.get(f'/api/panel/public/catalog/{row.pk}/')
        self.assertEqual(detail.status_code,200 if visible else 404,detail.data)
        listing=self.client.get('/api/panel/public/catalog/',{'page_size':60}).data['data']['results']
        self.assertEqual(row.pk in {item['id'] for item in listing},visible)
        if visible:
            for key in ('ownerName','ownerPhone','address','internalNote'):
                self.assertNotIn(key,detail.data['data'])

    def test_create_published_file_for_each_professional_role_and_transaction(self):
        for user in (self.office,self.expert):
            for contract in ('فروش','رهن و اجاره'):
                with self.subTest(role=user.role,contract=contract):
                    response=self.create(user,publicationStatus='published',contractType=contract,mortgagePrice=100000000)
                    self.assertEqual(response.status_code,201,response.data)
                    row=PropertyRecord.objects.get(pk=response.data['data']['id'])
                    self.assertEqual(row.publication_state,'published')
                    self.assertEqual(row.data['publicationStatus'],'published')
                    self.assertEqual(response.data['data']['publicationStatus'],'published')
                    self.assert_public(row,True)
                    self.assertTrue(WorkflowEvent.objects.filter(property=row,event='property.publication').exists())

    def test_omitted_choice_and_explicit_drafts_are_not_silently_published(self):
        for fields in ({},{'publicationStatus':'draft'},{'publicationStatus':'pending'}):
            response=self.create(**fields)
            self.assertEqual(response.status_code,201,response.data)
            row=PropertyRecord.objects.get(pk=response.data['data']['id'])
            self.assertEqual(row.publication_state,fields.get('publicationStatus','draft'))
            self.assert_public(row,False)

    def test_edit_draft_to_published_and_published_back_to_draft(self):
        row=PropertyRecord.objects.create(kind='file',created_by=self.office,office=self.office,data=self.payload)
        for state,visible in (('published',True),('draft',False),('published',True)):
            response=self.edit(row,publicationStatus=state)
            self.assertEqual(response.status_code,200,response.data)
            row.refresh_from_db()
            self.assertEqual(row.publication_state,state)
            self.assertEqual(row.data['publicationStatus'],state)
            self.assert_public(row,visible)

    def test_unrelated_edit_preserves_real_visibility_and_repairs_stale_json(self):
        for actual,stale in (('draft','published'),('published','draft')):
            with self.subTest(actual=actual):
                row=PropertyRecord.objects.create(kind='file',created_by=self.office,office=self.office,
                     publication_state=actual,data={**self.payload,'publicationStatus':stale})
                self.client.force_authenticate(self.office)
                detail=self.client.get(f'/api/panel/files/{row.pk}/')
                self.assertEqual(detail.data['data']['publicationStatus'],actual)
                response=self.edit(row,description='ویرایش معمولی')
                self.assertEqual(response.status_code,200,response.data)
                row.refresh_from_db()
                self.assertEqual(row.publication_state,actual)
                self.assertEqual(row.data['publicationStatus'],actual)
                self.assert_public(row,actual=='published')

    def test_expert_without_publication_permission_can_save_but_cannot_publish_or_withdraw(self):
        ExpertPermission.objects.create(workspace=self.office,expert=self.expert,updated_by=self.office,
                                       permissions={'can_manage_files':True,'can_publish':False})
        self.assertEqual(self.create(self.expert,publicationStatus='published').status_code,403)
        self.assertFalse(PropertyRecord.objects.exists())
        response=self.create(self.expert,publicationStatus='draft')
        self.assertEqual(response.status_code,201,response.data)
        row=PropertyRecord.objects.get(pk=response.data['data']['id'])
        self.assertEqual(self.edit(row,self.expert,publicationStatus='published').status_code,403)
        row.publication_state='published';row.data['publicationStatus']='published';row.save()
        self.assertEqual(self.edit(row,self.expert,publicationStatus='draft').status_code,403)
        response=self.edit(row,self.expert,description='ویرایش توضیحات',publicationStatus='published')
        self.assertEqual(response.status_code,200,response.data)
        self.assert_public(row,True)

    def test_foreign_agency_owner_and_readonly_superadmin_cannot_publish_through_editor(self):
        response=self.create(publicationStatus='draft')
        row=PropertyRecord.objects.get(pk=response.data['data']['id'])
        for user in (self.other,self.owner,self.admin):
            with self.subTest(role=user.role):
                self.assertIn(self.edit(row,user,publicationStatus='published').status_code,(403,404))
        self.assert_public(row,False)

    def test_owner_submission_never_bypasses_approval_even_with_published_choice(self):
        self.client.force_authenticate(self.owner)
        response=self.client.post('/api/panel/workflows/owner-submissions/',
                                 {**self.payload,'publicationStatus':'published'},format='json')
        self.assertEqual(response.status_code,201,response.data)
        row=PropertyRecord.objects.get(pk=response.data['data']['id'])
        self.assertEqual(row.publication_state,'pending')
        self.assert_public(row,False)

    def test_publishing_requires_complete_file_before_any_change(self):
        row=PropertyRecord.objects.create(kind='file',created_by=self.office,office=self.office,
              data={'propertyType':'آپارتمان','contractType':'فروش','publicationStatus':'draft'})
        response=self.edit(row,publicationStatus='published')
        self.assertEqual(response.status_code,400,response.data)
        row.refresh_from_db()
        self.assertEqual(row.publication_state,'draft')
        self.assert_public(row,False)

    def test_pending_referral_cannot_bypass_acceptance_by_saving_publication_choice(self):
        row=PropertyRecord.objects.create(kind='file',created_by=self.expert,assigned_expert=self.expert,
                                         office=self.office,data={**self.payload,'publicationStatus':'pending'},publication_state='pending')
        PropertyReferral.objects.create(property=row,expert=self.expert,status='pending')
        self.assertEqual(self.edit(row,self.expert,publicationStatus='published').status_code,403)
        row.refresh_from_db();self.assertEqual(row.publication_state,'pending')
        self.assert_public(row,False)

    def test_cancelled_and_archived_files_do_not_become_public(self):
        response=self.create(publicationStatus='published',status='کنسل شد')
        self.assertEqual(response.status_code,201,response.data)
        cancelled=PropertyRecord.objects.get(pk=response.data['data']['id'])
        self.assert_public(cancelled,False)
        archived=PropertyRecord.objects.create(kind='file',created_by=self.office,office=self.office,
                    data=self.payload,archived_at=timezone.now())
        self.assertEqual(self.edit(archived,publicationStatus='published').status_code,400)
        self.assert_public(archived,False)

    def test_invalid_choice_is_rejected_without_creating_or_modifying_files(self):
        for value in ('public','',True,[],{}):
            with self.subTest(value=value):
                self.assertEqual(self.create(publicationStatus=value).status_code,400)
        self.assertFalse(PropertyRecord.objects.exists())

    def test_hidden_publication_control_cannot_be_overridden_by_payload(self):
        PanelSettings.objects.create(pk=1,data={'recordForms':{'config':{'file':{'*':{
            'builtins':{'publicationStatus':{'hidden':True}},'fields':[]}}}}})
        response=self.create(publicationStatus='published')
        self.assertEqual(response.status_code,201,response.data)
        row=PropertyRecord.objects.get(pk=response.data['data']['id'])
        self.assertEqual(row.publication_state,'draft')
        self.assert_public(row,False)

    def test_multipart_publication_is_honored_and_forbidden_uploads_leave_no_orphans(self):
        with TemporaryDirectory() as folder,override_settings(MEDIA_ROOT=folder):
            def photo():
                out=BytesIO();Image.new('RGB',(20,20),'blue').save(out,'JPEG')
                return SimpleUploadedFile('test.jpg',out.getvalue(),content_type='image/jpeg')
            self.client.force_authenticate(self.expert)
            response=self.client.post('/api/panel/files/',{'payload':json.dumps({**self.payload,'publicationStatus':'published'}),
                                                         'images':[photo()]},format='multipart')
            self.assertEqual(response.status_code,201,response.data)
            row=PropertyRecord.objects.get(pk=response.data['data']['id']);self.assert_public(row,True)
            before=set(Path(folder).rglob('*'))
            ExpertPermission.objects.create(workspace=self.office,expert=self.expert,updated_by=self.office,
                                           permissions={'can_manage_files':True,'can_publish':False})
            response=self.client.post('/api/panel/files/',{'payload':json.dumps({**self.payload,'publicationStatus':'published'}),
                                                         'images':[photo()]},format='multipart')
            self.assertEqual(response.status_code,403,response.data)
            self.assertEqual(set(Path(folder).rglob('*')),before)
