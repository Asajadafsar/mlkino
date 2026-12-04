"""Form configuration for the file and request editors."""
from .technical_field_settings import BUILTINS, PROPERTY_TYPES, configuration_error

SECTIONS = {
    'file': {'base', 'financial', 'technical', 'description'},
    'request': {'base', 'financial', 'technical', 'applicant', 'description'},
}
PROTECTED = {
    'file': {'contractType', 'propertyType', 'province', 'county', 'city', 'address',
             'area', 'ownerName', 'ownerPhone', 'totalPrice', 'mortgagePrice', 'monthlyRent'},
    'request': {'contractType', 'propertyType', 'province', 'county', 'city'},
}
EDITABLE = BUILTINS | {
    'contractType', 'propertyType', 'status', 'priority', 'landUse', 'province', 'county',
    'city', 'district', 'neighborhood', 'address', 'propertyMap', 'occupancyDate', 'vacateDate',
    'monthlyCharge', 'mortgageTerms', 'allowOnlineChat', 'virtualTourUrl', 'otherLink',
    'eitaa', 'telegram', 'instagram', 'publicationStatus', 'area', 'totalPrice', 'pricePerMeter',
    'budgetType', 'mortgagePrice', 'monthlyRent', 'ownerName', 'ownerPhone', 'ownerPhone2',
    'ownerJob', 'customerName', 'customerPhone', 'customerPhone2', 'customerJob', 'images',
    'description', 'internalNote', 'floorPreferences', 'priceMode', 'floorPrices', 'documentTypeOther',
}
TEXT_INPUTS = {'address', 'bathroom', 'documentTypeOther', 'description', 'internalNote',
               'ownerName', 'customerName', 'ownerJob', 'customerJob'}
NUMBER_INPUTS = {'area', 'pricePerMeter', 'totalPrice', 'mortgagePrice', 'monthlyRent',
                 'monthlyCharge', 'roomCount', 'totalFloor', 'floor'}


def record_configuration_error(config):
    if not isinstance(config, dict) or set(config) - SECTIONS.keys():
        return 'فرم فایل یا درخواست را انتخاب کنید.'
    all_ids = set()
    for kind, by_type in config.items():
        if not isinstance(by_type, dict) or set(by_type) - (PROPERTY_TYPES | {'*'}):
            return 'نوع ملک در تنظیمات فرم معتبر نیست.'
        for property_type, rules in by_type.items():
            if not isinstance(rules, dict) or set(rules) - {'builtins', 'fields'}:
                return 'ساختار تنظیمات فرم معتبر نیست.'
            builtins = rules.get('builtins', {})
            if not isinstance(builtins, dict) or set(builtins) - EDITABLE:
                return 'یکی از فیلدهای پیش‌فرض معتبر نیست.'
            for key, change in builtins.items():
                if not isinstance(change, dict) or set(change) - {'label', 'hint', 'unit', 'hidden', 'input'}:
                    return 'تغییر یکی از فیلدهای پیش‌فرض معتبر نیست.'
                for attribute, length in (('label', 80), ('hint', 200), ('unit', 24)):
                    if attribute in change and (not isinstance(change[attribute], str) or len(change[attribute]) > length):
                        return 'عنوان، راهنما یا واحد یکی از فیلدها معتبر نیست.'
                hidden = change.get('hidden', False)
                if type(hidden) is not bool or hidden and key in PROTECTED[kind]:
                    return 'فیلدهای ضروری فرم را نمی‌توان پنهان کرد.'
                allowed = {'default'}
                if key in TEXT_INPUTS:
                    allowed.update(('text', 'textarea'))
                if key in NUMBER_INPUTS:
                    allowed.update(('number', 'currency'))
                if not isinstance(change.get('input', 'default'), str) or change.get('input', 'default') not in allowed:
                    return 'نوع ورودی با فیلد پیش‌فرض سازگار نیست.'
            fields = rules.get('fields', [])
            core = []
            if not isinstance(fields, list) or len(fields) > 30:
                return 'برای هر نوع ملک حداکثر ۳۰ فیلد سفارشی تعریف کنید.'
            for field in fields:
                if not isinstance(field, dict) or set(field) != {'id', 'label', 'type', 'options', 'section', 'hint', 'unit'}:
                    return 'تعریف یکی از فیلدهای سفارشی معتبر نیست.'
                if not isinstance(field['section'], str) or field['section'] not in SECTIONS[kind]:
                    return 'مرحلهٔ یکی از فیلدهای سفارشی معتبر نیست.'
                if any(not isinstance(field[key], str) or len(field[key]) > limit
                       for key, limit in (('hint', 200), ('unit', 24))):
                    return 'راهنما یا واحد یکی از فیلدهای سفارشی معتبر نیست.'
                core.append({key: field[key] for key in ('id', 'label', 'type', 'options')})
            error = configuration_error({'آپارتمان': {'hiddenBuiltins': [], 'fields': core}})
            if error:
                return error
            ids = {field['id'] for field in core}
            if all_ids & ids:
                return 'شناسهٔ یکی از فیلدهای سفارشی تکراری است.'
            all_ids.update(ids)
    return None


def record_rules(kind, property_type):
    from .settings_models import PanelSettings

    settings = PanelSettings.objects.filter(pk=1).values_list('data', flat=True).first() or {}
    by_type = settings.get('recordForms', {}).get('config', {}).get(kind, {})
    common = by_type.get('*', {})
    specific = by_type.get(property_type, {})
    legacy = settings.get('technicalFields', {}).get('config', {}).get(property_type, {}) if kind == 'file' else {}
    hidden = set(legacy.get('hiddenBuiltins', []))
    keys = common.get('builtins', {}).keys() | specific.get('builtins', {}).keys()
    for key in keys:
        global_change = common.get('builtins', {}).get(key, {})
        local_change = specific.get('builtins', {}).get(key, {})
        if local_change.get('hidden', global_change.get('hidden', key in hidden)):
            hidden.add(key)
        else:
            hidden.discard(key)
    return {
        'hiddenBuiltins': hidden,
        'fields': [{**field, 'shared': True} for field in common.get('fields', [])]
        + specific.get('fields', legacy.get('fields', [])),
    }
