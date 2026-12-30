import json
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image
from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from accounts.models import User
from .models import AgencyExpertLink, ExpertPermission, PropertyRecord
from .technical_field_settings import PROPERTY_TYPES
from . import test_purchase_sale_registration as purchase_registration


class PropertyFileSubmissionTests(TestCase):
    browser = purchase_registration.PurchaseSaleRegistrationTests.browser
    base = {'propertyType': 'آپارتمان', 'contractType': 'فروش', 'province': 'قم', 'county': 'قم', 'city': 'قم',
            'address': 'نشانی ملک آزمایشی', 'area': 150, 'totalPrice': 3500000000, 'mortgagePrice': 100000000,
            'monthlyRent': 1000000, 'ownerName': 'مالک آزمایشی', 'ownerPhone': '09000009812',
            'latitude': 34.64, 'longitude': 50.87, 'landUse': 'مسکونی'}

    def setUp(self):
        purchase_registration.PurchaseSaleRegistrationTests.setUp(self)
        self.expert = User.objects.create_user('09000009813', role='expert')
        self.blocked = User.objects.create_user('09000009814', role='expert')
        self.admin = User.objects.create_superuser('09000009815', 'test-only-password')
        for expert in (self.expert, self.blocked):
            AgencyExpertLink.objects.create(agency=self.agency, expert=expert)
        ExpertPermission.objects.create(workspace=self.agency, expert=self.blocked, updated_by=self.agency,
                                       permissions={'can_manage_files': False})
        self.media = TemporaryDirectory(prefix='mlkino-property-files-')
        self.addCleanup(self.media.cleanup)
        self.settings_override = override_settings(MEDIA_ROOT=self.media.name)
        self.settings_override.enable()
        self.addCleanup(self.settings_override.disable)

    def image(self, name='photo.jpg', size=0):
        out = BytesIO()
        Image.new('RGB', (120, 80), 'blue').save(out, 'JPEG')
        raw = out.getvalue()
        return SimpleUploadedFile(name, raw + b'\0' * max(0, size - len(raw)), content_type='image/jpeg')

    def send(self, user, path, payload, images=(), method='post'):
        client, csrf = self.browser(user)
        data = {'payload': json.dumps(payload, ensure_ascii=False), 'images': list(images)} if images else payload
        return getattr(client, method)(path, data, format='multipart' if images else 'json',
                                       HTTP_ORIGIN='http://testserver', HTTP_X_CSRFTOKEN=csrf)

    def test_create_and_edit_with_no_one_twelve_and_fifteen_images_for_all_writing_roles(self):
        for user in (self.agency, self.expert, self.customer):
            for contract in ('فروش', 'رهن و اجاره'):
                for count in (0, 1, 12, 15):
                    with self.subTest(role=user.role, contract=contract, images=count):
                        url = '/api/panel/workflows/owner-submissions/' if user == self.customer else '/api/panel/files/'
                        response = self.send(user, url, {**self.base, 'contractType': contract},
                                             [self.image(f'photo-{i}.jpg') for i in range(count)])
                        self.assertEqual(response.status_code, 201, response.data)
                        saved = response.data['data']
                        self.assertEqual(len(saved.get('images', [])), count)
                        edited = self.send(user, f"/api/panel/files/{saved['id']}/", {'description': 'ویرایش آزمایشی'}, method='patch')
                        self.assertEqual(edited.status_code, 200, edited.data)
                        self.assertEqual(edited.data['data'].get('images', []), saved.get('images', []))

    def test_all_ten_property_types_in_both_contracts(self):
        for kind in sorted(PROPERTY_TYPES):
            for contract in ('فروش', 'رهن و اجاره'):
                with self.subTest(property_type=kind, contract=contract):
                    result = self.send(self.agency, '/api/panel/files/', {**self.base, 'propertyType': kind, 'contractType': contract})
                    self.assertEqual(result.status_code, 201, result.data)

    def test_readonly_and_restricted_roles_cannot_create_or_edit(self):
        created = self.send(self.expert, '/api/panel/files/', self.base).data['data']
        for user in (self.admin, self.blocked):
            for contract in ('فروش', 'رهن و اجاره'):
                with self.subTest(role=user.role, contract=contract):
                    result = self.send(user, '/api/panel/files/', {**self.base, 'contractType': contract}, [self.image()])
                    self.assertEqual(result.status_code, 403, result.data)
                    result = self.send(user, f"/api/panel/files/{created['id']}/", {'description': 'غیرمجاز'}, method='patch')
                    self.assertIn(result.status_code, (403, 404))
        self.assertEqual(APIClient().post('/api/panel/files/', self.base, format='json').status_code, 401)
        self.assertEqual(PropertyRecord.objects.count(), 1)

    def test_owner_cannot_use_professional_create_or_edit_another_owners_file(self):
        self.assertEqual(self.send(self.customer, '/api/panel/files/', self.base).status_code, 403)
        created = self.send(self.agency, '/api/panel/files/', self.base).data['data']
        result = self.send(self.customer, f"/api/panel/files/{created['id']}/", {'description': 'غیرمجاز'}, method='patch')
        self.assertEqual(result.status_code, 404)

    def test_rejects_twelve_large_images_before_creating_files(self):
        images = [self.image(f'large-{i}.jpg', 4500000) for i in range(12)]
        response = self.send(self.agency, '/api/panel/files/', self.base, images)
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('images', response.data)
        self.assertFalse(PropertyRecord.objects.exists())
        self.assertFalse(list(Path(self.media.name).rglob('*.webp')))

    def test_invalid_coordinates_do_not_leave_uploaded_images_on_disk(self):
        response = self.send(self.agency, '/api/panel/files/', {**self.base, 'latitude': 0}, [self.image()])
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(list(Path(self.media.name).rglob('*.webp')))

    def test_later_invalid_image_does_not_leave_earlier_derivatives(self):
        out = BytesIO()
        Image.new('RGB', (20, 20), 'red').save(out, 'GIF', save_all=True, append_images=[Image.new('RGB', (20, 20), 'blue')])
        animated = SimpleUploadedFile('animated.gif', out.getvalue(), content_type='image/gif')
        response = self.send(self.agency, '/api/panel/files/', self.base, [self.image(), animated])
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(PropertyRecord.objects.exists())
        self.assertFalse(list(Path(self.media.name).rglob('*.webp')))

    def test_failed_edit_preserves_saved_images_and_removes_only_new_derivatives(self):
        created = self.send(self.agency, '/api/panel/files/', self.base, [self.image()]).data['data']
        original_files = set(Path(self.media.name).rglob('*.webp'))
        out = BytesIO()
        Image.new('RGB', (20, 20), 'red').save(out, 'GIF', save_all=True, append_images=[Image.new('RGB', (20, 20), 'blue')])
        animated = SimpleUploadedFile('animated.gif', out.getvalue(), content_type='image/gif')
        result = self.send(self.agency, f"/api/panel/files/{created['id']}/", {'images': created['images']}, [self.image(), animated], method='patch')
        self.assertEqual(result.status_code, 400, result.data)
        self.assertIn('images', result.data)
        self.assertEqual(PropertyRecord.objects.get(pk=created['id']).data['images'], created['images'])
        self.assertEqual(set(Path(self.media.name).rglob('*.webp')), original_files)
