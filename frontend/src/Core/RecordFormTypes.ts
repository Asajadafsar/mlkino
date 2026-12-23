import type {TechnicalFieldConfig, TechnicalFieldDefinition} from './TechnicalFieldTypes'

export type FormKind = 'file' | 'request'
export type FormSection = 'base' | 'financial' | 'technical' | 'applicant' | 'description'
export type BuiltinInput = 'default' | 'text' | 'textarea' | 'number' | 'currency'
export type BuiltinOverride = {label?: string; hint?: string; unit?: string; hidden?: boolean; required?: boolean; defaultValue?: string; input?: BuiltinInput}
export type FormField = TechnicalFieldDefinition & {section: FormSection; hint: string; unit: string}
export type FormRules = {builtins?: Record<string, BuiltinOverride>; fields?: FormField[]}
export type RecordFormConfig = Partial<Record<FormKind, Record<string, FormRules>>>

export const DEFAULT_REQUIRED_FIELDS: Record<FormKind, string[]> = {
    file: ['contractType', 'propertyType', 'province', 'county', 'city', 'address',
        'area', 'ownerName', 'ownerPhone', 'totalPrice', 'mortgagePrice', 'monthlyRent'],
    request: ['contractType', 'propertyType', 'province', 'county', 'city'],
}
const TEXT_FIELDS = ['address', 'bathroom', 'documentTypeOther', 'description', 'internalNote',
    'ownerName', 'customerName', 'ownerJob', 'customerJob']
const NUMBER_FIELDS = ['area', 'pricePerMeter', 'totalPrice', 'mortgagePrice', 'monthlyRent', 'monthlyCharge',
    'roomCount', 'totalFloor', 'floor']
export function editableInputs(key: string): BuiltinInput[] {
    if (TEXT_FIELDS.includes(key)) return ['text', 'textarea']
    if (NUMBER_FIELDS.includes(key)) return ['number', 'currency']
    return []
}

export function inheritedRecordRules(legacy: TechnicalFieldConfig, kind: FormKind, propertyType: string): FormRules {
    const rules = kind === 'file' ? legacy[propertyType] : undefined
    return {
        builtins: Object.fromEntries((rules?.hiddenBuiltins || []).map(key => [key, {hidden: true}])),
        fields: (rules?.fields || []).map(field => ({...field, section: 'technical', hint: '', unit: ''})),
    }
}

export function resolveRecordRules(config: RecordFormConfig, legacy: TechnicalFieldConfig, kind: FormKind, propertyType: string) {
    const common = config[kind]?.['*']
    const specific = config[kind]?.[propertyType]
    const inherited = inheritedRecordRules(legacy, kind, propertyType)
    const builtins = {...inherited.builtins}
    for (const layer of [common?.builtins, specific?.builtins]) {
        for (const [key, override] of Object.entries(layer || {})) {
            builtins[key] = {...builtins[key], ...override}
        }
    }
    const fields = [...(common?.fields || []), ...(specific?.fields ?? inherited.fields ?? [])]
    return {builtins, fields}
}
