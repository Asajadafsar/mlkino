import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen} from '@testing-library/react'
import {FinancialStep} from './FinancialStep'
import type {PropertyType, RecordMode} from '../types'

const initial = {contractType: 'فروش', propertyType: 'آپارتمان', area: 100, totalPrice: 10000000, pricePerMeter: 100000} as PropertyType
function Form({overrides = {}, mode = 'file'}: {overrides?: Partial<PropertyType>; mode?: RecordMode}) {
    const [property, setProperty] = useState({...initial, ...overrides})
    const [visible, setVisible] = useState(true)
    return <><button onClick={() => setVisible(value => !value)}>تغییر مرحله</button>
        {visible && <FinancialStep property={property} setProperty={setProperty} resource="files" mode={mode}/>}
        <output data-testid="values">{JSON.stringify(property)}</output></>
}
const values = () => JSON.parse(screen.getByTestId('values').textContent!)
const input = (label: string) => screen.getByRole('textbox', {name: label})
const change = (label: string, value: string) => fireEvent.change(input(label), {target: {value}})

test.each(['0', ''])('invalid area %j clears the derived price, preserves total and recalculates on recovery', area => {
    render(<Form/>)
    change('قیمت کل (الزامی)', '20000000')
    expect(values().pricePerMeter).toBe(200000)
    change('متراژ (الزامی)', area)
    expect(input('قیمت متری')).toHaveValue('')
    expect(input('قیمت متری')).toBeDisabled()
    expect(values().pricePerMeter).toBeUndefined()
    expect(Number(values().totalPrice)).toBe(20000000)
    change('متراژ (الزامی)', '200')
    expect(input('قیمت متری')).not.toBeDisabled()
    expect(values().pricePerMeter).toBe(100000)
    expect(Number(values().totalPrice)).toBe(20000000)
})

test('area changes use the saved total when no price was edited in this stage', () => {
    render(<Form/>)
    change('متراژ (الزامی)', '200')
    expect(values().pricePerMeter).toBe(50000)
    expect(Number(values().totalPrice)).toBe(10000000)
})

test('initial zero area cannot display a previously saved per-meter price', () => {
    render(<Form overrides={{area: 0}}/>)
    expect(values().pricePerMeter).toBeUndefined()
    expect(input('قیمت متری')).toHaveValue('')
})

test('leaving and returning to the financial stage still recalculates an edited area', () => {
    render(<Form/>)
    fireEvent.click(screen.getByRole('button', {name: 'تغییر مرحله'}))
    fireEvent.click(screen.getByRole('button', {name: 'تغییر مرحله'}))
    change('متراژ (الزامی)', '50')
    expect(values().pricePerMeter).toBe(200000)
})

test('manual per-meter pricing still updates total and valid area changes', () => {
    render(<Form/>)
    change('قیمت متری', '200000')
    expect(values().totalPrice).toBe(20000000)
    change('متراژ (الزامی)', '200')
    expect(values().totalPrice).toBe(40000000)
    expect(Number(values().pricePerMeter)).toBe(200000)
})

test.each(['file', 'request'] as const)('rental %s does not change hidden sale values', mode => {
    render(<Form mode={mode} overrides={{contractType: 'رهن و اجاره', area: 0}}/>)
    expect(values().pricePerMeter).toBe(100000)
    expect(values().totalPrice).toBe(10000000)
})
