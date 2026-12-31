import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import FeaturedPromotionSettings from './FeaturedPromotionSettings'
import api from '../../Core/Request'

jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),patch:jest.fn()}}))
const base={owner_price_toman:null,duration_days:7,base_weekly_limit:3}
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue({data:base})
    ;(api.patch as jest.Mock).mockResolvedValue({data:{...base,owner_price_toman:125000}})
})
test('superadmin saves formatted toman amount with the complete configurable policy',async()=>{
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    const input=await screen.findByLabelText('هزینهٔ ویژه‌کردن مالک (تومان)')
    fireEvent.change(input,{target:{value:'125000'}})
    expect(input).toHaveValue('125,000')
    fireEvent.click(screen.getByRole('button',{name:'ذخیره تنظیمات فایل‌های ویژه'}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('featured-policy/',{owner_price_toman:125000,duration_days:7,base_weekly_limit:3}))
    expect(await screen.findByText(/تنظیمات فایل‌های ویژه ذخیره شد/)).toBeVisible()
})
test('negative or zero fee is rejected visibly rather than converted to positive',async()=>{
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    const input=await screen.findByLabelText('هزینهٔ ویژه‌کردن مالک (تومان)')
    for (const value of ['-1000','0']) {
        fireEvent.change(input,{target:{value}})
        expect(screen.getByRole('button',{name:'ذخیره تنظیمات فایل‌های ویژه'})).toBeDisabled()
        expect(screen.getByText(/مبلغ باید بیشتر از صفر/)).toBeVisible()
    }
    expect(api.patch).not.toHaveBeenCalled()
})
test('clearing fee disables new owner payments explicitly',async()=>{
    ;(api.get as jest.Mock).mockResolvedValue({data:{...base,owner_price_toman:125000}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:base})
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    fireEvent.change(await screen.findByLabelText('هزینهٔ ویژه‌کردن مالک (تومان)'),{target:{value:''}})
    fireEvent.click(screen.getByRole('button',{name:'ذخیره تنظیمات فایل‌های ویژه'}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('featured-policy/',{owner_price_toman:null,duration_days:7,base_weekly_limit:3}))
    await screen.findByText(/تنظیمات فایل‌های ویژه ذخیره شد/)
})


test('saves quota and duration including Persian digits and reloads stored values',async()=>{
    const changed={owner_price_toman:null,duration_days:14,base_weekly_limit:5}
    ;(api.patch as jest.Mock).mockResolvedValue({data:changed})
    const {unmount}=render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    fireEvent.change(await screen.findByLabelText('سهمیهٔ پایهٔ دفتر در هفته'),{target:{value:'۵'}})
    fireEvent.change(screen.getByLabelText('اعتبار فایل ویژه (روز)'),{target:{value:'۱۴'}})
    fireEvent.click(screen.getByRole('button',{name:'ذخیره تنظیمات فایل‌های ویژه'}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('featured-policy/',changed))
    await screen.findByText(/تنظیمات فایل‌های ویژه ذخیره شد/)
    unmount()
    ;(api.get as jest.Mock).mockResolvedValue({data:changed})
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    expect(await screen.findByLabelText('اعتبار فایل ویژه (روز)')).toHaveValue('14')
    expect(screen.getByLabelText('سهمیهٔ پایهٔ دفتر در هفته')).toHaveValue('5')
})

test('rejects invalid quota and duration without changing their sign; zero base is allowed',async()=>{
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    const quota=await screen.findByLabelText('سهمیهٔ پایهٔ دفتر در هفته')
    const duration=screen.getByLabelText('اعتبار فایل ویژه (روز)')
    for (const [input,values] of [[quota,['-1','10001','1.5','']], [duration,['0','-1','366','1.5','']]] as const) {
        for (const value of values) {
            fireEvent.change(input,{target:{value}})
            expect(input).toHaveValue(value)
            expect(screen.getByRole('button',{name:'ذخیره تنظیمات فایل‌های ویژه'})).toBeDisabled()
        }
        fireEvent.change(input,{target:{value:'1'}})
    }
    fireEvent.change(quota,{target:{value:'0'}})
    expect(screen.getByRole('button',{name:'ذخیره تنظیمات فایل‌های ویژه'})).toBeEnabled()
    expect(api.patch).not.toHaveBeenCalled()
})
