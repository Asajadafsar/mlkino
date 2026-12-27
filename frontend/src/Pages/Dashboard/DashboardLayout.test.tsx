import {fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {MemoryRouter,useLocation} from 'react-router-dom'
import DashboardLayout from './DashboardLayout'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {DataProvider} from '../../Core/DataProvider'
import api from '../../Core/Request'
jest.mock('../../Core/DataProvider',()=>({DataProvider:{get:jest.fn()}}))
jest.mock('../../Core/PanelSettingsContext',()=>({usePanelSettings:()=>({settings:require('../Settings/defaults').SETTINGS_DEFAULTS})}))
jest.mock('../../Core/RealtimeContext',()=>({useRealtime:()=>({conversations:[]})}))
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn().mockResolvedValue({data:{data:{results:[]}}})}}))
jest.mock('./DashboardMap',()=>({__esModule:true,default:({onSelect}:any)=> <button onClick={()=>onSelect({city:'قم',province:'قم',count:1,latitude:34,longitude:50,id:7,kind:"files"})}>نقشه فایل‌ها</button>}))
jest.mock('@mui/x-charts/BarChart',()=>({BarChart:()=> <div>نمودار مقایسه</div>}))
jest.mock('@mui/x-charts/LineChart',()=>({LineChart:()=> <div>نمودار روند</div>}))
jest.mock('@mui/x-charts/PieChart',()=>({PieChart:()=> <div>نمودار توزیع</div>}))
jest.mock('./TodayImportantTasks',()=>()=> <div>وظایف امروز</div>)
jest.mock('./PersonalReminders',()=>({PersonalReminders:()=> <div>یادآوری‌ها</div>}))
jest.mock('./EstateAnalytics',()=>({__esModule:true,default:({admin}:any)=><h2>{admin?'آمار و مقایسه مناطق':'عملکرد دفتر و کارشناسان من'}</h2>}))
function Location(){const l=useLocation();return <output data-testid="location">{l.pathname+l.search}</output>}
jest.setTimeout(20000)
const counts=Object.fromEntries(['files','agencies','experts','requests','followups','contracts','customers'].map(key=>[key,{total:14,recent:2,previous:1}]))
beforeEach(()=>{localStorage.clear();jest.clearAllMocks();(api.get as jest.Mock).mockResolvedValue({data:{data:{results:[]}}});(DataProvider.get as jest.Mock).mockImplementation(resource=>Promise.resolve({data:resource==='dashboard/'?{announcements:{results:[{id:1,title:'اطلاعیه کامل',description:'متن کامل اطلاعیه',created_at:'2026-11-04'}],total_results:1},important_tasks:{total_results:2,completed_count:1,pending_count:1}}:{counts,points:[],rows:[],groups:[],timeline:[],distribution:[],offices:[],experts:[],notes:[],market_index:{scope:'همه محدوده‌های مجاز',sample_size:0,price_per_meter:null,mean_listing_age_days:null,change_percent:null},matching_files:0,mapped_files:0,matching_items:0,mapped_items:0}}))})
function show(role='superadmin',office_code?:string){render(<CurrentUserContext.Provider value={{user:{role,office_code,first_name:'سجاد'} as any,setUser:jest.fn()}}><MemoryRouter><DashboardLayout/><Location/></MemoryRouter></CurrentUserContext.Provider>)}
test('reference search opens the filtered list while the compact map shows properties',async()=>{
 show()
 await waitFor(()=>expect(within(screen.getByLabelText('خلاصه آمار')).getAllByText('۱۴').length).toBe(6))

 const section=within(screen.getByLabelText('نقشه و فهرست ملکینو'))
 expect(section.queryByRole('checkbox')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'جستجوی پیشرفته ملک'}))
 fireEvent.change(screen.getByRole('combobox',{name:'نوع ملک',exact:true}),{target:{value:'آپارتمان'}})
 fireEvent.click(await screen.findByRole('option',{name:'آپارتمان'}))
 fireEvent.change(screen.getByLabelText('قیمت از (تومان)'),{target:{value:'۱۲۳۴'}})
 fireEvent.click(screen.getByRole('button',{name:'جستجوی ملک'}))
 const explorer=within(await screen.findByRole('dialog',{name:'نقشه و فهرست تمام‌عرض ملکینو'}))
 expect((explorer.getByRole('checkbox',{name:'فایل‌های ملکی'}) as HTMLInputElement).checked).toBe(true)
 expect(explorer.getByRole('button',{name:'انتخاب نوع نمایش'}).textContent).toContain('نمای لیستی')
 await waitFor(()=>expect((DataProvider.get as jest.Mock).mock.calls.some(([url])=>String(url).includes('propertyType=')&&String(url).includes('priceFrom=1234'))).toBe(true))
})
test('agency removes extra reports and invalid ranges do not navigate',async()=>{
 show('agency','0001')
 fireEvent.click(screen.getByRole('button',{name:'کد و وضعیت دفتر'}))
 expect(screen.getByText('0001')).toBeTruthy()
 expect(screen.getByRole('button',{name:'کپی کد دفتر'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'بستن'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect(screen.queryByRole('heading',{name:'عملکرد دفتر و کارشناسان من'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'جستجوی پیشرفته ملک'}));expect(screen.queryByRole('combobox',{name:'استان'})).toBeNull();expect(screen.getByRole('combobox',{name:'منطقه'})).toBeTruthy();fireEvent.change(screen.getByLabelText('قیمت از (تومان)'),{target:{value:'500'}});fireEvent.change(screen.getByLabelText('قیمت تا (تومان)'),{target:{value:'100'}});fireEvent.click(screen.getByRole('button',{name:'جستجوی ملک'}));expect(await screen.findByText('حداکثر قیمت نباید کمتر از حداقل باشد.')).toBeTruthy();expect(screen.getByTestId('location').textContent).toBe('/')
})

test('selecting a map record reveals a detail form and then opens its live file',async()=>{show();fireEvent.click(await screen.findByRole('button',{name:'نقشه فایل‌ها'}, {timeout:5000}));expect(await screen.findByRole('region',{name:'جزئیات مورد انتخاب‌شده'})).toBeTruthy();fireEvent.click(screen.getByRole('link',{name:'باز کردن پرونده'}));expect(screen.getByTestId('location').textContent).toBe('/files?detail=7')})

test('superadmin sees geographic aggregates instead of raw recent requests and contracts',async()=>{
 show()
 expect(screen.getByRole('heading',{name:'مقایسه تعداد درخواست‌ها در مناطق'})).toBeTruthy()
 expect(screen.getByRole('heading',{name:'مقایسه تعداد قراردادها در مناطق'})).toBeTruthy()
 expect(screen.queryByRole('heading',{name:'جدیدترین درخواست‌ها'})).toBeNull()
 expect(screen.queryByRole('heading',{name:'آخرین قراردادهای منعقد شده'})).toBeNull()
 await waitFor(()=>expect(DataProvider.get).toHaveBeenCalledWith('dashboard/estate-overview/',expect.anything()))
})

test('draft search filters survive opening and closing before a refresh', async () => {
 show()
 fireEvent.click(screen.getByRole('button',{name:'جستجوی پیشرفته ملک'}))
 fireEvent.change(screen.getByRole('textbox',{name:'کد ملک'}),{target:{value:'۷۷'}})
 fireEvent.click(screen.getByRole('button',{name:'بستن'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 fireEvent.click(screen.getByRole('button',{name:'جستجوی پیشرفته ملک'}))
 expect((screen.getByRole('textbox',{name:'کد ملک'}) as HTMLInputElement).value).toBe('77')
 expect(localStorage.getItem('mlkino:dashboard-saved-searches')).toBeNull()
})

test('ordinary accounts keep national geography and can open a published result', async () => {
 const original=(DataProvider.get as jest.Mock).getMockImplementation()!
 ;(DataProvider.get as jest.Mock).mockImplementation((resource,params)=>String(resource).includes('browse=1')
  ? Promise.resolve({data:{rows:[{id:98,kind:'requests',city:'قم',title:'درخواست عمومی قم',count:1,public:true}],points:[],matching_items:1,mapped_items:0,offices:[]}})
  : original(resource,params))
 show('user')
 fireEvent.click(screen.getByRole('button',{name:'جستجوی پیشرفته ملک'}))
 expect(screen.getByRole('combobox',{name:'استان'})).toBeTruthy()
 fireEvent.mouseDown(screen.getByRole('combobox',{name:'مرتب‌سازی نتایج'}))
 fireEvent.click(await screen.findByRole('option',{name:'بیشترین قیمت'}))
 fireEvent.click(screen.getByRole('button',{name:'جستجوی ملک'}))
 const link=await screen.findByRole('link',{name:'درخواست عمومی قم'})
 expect(link.getAttribute('href')).toMatch(/\/requests\/98$/)
 await waitFor(()=>expect((DataProvider.get as jest.Mock).mock.calls.some(([url])=>String(url).includes('sort=price_desc'))).toBe(true))
})

test('office dashboard lists the promoted server records and uses live routes',async()=>{
 const original=(DataProvider.get as jest.Mock).getMockImplementation()!
 ;(DataProvider.get as jest.Mock).mockImplementation(async (resource,params)=>{
  const response=await original(resource,params)
  if(params?.include_featured)return {data:{...response.data,featured_files:[{id:77,title:'ملک ویژه واقعی',propertyType:'آپارتمان',totalPrice:4000000,images:[]}]}}
  return response
 })
 show('agency')
 const links=await screen.findAllByRole('link',{name:'ملک ویژه واقعی'}, {timeout: 7000})
 expect(links[0].getAttribute('href')).toBe('/files?detail=77')
 expect(DataProvider.get).toHaveBeenCalledWith('files/',{page_size:5,stats:'0'})
 expect(screen.getByRole('heading',{name:'عملکرد مشاوران برتر'})).toBeTruthy()
})
test('expert dashboard omits paid promotion, period summary and advisor ranking',()=>{
 show('expert')
 expect(screen.queryByRole('heading',{name:'ملک‌های ویژه'})).toBeNull()
 expect(screen.queryByRole('heading',{name:'خلاصه عملکرد دوره'})).toBeNull()
 expect(screen.queryByRole('heading',{name:'عملکرد مشاوران برتر'})).toBeNull()
 expect(screen.getByRole('heading',{name:'وضعیت درخواست‌ها'})).toBeTruthy()
})


test('all dashboard sections are visible together and report filters survive using advanced search', async()=>{
 show()
 expect(screen.queryByRole('tab')).toBeNull()
 expect(screen.getByRole('heading',{name:'نبض کسب‌وکار'})).toBeTruthy()
 expect(screen.getByRole('heading',{name:'ملک‌ها و موقعیت‌ها'})).toBeTruthy()
 expect(screen.getByRole('heading',{name:'برنامه و فعالیت‌ها'})).toBeTruthy()
 expect(screen.getByRole('heading',{name:'روند ثبت فایل‌های جدید'})).toBeTruthy()
 expect(screen.getByRole('region',{name:'نقشه و فهرست ملکینو'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'فیلتر روند ثبت فایل‌های جدید'}))
 fireEvent.change(screen.getByRole('textbox',{name:'متراژ از'}),{target:{value:'80'}})
 fireEvent.click(screen.getByRole('button',{name:'اعمال و بستن'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 fireEvent.click(screen.getByRole('button',{name:'جستجوی پیشرفته ملک'}))
 fireEvent.change(screen.getByRole('textbox',{name:'کد ملک'}),{target:{value:'77'}})
 fireEvent.click(screen.getByRole('button',{name:'بستن'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 fireEvent.click(screen.getByRole('button',{name:'فیلتر روند ثبت فایل‌های جدید'}))
 expect((screen.getByRole('textbox',{name:'متراژ از'}) as HTMLInputElement).value).toBe('80')
})

test('failed overview has a retry and does not invent zero statistics', async()=>{
 const original=(DataProvider.get as jest.Mock).getMockImplementation()!
 ;(DataProvider.get as jest.Mock).mockImplementation((resource,params)=>resource==='dashboard/estate-overview/'?Promise.reject(new Error('offline')):original(resource,params))
 show('user')
 expect((await screen.findAllByText('دریافت آمار انجام نشد.')).length).toBeGreaterThan(0)
 const summary=within(screen.getByLabelText('خلاصه آمار'))
 expect(summary.queryByText('۰')).toBeNull()
 expect(summary.getAllByText('دریافت نشد')).toHaveLength(4)
 fireEvent.click(screen.getAllByRole('button',{name:'تلاش مجدد'})[0])
 await waitFor(()=>expect((DataProvider.get as jest.Mock).mock.calls.filter(([url])=>url==='dashboard/estate-overview/').length).toBe(2))
})


test('a successful empty overview shows genuine zeros instead of loading placeholders',async()=>{
 const original=(DataProvider.get as jest.Mock).getMockImplementation()!
 ;(DataProvider.get as jest.Mock).mockImplementation(async(resource,params)=>{
  const response=await original(resource,params)
  return resource==='dashboard/estate-overview/'?{data:{...response.data,counts:Object.fromEntries(Object.keys(counts).map(key=>[key,{total:0,recent:0,previous:0}]))}}:response
 })
 show('user')
 await waitFor(()=>expect(within(screen.getByLabelText('خلاصه آمار')).getAllByText('۰').length).toBe(4))
 expect(within(screen.getByLabelText('خلاصه آمار')).queryByText('در حال دریافت')).toBeNull()
})

test.each(['agency', 'expert', 'superadmin'])('BUG-05 %s submits the complete property code through the advanced dashboard search', async role => {
 show(role)
 fireEvent.click(screen.getByRole('button', {name: 'جستجوی پیشرفته ملک'}))
 fireEvent.change(screen.getByRole('textbox', {name: 'کد ملک'}), {target: {value: 'MLK-۰۰۰۰۲'}})
 expect((screen.getByRole('textbox', {name: 'کد ملک'}) as HTMLInputElement).value).toBe('MLK-00002')
 fireEvent.click(screen.getByRole('button', {name: 'جستجوی ملک'}))
 const explorer = within(await screen.findByRole('dialog', {name: 'نقشه و فهرست تمام‌عرض ملکینو'}))
 expect(explorer.getByRole('button', {name: 'انتخاب نوع نمایش'}).textContent).toContain('نمای لیستی')
 await waitFor(() => expect((DataProvider.get as jest.Mock).mock.calls.some(([resource]) => {
  const url = new URL(String(resource), 'http://test.local/')
  return url.pathname.endsWith('/dashboard/estate-overview/') && url.searchParams.get('recordId') === 'MLK-00002' && url.searchParams.get('advanced') === '1' && url.searchParams.get('browse') === '1'
 })).toBe(true))
})
