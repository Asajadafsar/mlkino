from django.test import TestCase
from django.core.cache import cache
from rest_framework.test import APIClient
from accounts.models import User
from .models import AgencyExpertLink, CRMContact, EstateActivity, ExpertPermission, PropertyRecord


class ContactGroupTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.office = User.objects.create(phone='09000120001', role='agency')
        self.other = User.objects.create(phone='09000120002', role='agency')
        self.expert = User.objects.create(phone='09000120003', role='expert')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.client.force_authenticate(self.office)
        self.owner = self.contact('مالک', ['owner', 'landlord'], '09000120004')
        self.buyer = self.contact('خریدار', ['buyer'], '09000120005')
        self.tenant = self.contact('مستأجر', ['tenant'], '09000120006')
        self.url = '/panel/workflows/contacts/'

    def contact(self, name, roles, phone, **kwargs):
        return CRMContact.objects.create(workspace=kwargs.pop('workspace', self.office), name=name,
                                         phone=phone, roles=roles, **kwargs)

    def record(self, **kwargs):
        return PropertyRecord.objects.create(kind=kwargs.pop('kind', 'file'),
            created_by=kwargs.pop('created_by', self.office), office=kwargs.pop('office', self.office),
            data={'title': 'آپارتمان تست', 'contractType': 'فروش', 'city': 'قم'}, **kwargs)

    def contract(self, contact, record, status='نهایی', **kwargs):
        activity = EstateActivity.objects.create(kind='contracts', created_by=kwargs.pop('created_by', self.office),
            office=kwargs.pop('office', self.office), property=record,
            data={'status': status, 'contract_type': 'فروش'}, **kwargs)
        activity.parties.add(contact)
        return activity

    def get(self, path='', **params):
        return self.client.get(self.url + path, params)

    def test_group_union_deduplicates_mixed_roles_and_keeps_both_demand_roles(self):
        landlord = self.contact('موجر', ['landlord'], '09000120007')
        owners = self.get(group='owners').data['data']
        self.assertEqual({row['id'] for row in owners['results']}, {self.owner.pk, landlord.pk})
        self.assertEqual(owners['total_results'], 2)
        customers = self.get(group='customers').data['data']
        self.assertEqual({row['id'] for row in customers['results']}, {self.buyer.pk, self.tenant.pk})
        self.assertEqual(customers['group_counts'], {'owners': 2, 'customers': 2})

    def test_search_pagination_and_old_role_filter_are_preserved(self):
        page = self.get(group='customers', page_size=1).data['data']
        self.assertEqual(page['total_results'], 2)
        self.assertTrue(page['has_more'])
        self.assertEqual(len(page['results']), 1)
        found = self.get(group='customers', search='۰۹۰۰۰۱۲۰۰۰۶').data['data']
        self.assertEqual([row['id'] for row in found['results']], [self.tenant.pk])
        self.assertEqual(self.get(role='lessor').data['data']['results'][0]['id'], self.owner.pk)
        self.assertEqual(self.get(group='invalid').status_code, 400)
        self.assertEqual(self.get(page=0).status_code, 400)

    def test_contract_only_property_is_included_and_duplicate_links_are_collapsed(self):
        request = self.record(kind='request')
        purchased = self.record()
        self.buyer.properties.add(request, purchased)
        first = self.contract(self.buyer, purchased)
        cancelled = self.contract(self.buyer, purchased, 'لغو شده')
        rental = self.record()
        self.contract(self.buyer, rental, 'پیش‌نویس')
        result = self.get(f'{self.buyer.pk}/properties/').data['data']
        self.assertEqual(result['total_results'], 3)
        by_id = {item['property']['id']: item for item in result['results']}
        self.assertEqual({item['id'] for item in by_id[purchased.pk]['contracts']}, {first.pk, cancelled.pk})
        self.assertEqual({item['status'] for item in by_id[purchased.pk]['contracts']}, {'نهایی', 'لغو شده'})
        self.assertFalse(by_id[rental.pk]['direct'])
        self.assertEqual(by_id[rental.pk]['roles'], [])
        self.assertEqual(result['contact']['property_count'], 3)
        self.assertEqual(result['contact']['contract_count'], 3)

    def test_foreign_contacts_and_injected_foreign_property_links_are_not_exposed(self):
        foreign = self.contact('دفتر دیگر', ['buyer'], '09000120008', workspace=self.other)
        record = self.record(office=self.other, created_by=self.other)
        self.buyer.properties.add(record)
        self.contract(self.buyer, record, office=self.other, created_by=self.other)
        self.assertEqual(self.get(f'{foreign.pk}/properties/').status_code, 404)
        result = self.get(f'{self.buyer.pk}/properties/').data['data']
        self.assertEqual(result['total_results'], 0)
        self.assertEqual(result['contact']['activities'], [])
        self.assertNotIn(foreign.pk, [row['id'] for row in self.get().data['data']['results']])

    def test_expert_sees_contract_party_with_no_direct_property_assignment_to_contact(self):
        record = self.record(assigned_expert=self.expert)
        self.contract(self.buyer, record, assigned_expert=self.expert)
        self.client.force_authenticate(self.expert)
        result = self.get(group='customers').data['data']
        self.assertEqual([row['id'] for row in result['results']], [self.buyer.pk])
        self.assertEqual(self.get(f'{self.buyer.pk}/properties/').data['data']['total_results'], 1)

    def test_expert_permissions_and_scope_are_enforced(self):
        own = self.record(assigned_expert=self.expert)
        another = self.record()
        self.owner.properties.add(own, another)
        self.client.force_authenticate(self.expert)
        result = self.get(f'{self.owner.pk}/properties/').data['data']
        self.assertEqual([item['property']['id'] for item in result['results']], [own.pk])
        policy = ExpertPermission.objects.create(workspace=self.office, expert=self.expert,
            updated_by=self.office, permissions={'can_manage_contacts': True, 'can_manage_files': False})
        self.assertEqual(self.get(f'{self.owner.pk}/properties/').data['data']['total_results'], 0)
        policy.permissions['can_manage_contacts'] = False
        policy.save()
        self.assertEqual(self.get(f'{self.owner.pk}/properties/').status_code, 403)

    def test_related_properties_are_paginated_without_a_hundred_record_cutoff(self):
        rows = PropertyRecord.objects.bulk_create([PropertyRecord(kind='file', created_by=self.office,
            office=self.office, data={'title': str(i)}) for i in range(102)])
        self.owner.properties.add(*rows)
        result = self.get(f'{self.owner.pk}/properties/', page=2, page_size=100).data['data']
        self.assertEqual(result['total_results'], 102)
        self.assertEqual(len(result['results']), 2)
        self.assertEqual(result['contact']['file_count'], 102)

    def test_computed_relationships_cannot_be_overwritten_by_contact_metadata(self):
        self.owner.data = {'property_count': 99, 'property_records': [{'id': 123}], 'roles': ['buyer']}
        self.owner.save()
        row = self.get(f'{self.owner.pk}/').data['data']
        self.assertEqual(row['property_count'], 0)
        self.assertEqual(row['property_records'], [])
        self.assertEqual(row['roles'], ['owner', 'landlord'])

    def test_authentication_is_required(self):
        self.client.force_authenticate(None)
        self.assertIn(self.get(f'{self.owner.pk}/properties/').status_code, (401, 403))
