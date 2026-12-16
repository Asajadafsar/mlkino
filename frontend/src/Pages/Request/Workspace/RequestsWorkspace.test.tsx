import {selectView} from '../../../testUtils/selectView'
import '@testing-library/jest-dom'
import {render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import RequestsWorkspace from './RequestsWorkspace'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {DataProvider} from '../../../Core/DataProvider'
import {requestSamples,resetRequestSamples,filterRequests,saveRequest,requestBudget} from './requestData'
jest.mock('../../../Core/DataProvider',()=>({DataProvider:{get:jest.fn(),post:jest.fn(),patch:jest.fn()}}))
jest.setTimeout(25000)
beforeEach(()=>{localStorage.clear();resetRequestSamples();jest.clearAllMocks();(DataProvider.get as jest.Mock).mockResolvedValue({data:{results:[],total_results:0}})})
function show(path='/requests?demo=1'){render(<CurrentUserContext.Provider value={{user:{role:'agency'} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[path]}><RequestsWorkspace/></MemoryRouter></CurrentUserContext.Provider>)}
test('sample request cards, list, budget ranges and bulk state use local data only',async()=>{show();expect(await screen.findAllByRole('article')).toHaveLength(8);selectView('نمای لیستی');expect(screen.getByRole('table')).toBeTruthy();fireEvent.click(screen.getByRole('checkbox',{name:'انتخاب همه درخواست‌های صفحه'}));fireEvent.click(screen.getByRole('button',{name:'تغییر وضعیت'}));fireEvent.click(screen.getByRole('button',{name:'تأیید'}));await waitFor(()=>expect(requestSamples().every(r=>r.requestStatus==='در حال بررسی')).toBe(true));expect(DataProvider.patch).not.toHaveBeenCalled();expect(DataProvider.get).not.toHaveBeenCalled()})
test('request details retain desired budget, multiple areas and save notes and final status',async()=>{show();await screen.findAllByRole('article');fireEvent.click(screen.getByRole('button',{name:'مشاهده خرید آپارتمان نوساز در ولنجک'}));const dialog=await screen.findByRole('dialog');expect(within(dialog).getByRole('heading',{name:'خرید آپارتمان نوساز در ولنجک'})).toBeTruthy();fireEvent.click(within(dialog).getByRole('tab',{name:'یادداشت‌ها',exact:true}));fireEvent.click(screen.getByRole('button',{name:'افزودن / ویرایش یادداشت'}));fireEvent.change(screen.getByRole('textbox',{name:'متن'}),{target:{value:'یادداشت آزمایشی درخواست'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره',exact:true}));await waitFor(()=>expect(requestSamples()[0].notes?.[0].text).toBe('یادداشت آزمایشی درخواست'));await waitFor(()=>expect(screen.queryByRole('textbox',{name:'متن'})).toBeNull(),{timeout:5000});fireEvent.click(screen.getByRole('radio',{name:'وصل به نتیجه'}));fireEvent.click(screen.getByRole('button',{name:'ثبت وضعیت نهایی'}));await waitFor(()=>expect(requestSamples()[0].requestStatus).toBe('وصل به نتیجه'));expect(DataProvider.post).not.toHaveBeenCalled()})
test('normal request route reads the backend and retains the existing create/edit routes',async()=>{(DataProvider.get as jest.Mock).mockResolvedValue({data:{results:[{id:5,title:'درخواست واقعی',requestStatus:'باز',city:'قم'}],total_results:1}});show('/requests');expect(await screen.findByRole('button',{name:'مشاهده درخواست واقعی'})).toBeTruthy();expect(DataProvider.get).toHaveBeenCalledWith('requests/?page=1&page_size=100&stats=0');expect(screen.queryByText('درخواست‌های نمونهٔ نمایشی')).toBeNull()})
test('filters respect request-specific rent, area overlap, state and desired neighborhoods',async()=>{const rows=requestSamples();expect(filterRequests(rows,{kind:'رهن و اجاره'})).toHaveLength(2);expect(filterRequests(rows,{kind:'خرید',city:'قم'})).toHaveLength(1);expect(filterRequests(rows,{neighborhood:'سالاریه'})).toHaveLength(1);expect(filterRequests(rows,{areaFrom:'2000'})).toHaveLength(0);expect(requestBudget(rows[1])).toContain((500000000).toLocaleString('fa-IR'));await saveRequest(rows[1],{requestStatus:'بسته شده'});expect(filterRequests(requestSamples(),{state:'بسته شده'})).toHaveLength(2)})

test('shows the first page while the next page is still loading', async () => {
    let finish!: (value: object) => void
    ;(DataProvider.get as jest.Mock).mockResolvedValueOnce({data:{results:[{id:8,title:'اولین درخواست'}],total_results:2}})
        .mockImplementationOnce(() => new Promise(resolve => {finish = resolve}))
    show('/requests')
    expect(await screen.findByRole('button',{name:'مشاهده اولین درخواست'})).toBeTruthy()
    expect(screen.getByRole('progressbar',{name:'دریافت درخواست‌ها'})).toBeTruthy()
    finish({data:{results:[{id:9,title:'دومین درخواست'}],total_results:2}})
    expect(await screen.findByRole('button',{name:'مشاهده دومین درخواست'})).toBeTruthy()
})

test('request search in the URL remains applied with the filter section initially closed',async()=>{
 show('/requests?demo=1&search=ولنجک')
 expect(await screen.findAllByRole('article')).toHaveLength(1)
 const toggle=screen.getByRole('button',{name:/فیلترهای جستجوی درخواست‌ها/})
 expect(toggle.getAttribute('aria-expanded')).toBe('false')
 expect(screen.queryByRole('textbox',{name:'جستجوی درخواست'})).toBeNull()
 fireEvent.click(toggle)
 expect((screen.getByRole('textbox',{name:'جستجوی درخواست'}) as HTMLInputElement).value).toBe('ولنجک')
 fireEvent.click(toggle)
 fireEvent.click(toggle)
 expect((screen.getByRole('textbox',{name:'جستجوی درخواست'}) as HTMLInputElement).value).toBe('ولنجک')
})
