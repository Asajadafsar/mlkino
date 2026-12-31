import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, Route, Routes, useLocation, useNavigate} from 'react-router-dom'
import PanelSettings from './PanelSettings'
import FeaturedPromotionSettings from './FeaturedPromotionSettings'
import api from '../../Core/Request'

jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),patch:jest.fn()}}))
jest.mock('react-redux',()=>({useSelector:()=>true}))
jest.mock('../../Components/AccountWorkspace/AccountHero',()=>({AccountHero:()=>null}))
jest.mock('../../Core/PanelSettingsContext',()=>({usePanelSettings:()=>({
    settings:require('./defaults').SETTINGS_DEFAULTS,loading:false,error:'',save:jest.fn(),
})}))
function Navigation() {
    const location=useLocation(), navigate=useNavigate()
    return <><output aria-label="current URL">{location.pathname+location.search}</output><button onClick={()=>navigate(-1)}>قبلی</button><button onClick={()=>navigate(1)}>بعدی</button></>
}
const show=(url='/settings?section=featured')=>render(<MemoryRouter initialEntries={[url]}><Navigation/><Routes>
    <Route path="/settings" element={<PanelSettings/>}/>
    <Route path="/settings/featured" element={<FeaturedPromotionSettings/>}/>
</Routes></MemoryRouter>)
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockImplementation((url:string)=>Promise.resolve({data:url==='featured-policy/' ?
        {owner_price_toman:null,duration_days:14,base_weekly_limit:5} :
        {enabled:false,title:'تست',default_result:'success',provider:'zibal',merchant_configured:true}}))
})

test('gateway link switches the already mounted settings page and browser history follows the URL',async()=>{
    show()
    const link=await screen.findByRole('link',{name:'تنظیمات درگاه پرداخت'})
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,50))})
    fireEvent.click(link)
    expect(await screen.findByLabelText('کد مرچنت زیبال')).toBeVisible()
    expect(screen.getByLabelText('current URL')).toHaveTextContent('/settings?section=gateway')
    expect(screen.queryByLabelText('اعتبار فایل ویژه (روز)')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'قبلی'}))
    expect(await screen.findByLabelText('اعتبار فایل ویژه (روز)')).toHaveValue('14')
    fireEvent.click(screen.getByRole('button',{name:'بعدی'}))
    expect(await screen.findByLabelText('کد مرچنت زیبال')).toBeVisible()
})

test('standalone featured settings link also opens gateway settings',async()=>{
    show('/settings/featured')
    const link=await screen.findByRole('link',{name:'تنظیمات درگاه پرداخت'})
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,50))})
    fireEvent.click(link)
    expect(await screen.findByLabelText('کد مرچنت زیبال')).toBeVisible()
})

test('category selection writes the URL while preserving unrelated parameters',async()=>{
    show('/settings?section=gateway&review=1')
    await screen.findByLabelText('کد مرچنت زیبال')
    fireEvent.click(screen.getByRole('button',{name:/فایل‌های ویژه تعرفه، سهمیه هفتگی و مدت اعتبار/}))
    expect(await screen.findByLabelText('سهمیهٔ پایهٔ دفتر در هفته')).toHaveValue('5')
    await waitFor(()=>expect(screen.getByLabelText('current URL')).toHaveTextContent('/settings?section=featured&review=1'))
})
