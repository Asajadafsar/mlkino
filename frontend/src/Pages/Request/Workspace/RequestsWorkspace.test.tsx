import {selectView} from '../../../testUtils/selectView'
import '@testing-library/jest-dom'
import {render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import RequestsWorkspace from './RequestsWorkspace'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {DataProvider} from '../../../Core/DataProvider'
import {RequestRecord,filterRequests,requestBudget} from './requestData'
jest.mock('../../../Core/DataProvider',()=>({DataProvider:{get:jest.fn(),post:jest.fn(),patch:jest.fn()}}))
jest.mock('../../../Core/Request',()=>({__esModule:true,default:{get:async()=>({data:{data:{results:[]}}})}}))
jest.setTimeout(25000)
const first:RequestRecord={id:5,title:'درخواست خرید ولنجک',requesterName:'متقاضی الف',contractType:'فروش',requestStatus:'باز',city:'تهران',neighborhood:['ولنجک'],areaFrom:100,areaTo:150,totalPriceFrom:7000000000,totalPriceTo:9000000000}
const rental:RequestRecord={id:6,title:'درخواست اجاره قم',contractType:'رهن و اجاره',requestStatus:'باز',city:'قم',neighborhood:['سالاریه'],areaFrom:80,areaTo:120,mortgagePriceFrom:500000000,mortgagePriceTo:800000000}
const records=[first,rental]
beforeEach(()=>{
 localStorage.clear();jest.clearAllMocks()
 ;(DataProvider.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve({data:{results:path.startsWith('requests/')?records:[],total_results:path.startsWith('requests/')?records.length:0}}))
 ;(DataProvider.patch as jest.Mock).mockImplementation((path,{data})=>Promise.resolve({data:{...records.find(r=>path===`requests/${r.id}/`),...data}}))
})
function show(path='/requests'){render(<CurrentUserContext.Provider value={{user:{role:'agency'} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[path]}><RequestsWorkspace/></MemoryRouter></CurrentUserContext.Provider>)}
test.each(['/requests','/requests?demo=1'])('cards and list use backend records and bulk changes call API at %s',async(path)=>{
 show(path);expect(await screen.findAllByRole('article')).toHaveLength(2)
 expect(DataProvider.get).toHaveBeenCalledWith('requests/?page=1&page_size=100&stats=0')
 expect(screen.queryByRole('button',{name:/نمونه/})).not.toBeInTheDocument()
 selectView('نمای لیستی');fireEvent.click(screen.getByRole('checkbox',{name:'انتخاب همه درخواست‌های صفحه'}));fireEvent.click(screen.getByRole('button',{name:'تغییر وضعیت'}));fireEvent.click(screen.getByRole('button',{name:'تأیید'}))
 await waitFor(()=>expect(DataProvider.patch).toHaveBeenCalledWith('requests/5/',{data:{requestStatus:'در حال بررسی'}}))
 expect(DataProvider.patch).toHaveBeenCalledWith('requests/6/',{data:{requestStatus:'در حال بررسی'}})
})
test('request details save notes and final status through backend',async()=>{
 show('/requests?detail=5');const dialog=await screen.findByRole('dialog')
 expect(within(dialog).getByRole('heading',{name:first.title})).toBeInTheDocument()
 fireEvent.click(within(dialog).getByRole('tab',{name:'یادداشت‌ها',exact:true}));fireEvent.click(screen.getByRole('button',{name:'افزودن / ویرایش یادداشت'}));fireEvent.change(screen.getByRole('textbox',{name:'متن'}),{target:{value:'یادداشت پیگیری'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره',exact:true}))
 await waitFor(()=>expect(DataProvider.patch).toHaveBeenCalledWith('requests/5/',{data:{internalNote:'یادداشت پیگیری'}}))
 await waitFor(()=>expect(screen.queryByRole('textbox',{name:'متن'})).toBeNull())
 fireEvent.click(screen.getByRole('radio',{name:'وصل به نتیجه'}));fireEvent.click(screen.getByRole('button',{name:'ثبت وضعیت نهایی'}))
 await waitFor(()=>expect(DataProvider.patch).toHaveBeenCalledWith('requests/5/',{data:{requestStatus:'وصل به نتیجه'}}))
})
test('request filters combine rent, area, neighborhoods and budget',()=>{
 expect(filterRequests(records,{kind:'رهن و اجاره'})).toEqual([rental])
 expect(filterRequests(records,{neighborhood:'سالاریه',areaFrom:'100'})).toEqual([rental])
 expect(filterRequests(records,{areaFrom:'2000'})).toEqual([])
 expect(requestBudget(rental)).toContain((500000000).toLocaleString('fa-IR'))
})
test('shows the first page while the next page is still loading',async()=>{
 let finish!:(value:object)=>void
 ;(DataProvider.get as jest.Mock).mockResolvedValueOnce({data:{results:[first],total_results:2}}).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 show();expect(await screen.findByRole('button',{name:'مشاهده '+first.title})).toBeInTheDocument()
 expect(screen.getByRole('progressbar',{name:'دریافت درخواست‌ها'})).toBeInTheDocument()
 finish({data:{results:[rental],total_results:2}})
 expect(await screen.findByRole('button',{name:'مشاهده '+rental.title})).toBeInTheDocument()
})
test.each([false,true])('empty or failed backend does not read old sample localStorage (%s)',async(fails)=>{
 localStorage.setItem('mlkino:request-design:v1',JSON.stringify([{id:910001,title:'رکورد ساختگی قدیمی'}]))
 ;(DataProvider.get as jest.Mock)[fails?'mockRejectedValue':'mockResolvedValue'](fails?Error('خطای دریافت'):{data:{results:[],total_results:0}})
 show('/requests?demo=1');await waitFor(()=>expect(screen.queryByRole('progressbar',{name:'دریافت درخواست‌ها'})).toBeNull())
 expect(screen.queryAllByRole('article')).toHaveLength(0);expect(screen.queryByText('رکورد ساختگی قدیمی')).toBeNull()
 if(fails)expect(screen.getByText('خطای دریافت')).toBeInTheDocument()
})
test('URL filter remains applied while search controls start closed',async()=>{
 show('/requests?search=ولنجک');expect(await screen.findAllByRole('article')).toHaveLength(1)
 const toggle=screen.getByRole('button',{name:'جستجو و فیلترها'});expect(toggle).toHaveAttribute('aria-expanded','false')
 fireEvent.click(toggle);expect(screen.getByRole('textbox',{name:'جستجوی درخواست'})).toHaveValue('ولنجک')
})
