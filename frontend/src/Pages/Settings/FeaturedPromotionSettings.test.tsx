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
test('superadmin saves formatted toman amount without changing fixed policy',async()=>{
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    const input=await screen.findByLabelText('هزینهٔ ویژه‌کردن مالک (تومان)')
    fireEvent.change(input,{target:{value:'125000'}})
    expect(input).toHaveValue('125,000')
    fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ تعرفه'}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('featured-policy/',{owner_price_toman:125000}))
    expect(await screen.findByText(/تعرفهٔ ویژه‌کردن ذخیره شد/)).toBeVisible()
})
test('negative or zero fee is rejected visibly rather than converted to positive',async()=>{
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    const input=await screen.findByLabelText('هزینهٔ ویژه‌کردن مالک (تومان)')
    for (const value of ['-1000','0']) {
        fireEvent.change(input,{target:{value}})
        expect(screen.getByRole('button',{name:'ذخیرهٔ تعرفه'})).toBeDisabled()
        expect(screen.getByText(/مبلغ باید بیشتر از صفر/)).toBeVisible()
    }
    expect(api.patch).not.toHaveBeenCalled()
})
test('clearing fee disables new owner payments explicitly',async()=>{
    ;(api.get as jest.Mock).mockResolvedValue({data:{...base,owner_price_toman:125000}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:base})
    render(<MemoryRouter><FeaturedPromotionSettings/></MemoryRouter>)
    fireEvent.change(await screen.findByLabelText('هزینهٔ ویژه‌کردن مالک (تومان)'),{target:{value:''}})
    fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ تعرفه'}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('featured-policy/',{owner_price_toman:null}))
})
