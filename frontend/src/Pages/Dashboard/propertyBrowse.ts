import {LANDING_URL} from '../Auth/Shared/LandingEntry'
import type {CityPoint} from './DashboardMap'

export const propertySortOptions = [
    ['newest', 'جدیدترین'], ['oldest', 'قدیمی‌ترین'],
    ['price_asc', 'کمترین قیمت'], ['price_desc', 'بیشترین قیمت'],
    ['area_asc', 'کمترین متراژ'], ['area_desc', 'بیشترین متراژ'],
]

export function propertyResultHref(row: CityPoint) {
    if (!row.id) return undefined
    if (row.kind === 'files' || row.kind === 'requests') {
        if (row.public) return LANDING_URL + (row.kind === 'files' ? '/property/' : '/requests/') + row.id
        return '/' + row.kind + '?demo=0&detail=' + row.id
    }
    if (row.kind === 'contracts') return '/contracts/' + row.id
    return undefined
}
