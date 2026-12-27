import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen} from '@testing-library/react'
import DashboardReferenceSearch from './DashboardReferenceSearch'
import AdvancedPropertySearch from '../../Components/Estate/AdvancedPropertySearch'
import type {SearchValues} from './DashboardSearch'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn().mockResolvedValue({data: {data: {results: []}}})}}))
function Form({reference}: {reference: boolean}) {
    const [values, setValues] = useState<SearchValues>({propertyType: 'آپارتمان', areaFrom: '90'})
    const props = {values, onChange: setValues, onSearch: jest.fn()}
    return <>{reference ? <DashboardReferenceSearch {...props}/> : <AdvancedPropertySearch {...props}/>}<output data-testid="filters">{JSON.stringify(values)}</output></>
}

describe.each([true, false])('dashboard property code input (reference: %s)', reference => {
    const label = reference ? 'کد ملک' : 'کد فایل / شناسه'
    test.each([
        ['00002', '00002'], ['MLK-00002', 'MLK-00002'], ['MLK-۰۰۰۰۴', 'MLK-00004'],
        ['mlk - ٠٠٠٠٢', 'mlk - 00002'], ['2', '2'], ['file-2', 'file-2'],
    ])('preserves %s without discarding the prefix or coercing malformed input', (raw, expected) => {
        render(<Form reference={reference}/>)
        const field = screen.getByRole('textbox', {name: label})
        expect(field).toHaveAttribute('inputmode', 'text')
        expect(field).toHaveAttribute('dir', 'ltr')
        fireEvent.change(field, {target: {value: raw}})
        expect(field).toHaveValue(expected)
        expect(JSON.parse(screen.getByTestId('filters').textContent!)).toEqual({propertyType: 'آپارتمان', areaFrom: '90', recordId: expected})
    })
    test('clearing the code removes the exact restriction while preserving other filters', () => {
        render(<Form reference={reference}/>)
        const field = screen.getByRole('textbox', {name: label})
        fireEvent.change(field, {target: {value: 'MLK-00002'}})
        fireEvent.change(field, {target: {value: ''}})
        expect(JSON.parse(screen.getByTestId('filters').textContent!)).toEqual({propertyType: 'آپارتمان', areaFrom: '90', recordId: ''})
    })
})
