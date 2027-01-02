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
    await screen.findByText('سیگنال آمادهٔ ارسال است')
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

const snapshot = {
    primary:'melipayamak',fallback_ready:true,
    signalads:{sender:'+98100043449',pattern_id:'2706'},
    providers:[
        {provider:'melipayamak',key_configured:true,key_expires_at:null,last_success:'2026-12-25T10:00:00Z',last_failure:null,failures:0,last_error:'',retry_at:null},
        {provider:'signalads',key_configured:true,key_expires_at:null,last_success:null,last_failure:null,failures:0,last_error:'',retry_at:null},
    ],
    history:[
        {provider:'melipayamak',created_at:'2026-12-25T10:00:00Z',outcome:'accepted',reason:'',test:false},
        {provider:'signalads',created_at:'2026-12-25T10:01:00Z',outcome:'failed',reason:'fixture-provider-error',test:true},
    ],
}
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue({data:{data:snapshot}})
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{}}})
})

test('credentials open for the selected provider and require a key and current password',async()=>{
    render(<SmsMonitoring/>)
    expect(screen.queryByLabelText('کلید جدید API')).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button',{name:'به‌روزرسانی کلید سیگنال'}))
    expect(screen.getByRole('dialog',{name:'به‌روزرسانی کلید API'})).toBeVisible()
    const key=screen.getByLabelText('کلید جدید API'),password=screen.getByLabelText('رمز فعلی سوپرادمین')
    expect(key).toHaveAttribute('type','password');expect(key).toHaveValue('')
    const save=screen.getByRole('button',{name:'ذخیرهٔ کلید'});expect(save).toBeDisabled()
    fireEvent.change(key,{target:{value:'fixture-new-key'}});fireEvent.change(password,{target:{value:'fixture-password'}})
    fireEvent.click(save)
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('sms-monitoring/',{
        action:'credential',provider:'signalads',key:'fixture-new-key',password:'fixture-password',
        sender:'+98100043449',pattern_id:'2706',
    }))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button',{name:'به‌روزرسانی کلید سیگنال'}))
    expect(screen.getByLabelText('کلید جدید API')).toHaveValue('');expect(screen.getByLabelText('رمز فعلی سوپرادمین')).toHaveValue('')
})

test('switches the preferred provider without asking for its API key again', async () => {
    ;(api.get as jest.Mock).mockResolvedValueOnce({data:{data:snapshot}})
        .mockResolvedValueOnce({data:{data:{...snapshot,primary:'signalads'}}})
    render(<SmsMonitoring/>)
    fireEvent.click(await screen.findByRole('button',{name:'انتخاب به‌عنوان فرستندهٔ اصلی'}))
    expect(screen.getByRole('dialog',{name:'تغییر فرستندهٔ اصلی'})).toBeVisible()
    expect(screen.queryByLabelText('کلید جدید API')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('رمز فعلی سوپرادمین'),{target:{value:'fixture-password'}})
    fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ فرستندهٔ اصلی'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('sms-monitoring/',{
        action:'primary',provider:'signalads',password:'fixture-password',
    }))
    expect(await screen.findByText('فرستندهٔ اصلی ذخیره شد.')).toBeVisible()
})

test('closing credential editing clears unsaved secrets and does not send an update',async()=>{
    render(<SmsMonitoring/>)
    fireEvent.click(await screen.findByRole('button',{name:'به‌روزرسانی کلید ملی‌پیامک'}))
    fireEvent.change(screen.getByLabelText('کلید جدید API'),{target:{value:'unsaved-fixture-key'}})
    fireEvent.click(screen.getByRole('button',{name:'انصراف'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button',{name:'به‌روزرسانی کلید ملی‌پیامک'}))
    expect(screen.getByLabelText('کلید جدید API')).toHaveValue('');expect(api.post).not.toHaveBeenCalled()
})

test('history filters start closed and filter only actual server events',async()=>{
    render(<SmsMonitoring/>)
    await screen.findByText('fixture-provider-error')
    const filter=screen.getByRole('button',{name:'جستجو و فیلترها'});expect(filter).toHaveAttribute('aria-expanded','false')
    fireEvent.click(filter)
    const input=screen.getByLabelText('نوع رویداد').parentElement!.querySelector('input')!
    fireEvent.change(input,{target:{value:'failed'}})
    await waitFor(()=>expect(screen.queryByText('پذیرش ارسال',{selector:'.sms-event-copy .MuiTypography-root'})).not.toBeInTheDocument())
    expect(screen.getByText('fixture-provider-error')).toBeVisible()
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'پاک‌کردن فیلترها'}))
    expect(await screen.findByText('پذیرش ارسال',{selector:'.sms-event-copy .MuiTypography-root'})).toBeVisible()
})

test('credit is queried on demand and a long balance retains every digit',async()=>{
    ;(api.post as jest.Mock).mockResolvedValue({data:{data:{credit:'12345678901234567890.1250'}}})
    render(<SmsMonitoring/>)
    fireEvent.click(await screen.findByRole('button',{name:'استعلام اعتبار سیگنال'}))
    expect(await screen.findByText('۱۲٬۳۴۵٬۶۷۸٬۹۰۱٬۲۳۴٬۵۶۷٬۸۹۰٫۱۲۵۰')).toBeVisible()
    expect(api.post).toHaveBeenCalledWith('sms-monitoring/',{action:'balance'})
})

test('initial failure can be retried and does not show fabricated status or events',async()=>{
    ;(api.get as jest.Mock).mockRejectedValueOnce(Error('fixture-unavailable'))
    render(<SmsMonitoring/>)
    fireEvent.click(await screen.findByRole('button',{name:'تلاش مجدد'}))
    expect(await screen.findByRole('button',{name:'به‌روزرسانی کلید ملی‌پیامک'})).toBeEnabled()
    expect(api.post).not.toHaveBeenCalled()
})
