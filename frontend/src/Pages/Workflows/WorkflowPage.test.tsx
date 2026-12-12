import '@testing-library/jest-dom'
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {MemoryRouter,useLocation} from 'react-router-dom'
import {WorkflowPage} from './WorkflowPage'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
const mockToggle=jest.fn()
jest.mock('../../Core/FavoritesContext',()=>({useFavorites:()=>({ids:new Set([31]),loading:false,toggle:mockToggle})}))
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn(),post:jest.fn(),patch:jest.fn(),delete:jest.fn()}}))
beforeAll(()=>{Object.defineProperty(globalThis,'crypto',{value:require('crypto').webcrypto,configurable:true})})
const response=(results:any[],extra={})=>({data:{data:{results,total_results:results.length,...extra}}})
beforeEach(()=>{jest.clearAllMocks();mockToggle.mockResolvedValue(undefined);(api.get as jest.Mock).mockResolvedValue(response([]));(api.post as jest.Mock).mockResolvedValue({data:{data:{id:1}}});(api.patch as jest.Mock).mockResolvedValue({data:{data:{id:1}}});(api.delete as jest.Mock).mockResolvedValue({data:{data:{}}})})
function Location(){const location=useLocation();return <output data-testid="location">{location.pathname+location.search}</output>}
function show(section:any,role='expert',path='/'){return render(<CurrentUserContext.Provider value={{user:{id:7,role} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[path]}><WorkflowPage section={section}/><Location/></MemoryRouter></CurrentUserContext.Provider>)}
test('CRM lists contacts without a manual create action', async () => {
    show('contacts')
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('button', {name: 'ثبت جدید'})).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})
test('assignment acceptance preserves explicit publication choice',async()=>{(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path==='workflows/assignments/'?[{id:12,property_id:3,property_title:'ملک ارجاعی',status:'pending',expires_at:new Date(Date.now()+600000).toISOString(),expert_name:'کارشناس',can_accept:true}]:[])));show('assignments');fireEvent.click(await screen.findByRole('button',{name:'پذیرش درخواست'}));await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/assignments/12/respond/',{decision:'accept',publish:false}))})
test('market office can publish one accepted record without changing other choices',async()=>{
 (api.get as jest.Mock).mockResolvedValue(response([
  {id:12,property_id:3,property_title:'درخواست اول',status:'market',can_accept:true},
  {id:13,property_id:4,property_title:'درخواست دوم',status:'market',can_accept:true},
 ]))
 show('assignments','agency')
 const options=await screen.findAllByRole('checkbox',{name:'پس از پذیرش منتشر شود'})
 fireEvent.click(options[0])
 expect(options[1]).not.toBeChecked()
 const decisions=screen.getAllByRole('button',{name:'پذیرش درخواست'})
 fireEvent.click(decisions[1])
 await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/assignments/13/respond/',{decision:'accept',publish:false}))
 expect(screen.queryByRole('button',{name:'رد و ارجاع بعدی'})).not.toBeInTheDocument()
})
test('financial retry retains idempotency key and draft until server success',async()=>{(api.post as jest.Mock).mockRejectedValueOnce({response:{data:{message:'ثبت موقتاً انجام نشد'}}}).mockResolvedValue({data:{data:{id:9}}});show('finance','agency');fireEvent.click(screen.getByRole('button',{name:'ثبت جدید'}));fireEvent.change(screen.getByLabelText(/مبلغ/),{target:{value:'۱۲۵۰۰۰'}});fireEvent.change(screen.getByLabelText(/شرح سند/),{target:{value:'سند آزمایشی'}});fireEvent.click(screen.getByRole('button',{name:'ثبت اطلاعات'}));await screen.findByText('ثبت موقتاً انجام نشد');expect(screen.getByRole('dialog')).toBeTruthy();const first=(api.post as jest.Mock).mock.calls[0][1];expect(first.amount).toBe('125000');expect(first.idempotency_key).toHaveLength(36);fireEvent.click(screen.getByRole('button',{name:'ثبت اطلاعات'}));await waitFor(()=>expect(api.post).toHaveBeenCalledTimes(2));expect((api.post as jest.Mock).mock.calls[1][1].idempotency_key).toBe(first.idempotency_key)})
test('visitor booking only loads expert calendar slots and does not request CRM permissions',async()=>{(api.get as jest.Mock).mockImplementation((path:string)=>Promise.resolve(response(path.startsWith('workflows/visit-slots/')?[{id:5,property_id:2,property_title:'آپارتمان قم',available:1,capacity:2,starts_at:'2026-11-10T10:00:00Z',ends_at:'2026-11-10T11:00:00Z'}]:[])));show('visits','user','/visits?property=2');fireEvent.click(screen.getByRole('button',{name:'رزرو بازدید'}));fireEvent.click(await screen.findByText(/۱ ظرفیت/));fireEvent.click(screen.getByRole('button',{name:'ثبت اطلاعات'}));await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/visits/',{slot_id:5}));expect((api.get as jest.Mock).mock.calls.some(([path])=>String(path).includes('contacts'))).toBe(false)})
test('archived records restore via backend without deleting data',async()=>{(api.get as jest.Mock).mockResolvedValue(response([{id:4,entity_type:'property',title:'ملک بایگانی'}]));show('archive');fireEvent.click(await screen.findByRole('button',{name:'بازیابی از بایگانی'}));await waitFor(()=>expect(api.post).toHaveBeenCalledWith('workflows/archive/',{entity_type:'property',id:4,archived:false}))})

const favorite={id:900,property_id:31,property:{id:31,title:'آپارتمان دلخواه',city:'قم',area:112,totalPrice:5000000000,roomCount:2,floor:4,contractType:'فروش',images:['https://example.com/property.jpg'],expert:{name:'کارشناس نمونه'}}}
test('favorites use the shared file card with property identity and read-only actions',async()=>{
 (api.get as jest.Mock).mockResolvedValue(response([favorite]));show('favorites','user')
 const card=await screen.findByRole('article')
 expect(card).toHaveClass('property-file-card')
 expect(within(card).getByRole('img',{name:'آپارتمان دلخواه'})).toHaveAttribute('src','https://example.com/property.jpg')
 expect(within(card).getByText('۵٬۰۰۰٬۰۰۰٬۰۰۰ تومان')).toBeVisible()
 expect(within(card).getByText('کارشناس نمونه')).toBeVisible()
 expect(within(card).getByRole('button',{name:'علاقه‌مندی MLK-00031'})).toHaveAttribute('aria-pressed','true')
 expect(within(card).queryByRole('button',{name:/ویرایش|آرشیو/})).not.toBeInTheDocument()
 fireEvent.click(within(card).getByRole('button',{name:'مشاهده آپارتمان دلخواه'}))
 expect(screen.getByTestId('location')).toHaveTextContent('/files?demo=0&detail=31')
})
test('removing a favorite refreshes the list only after successful removal',async()=>{
 (api.get as jest.Mock).mockResolvedValueOnce(response([favorite])).mockResolvedValue(response([]));show('favorites','user')
 fireEvent.click(await screen.findByRole('button',{name:'علاقه‌مندی MLK-00031'}))
 await waitFor(()=>expect(mockToggle).toHaveBeenCalledWith(31))
 expect(await screen.findByText('هنوز ملکی ذخیره نکرده‌اید.')).toBeVisible()
 expect(screen.queryByRole('article')).not.toBeInTheDocument()
})
test('failed favorite removal keeps the card and displays the error',async()=>{
 mockToggle.mockRejectedValueOnce(Error('حذف انجام نشد'))
 ;(api.get as jest.Mock).mockResolvedValue(response([favorite]));show('favorites','user')
 fireEvent.click(await screen.findByRole('button',{name:'علاقه‌مندی MLK-00031'}))
 expect(await screen.findByText('حذف انجام نشد')).toBeVisible()
 expect(screen.getByRole('article')).toBeVisible()
 expect(api.get).toHaveBeenCalledTimes(1)
})
test('favorite sharing provides the property link when clipboard is unavailable',async()=>{
 (api.get as jest.Mock).mockResolvedValue(response([favorite]));show('favorites','user')
 fireEvent.click(await screen.findByRole('button',{name:'اشتراک آپارتمان دلخواه'}))
 expect(await screen.findByRole('textbox',{name:'پیوند فایل'})).toHaveValue('آپارتمان دلخواه\nhttp://localhost/files?demo=0&detail=31')
})
