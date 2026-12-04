import '@testing-library/jest-dom'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {useState} from 'react'
import {usePanelSettings} from '../../../Core/PanelSettingsContext'
import {SETTINGS_DEFAULTS} from '../../../Pages/Settings/defaults'
import {recordPayload} from '../payload'
import {TechnicalStep} from './TechnicalStep'
import type {PropertyType} from '../types'

jest.mock('../../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))

const fields = [
    {id: 'field_0000000000000001', label: 'انشعابات اختصاصی', type: 'multiselect', options: ['آب', 'برق']},
    {id: 'field_0000000000000002', label: 'فشار آب', type: 'range', options: []},
]

function TechnicalHarness() {
    const [property, setProperty] = useState({propertyType: 'آپارتمان', contractType: 'فروش'} as PropertyType)
    return <>
        <button onClick={() => setProperty(previous => ({...previous, propertyType: 'ساختمان ویلایی'}))}>انتخاب ویلایی</button>
        <TechnicalStep mode="file" property={property} setProperty={setProperty} resource="files"/>
        <div data-testid="payload">{JSON.stringify(recordPayload(property))}</div>
    </>
}

test('type-specific custom fields are editable and are scoped when the property type changes', () => {
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS, technicalFields: {
        config: {'آپارتمان': {fields, hiddenBuiltins: ['heating']}},
    }}})
    render(<TechnicalHarness/>)
    expect(screen.queryByLabelText('گرمایش')).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('group', {name: 'انشعابات اختصاصی'})).getByRole('checkbox', {name: 'آب'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'حداقل فشار آب'}), {target: {value: '۱۲'}})
    expect(JSON.parse(screen.getByTestId('payload').textContent!)).toMatchObject({
        technicalCustomInput: {[fields[0].id]: ['آب'], [fields[1].id]: {min: '12'}},
    })
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب ویلایی'}))
    expect(screen.queryByRole('group', {name: 'انشعابات اختصاصی'})).not.toBeInTheDocument()
    expect(JSON.parse(screen.getByTestId('payload').textContent!)).not.toHaveProperty('technicalCustomInput')
})
