import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import api from '../../Core/Request'
import {canAccessUserRoute} from '../../Core/AccessControl'
import SmsMonitoring from './SmsMonitoring'

jest.mock('../../Core/Request', () => ({__esModule:true, default:{get:jest.fn(), post:jest.fn()}}))

test('the SMS panel is restricted and requires explicit consent for a controlled test', async () => {
    expect(canAccessUserRoute('agency', '/sms-monitoring')).toBe(false)
    expect(canAccessUserRoute('superadmin', '/sms-monitoring')).toBe(true)
    ;(api.get as jest.Mock).mockResolvedValue({data:{data:{primary:'melipayamak', fallback_ready:true, providers:[], history:[]}}})
    ;(api.post as jest.Mock).mockResolvedValueOnce({data:{data:{id:'941912034008895500'}}})
        .mockResolvedValueOnce({data:{data:{state:'delivered'}}})
    render(<SmsMonitoring/>)
    await screen.findByText(/آمادهٔ جایگزینی/)
    fireEvent.change(screen.getByLabelText(/شمارهٔ موبایل آزمایشی/), {target:{value:'09120000000'}})
    fireEvent.change(screen.getByLabelText(/رمز سوپرادمین برای ارسال آزمون/), {target:{value:'fixture-password'}})
    const submit = screen.getByRole('button', {name:'ارسال پیامک آزمایشی'})
    expect(submit).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', {name:/اجازهٔ ارسال/}))
    fireEvent.click(submit)
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('sms-monitoring/', {
        action:'test', authorized:true, phone:'09120000000', password:'fixture-password',
    }))
    const delivery = screen.getByRole('button', {name:'بررسی تحویل'})
    await waitFor(() => expect(delivery).toBeEnabled())
    fireEvent.click(delivery)
    expect(await screen.findByRole('status')).toHaveTextContent('تحویل به گوشی تأیید شد.')
})
