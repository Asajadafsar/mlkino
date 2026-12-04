from rest_framework.exceptions import ValidationError

from panel.settings_models import PanelSettings

DUPLICATE_CODE = 'این کد ملی قبلاً ثبت شده است.'


def check_national_code(user_id, national_code, *, lock=False):
    """Call the locked check inside the same transaction that writes the identity."""
    from .models import User

    rows = PanelSettings.objects
    if lock:
        policy, _ = rows.select_for_update().get_or_create(pk=1, defaults={'data': {}})
        data = policy.data
    else:
        data = rows.filter(pk=1).values_list('data', flat=True).first() or {}
    if national_code and not data.get('general', {}).get('allowSharedNationalCode', False):
        if User.objects.filter(national_code=national_code).exclude(pk=user_id).exists():
            raise ValidationError({'national_code': DUPLICATE_CODE})
