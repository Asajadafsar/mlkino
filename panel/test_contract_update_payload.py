from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from panel.models import AgencyExpertLink, CRMContact, EstateActivity, PropertyRecord


class ContractUpdatePayloadTests(TestCase):
    url = '/api/panel/contracts/'

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.office = User.objects.create_user('09000004301', role='agency')
        self.expert = User.objects.create_user('09000004302', role='expert')
        self.other = User.objects.create_user('09000004303', role='agency')
        AgencyExpertLink.objects.create(agency=self.office, expert=self.expert)
        self.contact = CRMContact.objects.create(workspace=self.office, expert=self.expert, name='طرف آزمایشی', phone='09000004304', roles=['owner'])
        self.second = CRMContact.objects.create(workspace=self.office, expert=self.expert, name='طرف دوم', phone='09000004305', roles=['buyer'])
        self.property = PropertyRecord.objects.create(kind='file', created_by=self.office, office=self.office,
                                                      assigned_expert=self.expert, data={'title': 'ملک آزمایشی'})
        self.client.force_authenticate(self.office)

    def create(self, **extra):
        response = self.client.post(self.url, {'file_name': 'قرارداد آزمایشی', 'status': 'پیش‌نویس',
                                              'description': 'توضیحات حفظ‌شده', **extra}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return response.data['data']

    def edit(self, row, payload):
        return self.client.patch(f"{self.url}{row['id']}/", payload, format='json')

    def test_full_get_payload_without_parties_can_be_archived_for_both_roles(self):
        for user in (self.office, self.expert):
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                row = self.create()
                dto = self.client.get(f"{self.url}{row['id']}/").data['data']
                self.assertEqual(dto['party_ids'], [])
                self.assertIsNone(dto['party_id'])
                response = self.edit(row, {**dto, 'status': 'بایگانی‌شده', 'contract_datetime': None})
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['data']['status'], 'بایگانی‌شده')
                self.assertEqual(response.data['data']['party_ids'], [])
                persisted = EstateActivity.objects.get(pk=row['id'])
                self.assertEqual(persisted.created_by, user)
                self.assertEqual(persisted.data['description'], 'توضیحات حفظ‌شده')
                self.assertNotIn('created_at', persisted.data)

    def test_explicit_empty_party_lists_clear_without_falling_back_to_a_single_id(self):
        for value in ([], None, ''):
            with self.subTest(value=value):
                row = self.create(party_id=self.contact.pk)
                response = self.edit(row, {'party_ids': value})
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['data']['party_ids'], [])

    def test_explicit_single_party_clear_and_replacement_override_legacy_json(self):
        for value, expected in ((None, []), ('', []), (self.second.pk, [self.second.pk])):
            with self.subTest(value=value):
                row = self.create(party_ids=[self.contact.pk])
                stored = EstateActivity.objects.get(pk=row['id'])
                stored.data.update(party_ids=[self.contact.pk], party_id=self.contact.pk)
                stored.save(update_fields=['data'])
                response = self.edit(row, {'party_id': value})
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['data']['party_ids'], expected)

    def test_status_only_patch_preserves_relations_despite_stale_legacy_json(self):
        row = self.create(property_id=self.property.pk, expert_id=self.expert.pk,
                          party_ids=[self.contact.pk, self.second.pk])
        stored = EstateActivity.objects.get(pk=row['id'])
        stored.data.update(party_ids=[], party_id=None, property_id=None, expert_id=None)
        stored.save(update_fields=['data'])
        response = self.edit(row, {'status': 'بایگانی‌شده'})
        self.assertEqual(response.status_code, 200, response.data)
        data = response.data['data']
        self.assertCountEqual(data['party_ids'], [self.contact.pk, self.second.pk])
        self.assertEqual(data['property_id'], self.property.pk)
        self.assertEqual(data['expert_id'], self.expert.pk)
        self.assertEqual(data['office_id'], self.office.pk)

    def test_optional_property_and_expert_can_be_cleared_explicitly(self):
        for value in (None, ''):
            with self.subTest(value=value):
                row = self.create(property_id=self.property.pk, expert_id=self.expert.pk, party_id=self.contact.pk)
                response = self.edit(row, {'property_id': value, 'expert_id': value, 'office_id': None})
                self.assertEqual(response.status_code, 200, response.data)
                data = response.data['data']
                self.assertIsNone(data['property_id'])
                self.assertIsNone(data['expert_id'])
                self.assertEqual(data['party_ids'], [self.contact.pk])
                self.assertEqual(data['office_id'], self.office.pk)

    def test_invalid_nonempty_identifiers_are_rejected_without_writing(self):
        row = self.create(party_id=self.contact.pk)
        for invalid in ('not-an-array', 12, [None], [0], [False], ['invalid']):
            with self.subTest(invalid=invalid):
                response = self.edit(row, {'party_ids': invalid, 'status': 'بایگانی‌شده'})
                self.assertEqual(response.status_code, 400, response.data)
                stored = EstateActivity.objects.get(pk=row['id'])
                self.assertEqual(stored.data['status'], 'پیش‌نویس')
                self.assertEqual(list(stored.parties.values_list('pk', flat=True)), [self.contact.pk])

    def test_invalid_optional_identifiers_are_not_treated_as_empty(self):
        row = self.create()
        for field in ('property_id', 'expert_id', 'office_id'):
            for value in (False, 0, 1.2, 'invalid'):
                with self.subTest(field=field, value=value):
                    response = self.edit(row, {field: value, 'status': 'بایگانی‌شده'})
                    self.assertEqual(response.status_code, 400, response.data)
                    stored = EstateActivity.objects.get(pk=row['id'])
                    self.assertEqual(stored.data['status'], 'پیش‌نویس')

    def test_shared_followup_edit_accepts_the_empty_relations_in_its_get_payload(self):
        created = self.client.post('/api/panel/follow-ups/', {'file_name': 'پیگیری آزمایشی'}, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        pk = created.data['data']['id']
        dto = self.client.get(f'/api/panel/follow-ups/{pk}/').data['data']
        response = self.client.patch(f'/api/panel/follow-ups/{pk}/', {**dto, 'status': 'انجام شده'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['data']['party_ids'], [])
        self.assertEqual(response.data['data']['status'], 'انجام شده')

    def test_foreign_relations_and_office_changes_still_fail_without_partial_writes(self):
        foreign = CRMContact.objects.create(workspace=self.other, name='طرف دفتر دیگر', phone='09000004306', roles=['buyer'])
        row = self.create(party_id=self.contact.pk)
        for extra in ({'party_ids': [foreign.pk]}, {'office_id': self.other.pk}):
            with self.subTest(extra=extra):
                response = self.edit(row, {'status': 'بایگانی‌شده', **extra})
                self.assertEqual(response.status_code, 403, response.data)
                stored = EstateActivity.objects.get(pk=row['id'])
                self.assertEqual(stored.data['status'], 'پیش‌نویس')
                self.assertEqual(stored.office_id, self.office.pk)
                self.assertEqual(list(stored.parties.values_list('pk', flat=True)), [self.contact.pk])
