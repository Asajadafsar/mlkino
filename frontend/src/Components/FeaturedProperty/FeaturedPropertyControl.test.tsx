import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import FeaturedPropertyControl, {PromotionStatus} from './FeaturedPropertyControl'

jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),post:jest.fn()}}))
const base:PromotionStatus={mode:'office',featured:false,expires_at:null,duration_days:7,eligible:true,can_activate:true,
    owner_price_toman:null,payment_available:false,weekly_limit:3,weekly_used:0,weekly_remaining:3}
const show=(role='agency',status:PromotionStatus=base)=>{
    ;(api.get as jest.Mock).mockResolvedValue({data:status})
    return render(<MemoryRouter><CurrentUserContext.Provider value={{user:{id:1,role}} as any}><FeaturedPropertyControl propertyId={4}/></CurrentUserContext.Provider></MemoryRouter>)
}
beforeEach(()=>jest.clearAllMocks())

test('office confirms activation and updates quota/status from server',async()=>{
    ;(api.post as jest.Mock).mockResolvedValue({data:{...base,featured:true,weekly_used:1,weekly_remaining:2}})
    show()
    fireEvent.click(await screen.findByRole('button',{name:'ویژه‌کردن برای ۷ روز'}))
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'تأیید'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('files/4/featured/',{active:true}))
    expect(await screen.findByRole('button',{name:'حذف از ویژه‌ها'})).toBeEnabled()
    expect(screen.getByText('فایل ویژه')).toBeVisible()
})

test('exhausted weekly quota disables activation and offers plan upgrade',async()=>{
    show('agency',{...base,can_activate:false,weekly_remaining:0,weekly_used:3})
    expect(await screen.findByRole('button',{name:'ویژه‌کردن برای ۷ روز'})).toBeDisabled()
    expect(screen.getByRole('link',{name:'ارتقای پلن دفتر'})).toHaveAttribute('href','/role-applications')
    expect(api.post).not.toHaveBeenCalled()
})

test('expert sees no control and makes no feature request',()=>{
    const {container}=show('expert')
    expect(container).toBeEmptyDOMElement()
    expect(api.get).not.toHaveBeenCalled()
})

test('admin can feature files without a weekly quota',async()=>{
    show('superadmin',{...base,mode:'admin',weekly_limit:undefined})
    expect(await screen.findByRole('button',{name:'ویژه‌کردن برای ۷ روز'})).toBeEnabled()
    expect(screen.getByText('برای سوپرادمین محدودیت تعداد وجود ندارد.')).toBeVisible()
    expect(screen.queryByText(/سهمیهٔ باقی‌مانده/)).not.toBeInTheDocument()
})

test('owner cannot use unpaid activation and missing configuration disables payment',async()=>{
    show('user',{...base,mode:'owner',can_activate:false})
    expect(await screen.findByRole('button',{name:'پرداخت و ویژه‌کردن'})).toBeDisabled()
    expect(screen.queryByRole('button',{name:'ویژه‌کردن برای ۷ روز'})).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})

test('owner confirms displayed price; server validates expected price and owns provider amount',async()=>{
    ;(api.post as jest.Mock).mockRejectedValue({response:{data:{detail:'ارتباط با درگاه برقرار نشد.'}}})
    show('user',{...base,mode:'owner',can_activate:false,payment_available:true,owner_price_toman:125000})
    fireEvent.click(await screen.findByRole('button',{name:'پرداخت و ویژه‌کردن'}))
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'ورود به درگاه'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('files/4/featured/checkout/',{expected_price_toman:125000,expected_duration_days:7}))
    expect(await screen.findByRole('button',{name:'ورود به درگاه'})).toBeEnabled()
})

test('stale status cannot bypass a server quota error',async()=>{
    ;(api.post as jest.Mock).mockRejectedValue({response:{data:{detail:'سهمیهٔ هفتگی تکمیل شده است.'}}})
    show()
    fireEvent.click(await screen.findByRole('button',{name:'ویژه‌کردن برای ۷ روز'}))
    fireEvent.click(screen.getByRole('button',{name:'تأیید'}))
    await waitFor(()=>expect(screen.getAllByText('سهمیهٔ هفتگی تکمیل شده است.').length).toBeGreaterThan(0))
    expect(screen.queryByText('فایل ویژه')).not.toBeInTheDocument()
})

test('foreign owners do not see forbidden feature controls',async()=>{
    ;(api.get as jest.Mock).mockRejectedValue({response:{status:403}})
    const {container}=render(<MemoryRouter><CurrentUserContext.Provider value={{user:{id:5,role:'user'}} as any}><FeaturedPropertyControl propertyId={4}/></CurrentUserContext.Provider></MemoryRouter>)
    await waitFor(()=>expect(api.get).toHaveBeenCalled())
    await waitFor(()=>expect(container).toBeEmptyDOMElement())
})

test('price conflict lets owner reload the server quote before trying payment again',async()=>{
    ;(api.post as jest.Mock).mockRejectedValue({response:{data:{detail:'تعرفه تغییر کرده است.'}}})
    show('user',{...base,mode:'owner',can_activate:false,payment_available:true,owner_price_toman:125000})
    fireEvent.click(await screen.findByRole('button',{name:'پرداخت و ویژه‌کردن'}))
    fireEvent.click(screen.getByRole('button',{name:'ورود به درگاه'}))
    await screen.findAllByText('تعرفه تغییر کرده است.')
    ;(api.get as jest.Mock).mockResolvedValue({data:{...base,mode:'owner',can_activate:false,payment_available:true,owner_price_toman:250000}})
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'بازخوانی'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByText('هزینه: ۲۵۰٬۰۰۰ تومان')).toBeVisible()
})


test('activation label and confirmation use the configured duration',async()=>{
    show('agency',{...base,duration_days:14,weekly_limit:5,weekly_remaining:5})
    fireEvent.click(await screen.findByRole('button',{name:'ویژه‌کردن برای ۱۴ روز'}))
    expect(within(screen.getByRole('dialog')).getByText(/فایل برای ۱۴ روز ویژه می‌شود/)).toBeVisible()
})

test('reactivation explains original expiry instead of promising a fresh duration',async()=>{
    show('agency',{...base,duration_days:14,reactivation_expires_at:'2027-01-02T12:00:00Z'})
    fireEvent.click(await screen.findByRole('button',{name:'فعال‌سازی دوبارهٔ ویژه'}))
    expect(within(screen.getByRole('dialog')).getByText(/مدت اعتبار قبلی تمدید نمی‌شود/)).toBeVisible()
    expect(screen.queryByRole('button',{name:'ویژه‌کردن برای ۱۴ روز'})).not.toBeInTheDocument()
})

test('expired same-week allocation explains waiting rather than suggesting an upgrade',async()=>{
    show('agency',{...base,can_activate:false,weekly_file_expired:true})
    expect(await screen.findByRole('button',{name:'ویژه‌کردن برای ۷ روز'})).toBeDisabled()
    expect(screen.getByText(/برای همین فایل در هفتهٔ بعد دوباره اقدام کنید/)).toBeVisible()
    expect(screen.queryByRole('link',{name:'ارتقای پلن دفتر'})).not.toBeInTheDocument()
})
