import {useState} from 'react'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import DashboardReferenceSearch from './DashboardReferenceSearch'
import {AD_AMENITIES_OPTIONS, BUILD_YEAR_OPTIONS, LAND_USE_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import api from '../../Core/Request'
import type {SearchValues} from './DashboardSearch'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn()}}))
beforeEach(() => {
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockImplementation((_resource, options) => {
        const names = options?.params?.level === 'district' ? ['منطقه ۱'] : options?.params?.level === 'neighborhood' ? ['محله نمونه'] : ['قم', 'تهران']
        return Promise.resolve({data: {data: {results: names.map(name => ({name}))}}})
    })
})
function Form({initial = {}}: {initial?: SearchValues}) {
    const [values, setValues] = useState(initial)
    return <><DashboardReferenceSearch values={values} onChange={setValues} onSearch={jest.fn()} allowOffice offices={[{id: '2', name: 'دفتر نمونه'}]}/><output data-testid="filters">{JSON.stringify(values)}</output></>
}
const filters = () => JSON.parse(screen.getByTestId('filters').textContent!)
async function choose(label: string, value: string, query = value) {
    const input = screen.getByRole('combobox', {name: label, exact: true})
    fireEvent.change(input, {target: {value: query}})
    fireEvent.click(await screen.findByRole('option', {name: value, exact: true}))
}

test('changing property type clears incompatible land and technical filters while preserving independent choices', async () => {
    render(<Form initial={{propertyType: 'زمین', landUse: LAND_USE_OPTIONS[0], 'technical.hasPermit': 'true', amenities: 'آسانسور', sort: 'price_desc'}}/>)
    await choose('نوع ملک', 'آپارتمان')
    expect(filters()).toEqual({propertyType: 'آپارتمان', landUse: '', amenities: 'آسانسور', sort: 'price_desc'})
    expect(screen.queryByRole('combobox', {name: 'کاربری زمین'})).toBeNull()
    fireEvent.change(screen.getByRole('textbox', {name: 'قیمت از (تومان)'}), {target: {value: '۱۲۳۴'}})
    fireEvent.change(screen.getByRole('textbox', {name: 'شماره طبقه'}), {target: {value: '−۲'}})
    expect(filters()).toMatchObject({priceFrom: '1234', floor: '-2', amenities: 'آسانسور'})
})

test('changing a parent location resets dependent geography and office without losing the price range', async () => {
    render(<Form initial={{province: 'قم', city: 'قم', district: 'منطقه ۱', neighborhood: 'محله نمونه', office: '2', priceFrom: '1000'}}/>)
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    await choose('استان', 'تهران')
    expect(filters()).toMatchObject({province: 'تهران', county: '', city: '', district: '', neighborhood: '', office: '', priceFrom: '1000'})
    expect((screen.getByRole('combobox', {name: 'منطقه'}) as HTMLInputElement).disabled).toBe(true)
})

test('multi-select amenities coexist with quick checkboxes and construction-year values remain API-compatible', async () => {
    const extra = AD_AMENITIES_OPTIONS.find(value => !['آسانسور', 'انباری', 'بالکن'].includes(value))!
    render(<Form initial={{amenities: 'آسانسور'}}/>)
    await choose('امکانات', extra)
    fireEvent.keyDown(screen.getByRole('combobox', {name: 'امکانات'}), {key: 'Escape'})
    fireEvent.click(screen.getByRole('checkbox', {name: 'بالکن'}))
    expect(filters().amenities.split('|')).toEqual(expect.arrayContaining(['آسانسور', 'بالکن', extra]))
    fireEvent.click(screen.getByRole('checkbox', {name: 'آسانسور'}))
    expect(filters().amenities.split('|')).toEqual(expect.arrayContaining(['بالکن', extra]))
    expect(filters().amenities.split('|')).not.toContain('آسانسور')
    const year = BUILD_YEAR_OPTIONS[0]
    await choose('سال ساخت', Number(year).toLocaleString('fa-IR', {useGrouping: false}), year)
    expect(filters().buildYear).toBe(year)
    fireEvent.click(screen.getByRole('button', {name: 'خرید و فروش'}))
    expect(filters().contractType).toBe('فروش')
    fireEvent.click(screen.getByRole('button', {name: 'خرید و فروش'}))
    expect(filters().contractType).toBe('')
})
