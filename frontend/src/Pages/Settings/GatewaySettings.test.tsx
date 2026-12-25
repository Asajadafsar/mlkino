import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import GatewaySettings from './GatewaySettings'
import api from '../../Core/Request'

jest.mock('../../Core/Request', () => ({__esModule:true,default:{get:jest.fn(),put:jest.fn()}}))
const options = {enabled: false, title: 'درگاه آزمایشی', default_result: 'success', payment_instructions: '', provider: 'zibal', merchant_configured: true}
beforeEach(() => {
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue({data: options})
    ;(api.put as jest.Mock).mockResolvedValue({data: options})
})

test('merchant is replaceable but never displayed and blank preserves its previous value', async () => {
    render(<GatewaySettings/>)
    const field = await screen.findByLabelText('کد مرچنت زیبال')
    expect(field).toHaveAttribute('type','password');expect(field).toHaveValue('')
    fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ تنظیمات درگاه'}))
    await waitFor(()=>expect(api.put).toHaveBeenCalledWith(expect.any(String),expect.objectContaining({provider:'zibal',merchant:''})))
    expect((api.put as jest.Mock).mock.calls[0][1]).not.toHaveProperty('merchant_configured')
    await waitFor(()=>expect(screen.getByRole('button',{name:'ذخیرهٔ تنظیمات درگاه'})).toBeEnabled())
    fireEvent.change(field,{target:{value:'replacement-fixture-merchant'}})
    fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ تنظیمات درگاه'}))
    await waitFor(()=>expect(api.put).toHaveBeenCalledTimes(2))
    expect((api.put as jest.Mock).mock.calls[1][1].merchant).toBe('replacement-fixture-merchant')
    await waitFor(()=>expect(field).toHaveValue(''))
})

test('unconfigured Zibal requires a merchant and separates real payment from demo settings', async () => {
    ;(api.get as jest.Mock).mockResolvedValue({data:{...options,merchant_configured:false}})
    render(<GatewaySettings/>)
    expect(await screen.findByLabelText('کد مرچنت زیبال')).toBeRequired()
    expect(screen.getByText('فقط پرداخت‌های محیط آزمایشی این بخش شبیه‌سازی می‌شوند؛ پرداخت از درگاه زیبال واقعی است.')).toBeVisible()
    expect(api.put).not.toHaveBeenCalled()
})
