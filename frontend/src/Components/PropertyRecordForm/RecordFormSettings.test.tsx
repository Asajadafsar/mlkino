import {MemoryRouter} from 'react-router-dom'
import '@testing-library/jest-dom'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {useState} from 'react'
import {webcrypto} from 'crypto'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import type {FormField, FormKind} from '../../Core/RecordFormTypes'
import api from '../../Core/Request'
import {SETTINGS_DEFAULTS} from '../../Pages/Settings/defaults'
import RecordFormSettings from '../../Pages/Settings/RecordFormSettings'
import {PropertyRecordForm} from './PropertyRecordForm'
import {recordPayload} from './payload'
import type {PropertyType} from './types'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn()}}))
jest.mock('../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))

const nationalCode: FormField = {
    id: 'field_0000000000000041', label: 'کد ملی متقاضی', type: 'nationalCode', section: 'applicant',
    options: [], hint: 'ده رقم', unit: '',
}
const currency: FormField = {
    id: 'field_0000000000000042', label: 'هزینهٔ کارشناسی', type: 'currency', section: 'financial',
    options: [], hint: '', unit: '',
}
const configuration = {
    file: {'*': {builtins: {description: {label: 'معرفی ملک', input: 'text' as const}, internalNote: {hidden: true}}}},
    request: {'آپارتمان': {builtins: {city: {label: 'شهر مقصد'}}, fields: [nationalCode, currency]}},
}

function Form({mode}: {mode: FormKind}) {
    const [property, setProperty] = useState({contractType: 'فروش', propertyType: 'آپارتمان', province: 'قم', county: 'قم', city: 'قم', address: 'نشانی نمونه',
        area: 90, totalPrice: 9000000, ownerName: 'مالک نمونه', ownerPhone: '09120000000'} as PropertyType)
    return <MemoryRouter>
        <PropertyRecordForm mode={mode} property={property} setProperty={setProperty} resource={mode === 'file' ? 'files' : 'requests'}/>
        <div data-testid="payload">{JSON.stringify(recordPayload(property))}</div>
    </MemoryRouter>
}

beforeEach(() => {
    Object.defineProperty(globalThis, 'crypto', {value: webcrypto, configurable: true})
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: []}}})
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS, recordForms: {config: configuration}}})
})

test('applies separate built-in overrides and renders typed custom values in request steps', async () => {
    const view = render(<Form mode="file"/>)
    fireEvent.click(screen.getByRole('button', {name: /^مرحله.*تصاویر و توضیحات/}))
    expect(screen.getByRole('textbox', {name: 'معرفی ملک'}).tagName).toBe('INPUT')
    expect(screen.queryByRole('textbox', {name: 'یادداشت داخلی'})).not.toBeInTheDocument()
    view.unmount()

    render(<Form mode="request"/>)
    expect(screen.getByRole('combobox', {name: 'شهر مقصد'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /^مرحله.*متراژ و بودجه/}))
    fireEvent.change(screen.getByRole('textbox', {name: 'هزینهٔ کارشناسی (تومان)'}), {target: {value: '۱۲۳۴۵'}})
    expect(screen.queryByRole('textbox', {name: 'کد ملی متقاضی'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /^مرحله.*اطلاعات متقاضی/}))
    fireEvent.change(screen.getByRole('textbox', {name: 'کد ملی متقاضی'}), {target: {value: '۰۰۱۳۵۴۷۹۶۸'}})
    expect(JSON.parse(screen.getByTestId('payload').textContent!)).toMatchObject({
        technicalCustomInput: {[currency.id]: '12345', [nationalCode.id]: '0013547968'},
    })
    fireEvent.click(screen.getByRole('button', {name: /^مرحله.*توضیحات/}))
    expect(screen.getByRole('textbox', {name: 'توضیحات'}).tagName).toBe('TEXTAREA')
    expect(screen.getByRole('textbox', {name: 'یادداشت داخلی'})).toBeInTheDocument()
})

function SettingsEditor() {
    const [settings, setSettings] = useState(SETTINGS_DEFAULTS)
    return <>
        <RecordFormSettings settings={settings} setSettings={setSettings}/>
        <div data-testid="config">{JSON.stringify(settings.recordForms.config)}</div>
    </>
}

function choose(label: string, value: string) {
    fireEvent.mouseDown(screen.getByRole('combobox', {name: label}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: value}))
}

test('superadmin editor edits a built-in and adds or removes a field in a separate form', () => {
    render(<SettingsEditor/>)
    fireEvent.click(screen.getByRole('button', {name: 'آدرس ضروری'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'عنوان پیش‌فرض'}), {target: {value: 'نشانی دقیق ملک'}})
    expect(screen.getByRole('checkbox', {name: 'نمایش در فرم'})).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', {name: 'مقدار الزامی است'}))
    choose('قالب ورودی', 'متن کوتاه')
    choose('فرم', 'ثبت درخواست')
    choose('مرحله', 'اطلاعات متقاضی')
    fireEvent.click(screen.getByRole('button', {name: 'افزودن فیلد'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'عنوان فیلد'}), {target: {value: 'کد ملی'}})
    choose('نوع ورودی', 'کد ملی ایران')
    const config = () => JSON.parse(screen.getByTestId('config').textContent!)
    expect(config().file['*'].builtins.address).toEqual({label: 'نشانی دقیق ملک', input: 'text', required: false})
    expect(config().request['*'].fields).toMatchObject([{label: 'کد ملی', type: 'nationalCode', section: 'applicant'}])
    fireEvent.click(screen.getByRole('button', {name: 'حذف فیلد'}))
    expect(config().request['*'].fields).toEqual([])
})
