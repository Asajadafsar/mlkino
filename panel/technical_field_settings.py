import re
from math import isfinite

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from accounts.validators import validate_iranian_national_code

from .property_technical import TYPE_FIELDS

PROPERTY_TYPES = {
    'آپارتمان', 'باغ ویلا', 'ساختمان کلنگی', 'ساختمان ویلایی', 'تجاری',
    'اداری', 'ساختمان یکجا', 'زمین', 'صنعتی', 'پیش فروش',
}
KINDS = {'text', 'textarea', 'integer', 'decimal', 'range', 'boolean', 'select', 'multiselect', 'date', 'currency', 'nationalCode'}
CHOICE_KINDS = {'select', 'multiselect'}
BUILTINS = (set().union(*TYPE_FIELDS.values()) - {'floorPrices', 'priceMode'}) | {
    'documentType', 'roomCount', 'occupancyStatus', 'bathroom', 'buildYear', 'heating',
    'cooling', 'flooring', 'facade', 'direction', 'totalFloor', 'floor', 'amenities',
}
FIELD_ID = re.compile(r'field_[0-9a-f]{16}\Z')
DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٫−', '01234567890123456789.-')


def configuration_error(config):
    if not isinstance(config, dict) or set(config) - PROPERTY_TYPES:
        return 'نوع ملک در تنظیمات فنی معتبر نیست.'
    seen_ids = set()
    for property_type, rules in config.items():
        if not isinstance(rules, dict) or set(rules) != {'hiddenBuiltins', 'fields'}:
            return f'ساختار فیلدهای {property_type} معتبر نیست.'
        hidden = rules['hiddenBuiltins']
        fields = rules['fields']
        if not isinstance(hidden, list) or len(hidden) > len(BUILTINS) or any(
            not isinstance(key, str) or key not in BUILTINS for key in hidden
        ):
            return f'انتخاب فیلدهای پیش‌فرض {property_type} معتبر نیست.'
        if not isinstance(fields, list) or len(fields) > 30:
            return f'برای {property_type} حداکثر ۳۰ فیلد سفارشی تعریف کنید.'
        seen_labels = set()
        for field in fields:
            if not isinstance(field, dict) or set(field) != {'id', 'label', 'type', 'options'}:
                return f'تعریف یکی از فیلدهای {property_type} معتبر نیست.'
            key, label, kind, options = field['id'], field['label'], field['type'], field['options']
            if not isinstance(key, str) or not FIELD_ID.fullmatch(key) or key in seen_ids:
                return f'شناسهٔ یکی از فیلدهای {property_type} معتبر نیست یا تکراری است.'
            if not isinstance(label, str) or not 1 <= len(label.strip()) <= 80 or label.strip() in seen_labels:
                return f'عنوان فیلدهای {property_type} باید یکتا و حداکثر ۸۰ نویسه باشد.'
            if not isinstance(kind, str) or kind not in KINDS or not isinstance(options, list):
                return f'نوع فیلد «{label}» معتبر نیست.'
            if kind in CHOICE_KINDS:
                if not 1 <= len(options) <= 30 or any(
                    not isinstance(option, str) or not 1 <= len(option.strip()) <= 80 for option in options
                ) or len({option.strip() for option in options}) != len(options):
                    return f'برای «{label}» بین ۱ تا ۳۰ گزینهٔ یکتا با طول حداکثر ۸۰ نویسه وارد کنید.'
            elif options:
                return f'فیلد «{label}» از گزینه‌های ثابت پشتیبانی نمی‌کند.'
            seen_ids.add(key)
            seen_labels.add(label.strip())
    return None


def number_value(raw, *, integer=False):
    if type(raw) not in (str, int, float):
        raise serializers.ValidationError('عدد معتبر وارد کنید.')
    if isinstance(raw, str):
        raw = raw.strip().translate(DIGITS)
    if integer:
        return serializers.IntegerField(min_value=-10**12, max_value=10**12).run_validation(raw)
    number = serializers.FloatField(min_value=-10**12, max_value=10**12).run_validation(raw)
    if not isfinite(number):
        raise serializers.ValidationError('عدد معتبر وارد کنید.')
    return number


def clean_value(definition, raw):
    kind = definition['type']
    if raw in (None, '', []):
        return None
    if kind in ('text', 'textarea'):
        if not isinstance(raw, str):
            raise serializers.ValidationError('متن معتبر وارد کنید.')
        return serializers.CharField(max_length=250 if kind == 'text' else 2000, allow_blank=True).run_validation(raw) or None
    if kind in ('integer', 'decimal'):
        return number_value(raw, integer=kind == 'integer')
    if kind == 'currency':
        if type(raw) not in (str, int):
            raise serializers.ValidationError('مبلغ را به تومان و بدون اعشار وارد کنید.')
        amount = str(raw).strip().translate(DIGITS).replace(',', '').replace('٬', '')
        if not re.fullmatch(r'[0-9]{1,17}', amount) or int(amount) > 2**53 - 1:
            raise serializers.ValidationError('مبلغ را به تومان و بدون اعشار وارد کنید.')
        return int(amount)
    if kind == 'nationalCode':
        if not isinstance(raw, str):
            raise serializers.ValidationError('کد ملی باید ۱۰ رقم عددی باشد.')
        try:
            return validate_iranian_national_code(raw)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
    if kind == 'boolean':
        if type(raw) is not bool:
            raise serializers.ValidationError('بله یا خیر را انتخاب کنید.')
        return raw
    if kind == 'date':
        return serializers.DateField(input_formats=['%Y-%m-%d']).run_validation(raw).isoformat()
    if kind == 'range':
        if not isinstance(raw, dict) or set(raw) - {'min', 'max'}:
            raise serializers.ValidationError('حداقل یا حداکثر عددی وارد کنید.')
        bounds = {key: number_value(value) for key, value in raw.items() if value not in (None, '')}
        if {'min', 'max'} <= bounds.keys() and bounds['min'] > bounds['max']:
            raise serializers.ValidationError('حداقل باید کوچک‌تر یا مساوی حداکثر باشد.')
        return bounds or None
    options = [option.strip() for option in definition['options']]
    field = serializers.ChoiceField(choices=options)
    if kind == 'select':
        return field.run_validation(raw)
    values = serializers.ListField(child=field, max_length=len(options)).run_validation(raw)
    return list(dict.fromkeys(values))


def apply_custom_technical_values(property_type, supplied, stored, rules):
    fields = {field['id']: field for field in rules.get('fields', [])}
    if not isinstance(supplied, dict) or set(supplied) - fields.keys():
        raise serializers.ValidationError({'technicalCustomInput': 'تعریف فیلدهای فرم تغییر کرده است. فرم را دوباره بارگیری کنید.'})
    result = dict(stored) if isinstance(stored, dict) else {}
    for key, raw in supplied.items():
        definition = fields[key]
        try:
            value = clean_value(definition, raw)
        except serializers.ValidationError as error:
            message = ' '.join(map(str, error.detail)) if isinstance(error.detail, list) else str(error.detail)
            raise serializers.ValidationError({'technicalCustomInput': f'«{definition["label"]}» — {message}'})
        if value is None:
            result.pop(key, None)
        else:
            result[key] = {'propertyType': '*' if definition.get('shared') else property_type, 'type': definition['type'],
                           'label': definition['label'].strip(), 'value': value}
            if 'section' in definition:
                result[key]['section'] = definition['section']
                result[key]['unit'] = definition['unit'].strip()
    return result
