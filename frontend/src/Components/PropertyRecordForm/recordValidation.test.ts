import {recordValidation} from './recordValidation'
import type {BuiltinOverride} from '../../Core/RecordFormTypes'
import type {PropertyType} from './types'

const complete = {contractType: 'فروش', propertyType: 'آپارتمان', province: 'قم', county: 'قم', city: 'قم', address: 'نشانی',
    area: 90, totalPrice: 9000000, ownerName: 'مالک نمونه', ownerPhone: '09120000000'} as PropertyType
const validate = (values: Partial<PropertyType> = {}, overrides: Record<string, BuiltinOverride> = {}, kind: 'file' | 'request' = 'file', fields = {}) =>
    recordValidation({...complete, ...values}, kind, overrides, fields)

describe('BUG-27 applicant mobile validation', () => {
    test.each(['123', '۱۲۳', '08120000000', '091200000000', 'abcdefghijk'])('rejects malformed optional applicant phone %s', customerPhone => {
        expect(validate({customerPhone}, {}, 'request').errors.customerPhone).toBe('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.')
    })
    test.each(['', '09120000000', '۰۹۱۲۰۰۰۰۰۰۰', '٠٩١٢٠٠٠٠٠٠٠', '+989120000000', '989120000000', '0912-000-0000'])('accepts empty or server-supported applicant phone %s', customerPhone => {
        expect(validate({customerPhone}, {}, 'request').errors).toEqual({})
    })
    test('respects hidden fields and configured required applicant phone', () => {
        expect(validate({customerPhone: '123'}, {customerPhone: {hidden: true}}, 'request').errors).toEqual({})
        expect(validate({customerPhone: '123'}, {}, 'request', {'request.sale.customerPhone': false}).errors).toEqual({})
        expect(validate({customerPhone: ''}, {customerPhone: {required: true}}, 'request').errors).toHaveProperty('customerPhone')
    })
})

describe('BUG-11 requested budget ranges', () => {
    const budgets = [['totalPrice', 'فروش', 'قیمت کل'], ['mortgagePrice', 'رهن و اجاره', 'قیمت رهن'], ['monthlyRent', 'رهن و اجاره', 'اجاره ماهانه']]
    test.each(budgets)('rejects reversed %s for %s', (key, contractType, label) => {
        for (const [minimum, maximum] of [[3000000000, 1000000000], ['۳۰۰۰۰۰۰۰۰۰', '۱۰۰۰۰۰۰۰۰۰'], ['٣٠٠٠٠٠٠٠٠٠', '١٠٠٠٠٠٠٠٠٠']]) {
            expect(validate({contractType, [`${key}From`]: minimum, [`${key}To`]: maximum}, {}, 'request').errors[`${key}To`])
                .toBe(`حداکثر ${label} نباید کمتر از حداقل باشد.`)
        }
    })
    test.each(budgets)('preserves valid and optional %s bounds', (key, contractType) => {
        for (const bounds of [{[`${key}From`]: 100, [`${key}To`]: 300}, {[`${key}From`]: 100, [`${key}To`]: 100},
            {[`${key}From`]: 300}, {[`${key}To`]: 100}, {}, {[`${key}From`]: 0, [`${key}To`]: 100}]) {
            expect(validate({contractType, ...bounds}, {}, 'request').errors).toEqual({})
        }
    })
    test.each(budgets)('ignores hidden %s and ranges absent from the current form', (key, contractType) => {
        const bounds = {[`${key}From`]: 300, [`${key}To`]: 100}
        expect(validate({contractType, ...bounds}, {[key]: {hidden: true}}, 'request').errors).toEqual({})
        expect(validate({contractType, ...bounds}, {}, 'request', {[`request.${contractType === 'فروش' ? 'sale' : 'rent'}.${key}`]: false}).errors).toEqual({})
        expect(validate({contractType: contractType === 'فروش' ? 'رهن و اجاره' : 'فروش', ...bounds}, {}, 'request').errors).toEqual({})
        expect(validate(bounds).errors).toEqual({})
    })
    test('uses the configured label for the budget error', () => {
        expect(validate({totalPriceFrom: 300, totalPriceTo: 100}, {totalPrice: {label: 'بودجه خرید'}}, 'request').errors.totalPriceTo)
            .toBe('حداکثر بودجه خرید نباید کمتر از حداقل باشد.')
    })
})

describe('BUG-10 requested area range', () => {
    test.each([{areaFrom: 500, areaTo: 100}, {areaFrom: '۵۰۰', areaTo: '۱۰۰'}, {areaFrom: '٥٠٠', areaTo: '١٠٠'}])('rejects reversed area %j', values => {
        expect(validate(values as any, {}, 'request').errors.areaTo).toBe('حداکثر متراژ نباید کمتر از حداقل باشد.')
    })
    test.each([{areaFrom: 100, areaTo: 500}, {areaFrom: 100, areaTo: 100}, {areaFrom: 500}, {areaTo: 100}, {}, {areaFrom: 0, areaTo: 100}])('preserves valid or optional area bounds: %j', values => {
        expect(validate(values, {}, 'request').errors).toEqual({})
    })
    test('does not validate ranges absent from file forms or hidden in requests', () => {
        const values = {areaFrom: 500, areaTo: 100}
        expect(validate(values).errors).toEqual({})
        expect(validate(values, {area: {hidden: true}}, 'request').errors).toEqual({})
        expect(validate(values, {}, 'request', {'request.sale.area': false}).errors).toEqual({})
    })
})

describe('BUG-09 floor bounds', () => {
    test.each([{floor: 8, totalFloor: 3}, {floor: '۸', totalFloor: '۳'}])('rejects floor above total: %j', values => {
        expect(validate(values as any).errors.floor).toBe('شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.')
    })
    test.each([{floor: 3, totalFloor: 3}, {floor: 0, totalFloor: 3}, {floor: -1, totalFloor: 3},
        {floor: 0, totalFloor: 0}, {floor: undefined, totalFloor: 3}, {floor: 8, totalFloor: undefined}])('preserves valid or optional floor values: %j', values => {
        expect(validate(values).errors).toEqual({})
    })
    test('does not block hidden fields, requests, or property types without a floor input', () => {
        const values = {floor: 8, totalFloor: 3}
        expect(validate(values, {floor: {hidden: true}}).errors).toEqual({})
        expect(validate(values, {totalFloor: {hidden: true}}).errors).toEqual({})
        expect(validate(values, {}, 'file', {'file.sale.floor': false}).errors).toEqual({})
        expect(validate(values, {}, 'request').errors).toEqual({})
        expect(validate({...values, propertyType: 'زمین'}).errors).toEqual({})
    })
})

test.each(['contractType', 'propertyType', 'province', 'county', 'city', 'address', 'area', 'totalPrice', 'ownerName', 'ownerPhone'])('requires missing %s in file registration', key => {
    for (const value of [undefined, null, '', ' \n\t ']) {
        expect(validate({[key]: value}).errors).toHaveProperty(key)
    }
})

test('request registration only requires fields configured for requests', () => {
    const empty = {contractType: '', propertyType: '', province: '', county: '', city: '', address: '', area: undefined, totalPrice: undefined, ownerName: '', ownerPhone: ''}
    expect(Object.keys(validate(empty, {}, 'request').errors).sort()).toEqual(['city', 'contractType', 'county', 'propertyType', 'province'])
    expect(validate({address: '', ownerName: '', ownerPhone: ''}, {}, 'request').errors).toEqual({})
})

test.each(['file', 'request'] as const)('uses configured required province and county for %s', kind => {
    expect(validate({province: '', county: ''}, {province: {required: true}, county: {required: true}}, kind).errors)
        .toEqual({province: 'استان را انتخاب کنید.', county: 'شهرستان را انتخاب کنید.'})
})

test('respects optional, hidden, specific and legacy visibility settings', () => {
    const empty = {area: undefined, ownerName: '', ownerPhone: '', address: '', city: ''}
    expect(validate(empty, {area: {required: false}, ownerName: {hidden: true}, ownerPhone: {required: false}, city: {hidden: true}}, 'file', {'file.sale.address': false}).errors).toEqual({})
    expect(validate(empty, {address: {hidden: false, label: 'نشانی دقیق'}}, 'file', {'file.sale.address': false}).errors.address).toBe('نشانی دقیق را وارد کنید.')
})

test.each([
    ['رهن کامل', {mortgagePrice: 100}, ['mortgagePrice']],
    ['اجاره کامل', {monthlyRent: 100}, ['monthlyRent']],
    ['رهن و اجاره', {mortgagePrice: 100, monthlyRent: 0}, ['mortgagePrice', 'monthlyRent']],
])('requires only active rental amounts for %s', (budgetType, prices, requiredPrices) => {
    const result = validate({contractType: 'رهن و اجاره', budgetType: budgetType as string, ...(prices as object), totalPrice: undefined})
    expect(result.errors).toEqual({})
    expect(['totalPrice', 'mortgagePrice', 'monthlyRent'].filter(key => result.required.has(key))).toEqual(requiredPrices)
})

test('empty displayed rental fields block progression; explicitly entered zero is preserved', () => {
    expect(validate({contractType: 'رهن و اجاره', mortgagePrice: 100}).errors).toHaveProperty('monthlyRent')
    expect(validate({contractType: 'رهن و اجاره', mortgagePrice: 0, monthlyRent: 100}).errors).toEqual({})
    expect(validate({contractType: 'رهن و اجاره', mortgagePrice: 0, monthlyRent: 0}).errors).toHaveProperty('mortgagePrice')
})

test('per-floor pricing moves required prices to technical fields and checks every floor', () => {
    const building = {propertyType: 'ساختمان یکجا', totalPrice: undefined, totalFloor: 2, technical: {priceMode: 'floor', floorPrices: [500, null]}}
    const incomplete = validate(building)
    expect(incomplete.errors).toEqual({floorPrices: 'قیمت همهٔ طبقات را وارد کنید.'})
    expect(incomplete.required.has('totalPrice')).toBe(false)
    expect(validate({...building, technical: {...building.technical, floorPrices: [500, 700]}}).errors).toEqual({})
    expect(validate({...building, totalFloor: undefined}).errors).toHaveProperty('totalFloor')
    expect(validate(building, {priceMode: {hidden: true}}).errors).toHaveProperty('totalPrice')
    expect(validate({...building, totalFloor: undefined}, {totalFloor: {hidden: true}}).errors).toHaveProperty('totalPrice')
})

test.each(['area', 'totalPrice'])('required %s must have a positive amount', key => {
    expect(validate({[key]: 0}).errors).toHaveProperty(key)
    expect(validate({[key]: '۹۰۰'} as any).errors).not.toHaveProperty(key)
})

describe('BUG-08 owner details', () => {
    test.each(['123', '۱۲۳', '٠٩١٢', '08120000000', '091200000000', 'abcdefghijk'])('rejects malformed owner phone %s', ownerPhone => {
        expect(validate({ownerPhone}).errors.ownerPhone).toBe('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.')
    })
    test.each(['09120000000', '۰۹۱۲۰۰۰۰۰۰۰', '٠٩١٢٠٠٠٠٠٠٠', '+989120000000', '989120000000', '0912-000-0000'])('accepts server-supported phone %s', ownerPhone => {
        expect(validate({ownerPhone}).errors).toEqual({})
    })
    test('respects optional and hidden owner fields while validating a supplied optional phone', () => {
        expect(validate({ownerPhone: ''}, {ownerPhone: {required: false}}).errors).toEqual({})
        expect(validate({ownerPhone: '123'}, {ownerPhone: {required: false}}).errors).toHaveProperty('ownerPhone')
        expect(validate({ownerPhone: '123'}, {ownerPhone: {hidden: true}}).errors).toEqual({})
        expect(validate({ownerName: '   '}).errors).toHaveProperty('ownerName')
        expect(validate({ownerName: ''}, {ownerName: {required: false}}).errors).toEqual({})
    })
})
