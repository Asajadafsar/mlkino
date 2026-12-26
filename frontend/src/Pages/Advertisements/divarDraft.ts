export type Option = {slug: string; display: string}
export type Rule = {type?: string; title?: string; enum?: (string | number | boolean)[]; enumNames?: string[]; items?: Rule; minimum?: number; maximum?: number; minLength?: number; maxLength?: number; minItems?: number; maxItems?: number}
export type Schema = {properties?: Record<string, Rule>; required?: string[]}
export type AdDraft = {
    tone?: 'professional' | 'friendly' | 'concise'; title: string; description: string
    category?: string; city?: string; district?: string; business?: string
    hide_phone: boolean; chat_enabled: boolean; fields: Record<string, unknown>; images: string[]
}

const normalizeLocation = (text: string) => text.normalize('NFKC').replaceAll('ي', 'ی').replaceAll('ك', 'ک').replace(/[\s\u200c]+/g, ' ').trim()

export function locationSuggestion(value: unknown, options: Option[]) {
    if (typeof value !== 'string' || !value.trim()) return undefined
    const name = normalizeLocation(value)
    const matches = options.filter(option => normalizeLocation(option.display) === name)
    return matches.length === 1 ? matches[0] : undefined
}

export function categorySuggestion(kind: 'file' | 'request', facts: Record<string, unknown>, options: Option[]) {
    const type = String(facts.propertyType || '')
    if (kind === 'request') {
        const candidates = options.filter(option => /request|demand|wanted/.test(option.slug) || /درخواست|متقاضی/.test(option.display))
        const specific = candidates.filter(option => type && option.display.includes(type))
        return specific.length === 1 ? specific[0] : candidates.length === 1 ? candidates[0] : undefined
    }
    const prefix: Record<string, string> = {'آپارتمان': 'apartment', 'ساختمان ویلایی': 'house-villa', 'ویلا': 'house-villa'}
    const action = facts.contractType === 'رهن و اجاره' ? 'rent' : facts.contractType === 'فروش' ? 'sell' : ''
    const slug = prefix[type] && action ? `${prefix[type]}-${action}` : ''
    return options.find(option => option.slug === slug)
}

const correspondingFields = {size: 'area', price: 'totalPrice', rent: 'monthlyRent', credit: 'mortgagePrice', rooms: 'roomCount', floor: 'floor'} as const

export function fieldSuggestions(schema: Schema | undefined, facts: Record<string, unknown>, fields: Record<string, unknown>, kind: 'file' | 'request') {
    // Demand records hold ranges. A maximum budget would misrepresent a listing price.
    if (kind !== 'file') return {}
    const suggestions: Record<string, number | boolean> = {}
    for (const [key, fact] of Object.entries(correspondingFields)) {
        const rule = schema?.properties?.[key]
        if (key in fields || rule?.type !== 'integer') continue
        const value = facts[fact]
        const digits = typeof value === 'string'
            ? value.trim().replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[,٬]/g, '')
            : value
        const amount = typeof digits === 'string' && /^-?\d+$/.test(digits) ? Number(digits) : digits
        const minimum = key === 'size' ? 1 : key === 'floor' ? Number.MIN_SAFE_INTEGER : 0
        if (typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= minimum &&
            amount >= (rule.minimum ?? minimum) && amount <= (rule.maximum ?? Number.MAX_SAFE_INTEGER) &&
            (!rule.enum || rule.enum.includes(amount))) suggestions[key] = amount
    }
    if (Array.isArray(facts.amenities)) {
        for (const [field, label] of [['parking', 'پارکینگ'], ['elevator', 'آسانسور'], ['warehouse', 'انباری']]) {
            if (!(field in fields) && schema?.properties?.[field]?.type === 'boolean') suggestions[field] = facts.amenities.includes(label)
        }
    }
    return suggestions
}

function validField(value: unknown, rule: Rule): boolean {
    const type = rule.type
    const valid = type === 'boolean' ? typeof value === 'boolean'
        : type === 'integer' ? typeof value === 'number' && Number.isSafeInteger(value)
        : type === 'number' || type === 'float' ? typeof value === 'number' && Number.isFinite(value)
        : type === 'string' ? typeof value === 'string'
        : type === 'array' ? Array.isArray(value) : !type && !!rule.enum
    if (!valid || (rule.enum && !rule.enum.some(item => item === value))) return false
    if (typeof value === 'number' && (value < (rule.minimum ?? -Infinity) || value > (rule.maximum ?? Infinity))) return false
    if (typeof value === 'string' && (Array.from(value).length < (rule.minLength ?? 0) || Array.from(value).length > (rule.maxLength ?? Infinity))) return false
    if (Array.isArray(value) && (value.length < (rule.minItems ?? 0) || value.length > (rule.maxItems ?? Infinity) || (rule.items && value.some(item => !validField(item, rule.items!))))) return false
    return true
}

/** Drafts can remain incomplete; publication must match the fetched provider form. */
export function draftIssues(draft: AdDraft, schema?: Schema, publication = false) {
    const issues: Record<string, string> = {}
    if (!draft.title.trim() || Array.from(draft.title).length > 100) issues.title = 'عنوان آگهی را بین ۱ تا ۱۰۰ نویسه وارد کنید.'
    if (!draft.description.trim() || Array.from(draft.description).length > 4000) issues.description = 'توضیحات آگهی را بین ۱ تا ۴۰۰۰ نویسه وارد کنید.'
    if (!draft.chat_enabled && draft.hide_phone) issues.contact = 'گفتگو یا نمایش شماره را برای ارتباط فعال کنید.'
    if (draft.images.length > 10) issues.images = 'حداکثر ۱۰ تصویر برای آگهی انتخاب کنید.'
    if (!publication) return issues
    for (const [field, name] of [['category', 'دسته‌بندی'], ['city', 'شهر'], ['business', 'کسب‌وکار']] as const) {
        if (!draft[field]) issues[field] = `${name} دیوار را انتخاب کنید.`
    }
    if (!schema) {issues.schema = 'ابتدا اطلاعات موردنیاز دیوار را بازخوانی کنید.'; return issues}
    for (const key of Array.from(new Set([...Object.keys(schema.properties || {}), ...(schema.required || []), ...Object.keys(draft.fields)]))) {
        const rule = schema.properties?.[key], value = draft.fields[key], name = rule?.title || key
        const missing = value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0)
        if (schema.required?.includes(key) && missing) issues['fields.' + key] = `مقدار «${name}» را تکمیل کنید.`
        else if (key in draft.fields && (!rule || !validField(value, rule))) issues['fields.' + key] = `مقدار «${name}» با قالب دیوار مطابقت ندارد.`
    }
    return issues
}
