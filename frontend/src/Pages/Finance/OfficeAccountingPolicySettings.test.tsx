import '@testing-library/jest-dom'
import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {CurrentUserContext} from '../../Core/CurrentUser'
import OfficeAccountingPolicySettings from './OfficeAccountingPolicySettings'
import api from '../../Core/Request'
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),patch:jest.fn()}}))
const show=(role='superadmin')=>render(<CurrentUserContext.Provider value={{user:{id:1,role}} as any}><OfficeAccountingPolicySettings/></CurrentUserContext.Provider>)
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue({data:{data:{tax_mode:'included'}}})
    ;(api.patch as jest.Mock).mockResolvedValue({data:{data:{tax_mode:'added'}}})
})
test('superadmin changes tax treatment without editing historical rate records',async()=>{
    show();fireEvent.mouseDown(await screen.findByLabelText('نحوهٔ محاسبهٔ مالیات دفتر'))
    fireEvent.click(await screen.findByRole('option',{name:'جدا و افزوده به کمیسیون'}))
    fireEvent.click(screen.getByRole('button',{name:'ذخیره روش مالیات'}))
    await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('workflows/office-accounting/policy/',{tax_mode:'added'}))
    expect(await screen.findByText(/پرونده‌های قبلی با محاسبهٔ زمان ثبت خود باقی می‌مانند/)).toBeVisible()
})
test.each(['agency','expert','user'])('role %s cannot see or load the policy editor',role=>{
    const {container}=show(role);expect(container).toBeEmptyDOMElement();expect(api.get).not.toHaveBeenCalled()
})
test('policy retrieval errors can be retried visibly',async()=>{
    ;(api.get as jest.Mock).mockRejectedValueOnce(Error('ارتباط برقرار نشد'))
    show();fireEvent.click(await screen.findByRole('button',{name:'تلاش دوباره'}))
    expect(await screen.findByLabelText('نحوهٔ محاسبهٔ مالیات دفتر')).toBeVisible()
})
