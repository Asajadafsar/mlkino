"""Read archive attribution from scoped records and their existing audit trail."""
from django.db.models import Q
from .models import WorkflowEvent


def property_archive_metadata(rows):
    records = {str(row.pk): row for row in rows}
    result = {row.pk: {'archived_at': row.archived_at.isoformat() if row.archived_at else None,
                       'archived_by': None, 'archived_by_id': None} for row in records.values()}
    if not records:
        return result
    ids = [row.pk for row in records.values()]
    # Older archive events have no property FK; their typed target is in metadata.
    events = WorkflowEvent.objects.filter(event='archive.changed', metadata__entity_type='property').filter(
        Q(property_id__in=ids) | Q(property_id__isnull=True, metadata__entity_id__in=[*ids, *records]))
    events = events.select_related('actor').order_by('-created_at', '-pk')
    seen = set()
    for event in events:
        key = str(event.property_id if event.property_id is not None else event.metadata.get('entity_id'))
        if key not in records or key in seen:
            continue
        seen.add(key)
        row = records[key]
        # Never assign an earlier cycle's actor or the person who restored it.
        if (row.archived_at is None or event.created_at < row.archived_at
                or event.metadata.get('status') != 'archived' or event.actor_id is None):
            continue
        result[row.pk].update(archived_by=event.actor.full_name or f'کاربر شماره {event.actor_id}',
                              archived_by_id=event.actor_id)
    return result
