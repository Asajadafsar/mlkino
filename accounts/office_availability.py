from django.db.models import OuterRef, Q, Subquery

from .models import OfficeSubscription, User


def paused_offices():
    return OfficeSubscription.objects.filter(office__role=User.Role.AGENCY, paused_at__isnull=False)


def paused_experts():
    from panel.models import AgencyExpertLink

    closed_office_ids = User.objects.filter(role=User.Role.AGENCY).filter(
        Q(office_subscription__paused_at__isnull=False) | Q(is_active=False) | ~Q(account_status=User.AccountStatus.ACTIVE),
    ).values('pk')
    legacy_primary = AgencyExpertLink.objects.filter(expert_id=OuterRef("pk")).order_by("pk")
    return User.objects.filter(role=User.Role.EXPERT).alias(
        legacy_agency_id=Subquery(legacy_primary.values("agency_id")[:1]),
    ).filter(
        Q(agency_membership__is_active=True, agency_membership__agency_id__in=closed_office_ids)
        | Q(agency_membership__isnull=True, legacy_agency_id__in=closed_office_ids),
    )


def office_operations_paused(user):
    if user.role == User.Role.AGENCY:
        return paused_offices().filter(office_id=user.pk).exists()
    if user.role == User.Role.EXPERT:
        return paused_experts().filter(pk=user.pk).exists()
    return False
