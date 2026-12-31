"""Validated settings for new promotions; existing grants retain their terms."""
from .settings_models import PanelSettings

DEFAULT_DURATION_DAYS = 7
DEFAULT_BASE_WEEKLY_LIMIT = 3
MAX_DURATION_DAYS = 365
MAX_BASE_WEEKLY_LIMIT = 10000
MAX_OWNER_PRICE_TOMAN = 10**12


def featured_policy():
    data = PanelSettings.objects.filter(pk=1).values_list('data', flat=True).first() or {}
    stored = data.get('featured_policy', {})
    if not isinstance(stored, dict):
        stored = {}

    def integer(key, minimum, maximum, default):
        value = stored.get(key)
        return value if type(value) is int and minimum <= value <= maximum else default

    return {
        'owner_price_toman': integer('owner_price_toman', 1, MAX_OWNER_PRICE_TOMAN, None),
        'duration_days': integer('duration_days', 1, MAX_DURATION_DAYS, DEFAULT_DURATION_DAYS),
        'base_weekly_limit': integer('base_weekly_limit', 0, MAX_BASE_WEEKLY_LIMIT, DEFAULT_BASE_WEEKLY_LIMIT),
    }
