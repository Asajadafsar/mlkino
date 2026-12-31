import '@testing-library/jest-dom'
import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {CommissionAgreements} from './CommissionAgreements'
import api from '../../Core/Request'
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),post:jest.fn()}}))
const offer={percent:'40.0000',version:'d:1',source:'default',base:'درصد از مجموع کمیسیون بدون مالیات افزوده'}
let managed=true
const data=()=>({workspace_id:2,can_manage:managed,default:offer,default_history:[],
    experts:[{id:3,name:'کارشناس نمونه',...offer,source:'agreement',version:'a:2'}],
    history:[{id:2,expert_id:3,percent:'40.0000',created_at:'2026-12-31T09:00:00Z',valid_from:'2026-12-31',source:'hiring',details:{accepted_at:'2026-12-30T09:00:00Z',accepted_by:3,application_id:8}}]})
const show=(role='agency')=>render(<CurrentUserContext.Provider value={{user:{id:2,role}} as any}><CommissionAgreements/></CurrentUserContext.Provider>)
beforeEach(()=>{jest.clearAllMocks();managed=true;(api.get as jest.Mock).mockImplementation(async(_url,config)=>({data:{data:config?.params?.options?{offices:[{id:2,name:'دفتر نمونه'}]}:data()}}));(api.post as jest.Mock).mockResolvedValue({data:{data:{saved:true}}})})
test('office sets a versioned default with its expected version and reason',async()=>{
    show();fireEvent.click(await screen.findByRole('button',{name:'تعیین درصد پیش‌فرض دفتر'}))
    fireEvent.change(screen.getByLabelText('درصد کمیسیون'),{target:{value:'۳۵٫۱۲۳۴'}})
    fireEvent.change(screen.getByLabelText('علت ثبت یا تغییر درصد'),{target:{value:'شرایط همکاری جدید'}})
    fireEvent.click(screen.getByRole('button',{name:'ثبت نسخهٔ توافق'}))
    await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/commission-agreements/',{kind:'default',percent:'35.1234',expected_version:'d:1',reason:'شرایط همکاری جدید',workspace_id:2}))
    expect(await screen.findByText(/نسخهٔ توافق ثبت شد/)).toBeVisible()
})
test('personal percentage changes do not pretend the expert accepted again',async()=>{
    show();fireEvent.click(await screen.findByRole('button',{name:'ثبت نسخهٔ جدید برای این کارشناس'}))
    expect(screen.getByText(/این ثبت به معنی پذیرش جدید/)).toBeVisible()
    expect(screen.getByLabelText('درصد کمیسیون')).toHaveValue('40.0000')
})
test('expert sees immutable hiring acceptance and no change controls',async()=>{
    managed=false;show('expert')
    expect(await screen.findByText(/پذیرفته‌شده هنگام درخواست همکاری/)).toBeVisible()
    expect(screen.queryByRole('button',{name:'تعیین درصد پیش‌فرض دفتر'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'ثبت نسخهٔ جدید برای این کارشناس'})).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})
test.each(['-1','101','1.12345','NaN',''])('invalid percent %s cannot be submitted',async value=>{
    show();fireEvent.click(await screen.findByRole('button',{name:'تعیین درصد پیش‌فرض دفتر'}))
    fireEvent.change(screen.getByLabelText('درصد کمیسیون'),{target:{value}})
    fireEvent.change(screen.getByLabelText('علت ثبت یا تغییر درصد'),{target:{value:'بررسی'}})
    expect(screen.getByRole('button',{name:'ثبت نسخهٔ توافق'})).toBeDisabled()
    expect(api.post).not.toHaveBeenCalled()
})

test('shared pagination makes older personal agreement evidence reachable',async()=>{
    ;(api.get as jest.Mock).mockImplementation(async(_url,config)=>({data:{data:config?.params?.options?{offices:[{id:2,name:'دفتر نمونه'}]}:{...data(),history_total:25,history_page_size:24,history_page:config.params.page}}}))
    show();fireEvent.click(await screen.findByRole('button',{name:'صفحهٔ ۲'}))
    await waitFor(()=>expect(api.get).toHaveBeenCalledWith('workflows/commission-agreements/',expect.objectContaining({params:expect.objectContaining({page:2})})))
})
