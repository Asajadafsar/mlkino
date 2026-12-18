"""Read-only contact projections, including properties linked through contracts."""
from collections import defaultdict
from django.db.models import Prefetch, prefetch_related_objects
from .property_api import scope
from .estate_activity_api import visible
from .workflow_services import expert_permissions

CONTACT_GROUPS = {'owners': {'owner', 'landlord', 'lessor'}, 'customers': {'buyer', 'tenant'}}


def visible_records(user):
    rows = scope(user).select_related('created_by', 'office', 'assigned_expert')
    if user.role == 'expert':
        permissions = expert_permissions(user)
        if not permissions.get('can_manage_files'):
            rows = rows.exclude(kind='file')
        if not permissions.get('can_manage_requests'):
            rows = rows.exclude(kind='request')
    return rows


def prepare_contacts(contacts, user):
    if not contacts:
        return
    rows = visible_records(user)
    activities = visible(user).filter(property_id__in=rows.values('pk')).select_related(
        'property__created_by', 'property__office', 'property__assigned_expert',
    )
    prefetch_related_objects(contacts,
        Prefetch('properties', queryset=rows, to_attr='visible_properties'),
        Prefetch('estate_activities', queryset=activities, to_attr='visible_activities'),
    )


def contact_records(contact):
    """Deduplicate by property ID; preserve each contract and its actual status."""
    records = {row.pk: row for row in contact.visible_properties}
    contracts = defaultdict(list)
    for activity in contact.visible_activities:
        if activity.kind != 'contracts':
            continue
        records[activity.property_id] = activity.property
        contracts[activity.property_id].append({
            'id': activity.pk, 'status': activity.data.get('status', ''),
            'contract_type': activity.data.get('contract_type', ''),
            'date': activity.data.get('contract_datetime') or activity.created_at.isoformat(),
        })
    direct_ids = {row.pk for row in contact.visible_properties}
    result = []
    for row in sorted(records.values(), key=lambda row: (row.created_at, row.pk), reverse=True):
        rental = row.data.get('contractType') == 'رهن و اجاره'
        role = ('landlord' if rental else 'owner') if row.kind == 'file' else ('tenant' if rental else 'buyer')
        # A person's global roles alone never establish that they bought/rented this file.
        declared_role = row.data.get('partyRole')
        if str(row.data.get('partyContactId')) == str(contact.pk) and declared_role in contact.roles:
            role = declared_role
        roles = [role] if row.pk in direct_ids and role in contact.roles else []
        result.append({'row': row, 'roles': roles, 'direct': row.pk in direct_ids,
                       'contracts': contracts[row.pk]})
    return result


def record_summary(item):
    row = item['row']
    return {'id': row.pk, 'kind': row.kind, 'title': row.data.get('title') or row.data.get('propertyType', 'ملک'),
            'contractType': row.data.get('contractType'), 'city': row.data.get('city'),
            'source': row.data.get('source', 'panel'), 'publication_state': row.publication_state,
            'updated_at': row.updated_at.isoformat(), 'roles': item['roles'], 'contracts': item['contracts']}
