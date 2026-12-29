"""Exercise registration through cookie authentication and browser CSRF protection."""
from django.conf import settings
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.cookies import ACCESS_COOKIE
from accounts.models import User
from accounts.sessions import create_device_session
from .models import CRMContact, PropertyRecord


class PurchaseSaleRegistrationTests(TestCase):
    location = {'propertyType': 'آپارتمان', 'contractType': 'فروش',
                'province': 'قم', 'county': 'قم', 'city': 'قم',
                'district': [], 'neighborhood': [], 'description': 'ثبت آزمایشی خرید و فروش'}

    def setUp(self):
        cache.clear()
        self.agency = User.objects.create_user('09000009811', 'test-only-password', role='agency',
                                               first_name='املاکی', last_name='آزمایشی')
        self.customer = User.objects.create_user(
            '09000009812', 'test-only-password', first_name='کاربر', last_name='آزمایشی',
            email='registration@example.invalid', birth_date='1990-01-01', avatar='avatars/test.png',
            national_code='0013547968', national_code_verified=True,
            province='قم', city='قم', postal_code='1234567890', address='نشانی آزمایشی')
        self.assertFalse(self.customer.registration_required)

    def browser(self, user):
        client = APIClient(enforce_csrf_checks=True)
        refresh = RefreshToken.for_user(user)
        create_device_session(user, refresh)
        client.cookies[ACCESS_COOKIE] = str(refresh.access_token)
        csrf = client.get('/api/accounts/csrf/')
        self.assertEqual(csrf.status_code, 200)
        self.assertIn(settings.CSRF_COOKIE_NAME, client.cookies)
        return client, csrf.json()['csrfToken']

    def register(self, user, purchase):
        client, csrf = self.browser(user)
        applicant = self.customer
        data = {**self.location}
        if purchase:
            data.update(areaFrom='100', areaTo='200', totalPriceFrom='3000000000',
                        totalPriceTo='4000000000', customerName=applicant.full_name,
                        customerPhone=applicant.phone)
            if user == self.customer:
                data['publicationStatus'] = 'pending'
            path = '/api/panel/requests/'
        else:
            data.update(area='150', totalPrice='3500000000', address='نشانی ملک آزمایشی',
                        ownerName=applicant.full_name, ownerPhone=applicant.phone)
            if user == self.customer:
                data.update(requesterType='owner', publicationStatus='pending')
                path = '/api/panel/workflows/owner-submissions/'
            else:
                path = '/api/panel/files/'
        response = client.post(path, data, format='json', HTTP_ORIGIN='http://testserver',
                               HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(response.status_code, 201, response.data)
        row = PropertyRecord.objects.get(pk=response.data['data']['id'])
        self.assertEqual(row.kind, 'request' if purchase else 'file')
        self.assertEqual(row.created_by, user)
        self.assertEqual(row.data['contractType'], 'فروش')
        if user == self.agency:
            self.assertEqual(row.office, self.agency)
            contact = CRMContact.objects.get(workspace=self.agency, phone=applicant.phone)
            self.assertIn('buyer' if purchase else 'owner', contact.roles)
            self.assertTrue(contact.properties.filter(pk=row.pk).exists())
        else:
            self.assertEqual(row.publication_state, 'pending')
            self.assertTrue(row.data.get('selfServiceRequest' if purchase else 'ownerSubmission'))
        resource = 'requests' if purchase else 'files'
        detail = client.get(f'/api/panel/{resource}/{row.pk}/')
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertEqual(detail.data['data']['id'], row.pk)

    def test_agency_registers_purchase_for_buyer(self):
        self.register(self.agency, purchase=True)

    def test_agency_registers_sale_for_owner(self):
        self.register(self.agency, purchase=False)

    def test_customer_registers_own_purchase(self):
        self.register(self.customer, purchase=True)

    def test_customer_submits_own_sale(self):
        self.register(self.customer, purchase=False)
