import {selectView} from '../../testUtils/selectView'
import '@testing-library/jest-dom'
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {MemoryRouter,useLocation} from 'react-router-dom'
import FilesWorkspace from './FilesWorkspace'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import type {FileRecord} from './filePresentation'
jest.mock('../../Core/DataProvider',()=>({DataProvider:{get:jest.fn(),post:jest.fn(),patch:jest.fn(),delete:jest.fn()}}))
jest.mock('../../Core/FavoritesContext',()=>({useFavorites:()=>({ids:new Set(),loading:false,toggle:jest.fn().mockResolvedValue(undefined)})}))
jest.mock('./PropertyCard/ImageGallery',()=>({ImageGallery:()=>null}))
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:async(path:string)=>({data:path.endsWith('/featured/')?{mode:'office',featured:false,duration_days:7,eligible:false,can_activate:false,owner_price_toman:null,payment_available:false}:{data:path.endsWith('/documents/')?[]:{results:[]}}})}}))
jest.setTimeout(20000)
const first:FileRecord={id:1,title:'واحد نمونه',propertyType:'آپارتمان',contractType:'فروش',city:'قم',status:'فعال',area:112,totalPrice:5000000000,roomCount:2,floor:4,images:['/front.jpg','/room.jpg'],amenities:['پارکینگ','آسانسور'],created_at:'2026-11-01T10:00:00Z',updated_at:'2026-11-10T10:00:00Z',ownerName:'مالک نمونه'}
const second:FileRecord={id:2,title:'زمین نمونه',propertyType:'زمین',contractType:'فروش',city:'تهران',status:'در انتظار بررسی',area:200,images:[]}
function Location(){return <output data-testid="location">{useLocation().search}</output>}
function show(path='/files',role='agency'){render(<CurrentUserContext.Provider value={{user:{role} as any,setUser:jest.fn()}}><MemoryRouter initialEntries={[path]}><FilesWorkspace/><Location/></MemoryRouter></CurrentUserContext.Provider>)}
beforeEach(()=>{localStorage.clear();jest.clearAllMocks();(DataProvider.get as jest.Mock).mockImplementation(resource=>Promise.resolve({data:resource.startsWith('locations/')?{results:[]}:resource==='files/1/'?first:resource.startsWith('workflows/visits/')?{results:[]}:{results:[first,second],total_results:2,stats:{total:2,active:1}}}));(DataProvider.post as jest.Mock).mockResolvedValue({data:{}});(DataProvider.patch as jest.Mock).mockImplementation((resource,{data})=>Promise.resolve({data:{...first,...data}}))})
test('switches cards to selectable table and forwards search filters',async()=>{show();expect(await screen.findByRole('button',{name:'مشاهده واحد نمونه'})).toBeTruthy();expect(screen.getAllByRole('article')).toHaveLength(2);selectView('نمای لیستی');expect(await screen.findByRole('table')).toBeTruthy();fireEvent.click(screen.getByRole('checkbox',{name:'انتخاب MLK-00001'}));expect(screen.getByText('۱ فایل انتخاب شده')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'جستجو و فیلترها'}));fireEvent.change(screen.getByRole('textbox',{name:'جستجو در فایل‌ها'}),{target:{value:'آپارتمان'}});await waitFor(()=>expect(DataProvider.get).toHaveBeenCalledWith('files/',expect.objectContaining({search:'آپارتمان'})));expect(screen.getByText('۰ فایل انتخاب شده')).toBeTruthy();expect(localStorage.getItem('view-mode:files')).toBe('list')})
test('bulk archive reports partial failure and keeps failed records for retry',async()=>{(DataProvider.post as jest.Mock).mockImplementation((resource,{data})=>data.id===2?Promise.reject(new Error('مجوز کافی نیست')):Promise.resolve({data:{}}));show();await screen.findByRole('button',{name:'مشاهده واحد نمونه'});selectView('نمای لیستی');fireEvent.click(screen.getByRole('checkbox',{name:'انتخاب همه فایل‌های صفحه'}));fireEvent.click(screen.getByRole('button',{name:'آرشیو / بازیابی'}));fireEvent.click(screen.getByRole('button',{name:'تأیید'}));expect(await screen.findByText(/۱ فایل تغییر نکرد/)).toBeTruthy();expect(DataProvider.post).toHaveBeenCalledWith('workflows/archive/',{data:{entity_type:'property',id:1,archived:true}});expect(DataProvider.post).toHaveBeenCalledWith('workflows/archive/',{data:{entity_type:'property',id:2,archived:true}});expect(screen.getByRole('dialog')).toHaveTextContent('۱ فایل برای آرشیو')})
test('details gallery, note editing and deep-link close preserve the file list',async()=>{show('/files?detail=1');await screen.findByRole('heading',{name:/واحد نمونه — فروش/});const dialog=screen.getByRole('dialog');expect(within(dialog).getByText('موقعیت دقیق روی نقشه ثبت نشده است.')).toBeTruthy();fireEvent.click(within(dialog).getByRole('button',{name:'انتخاب تصویر ۲'}));expect(within(within(dialog).getByRole('button',{name:'بزرگ‌نمایی تصویر ملک'})).getByRole('img')).toHaveAttribute('src','http://localhost/room.jpg');fireEvent.click(within(dialog).getByRole('button',{name:'ثبت یادداشت'}));fireEvent.change(screen.getByRole('textbox',{name:'یادداشت'}),{target:{value:'پیگیری تماس با مالک'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره یادداشت'}));await waitFor(()=>expect(DataProvider.patch).toHaveBeenCalledWith('files/1/',{data:{internalNote:'پیگیری تماس با مالک'}}));await waitFor(()=>expect(screen.queryByRole('textbox',{name:'یادداشت'})).toBeNull(),{timeout:5000});fireEvent.click(screen.getByRole('button',{name:'بستن جزئیات فایل'}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull(),{timeout:5000});expect(screen.getByTestId('location')).not.toHaveTextContent('detail=')})
test('failed list requests clear old rows and invalid pagination is bounded',async()=>{(DataProvider.get as jest.Mock).mockImplementation((resource,params)=>resource.startsWith('locations/')?Promise.resolve({data:{results:[]}}):params?.search==='failure'?Promise.reject(new Error('دریافت فایل‌ها ناموفق بود')):Promise.resolve({data:{results:[first,second],total_results:2,stats:{total:2,active:1}}}));show('/files?page=999&page_size=-5');await screen.findByRole('button',{name:'مشاهده واحد نمونه'});await waitFor(()=>expect(DataProvider.get).toHaveBeenCalledWith('files/',expect.objectContaining({page:'1',page_size:'24'})));fireEvent.click(screen.getByRole('button',{name:'جستجو و فیلترها'}));fireEvent.change(screen.getByRole('textbox',{name:'جستجو در فایل‌ها'}),{target:{value:'failure'}});expect(await screen.findByText('دریافت فایل‌ها ناموفق بود')).toBeTruthy();expect(screen.queryByRole('article')).toBeNull();expect(screen.getByRole('button',{name:'خروجی اکسل'})).toBeDisabled()})

test('superadmin sees the real workspace without file creation or editing',async()=>{show('/files?detail=1','superadmin');await screen.findByRole('heading',{name:/واحد نمونه — فروش/});expect(screen.queryByRole('button',{name:'ثبت فایل جدید'})).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'ویرایش فایل'})).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'تعیین زمان بازدید'})).not.toBeInTheDocument()})


test('file detail shows persisted technical values and omits blank optional rows',async()=>{
 (DataProvider.get as jest.Mock).mockImplementation(resource=>Promise.resolve({data:resource==='files/1/'?
  {...first,propertyType:'باغ ویلا',documentType:'سایر',documentTypeOther:'سند توافقی',technical:{landArea:400,pool:false,utilities:['آب','برق']}}:
  {results:[first],total_results:1}}))
 show('/files?detail=1')
 await screen.findByRole('heading',{name:/واحد نمونه — فروش/})
 const dialog=screen.getByRole('dialog')
 expect(within(dialog).getByText('سند توافقی')).toBeVisible()
 expect(within(dialog).queryByText('وضعیت تصرف')).not.toBeInTheDocument()
 fireEvent.click(within(dialog).getByRole('tab',{name:'مشخصات فنی'}))
 expect(within(dialog).getByText('متراژ کل زمین')).toBeVisible()
 expect(within(dialog).getByText('۴۰۰')).toBeVisible()
 expect(within(dialog).getByText('خیر')).toBeVisible()
 expect(within(dialog).getByText('آب، برق')).toBeVisible()
})

test('URL search stays applied while filters start closed and retain the value after reopening',async()=>{
 show('/files?search=قم')
 await screen.findByRole('button',{name:'مشاهده واحد نمونه'})
 const toggle=screen.getByRole('button',{name:'جستجو و فیلترها'})
 expect(toggle).toHaveAttribute('aria-expanded','false')
 expect(screen.queryByRole('textbox',{name:'جستجو در فایل‌ها'})).toBeNull()
 expect(DataProvider.get).toHaveBeenCalledWith('files/',expect.objectContaining({search:'قم'}))
 fireEvent.click(toggle)
 expect(screen.getByRole('textbox',{name:'جستجو در فایل‌ها'})).toHaveValue('قم')
 fireEvent.click(toggle)
 fireEvent.click(toggle)
 expect(screen.getByRole('textbox',{name:'جستجو در فایل‌ها'})).toHaveValue('قم')
})

test('pagination and page-size reset preserve the existing location filters in the URL and API',async()=>{
 (DataProvider.get as jest.Mock).mockImplementation(resource=>Promise.resolve({data:resource.startsWith('locations/')?{results:[]}:{results:[first],total_results:60}}))
 show('/files?page=2&page_size=10&city=قم')
 await screen.findByRole('button',{name:'مشاهده واحد نمونه'})
 fireEvent.click(screen.getByRole('button',{name:'صفحهٔ ۳'}))
 await waitFor(()=>expect(DataProvider.get).toHaveBeenCalledWith('files/',expect.objectContaining({page:'3',page_size:'10',city:'قم'})))
 fireEvent.mouseDown(screen.getByRole('combobox',{name:'تعداد در صفحه'}))
 fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'۲۴'}))
 await waitFor(()=>expect(DataProvider.get).toHaveBeenCalledWith('files/',expect.objectContaining({page:'1',page_size:'24',city:'قم'})))
 expect(screen.getByTestId('location')).toHaveTextContent('page_size=24')
 expect(screen.getByTestId('location')).not.toHaveTextContent('page=3')
})

test.each([false,true])('legacy demo URL ignores stored samples when backend is empty or fails (%s)',async(fails)=>{
 localStorage.setItem('mlkino:file-design:v1',JSON.stringify([{id:900001,title:'فایل ساختگی قدیمی'}]))
 ;(DataProvider.get as jest.Mock).mockImplementation((resource:string)=>resource==='files/'&&fails?Promise.reject(Error('خطای دریافت فایل')):Promise.resolve({data:{results:[],total_results:0}}))
 show('/files?demo=1')
 await screen.findByText(fails?'خطای دریافت فایل':'فایلی با این جستجو پیدا نشد.')
 expect(DataProvider.get).toHaveBeenCalledWith('files/',expect.any(Object))
 expect(screen.queryAllByRole('article')).toHaveLength(0)
 expect(screen.queryByText('فایل ساختگی قدیمی')).toBeNull()
 expect(screen.queryByRole('button',{name:/داده.*نمونه/})).toBeNull()
})

test.each(['agency','expert'])('archived file detail disables booking for %s but keeps history accessible',async role=>{
 (DataProvider.get as jest.Mock).mockImplementation(resource=>Promise.resolve({data:resource==='files/1/'?
  {...first,archived:true,publication_state:'draft'}:{results:[{...first,archived:true}],total_results:1}}))
 show('/files?detail=1',role)
 await screen.findByRole('heading',{name:/واحد نمونه — فروش/})
 const dialog=screen.getByRole('dialog')
 expect(within(dialog).getByRole('button',{name:'رزرو بازدید'})).toBeDisabled()
 expect(within(dialog).queryByRole('button',{name:'تعیین زمان بازدید'})).not.toBeInTheDocument()
 expect(within(dialog).getByText('برای فایل بایگانی‌شده امکان رزرو بازدید وجود ندارد.')).toBeVisible()
 expect(within(dialog).getByRole('tab',{name:/بازدید/})).toBeEnabled()
})

test('featured status returned by backend is visible in both card and list views',async()=>{
 (DataProvider.get as jest.Mock).mockResolvedValue({data:{results:[{...first,featured:true}],total_results:1}})
 show()
 expect(await screen.findByText('ویژه')).toBeVisible()
 selectView('نمای لیستی')
 expect(await screen.findByText('ویژه')).toBeVisible()
})
