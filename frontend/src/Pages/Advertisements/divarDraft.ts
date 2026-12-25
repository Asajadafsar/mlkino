export type Option = {slug: string; display: string}
export type Rule = {type?: string; title?: string; enum?: (string | number | boolean)[]; enumNames?: string[]; items?: Rule; minimum?: number; maximum?: number}
export type Schema = {properties?: Record<string, Rule>; required?: string[]}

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
        const amount = typeof digits === 'string' && /^\d+$/.test(digits) ? Number(digits) : digits
        if (typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0 &&
            amount >= (rule.minimum ?? 0) && amount <= (rule.maximum ?? Number.MAX_SAFE_INTEGER) &&
            (!rule.enum || rule.enum.includes(amount))) suggestions[key] = amount
    }
    if (Array.isArray(facts.amenities)) {
        for (const [field, label] of [['parking', 'پارکینگ'], ['elevator', 'آسانسور'], ['warehouse', 'انباری']]) {
            if (!(field in fields) && schema?.properties?.[field]?.type === 'boolean') suggestions[field] = facts.amenities.includes(label)
        }
    }
    return suggestions
}
