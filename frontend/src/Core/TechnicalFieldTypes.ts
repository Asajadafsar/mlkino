export const TECHNICAL_FIELD_TYPES = {
    text: 'متن کوتاه',
    textarea: 'متن چندخطی',
    integer: 'عدد صحیح',
    decimal: 'عدد اعشاری',
    range: 'بازهٔ عددی (حداقل و حداکثر)',
    boolean: 'بله یا خیر',
    select: 'انتخاب یک گزینه',
    multiselect: 'انتخاب چند گزینه',
    date: 'تاریخ',
    currency: 'مبلغ به تومان',
    nationalCode: 'کد ملی ایران',
}

export type TechnicalFieldKind = keyof typeof TECHNICAL_FIELD_TYPES
export type TechnicalFieldDefinition = {
    id: string
    label: string
    type: TechnicalFieldKind
    options: string[]
    hint?: string
    unit?: string
}
export type TechnicalFieldRules = {hiddenBuiltins: string[]; fields: TechnicalFieldDefinition[]}
export type TechnicalFieldConfig = Record<string, TechnicalFieldRules>
export type TechnicalFieldValue = string | number | boolean | string[] | {min?: string | number; max?: string | number}
export type SavedTechnicalField = {
    propertyType: string
    label: string
    type: TechnicalFieldKind
    value: TechnicalFieldValue
    unit?: string
    section?: string
}
