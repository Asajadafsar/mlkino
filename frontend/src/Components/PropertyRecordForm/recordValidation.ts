import {DEFAULT_REQUIRED_FIELDS, type BuiltinOverride, type FormKind} from '../../Core/RecordFormTypes'
import {latinDigits} from '../../Core/PersianDate'
import {fieldVisible} from './FieldScope'
import {recordErrorStep, type RecordStepId} from './recordSteps'
import type {PropertyType} from './types'

const labels: Record<string, string> = {
    contractType: 'نوع معامله', propertyType: 'نوع ملک', province: 'استان', county: 'شهرستان', city: 'شهر',
    address: 'آدرس', area: 'متراژ', totalPrice: 'قیمت کل', mortgagePrice: 'قیمت رهن', monthlyRent: 'اجاره ماهانه', totalFloor: 'تعداد طبقات',
    ownerName: 'نام و نام خانوادگی مالک', ownerPhone: 'شماره موبایل مالک',
    customerName: 'نام و نام خانوادگی متقاضی', customerPhone: 'شماره موبایل متقاضی',
}
const missing = (value: unknown) => value === undefined || value === null
    || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length)
const amount = (value: unknown) => Number(latinDigits(String(value ?? '')).replace(/[,٬\s]/g, ''))

export function recordValidation(property: PropertyType, kind: FormKind, builtins: Record<string, BuiltinOverride>, fields: Record<string, boolean>) {
    const rent = property.contractType === 'رهن و اجاره'
    const scope = `${kind}.${rent ? 'rent' : 'sale'}`
    const visible = (key: string) => !(builtins[key]?.hidden ?? !fieldVisible(fields, scope, key))
    const required = new Set([...DEFAULT_REQUIRED_FIELDS[kind], ...Object.keys(builtins)].filter(key =>
        visible(key) && (builtins[key]?.required ?? DEFAULT_REQUIRED_FIELDS[kind].includes(key))))
    if (rent) {
        required.delete('totalPrice')
        if (kind === 'file' && property.budgetType === 'رهن کامل') required.delete('monthlyRent')
        if (kind === 'file' && property.budgetType === 'اجاره کامل') required.delete('mortgagePrice')
    } else {
        required.delete('mortgagePrice')
        required.delete('monthlyRent')
    }
    const byFloor = kind === 'file' && !rent && property.propertyType === 'ساختمان یکجا'
        && property.technical?.priceMode === 'floor' && visible('priceMode') && visible('floorPrices')
        && (visible('totalFloor') || amount(property.totalFloor) > 0)
    if (byFloor && required.delete('totalPrice')) {
        required.add('floorPrices')
        if (visible('totalFloor')) required.add('totalFloor')
    }
    const errors: Record<string, string> = {}
    for (const key of Array.from(required)) {
        const value = property[key as keyof PropertyType]
        const label = builtins[key]?.label?.trim() || labels[key] || key
        if (key === 'floorPrices') {
            const prices = property.technical?.floorPrices
            const count = amount(property.totalFloor)
            if (!Number.isInteger(count) || count < 1 || count > 100 || !Array.isArray(prices) || prices.length !== count
                || prices.some(price => missing(price) || !Number.isFinite(amount(price)) || amount(price) <= 0)) {
                errors[key] = 'قیمت همهٔ طبقات را وارد کنید.'
            }
        } else if (missing(value)) {
            errors[key] = `${label} را ${['contractType', 'propertyType', 'province', 'county', 'city'].includes(key) ? 'انتخاب' : 'وارد'} کنید.`
        } else if (['area', 'totalPrice', ...(byFloor ? ['totalFloor'] : [])].includes(key) && (!Number.isFinite(amount(value)) || amount(value) <= 0)) {
            errors[key] = `${label} باید بزرگ‌تر از صفر باشد.`
        }
    }
    if (kind === 'request') {
        const ranges = ['area', ...(rent ? ['mortgagePrice', 'monthlyRent'] : ['totalPrice'])]
        for (const key of ranges) {
            const minimum = property[`${key}From` as keyof PropertyType]
            const maximum = property[`${key}To` as keyof PropertyType]
            if (visible(key) && !missing(minimum) && !missing(maximum)
                && Number.isFinite(amount(minimum)) && Number.isFinite(amount(maximum)) && amount(minimum) > amount(maximum)) {
                const label = builtins[key]?.label?.trim() || labels[key]
                errors[`${key}To`] = `حداکثر ${label} نباید کمتر از حداقل باشد.`
            }
        }
    }
    if (kind === 'file' && property.propertyType === 'آپارتمان' && visible('floor') && visible('totalFloor')
        && !missing(property.floor) && !missing(property.totalFloor)
        && Number.isFinite(amount(property.floor)) && Number.isFinite(amount(property.totalFloor))
        && amount(property.floor) > amount(property.totalFloor)) {
        errors.floor = 'شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.'
    }
    const phoneKey = kind === 'request' ? 'customerPhone' : 'ownerPhone'
    if (visible(phoneKey) && !missing(property[phoneKey])) {
        // Match the server's accepted digit, separator and country-prefix formats.
        let phone = latinDigits(String(property[phoneKey])).trim().replace(/[ -]/g, '')
        if (phone.startsWith('+98')) phone = '0' + phone.slice(3)
        else if (phone.startsWith('98') && phone.length === 12) phone = '0' + phone.slice(2)
        if (!/^09[0-9]{9}$/.test(phone)) errors[phoneKey] = 'شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.'
    }
    // A rental can have zero deposit or zero rent, but not both when a price is required.
    const rentalPrices = ['mortgagePrice', 'monthlyRent'].filter(key => required.has(key))
    if (rent && kind === 'file' && rentalPrices.length && !rentalPrices.some(key => amount(property[key as keyof PropertyType]) > 0)
        && !rentalPrices.some(key => errors[key])) {
        errors[rentalPrices[0]] = 'مبلغ رهن یا اجاره باید بزرگ‌تر از صفر باشد.'
    }
    return {required, errors}
}

export const recordValidationStep = (key: string, kind: FormKind): RecordStepId => recordErrorStep(key, kind)
