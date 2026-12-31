import '@testing-library/jest-dom'
import {useState} from 'react'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, useLocation} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {DataProvider} from '../../Core/DataProvider'
import api from '../../Core/Request'
import {SETTINGS_DEFAULTS} from '../../Pages/Settings/defaults'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {RecordFormPage} from './RecordFormPage'
import {OwnersRequestCreate} from '../../Pages/OwnersRequest/Create/OwnersRequestCreate'
import type {PropertyType} from './types'

jest.mock('react-redux', () => ({...jest.requireActual('react-redux'), useDispatch: () => jest.fn()}))
jest.mock('../../Core/DataProvider', () => ({DataProvider: {post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))
jest.mock('../Location/OfficeMap', () => ({OfficeMap: () => <div>نقشه ملک</div>}))
const base = {id: 37, contractType: 'فروش', propertyType: 'آپارتمان', province: 'قم', county: 'قم', city: 'قم', area: 90,
    totalPrice: 9000000, ownerName: 'مالک نمونه', ownerPhone: '09120000000', address: 'نشانی نمونه', description: 'توضیحات قبلی', images: [], amenities: []} as unknown as PropertyType
function Location() {return <output data-testid="location">{useLocation().pathname}</output>}
function Form({mode, edit = false, images = [], role = 'agency', overrides = {}, permissions = {}}: {mode: 'file' | 'request'; edit?: boolean; images?: (string | File)[]; role?: string; overrides?: Partial<PropertyType>; permissions?: Record<string, boolean>}) {
    const [initial] = useState<PropertyType>({...base, images, district: mode === 'request' ? [] : '', neighborhood: mode === 'request' ? [] : '', ...overrides})
    const [property, setProperty] = useState<PropertyType>(initial)
    return <MemoryRouter initialEntries={['/' + (mode === 'file' ? 'files' : 'requests') + (edit ? '/37' : '/create')]}>
        <CurrentUserContext.Provider value={{user: {role, permissions} as any, setUser: jest.fn()}}>
            <RecordFormPage mode={mode} property={property} setProperty={setProperty} initialData={edit ? initial : undefined}/><Location/>
        </CurrentUserContext.Provider>
    </MemoryRouter>
}
const jump = (label: string) => fireEvent.click(screen.getByRole('button', {name: new RegExp('^مرحله \\d+: ' + label + '$')}))
beforeEach(() => {
    jest.clearAllMocks()
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: SETTINGS_DEFAULTS})
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: [{id: 1, name: 'قم'}]}}})
    ;(DataProvider.post as jest.Mock).mockResolvedValue({data: {id: 38}, message: 'ثبت شد'})
    ;(DataProvider.patch as jest.Mock).mockResolvedValue({data: {id: 37}, message: 'ذخیره شد'})
    URL.createObjectURL = jest.fn(() => 'blob:record-preview')
    URL.revokeObjectURL = jest.fn()
})

describe('purchase request registration', () => {
    test.each(['expert', 'user'])('%s selects purchase and submits the buyer with the API transaction value', async role => {
        render(<Form mode="request" role={role} overrides={{contractType: '', customerName: 'متقاضی خرید', customerPhone: '09120000789'}}/>)
        expect(screen.queryByRole('button', {name: 'فروش', exact: true})).not.toBeInTheDocument()
        expect(screen.getAllByText('خرید یا رهن و اجاره').length).toBeGreaterThan(0)
        fireEvent.click(screen.getByRole('button', {name: 'خرید', exact: true}))
        jump('اطلاعات متقاضی')
        expect(screen.getByRole('textbox', {name: 'نام و نام خانوادگی خریدار'})).toHaveValue('متقاضی خرید')
        jump('مرور و ثبت')
        expect(screen.getByText('خرید', {selector: 'dd'})).toBeVisible()
        expect(screen.queryByText('فروش', {selector: 'dd'})).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: role === 'user' ? 'ارسال برای بررسی' : 'ثبت درخواست', exact: true}))
        await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('requests/', {data: expect.objectContaining({
            contractType: 'فروش', customerName: 'متقاضی خرید', customerPhone: '09120000789',
            ...(role === 'user' ? {publicationStatus: 'pending'} : {}),
        })}))
        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(role === 'user' ? '/assignments' : '/requests'))
    })
})

describe('BUG-11 requested budget ranges', () => {
    test.each([
        ['agency', 'فروش', 'totalPrice', 'قیمت کل'], ['expert', 'فروش', 'totalPrice', 'قیمت کل'], ['user', 'فروش', 'totalPrice', 'قیمت کل'],
        ['expert', 'رهن و اجاره', 'mortgagePrice', 'قیمت رهن'], ['agency', 'رهن و اجاره', 'monthlyRent', 'اجاره ماهانه'],
    ])('%s cannot advance with reversed %s budget (%s)', (role, contractType, key, label) => {
        render(<Form mode="request" role={role} overrides={{contractType, [`${key}From`]: 3000000000, [`${key}To`]: 1000000000}}/>)
        jump('متراژ و بودجه')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'متراژ و بودجه', level: 2})).toBeVisible()
        const maximum = screen.getByRole('textbox', {name: `حداکثر ${label} (تومان)`})
        expect(maximum).toHaveAttribute('aria-invalid', 'true')
        expect(maximum).toHaveFocus()
        expect(maximum).toHaveAccessibleDescription(`حداکثر ${label} نباید کمتر از حداقل باشد.`)
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'متراژ و بودجه', level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
        fireEvent.change(maximum, {target: {value: '3000000000'}})
        expect(screen.queryByText(`حداکثر ${label} نباید کمتر از حداقل باشد.`)).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'مشخصات فنی', level: 2})).toBeVisible()
    })

    test('reducing the minimum budget also clears the error without changing the maximum', () => {
        render(<Form mode="request" overrides={{totalPriceFrom: 3000000000, totalPriceTo: 1000000000}}/>)
        jump('مرور و ثبت')
        fireEvent.change(screen.getByRole('textbox', {name: 'حداقل قیمت کل (تومان)'}), {target: {value: '1000000000'}})
        expect(screen.queryByText('حداکثر قیمت کل نباید کمتر از حداقل باشد.')).not.toBeInTheDocument()
        expect(screen.getByRole('textbox', {name: 'حداکثر قیمت کل (تومان)'})).toHaveValue('1,000,000,000')
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })

    test('editing prevents a reversed budget and submits corrected bounds', async () => {
        render(<Form mode="request" edit overrides={{totalPriceFrom: 1000000000, totalPriceTo: 3000000000}}/>)
        jump('متراژ و بودجه')
        fireEvent.change(screen.getByRole('textbox', {name: 'حداکثر قیمت کل (تومان)'}), {target: {value: '500000000'}})
        jump('مرور و ثبت')
        expect(screen.getByText('حداکثر قیمت کل نباید کمتر از حداقل باشد.')).toBeVisible()
        expect(DataProvider.patch).not.toHaveBeenCalled()
        fireEvent.change(screen.getByRole('textbox', {name: 'حداکثر قیمت کل (تومان)'}), {target: {value: '4000000000'}})
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('requests/37/', {data: expect.objectContaining({totalPriceFrom: 1000000000, totalPriceTo: '4000000000'})}))
    })
})

describe('BUG-10 requested area range', () => {
    test.each([['agency', 'فروش'], ['agency', 'رهن و اجاره'], ['expert', 'فروش'], ['expert', 'رهن و اجاره'], ['user', 'فروش'], ['user', 'رهن و اجاره']])('%s cannot advance with area 500 to 100 for %s', (role, contractType) => {
        render(<Form mode="request" role={role} overrides={{contractType, areaFrom: 500, areaTo: 100}}/>)
        jump('متراژ و بودجه')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'متراژ و بودجه', level: 2})).toBeVisible()
        const maximum = screen.getByRole('textbox', {name: 'حداکثر متراژ (متر)'})
        expect(maximum).toHaveAttribute('aria-invalid', 'true')
        expect(maximum).toHaveFocus()
        expect(maximum).toHaveAccessibleDescription('حداکثر متراژ نباید کمتر از حداقل باشد.')
        expect(screen.getByRole('textbox', {name: 'حداقل متراژ (متر)'})).toHaveAttribute('aria-invalid', 'false')
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'متراژ و بودجه', level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
        fireEvent.change(maximum, {target: {value: '500'}})
        expect(screen.queryByText('حداکثر متراژ نباید کمتر از حداقل باشد.')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'مشخصات فنی', level: 2})).toBeVisible()
    })

    test('reducing the minimum also clears the error without replacing the maximum', () => {
        render(<Form mode="request" overrides={{areaFrom: 500, areaTo: 100}}/>)
        jump('مرور و ثبت')
        fireEvent.change(screen.getByRole('textbox', {name: 'حداقل متراژ (متر)'}), {target: {value: '100'}})
        expect(screen.queryByText('حداکثر متراژ نباید کمتر از حداقل باشد.')).not.toBeInTheDocument()
        expect(screen.getByRole('textbox', {name: 'حداکثر متراژ (متر)'})).toHaveValue('100')
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })

    test('editing prevents a reversed range and submits the corrected bounds', async () => {
        render(<Form mode="request" edit overrides={{areaFrom: 100, areaTo: 500}}/>)
        jump('متراژ و بودجه')
        fireEvent.change(screen.getByRole('textbox', {name: 'حداکثر متراژ (متر)'}), {target: {value: '50'}})
        jump('مرور و ثبت')
        expect(screen.getByText('حداکثر متراژ نباید کمتر از حداقل باشد.')).toBeVisible()
        expect(DataProvider.patch).not.toHaveBeenCalled()
        fireEvent.change(screen.getByRole('textbox', {name: 'حداکثر متراژ (متر)'}), {target: {value: '600'}})
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('requests/37/', {data: expect.objectContaining({areaFrom: 100, areaTo: '600'})}))
    })
})

describe('BUG-09 floor validation', () => {
    test.each([['agency', 'فروش'], ['agency', 'رهن و اجاره'], ['expert', 'فروش'], ['expert', 'رهن و اجاره']])('%s cannot advance with floor 8 of 3 for %s', (role, contractType) => {
        render(<Form mode="file" role={role} overrides={{contractType, mortgagePrice: 1000000, monthlyRent: 0, floor: 8, totalFloor: 3}}/>)
        jump('مشخصات فنی')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'مشخصات فنی', level: 2})).toBeVisible()
        const floor = screen.getByRole('textbox', {name: 'شماره طبقه'})
        expect(floor).toHaveAttribute('aria-invalid', 'true')
        expect(floor).toHaveFocus()
        expect(screen.getByText('شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.')).toBeVisible()
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات فنی', level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
        fireEvent.change(floor, {target: {value: '3'}})
        expect(screen.queryByText('شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.')).not.toBeInTheDocument()
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })

    test('increasing the total floors also clears the error without changing the selected floor', () => {
        render(<Form mode="file" overrides={{floor: 8, totalFloor: 3}}/>)
        jump('مرور و ثبت')
        fireEvent.change(screen.getByRole('textbox', {name: 'تعداد کل طبقات'}), {target: {value: '8'}})
        expect(screen.queryByText('شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.')).not.toBeInTheDocument()
        expect(screen.getByRole('textbox', {name: 'شماره طبقه'})).toHaveValue('8')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'تصاویر و توضیحات', level: 2})).toBeVisible()
    })

    test('editing validates a reduced building height before submitting the correction', async () => {
        render(<Form mode="file" edit overrides={{floor: 8, totalFloor: 8}}/>)
        jump('مشخصات فنی')
        fireEvent.change(screen.getByRole('textbox', {name: 'تعداد کل طبقات'}), {target: {value: '3'}})
        jump('مرور و ثبت')
        expect(screen.getByText('شماره طبقه نباید بیشتر از تعداد کل طبقات باشد.')).toBeVisible()
        expect(DataProvider.patch).not.toHaveBeenCalled()
        fireEvent.change(screen.getByRole('textbox', {name: 'شماره طبقه'}), {target: {value: '3'}})
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('files/37/', {data: expect.objectContaining({floor: '3', totalFloor: '3'})}))
    })
})

describe('BUG-08 owner phone validation', () => {
    test.each([['file', 'province', 'استان'], ['file', 'county', 'شهرستان'], ['request', 'province', 'استان'], ['request', 'county', 'شهرستان']])('%s requires %s by default', (mode, field, label) => {
        render(<Form mode={mode as 'file' | 'request'} overrides={{[field]: ''}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
        expect(screen.getByRole('combobox', {name: label})).toBeRequired()
        expect(screen.getByText(`${label} را انتخاب کنید.`)).toBeVisible()
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
    })
    test.each([['agency', 'فروش'], ['agency', 'رهن و اجاره'], ['expert', 'فروش'], ['expert', 'رهن و اجاره']])('%s cannot advance with phone ۱۲۳ for %s', (role, contractType) => {
        render(<Form mode="file" role={role} overrides={{contractType, mortgagePrice: 1000000, monthlyRent: 0}}/>)
        const title = contractType === 'فروش' ? 'اطلاعات مالک' : 'اطلاعات موجر'
        jump(title)
        const phone = screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'})
        fireEvent.change(phone, {target: {value: '۱۲۳'}})
        expect(phone).toHaveValue('123')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: title, level: 2})).toBeVisible()
        expect(phone).toHaveAttribute('aria-invalid', 'true')
        expect(phone).toHaveFocus()
        expect(screen.getByText('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.')).toBeVisible()
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: title, level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
    })

    test('requires both owner name and a valid phone, then submits normalized corrected values', async () => {
        render(<Form mode="file" overrides={{ownerName: '   ', ownerPhone: '123'}}/>)
        jump('مرور و ثبت')
        fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'}), {target: {value: '۰۹۱۲۳۴۵۶۷۸۹'}})
        expect(screen.queryByText('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByText('نام و نام خانوادگی مالک را وارد کنید.')).toBeVisible()
        fireEvent.change(screen.getByRole('textbox', {name: 'نام و نام خانوادگی مالک (الزامی)'}), {target: {value: 'مالک نمونه'}})
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ثبت فایل', exact: true}))
        await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('files/', {data: expect.objectContaining({ownerName: 'مالک نمونه', ownerPhone: '09123456789'})}))
    })

    test('editing a file cannot bypass validation with an invalid saved phone', async () => {
        render(<Form mode="file" edit overrides={{ownerPhone: '123'}}/>)
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'اطلاعات مالک', level: 2})).toBeVisible()
        expect(DataProvider.patch).not.toHaveBeenCalled()
        fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'}), {target: {value: '٠٩١٢٣٤٥٦٧٨٩'}})
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('files/37/', {data: expect.objectContaining({ownerPhone: '09123456789'})}))
    })
})

test.each(['file', 'request'] as const)('creates a %s only from final review, keeps the edited value and uses the original endpoint', async mode => {
    render(<Form mode={mode}/>)
    expect(screen.queryByRole('tab')).toBeNull()
    expect(DataProvider.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
    expect(DataProvider.post).not.toHaveBeenCalled()
    jump(mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات')
    fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'توضیحات جدید'}})
    jump('مرور و ثبت')
    expect(screen.getByText('توضیحات جدید')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: mode === 'file' ? 'ثبت فایل' : 'ثبت درخواست', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith(mode === 'file' ? 'files/' : 'requests/', {data: expect.objectContaining({description: 'توضیحات جدید', contractType: 'فروش'})}))
    expect((DataProvider.post as jest.Mock).mock.calls[0][1].data.id).toBeUndefined()
    await waitFor(()=>expect(screen.getByTestId('location')).toHaveTextContent(mode === 'file' ? '/files' : '/requests'))
})

test.each(['file', 'request'] as const)('edits a %s with PATCH, preserves saved fields, and disables an unchanged submission', async mode => {
    render(<Form mode={mode} edit/>)
    expect(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true})).toBeDisabled()
    jump('مرور و ثبت')
    expect(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true})).toBeDisabled()
    jump(mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات')
    expect(screen.getByRole('textbox', {name: 'توضیحات', exact: true})).toHaveValue('توضیحات قبلی')
    fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'ویرایش پرونده'}})
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith(`${mode === 'file' ? 'files' : 'requests'}/37/`, {data: expect.objectContaining({description: 'ویرایش پرونده', ownerName: base.ownerName})}))
    expect(DataProvider.post).not.toHaveBeenCalled()
    await waitFor(()=>expect(screen.getByTestId('location')).toHaveTextContent(mode === 'file' ? '/files' : '/requests'))
})

const editStages = {
    file: ['نوع معامله', 'مشخصات و موقعیت', 'اطلاعات مالی', 'اطلاعات مالک', 'مشخصات فنی', 'تصاویر و توضیحات'],
    request: ['نوع معامله', 'مشخصات و موقعیت', 'متراژ و بودجه', 'مشخصات فنی', 'اطلاعات متقاضی', 'توضیحات'],
}
describe('saving edits without completing the stepper', () => {
    test.each((['file', 'request'] as const).flatMap(mode => editStages[mode].map(stage => ({mode, stage}))))('saves a $mode directly from $stage', async ({mode, stage}) => {
        render(<Form mode={mode} edit/>)
        jump(mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات')
        fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'ویرایش بدون رفتن به مرحله آخر'}})
        jump(stage)
        expect(screen.getByRole('heading', {name: stage, level: 2})).toBeVisible()
        expect(screen.queryByRole('heading', {name: 'مرور و ثبت', level: 2})).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledTimes(1))
        expect(DataProvider.patch).toHaveBeenCalledWith(`${mode === 'file' ? 'files' : 'requests'}/37/`, {data: expect.objectContaining({
            description: 'ویرایش بدون رفتن به مرحله آخر', address: base.address, ownerPhone: base.ownerPhone,
        })})
        expect(DataProvider.post).not.toHaveBeenCalled()
        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(mode === 'file' ? '/files' : '/requests'))
    })

    test.each(['file', 'request'] as const)('keeps quick save out of every creation stage for a %s', mode => {
        render(<Form mode={mode}/>)
        for (const stage of editStages[mode]) {
            jump(stage)
            expect(screen.queryByRole('button', {name: 'ذخیره تغییرات', exact: true})).not.toBeInTheDocument()
            expect(screen.queryByRole('button', {name: mode === 'file' ? 'ثبت فایل' : 'ثبت درخواست', exact: true})).not.toBeInTheDocument()
        }
        expect(DataProvider.patch).not.toHaveBeenCalled()
        expect(DataProvider.post).not.toHaveBeenCalled()
    })

    test('validates owner information from another editing stage before sending a file', () => {
        render(<Form mode="file" edit overrides={{ownerPhone: '123'}}/>)
        fireEvent.change(screen.getByRole('textbox', {name: 'آدرس (الزامی)'}), {target: {value: 'نشانی اصلاح‌شده'}})
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        expect(DataProvider.patch).not.toHaveBeenCalled()
        expect(screen.getByRole('heading', {name: 'اطلاعات مالک', level: 2})).toBeVisible()
        expect(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'})).toHaveFocus()
        expect(screen.getByText('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.')).toBeVisible()
    })

    test('validates requested ranges even when saving from the initial editing stage', () => {
        render(<Form mode="request" edit overrides={{areaFrom: 500, areaTo: 100}}/>)
        jump('نوع معامله')
        fireEvent.click(screen.getByRole('button', {name: 'رهن و اجاره', exact: true}))
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        expect(DataProvider.patch).not.toHaveBeenCalled()
        expect(screen.getByRole('heading', {name: 'متراژ و بودجه', level: 2})).toBeVisible()
        expect(screen.getByRole('textbox', {name: 'حداکثر متراژ (متر)'})).toHaveFocus()
        expect(screen.getByText('حداکثر متراژ نباید کمتر از حداقل باشد.')).toBeVisible()
    })

    test.each(['file', 'request'] as const)('blocks duplicate quick saves, retains a rejected %s edit and retries from the error stage', async mode => {
        let reject!: (reason: unknown) => void
        ;(DataProvider.patch as jest.Mock).mockReturnValueOnce(new Promise((_, no) => {reject = no}))
        render(<Form mode={mode} edit/>)
        jump(mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات')
        fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'متن حفظ‌شده'}})
        jump('مشخصات و موقعیت')
        const save = screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true})
        fireEvent.click(save); fireEvent.click(save)
        expect(DataProvider.patch).toHaveBeenCalledTimes(1)
        expect(screen.getByRole('button', {name: 'در حال ذخیره…', exact: true})).toBeDisabled()
        expect(screen.getByRole('button', {name: 'مرحلهٔ بعد', exact: true})).toBeDisabled()
        await act(async () => reject({response: {status: 400, data: {errors: {description: ['توضیحات را اصلاح کنید.']}}}}))
        expect(await screen.findByRole('heading', {name: mode === 'file' ? 'تصاویر و توضیحات' : 'توضیحات', level: 2})).toBeVisible()
        expect(screen.getByRole('textbox', {name: 'توضیحات', exact: true})).toHaveValue('متن حفظ‌شده')
        fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات', exact: true}), {target: {value: 'متن اصلاح‌شده'}})
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledTimes(2))
        expect((DataProvider.patch as jest.Mock).mock.calls[1][1].data.description).toBe('متن اصلاح‌شده')
        expect(DataProvider.post).not.toHaveBeenCalled()
    })

    test('preserves existing images and sends new uploads when quick-saving a file', async () => {
        const image = new File(['preview'], 'quick-save.png', {type: 'image/png'})
        render(<Form mode="file" edit images={['/media/existing.webp', image]}/>)
        fireEvent.change(screen.getByRole('textbox', {name: 'آدرس (الزامی)'}), {target: {value: 'نشانی به‌روزشده'}})
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledTimes(1))
        const [endpoint, {data}] = (DataProvider.patch as jest.Mock).mock.calls[0]
        expect((DataProvider.patch as jest.Mock).mock.calls[0][1].timeout).toBe(300000)
        expect(endpoint).toBe('files/37/')
        expect(data).toBeInstanceOf(FormData)
        expect(JSON.parse(data.get('payload') as string)).toMatchObject({images: ['/media/existing.webp'], address: 'نشانی به‌روزشده'})
        expect(data.getAll('images')).toEqual([image])
    })
})

test.each([false,true])('a rejected save returns to the relevant step and permits retry (wrapped response: %s)', async wrapped => {
    let reject!: (reason: unknown) => void
    ;(DataProvider.post as jest.Mock).mockReturnValueOnce(new Promise((_, no) => {reject = no}))
    render(<Form mode="file"/>)
    jump('مرور و ثبت')
    const save = screen.getByRole('button', {name: 'ثبت فایل', exact: true})
    fireEvent.click(save); fireEvent.click(save)
    expect(DataProvider.post).toHaveBeenCalledTimes(1)
    await act(async () => reject({response: {status: 400, data: wrapped?{data:{ownerPhone:['شماره موبایل معتبر وارد کنید.']}}:{ownerPhone:['شماره موبایل معتبر وارد کنید.']}}}))
    expect(await screen.findByRole('heading', {name: 'اطلاعات مالک', level: 2})).toBeVisible()
    expect(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'})).toHaveValue(base.ownerPhone)
    fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'}), {target: {value: '۰۹۱۲۳۴۵۶۷۸۹'}})
    expect(screen.queryByText('شماره موبایل معتبر وارد کنید.')).not.toBeInTheDocument()
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت فایل', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledTimes(2))
    expect((DataProvider.post as jest.Mock).mock.calls[1][1].data.ownerPhone).toBe('09123456789')
})

test('mixed saved and newly selected images survive review and use the existing multipart payload', async () => {
    const image = new File(['preview'], 'new-image.png', {type: 'image/png'})
    render(<Form mode="file" images={['/media/existing.webp', image]}/>)
    jump('تصاویر و توضیحات'); jump('مشخصات و موقعیت'); jump('مرور و ثبت')
    expect(screen.getByRole('img', {name: 'تصویر ملک 1'})).toHaveAttribute('src', '/media/existing.webp')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت فایل', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalled())
    const payload = (DataProvider.post as jest.Mock).mock.calls[0][1].data as FormData
    expect((DataProvider.post as jest.Mock).mock.calls[0][1].timeout).toBe(300000)
    expect(payload).toBeInstanceOf(FormData)
    expect(JSON.parse(payload.get('payload') as string).images).toEqual(['/media/existing.webp'])
    expect(payload.getAll('images')).toEqual([image])
})

test('ordinary request creation keeps the pending-review publication state', async () => {
    render(<Form mode="request" role="user"/>)
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ارسال برای بررسی', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('requests/', {data: expect.objectContaining({publicationStatus: 'pending'})}))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/assignments'))
})

test('a disabled referral inbox keeps ordinary request submissions on the requests page', async () => {
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS, features: {...SETTINGS_DEFAULTS.features, assignments: false}}})
    render(<Form mode="request" role="user"/>)
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ارسال برای بررسی', exact: true}))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/requests'))
})

function OwnerForm({overrides = {}}: {overrides?: Partial<PropertyType>}) {
    const [property,setProperty] = useState<any>({...base, ownerName:undefined, ownerPhone:undefined, ...overrides})
    return <MemoryRouter><CurrentUserContext.Provider value={{user:{role:'user',first_name:'مالک',last_name:'تست',phone:'09120000009'} as any,setUser:jest.fn()}}>
        <OwnersRequestCreate data={property} setData={setProperty}/><Location/>
    </CurrentUserContext.Provider></MemoryRouter>
}
test('owner submissions and edits keep the longer timeout when photos are present', async () => {
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
    render(<OwnerForm overrides={{images:[new File(['image'], 'photo.jpg', {type:'image/jpeg'})]}}/>)
    fireEvent.click(screen.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/owner-submissions/',expect.any(FormData),{timeout:300000}))
    await screen.findByText('پیش‌نویس روی حساب شما ذخیره شد.')
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button',{name:'ارسال برای بررسی',exact:true}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('files/51/',expect.any(FormData),{timeout:300000}))
})
test('owner draft keeps server image URLs so the final submission does not upload the same photos again', async () => {
    const savedImage='https://mlkino.com/media/properties/saved.webp'
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{id:51,images:[savedImage]}}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:{data:{id:51,images:[savedImage]}}})
    render(<OwnerForm overrides={{images:[new File(['image'], 'photo.jpg', {type:'image/jpeg'})]}}/>)
    fireEvent.click(screen.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}))
    await screen.findByText('پیش‌نویس روی حساب شما ذخیره شد.')
    jump('مرور و ثبت')
    expect(screen.getByRole('img',{name:'تصویر ملک 1'})).toHaveAttribute('src',savedImage)
    fireEvent.click(screen.getByRole('button',{name:'ارسال برای بررسی',exact:true}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('files/51/',expect.objectContaining({images:[savedImage],publicationStatus:'pending'})))
})
test('owner can save a draft and submit the same record using profile contact details', async () => {
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
    render(<OwnerForm/>)
    fireEvent.click(screen.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/owner-submissions/',expect.objectContaining({publicationStatus:'draft',ownerName:'مالک تست',ownerPhone:'09120000009'})))
    await screen.findByText('پیش‌نویس روی حساب شما ذخیره شد.')
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button',{name:'ارسال برای بررسی',exact:true}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('files/51/',expect.objectContaining({publicationStatus:'pending',ownerPhone:'09120000009'})))
    await waitFor(()=>expect(screen.getByTestId('location')).toHaveTextContent('/assignments'))
})

describe('all required stages', () => {
    test.each([
        ['file', 'city', 'مشخصات و موقعیت', 'شهر را انتخاب کنید.'],
        ['request', 'city', 'مشخصات و موقعیت', 'شهر را انتخاب کنید.'],
        ['file', 'area', 'اطلاعات مالی', 'متراژ را وارد کنید.'],
        ['file', 'totalPrice', 'اطلاعات مالی', 'قیمت کل را وارد کنید.'],
        ['file', 'ownerName', 'اطلاعات مالک', 'نام و نام خانوادگی مالک را وارد کنید.'],
        ['file', 'ownerPhone', 'اطلاعات مالک', 'شماره موبایل مالک را وارد کنید.'],
    ])('%s blocks missing %s before review', (mode, key, heading, message) => {
        render(<Form mode={mode as 'file' | 'request'} overrides={{[key]: '   '} as Partial<PropertyType>}/>)
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: heading, level: 2})).toBeVisible()
        expect(screen.getByText(message)).toBeVisible()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: heading, level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
    })

    test('validates each stage on Next, permits correction and preserves previous values', () => {
        render(<Form mode="file" overrides={{area: undefined, totalPrice: undefined, ownerName: '', ownerPhone: ''}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'اطلاعات مالی', level: 2})).toBeVisible()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        const area = screen.getByRole('textbox', {name: 'متراژ (الزامی)'})
        expect(area).toHaveAttribute('aria-invalid', 'true')
        expect(area).toHaveFocus()
        fireEvent.change(area, {target: {value: '90'}})
        fireEvent.change(screen.getByRole('textbox', {name: 'قیمت کل (الزامی)'}), {target: {value: '9000000'}})
        expect(screen.queryByText('متراژ را وارد کنید.')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'اطلاعات مالک', level: 2})).toBeVisible()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByText('نام و نام خانوادگی مالک را وارد کنید.')).toBeVisible()
        fireEvent.change(screen.getByRole('textbox', {name: 'نام و نام خانوادگی مالک (الزامی)'}), {target: {value: 'مالک نمونه'}})
        fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل (الزامی)'}), {target: {value: '09120000000'}})
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
        jump('اطلاعات مالی')
        expect(screen.getByRole('textbox', {name: 'متراژ (الزامی)'})).toHaveValue('90')
    })

    test('owner draft save remains available before required fields are filled', async () => {
        ;(api.post as jest.Mock).mockResolvedValue({data:{data:{id:51}}})
        render(<OwnerForm overrides={{address: '', city: '', area: undefined, totalPrice: undefined}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره پیش‌نویس', exact: true}))
        await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/owner-submissions/', expect.objectContaining({publicationStatus: 'draft'})))
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
    })

    test.each(['file', 'request'] as const)('uses configured required county in %s and focuses its input', mode => {
        ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS,
            recordForms: {config: {[mode]: {'*': {builtins: {county: {required: true}}}}}}}})
        render(<Form mode={mode} overrides={{county: ''}}/>)
        jump('مرور و ثبت')
        expect(screen.getByText('شهرستان را انتخاب کنید.')).toBeVisible()
        const county = screen.getByRole('combobox', {name: 'شهرستان'})
        expect(county).toBeRequired()
        expect(county).toHaveAttribute('aria-invalid', 'true')
        expect(county).toHaveFocus()
    })

    test('changing to full deposit stops requiring the hidden monthly rent field', () => {
        render(<Form mode="file" overrides={{contractType: 'رهن و اجاره', mortgagePrice: undefined, monthlyRent: undefined}}/>)
        jump('مرور و ثبت')
        expect(screen.getByText('قیمت رهن را وارد کنید.')).toBeVisible()
        expect(screen.getByText('اجاره ماهانه را وارد کنید.')).toBeVisible()
        fireEvent.mouseDown(screen.getByRole('combobox', {name: 'نوع وضعیت بودجه'}))
        fireEvent.click(screen.getByRole('option', {name: 'رهن کامل'}))
        expect(screen.queryByRole('textbox', {name: 'اجاره ماهانه'})).not.toBeInTheDocument()
        fireEvent.change(screen.getByRole('textbox', {name: 'قیمت رهن'}), {target: {value: '1000000'}})
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })

    test('per-floor pricing validates the technical step without blocking the financial step', () => {
        render(<Form mode="file" overrides={{propertyType: 'ساختمان یکجا', totalPrice: undefined, totalFloor: 2,
            technical: {priceMode: 'floor', floorPrices: [500, null]}}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.queryByRole('textbox', {name: 'قیمت کل (الزامی)'})).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'اطلاعات مالک', level: 2})).toBeVisible()
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات فنی', level: 2})).toBeVisible()
        expect(screen.getByText('قیمت همهٔ طبقات را وارد کنید.')).toBeVisible()
        const prices = screen.getAllByRole('spinbutton', {name: /قیمت طبقه/})
        expect(prices[1]).toHaveAttribute('aria-invalid', 'true')
        fireEvent.change(prices[1], {target: {value: '700'}})
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })
})


test('review calculates valid per-floor totals and preserves zero and false custom values', async()=>{
 const zero={id:'field_0000000000000041',label:'مقدار صفر',type:'integer',section:'technical',options:[],hint:'',unit:''}
 const flag={id:'field_0000000000000042',label:'تأیید مدرک',type:'boolean',section:'technical',options:[],hint:'',unit:''}
 ;(usePanelSettings as jest.Mock).mockReturnValue({settings:{...SETTINGS_DEFAULTS,recordForms:{config:{file:{'*':{fields:[zero,flag]}}}}}})
 render(<Form mode="file" overrides={{propertyType:'ساختمان یکجا',area:100,totalFloor:2,totalPrice:0,technical:{priceMode:'floor',floorPrices:[500,700]},technicalCustomInput:{'ساختمان یکجا':{[zero.id]:0,[flag.id]:false}}}}/>)
 jump('مرور و ثبت')
 expect(screen.getByText((1200).toLocaleString('fa-IR'))).toBeVisible()
 expect(screen.getByText('۰')).toBeVisible()
 expect(screen.getByText('خیر')).toBeVisible()
})

describe('required base fields (BUG-06)', () => {
    test.each([['agency', 'فروش'], ['agency', 'رهن و اجاره'], ['expert', 'فروش'], ['expert', 'رهن و اجاره']])('%s cannot advance or jump to review without a property type and address (%s)', (role, contractType) => {
        render(<Form mode="file" role={role} overrides={{contractType, propertyType: '', address: '   '}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
        expect(screen.getByText('نوع ملک را انتخاب کنید.')).toBeVisible()
        expect(screen.getByText('آدرس را وارد کنید.')).toBeVisible()
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
        expect(screen.queryByRole('button', {name: 'ثبت فایل', exact: true})).not.toBeInTheDocument()
        expect(DataProvider.post).not.toHaveBeenCalled()
    })

    test('correcting missing fields clears the errors and permits continuing with the entered values', async () => {
        render(<Form mode="file" overrides={{propertyType: '', address: ''}}/>)
        jump('مرور و ثبت')
        fireEvent.mouseDown(screen.getByRole('combobox', {name: 'نوع ملک (الزامی)'}))
        fireEvent.click(screen.getByRole('option', {name: 'آپارتمان'}))
        expect(screen.queryByText('نوع ملک را انتخاب کنید.')).not.toBeInTheDocument()
        const address = screen.getByRole('textbox', {name: 'آدرس (الزامی)'})
        expect(address).toHaveAttribute('aria-invalid', 'true')
        fireEvent.change(address, {target: {value: 'خیابان نمونه، پلاک ۱۲'}})
        expect(address).toHaveAttribute('aria-invalid', 'false')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByRole('heading', {name: 'اطلاعات مالی', level: 2})).toBeVisible()
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ثبت فایل', exact: true}))
        await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('files/', {data: expect.objectContaining({propertyType: 'آپارتمان', address: 'خیابان نمونه، پلاک ۱۲'})}))
    })

    test('jumping directly from contract selection cannot bypass the base fields', () => {
        render(<Form mode="file" overrides={{contractType: '', propertyType: '', address: ''}}/>)
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'نوع معامله', level: 2})).toBeVisible()
        fireEvent.click(screen.getByRole('button', {name: 'فروش', exact: true}))
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
        expect(screen.getByText('آدرس را وارد کنید.')).toBeVisible()
        jump('نوع معامله')
        expect(screen.getByRole('heading', {name: 'نوع معامله', level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
    })

    test('editing an existing file cannot clear its address and proceed to review', () => {
        render(<Form mode="file" edit/>)
        jump('مرور و ثبت')
        jump('مشخصات و موقعیت')
        fireEvent.change(screen.getByRole('textbox', {name: 'آدرس (الزامی)'}), {target: {value: '\n\t '}})
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مشخصات و موقعیت', level: 2})).toBeVisible()
        expect(screen.getByText('آدرس را وارد کنید.')).toBeVisible()
        expect(DataProvider.patch).not.toHaveBeenCalled()
    })

    test.each([{required: false}, {hidden: true}])('respects administrator overrides: %j', override => {
        ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS,
            recordForms: {config: {file: {'*': {builtins: {propertyType: override, address: {...override, hint: 'راهنمای آدرس'}}}}}}}})
        render(<Form mode="file" overrides={{propertyType: '', address: ''}}/>)
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
        expect(screen.queryByText('آدرس را وارد کنید.')).not.toBeInTheDocument()
    })

    test('a configured hint cannot hide the required-field error', () => {
        ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS,
            recordForms: {config: {file: {'آپارتمان': {builtins: {address: {hint: 'نشانی دقیق ملک'}}}}}}}})
        render(<Form mode="file" overrides={{address: ''}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByText('آدرس را وارد کنید.')).toBeVisible()
        expect(screen.getByRole('textbox', {name: 'آدرس (الزامی)'})).toHaveFocus()
    })

    test('requests require their property type but do not require a file address', () => {
        render(<Form mode="request" overrides={{propertyType: '', address: ''}}/>)
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.getByText('نوع ملک را انتخاب کنید.')).toBeVisible()
        expect(screen.queryByText('آدرس را وارد کنید.')).not.toBeInTheDocument()
        fireEvent.mouseDown(screen.getByRole('combobox', {name: 'نوع ملک (الزامی)'}))
        fireEvent.click(screen.getByRole('option', {name: 'آپارتمان'}))
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })
})

describe('BUG-27 applicant validation and corrected server errors', () => {
    test.each(['agency', 'expert', 'user'].flatMap(role => ['فروش', 'رهن و اجاره'].map(contractType => [role, contractType])))('%s cannot leave applicant step with an invalid mobile for %s', (role, contractType) => {
        render(<Form mode="request" role={role} overrides={{customerPhone: '123', contractType}}/>)
        jump('اطلاعات متقاضی')
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        const phone = screen.getByRole('textbox', {name: 'شماره موبایل'})
        expect(phone).toHaveFocus()
        expect(phone).toHaveAttribute('aria-invalid', 'true')
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'اطلاعات متقاضی', level: 2})).toBeVisible()
        expect(DataProvider.post).not.toHaveBeenCalled()
        fireEvent.change(phone, {target: {value: '۰۹۱۲۳۴۵۶۷۸۹'}})
        expect(phone).toHaveAttribute('aria-invalid', 'false')
        jump('مرور و ثبت')
        expect(screen.getByRole('heading', {name: 'مرور و ثبت', level: 2})).toBeVisible()
    })
    test('quick-saving an edited request also validates the applicant before PATCH', () => {
        render(<Form mode="request" edit overrides={{customerPhone: '123'}}/>)
        jump('اطلاعات متقاضی')
        fireEvent.change(screen.getByRole('textbox', {name: 'نام و نام خانوادگی خریدار'}), {target: {value: 'نام تازه'}})
        fireEvent.click(screen.getByRole('button', {name: 'ذخیره تغییرات', exact: true}))
        expect(screen.getByRole('textbox', {name: 'شماره موبایل'})).toHaveAttribute('aria-invalid', 'true')
        expect(DataProvider.patch).not.toHaveBeenCalled()
    })
    test.each([false, true])('clears only a corrected server field error (wrapped: %s)', async wrapped => {
        const message = 'شماره متقاضی در سرور پذیرفته نشد.'
        const errors = {customerPhone: [message]}
        ;(DataProvider.post as jest.Mock).mockRejectedValueOnce({response: {status: 400, data: wrapped ? {data: {errors}} : errors}})
        render(<Form mode="request" overrides={{customerPhone: '09120000000'}}/>)
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ثبت درخواست', exact: true}))
        await screen.findByRole('heading', {name: 'اطلاعات متقاضی', level: 2})
        expect(screen.getAllByText(message).length).toBeGreaterThan(0)
        fireEvent.change(screen.getByRole('textbox', {name: 'نام و نام خانوادگی خریدار'}), {target: {value: 'نام اصلاح‌شده'}})
        expect(screen.getAllByText(message).length).toBeGreaterThan(0)
        fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل'}), {target: {value: '09123456789'}})
        expect(screen.queryByText(message)).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
        expect(screen.queryByText(message)).not.toBeInTheDocument()
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ثبت درخواست', exact: true}))
        await waitFor(() => expect(DataProvider.post).toHaveBeenCalledTimes(2))
        expect((DataProvider.post as jest.Mock).mock.calls[1][1].data.customerPhone).toBe('09123456789')
    })
    test('retains other server errors until their own fields change', async () => {
        ;(DataProvider.post as jest.Mock).mockRejectedValueOnce({response: {status: 400, data: {errors: {
            customerPhone: ['خطای شماره متقاضی'], customerName: ['خطای نام متقاضی'],
        }}}})
        render(<Form mode="request" overrides={{customerPhone: '09120000000', customerName: 'نام قبلی'}}/>)
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button', {name: 'ثبت درخواست', exact: true}))
        await screen.findByRole('heading', {name: 'اطلاعات متقاضی', level: 2})
        fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل'}), {target: {value: '09123456789'}})
        expect(screen.queryByText('خطای شماره متقاضی')).not.toBeInTheDocument()
        expect(screen.getAllByText('خطای نام متقاضی').length).toBeGreaterThan(0)
        fireEvent.change(screen.getByRole('textbox', {name: 'نام و نام خانوادگی خریدار'}), {target: {value: 'نام جدید'}})
        expect(screen.queryByText('خطای نام متقاضی')).not.toBeInTheDocument()
    })
})

test('BUG-27 clears a non-field rejection on editing without resurrecting it on reverting', async () => {
    ;(DataProvider.post as jest.Mock).mockRejectedValueOnce({response: {status: 400, data: {non_field_errors: ['خطای عمومی ثبت']}}})
    render(<Form mode="request" overrides={{customerPhone: '09120000000'}}/>)
    jump('مرور و ثبت')
    fireEvent.click(screen.getByRole('button', {name: 'ثبت درخواست', exact: true}))
    expect(await screen.findByText('خطای عمومی ثبت')).toBeVisible()
    jump('اطلاعات متقاضی')
    const phone = screen.getByRole('textbox', {name: 'شماره موبایل'})
    fireEvent.change(phone, {target: {value: '09123456789'}})
    expect(screen.queryByText('خطای عمومی ثبت')).not.toBeInTheDocument()
    fireEvent.change(phone, {target: {value: '09120000000'}})
    expect(screen.queryByText('خطای عمومی ثبت')).not.toBeInTheDocument()
})


describe('professional file publication', () => {
    test.each([['agency','فروش'],['agency','رهن و اجاره'],['expert','فروش'],['expert','رهن و اجاره']])('%s submits an explicit public choice for %s',async(role,contractType)=>{
        render(<Form mode="file" role={role} overrides={{contractType,mortgagePrice:100000000,monthlyRent:0,status:'فعال'}}/>)
        jump('مرور و ثبت')
        expect(screen.getByText('منتشرشده',{selector:'dd'})).toBeVisible()
        expect(screen.getByText(/پس از ذخیره، فایل در لندینگ منتشر می‌شود/)).toBeVisible()
        fireEvent.click(screen.getByRole('button',{name:'ثبت فایل',exact:true}))
        await waitFor(()=>expect(DataProvider.post).toHaveBeenCalledWith('files/',{data:expect.objectContaining({publicationStatus:'published'})}))
    })

    test('publication choice is visible outside collapsed additional fields and can opt out',async()=>{
        render(<Form mode="file" overrides={{status:'فعال'}}/>)
        jump('مشخصات و موقعیت')
        const field=screen.getByRole('combobox',{name:'وضعیت انتشار'})
        expect(field).toBeVisible()
        expect(field).toHaveTextContent('منتشرشده')
        fireEvent.mouseDown(field)
        fireEvent.click(screen.getByRole('option',{name:'پیش‌نویس'}))
        jump('مرور و ثبت')
        expect(screen.getByText('پیش‌نویس',{selector:'dd'})).toBeVisible()
        fireEvent.click(screen.getByRole('button',{name:'ثبت فایل',exact:true}))
        await waitFor(()=>expect(DataProvider.post).toHaveBeenCalledWith('files/',{data:expect.objectContaining({publicationStatus:'draft',status:'فعال'})}))
    })

    test('explicit draft is preserved even when business status is active',async()=>{
        render(<Form mode="file" overrides={{publicationStatus:'draft',status:'فعال'}}/>)
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button',{name:'ثبت فایل',exact:true}))
        await waitFor(()=>expect(DataProvider.post).toHaveBeenCalledWith('files/',{data:expect.objectContaining({publicationStatus:'draft'})}))
    })

    test('expert without publish permission defaults to draft and cannot select published',()=>{
        render(<Form mode="file" role="expert" permissions={{can_publish:false}}/>)
        jump('مشخصات و موقعیت')
        const field=screen.getByRole('combobox',{name:'وضعیت انتشار'})
        expect(field).toHaveTextContent('پیش‌نویس')
        fireEvent.mouseDown(field)
        expect(screen.queryByRole('option',{name:'منتشرشده'})).not.toBeInTheDocument()
        expect(screen.getByRole('option',{name:'پیش‌نویس'})).toBeVisible()
    })

    test('editing a draft can explicitly publish it through the normal save',async()=>{
        render(<Form mode="file" edit overrides={{publicationStatus:'draft',publication_state:'draft'}}/>)
        jump('مشخصات و موقعیت')
        fireEvent.mouseDown(screen.getByRole('combobox',{name:'وضعیت انتشار'}))
        fireEvent.click(screen.getByRole('option',{name:'منتشرشده'}))
        fireEvent.click(screen.getByRole('button',{name:'ذخیره تغییرات',exact:true}))
        await waitFor(()=>expect(DataProvider.patch).toHaveBeenCalledWith('files/37/',{data:expect.objectContaining({publicationStatus:'published'})}))
    })

    test('existing draft is never switched to public merely by opening edit',()=>{
        render(<Form mode="file" edit overrides={{publicationStatus:'draft',publication_state:'draft'}}/>)
        jump('مشخصات و موقعیت')
        expect(screen.getByRole('combobox',{name:'وضعیت انتشار'})).toHaveTextContent('پیش‌نویس')
        expect(DataProvider.patch).not.toHaveBeenCalled()
    })

    test('expert without publication permission cannot withdraw an already public file',()=>{
        render(<Form mode="file" role="expert" permissions={{can_publish:false}} edit overrides={{publicationStatus:'published',publication_state:'published'}}/>)
        jump('مشخصات و موقعیت')
        expect(screen.getByRole('combobox',{name:'وضعیت انتشار'})).toHaveAttribute('aria-disabled','true')
    })

    test('a hidden publication field does not silently publish the file',async()=>{
        ;(usePanelSettings as jest.Mock).mockReturnValue({settings:{...SETTINGS_DEFAULTS,recordForms:{config:{file:{'*':{builtins:{publicationStatus:{hidden:true}}}}}}}})
        render(<Form mode="file"/>)
        jump('مشخصات و موقعیت')
        expect(screen.queryByRole('combobox',{name:'وضعیت انتشار'})).not.toBeInTheDocument()
        jump('مرور و ثبت')
        fireEvent.click(screen.getByRole('button',{name:'ثبت فایل',exact:true}))
        await waitFor(()=>expect(DataProvider.post).toHaveBeenCalled())
        expect((DataProvider.post as jest.Mock).mock.calls[0][1].data).not.toHaveProperty('publicationStatus')
    })
})
