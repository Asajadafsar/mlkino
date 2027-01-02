import '@testing-library/jest-dom'
import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {Provider} from 'react-redux'
import {store} from '../../../redux/store'
import SignupInfo from './SignupInfo'
import axios from 'axios'
import {registerUser} from './authApi'
import api from '../../../Core/Request'
jest.mock('axios',()=>({__esModule:true,default:{get:jest.fn(),create:()=>({interceptors:{request:{use:jest.fn()},response:{use:jest.fn()}}})}}))
jest.mock('./authApi',()=>({registerUser:jest.fn()}))
jest.mock('../../../Core/Request',()=>({__esModule:true,default:{get:jest.fn()}}))
beforeAll(()=>{URL.createObjectURL=jest.fn(()=>"blob:avatar");URL.revokeObjectURL=jest.fn()})
beforeEach(()=>{
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue({data:{data:{results:[]}}})
})
test('signup derives city and province from the postal lookup and submits only the selected locality',async()=>{
 (axios.get as jest.Mock).mockRejectedValueOnce({response:{data:{message:'استعلام موقتاً در دسترس نیست'}}}).mockResolvedValueOnce({data:{data:{province:'قم',city:'قم',address:'نشانی آزمایشی',districts:['منطقه ۴']}}});(registerUser as jest.Mock).mockResolvedValue({})
 render(<Provider store={store}><MemoryRouter><SignupInfo phone="09123456789" onBack={jest.fn()} initialValues={{email:'member@example.test',avatar:new File(['image'],'avatar.png',{type:'image/png'}),first_name:'تست',last_name:'ثبت',national_code:'1234567891',birth_date:'1990-01-01',password:'safe-test-password',password_confirm:'safe-test-password'}}/></MemoryRouter></Provider>)
 fireEvent.click(screen.getByRole('button',{name:'مرحله بعد'}))
 const postal=await screen.findByLabelText(/^کد پستی/)
 fireEvent.change(postal,{target:{value:'۱۲۳۴۵۶۷۸۹۰'}})
 fireEvent.click(screen.getByRole('button',{name:'بررسی کد پستی'}))
 await screen.findByText('استعلام موقتاً در دسترس نیست')
 fireEvent.click(screen.getByRole('button',{name:'بررسی کد پستی'}))
 await waitFor(()=>expect(screen.getByLabelText('آدرس')).toHaveValue('نشانی آزمایشی'))
 expect(screen.queryByLabelText(/^استان/)).not.toBeInTheDocument()
 expect(screen.queryByLabelText(/^شهر/)).not.toBeInTheDocument()
 expect(screen.getByRole('combobox',{name:/محله/})).toBeDisabled()
 fireEvent.mouseDown(screen.getByRole('combobox',{name:/منطقه/}))
 fireEvent.click(await screen.findByRole('option',{name:'منطقه ۴'}))
 fireEvent.change(screen.getByRole('combobox',{name:/محله/}),{target:{value:'محله نمونه'}})
 fireEvent.click(screen.getByRole('button',{name:'تکمیل ثبت نام'}))
 await waitFor(()=>expect(registerUser).toHaveBeenCalledWith(expect.objectContaining({
     district:'منطقه ۴',neighborhood:'محله نمونه',postal_code:'1234567890',
 })))
 expect((registerUser as jest.Mock).mock.calls[0][0]).not.toHaveProperty('city')
})

test('postal provider outage never permits bypassing verified address',async()=>{
 (axios.get as jest.Mock).mockRejectedValueOnce({response:{status:400,data:{message:'کد پستی نامعتبر است',manual_address_allowed:false}}}).mockRejectedValueOnce({response:{status:503,data:{message:'اعتبار سرویس تمام شده است',manual_address_allowed:true}}})
 render(<Provider store={store}><MemoryRouter><SignupInfo phone="09123456789" onBack={jest.fn()} initialValues={{email:'member@example.test',avatar:new File(['image'],'avatar.png',{type:'image/png'}),first_name:'تست',last_name:'ثبت',national_code:'1234567891',birth_date:'1990-01-01',password:'safe-test-password',password_confirm:'safe-test-password'}}/></MemoryRouter></Provider>)
 fireEvent.click(screen.getByRole('button',{name:'مرحله بعد'}));fireEvent.change(await screen.findByLabelText(/^کد پستی/),{target:{value:'1234567890'}});fireEvent.click(screen.getByRole('button',{name:'بررسی کد پستی'}));await screen.findByText('کد پستی نامعتبر است');expect(screen.queryByRole('button',{name:'ورود دستی نشانی'})).toBeNull();expect(screen.getByLabelText('منطقه')).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'بررسی کد پستی'}));await screen.findByText('اعتبار سرویس تمام شده است');expect(screen.queryByRole('button',{name:'ورود دستی نشانی'})).toBeNull();expect(screen.getByRole('combobox',{name:/محله/})).toBeDisabled();expect(screen.getByLabelText('آدرس')).toHaveAttribute('readonly')
})
