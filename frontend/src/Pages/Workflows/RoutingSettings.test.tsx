import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import api from '../../Core/Request'
import {RoutingSettings} from './RoutingSettings'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), put: jest.fn()}}))
const policy = {enabled: false, mode: 'round_robin', response_minutes: 20, max_attempts: 4, geographic_priority: ['neighborhood', 'district', 'city', 'province', 'other'], expert_order: [19, 7], notifications: true, market_office_id: null, request_preferred_office_id: null, office_options: [{id: 2, name: 'دفتر مقصد آزمون'}]}
const envelope = (data: any) => ({data: {data}})
beforeEach(() => {jest.clearAllMocks(); (api.get as jest.Mock).mockResolvedValue(envelope(policy)); (api.put as jest.Mock).mockImplementation(async (_, value) => envelope({...value, office_options: policy.office_options}))})
function show() {render(<MemoryRouter><RoutingSettings/></MemoryRouter>)}

test('loads actual routing policy without enabling it or saving on mount', async () => {
    show()
    expect(await screen.findByRole('checkbox', {name: 'ارجاع خودکار فعال باشد'})).not.toBeChecked()
    expect(screen.getByRole('button', {name: 'ذخیره تنظیمات'})).toBeDisabled()
    expect(api.put).not.toHaveBeenCalled()
})

test('saves reordered priorities and preserves expert order without sending display-only offices', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'افزایش اولویت شهر'}))
    fireEvent.click(screen.getByRole('button', {name: 'ذخیره تنظیمات'}))
    await screen.findByText('تنظیمات سیستم ارجاع ذخیره شد.')
    expect(api.put).toHaveBeenCalledWith('workflows/settings/', expect.objectContaining({geographic_priority: ['neighborhood', 'city', 'district', 'province', 'other'], expert_order: [19, 7], enabled: false}))
    expect((api.put as jest.Mock).mock.calls[0][1]).not.toHaveProperty('office_options')
    expect(screen.getByRole('button', {name: 'ذخیره تنظیمات'})).toBeDisabled()
})

test('invalid timers, fractional limits and a missing direct-market office cannot be saved', async () => {
    show()
    const timer = await screen.findByRole('spinbutton', {name: 'مهلت پاسخ هر کارشناس (دقیقه)'})
    fireEvent.change(timer, {target: {value: '0'}})
    expect(screen.getByRole('button', {name: 'ذخیره تنظیمات'})).toBeDisabled()
    fireEvent.change(timer, {target: {value: '15'}})
    fireEvent.change(screen.getByRole('spinbutton', {name: 'حداکثر نوبت سایر ارجاع‌ها'}), {target: {value: '1.5'}})
    expect(screen.getByRole('button', {name: 'ذخیره تنظیمات'})).toBeDisabled()
    fireEvent.change(screen.getByRole('spinbutton', {name: 'حداکثر نوبت سایر ارجاع‌ها'}), {target: {value: '4'}})
    fireEvent.click(screen.getByRole('radio', {name: 'ارسال مستقیم به بازار'}))
    fireEvent.click(screen.getByRole('checkbox', {name: 'ارجاع خودکار فعال باشد'}))
    expect(screen.getByText('برای ارسال مستقیم، دفتر مقصد را انتخاب کنید.')).toBeVisible()
    expect(screen.getByRole('button', {name: 'ذخیره تنظیمات'})).toBeDisabled()
    expect(api.put).not.toHaveBeenCalled()
})

test('failed saving retains user changes and offers a retry', async () => {
    ;(api.put as jest.Mock).mockRejectedValueOnce(new Error('ذخیره ناموفق بود'))
    show()
    fireEvent.click(await screen.findByRole('checkbox', {name: 'ارسال اعلان ارجاع به دریافت‌کننده'}))
    fireEvent.click(screen.getByRole('button', {name: 'ذخیره تنظیمات'}))
    await screen.findByText('ذخیره ناموفق بود')
    await waitFor(() => expect(screen.getByRole('button', {name: 'ذخیره تنظیمات'})).toBeEnabled())
    expect(screen.getByRole('checkbox', {name: 'ارسال اعلان ارجاع به دریافت‌کننده'})).not.toBeChecked()
})
