import '@testing-library/jest-dom'
import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {WorkflowOverview} from './WorkflowOverview'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {SETTINGS_DEFAULTS} from '../Settings/defaults'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
jest.mock('../../Core/PanelSettingsContext',()=>({usePanelSettings:jest.fn()}))
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn()}}))
jest.mock('@mui/x-charts/BarChart',()=>({BarChart:()=> <div/>}))
jest.mock('@mui/x-charts/PieChart',()=>({PieChart:()=> <div/>}))
function show(path='/workflows',role='superadmin',permissions={}){render(<CurrentUserContext.Provider value={{user:{role,permissions} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[path]}><WorkflowOverview/></MemoryRouter></CurrentUserContext.Provider>)}
beforeEach(()=>{jest.clearAllMocks();(usePanelSettings as jest.Mock).mockReturnValue({settings:SETTINGS_DEFAULTS})})
test('legacy demo URL loads actual operations and does not expose fake automations',async()=>{
 ;(api.get as jest.Mock).mockResolvedValue({data:{data:{counts:{contacts:2},results:[]}}})
 show('/workflows?demo=1');await waitFor(()=>expect(screen.queryByRole('progressbar',{name:'دریافت مرکز عملیات'})).toBeNull())
 expect(api.get).toHaveBeenCalledWith('workflows/')
 expect(screen.queryByText('با مشتری آقای محمدی')).toBeNull()
 expect(screen.queryByRole('checkbox',{name:'یادآوری بازدیدهای روزانه'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'ایجاد عملیات جدید'}));expect(screen.getByRole('link',{name:'ایجاد وظیفه جدید'})).toHaveAttribute('href','/tasks/create')
})
test('live ordinary users do not request management reports or finance and preserve failed-source feedback',async()=>{(api.get as jest.Mock).mockImplementation(async(path:string)=>{if(path.startsWith('tasks/'))throw Error('خطای وظایف');return {data:{data:{counts:{contacts:2},results:[]}}}});show('/workflows','user');await screen.findByText(/خطای وظایف/);expect(screen.queryByRole('link',{name:/مدیریت دسترسی/})).not.toBeInTheDocument();await waitFor(()=>expect(api.get).toHaveBeenCalledWith('workflows/'));expect((api.get as jest.Mock).mock.calls.some(([path])=>/reports|finance/.test(path))).toBe(false);expect(screen.queryByRole('checkbox',{name:'یادآوری بازدیدهای روزانه'})).toBeNull()})

test('operations restore referral inbox and admin distribution settings',async()=>{
 ;(api.get as jest.Mock).mockResolvedValue({data:{data:{counts:{contacts:2},results:[]}}})
 show()
 await waitFor(()=>expect(screen.queryByRole('progressbar',{name:'دریافت مرکز عملیات'})).toBeNull())
 expect(api.get).toHaveBeenCalledWith('workflows/assignments/?page_size=5')
 expect(screen.getByRole('link',{name:/سیستم ارجاع/})).toHaveAttribute('href','/assignments')
 expect(screen.getByRole('link',{name:/تنظیمات ارجاع/})).toHaveAttribute('href','/routing-settings')
 expect(screen.queryByText('ارجاع در انتظار')).toBeNull()
 expect(screen.queryByRole('checkbox',{name:'توزیع خودکار درخواست‌های جدید'})).toBeNull()
})


test.each(['superadmin','agency','expert','user'])('quick actions match route access for %s',async(role)=>{
 ;(api.get as jest.Mock).mockResolvedValue({data:{data:{counts:{},results:[]}}})
 show('/workflows',role)
 await waitFor(()=>expect(screen.queryByRole('progressbar',{name:'دریافت مرکز عملیات'})).toBeNull())
 fireEvent.click(screen.getByRole('button',{name:'ایجاد عملیات جدید'}))
 if(['agency','expert'].includes(role))expect(screen.getByRole('link',{name:'ثبت فایل ملکی'})).toHaveAttribute('href','/files/create')
 else expect(screen.queryByRole('link',{name:'ثبت فایل ملکی'})).not.toBeInTheDocument()
 if(role==='superadmin')expect(screen.queryByRole('link',{name:'ثبت درخواست ملک'})).not.toBeInTheDocument()
 else expect(screen.getByRole('link',{name:'ثبت درخواست ملک'})).toHaveAttribute('href','/requests/create')
})
test('expert file permission hides creation while other authorized quick actions remain',async()=>{
 ;(api.get as jest.Mock).mockResolvedValue({data:{data:{counts:{},results:[]}}})
 show('/workflows','expert',{can_manage_files:false})
 await waitFor(()=>expect(screen.queryByRole('progressbar',{name:'دریافت مرکز عملیات'})).toBeNull())
 fireEvent.click(screen.getByRole('button',{name:'ایجاد عملیات جدید'}))
 expect(screen.queryByRole('link',{name:'ثبت فایل ملکی'})).not.toBeInTheDocument()
 expect(screen.getByRole('link',{name:'ثبت درخواست ملک'})).toBeInTheDocument()
})
test.each(['files','fileCreation'])('disabled %s feature hides the file quick action',async(key)=>{
 ;(api.get as jest.Mock).mockResolvedValue({data:{data:{counts:{},results:[]}}})
 ;(usePanelSettings as jest.Mock).mockReturnValue({settings:{...SETTINGS_DEFAULTS,features:{...SETTINGS_DEFAULTS.features,[key]:false}}})
 show('/workflows','agency')
 await waitFor(()=>expect(screen.queryByRole('progressbar',{name:'دریافت مرکز عملیات'})).toBeNull())
 fireEvent.click(screen.getByRole('button',{name:'ایجاد عملیات جدید'}))
 expect(screen.queryByRole('link',{name:'ثبت فایل ملکی'})).not.toBeInTheDocument()
})
