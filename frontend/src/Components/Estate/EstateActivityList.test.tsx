import '@testing-library/jest-dom'
import {MemoryRouter} from 'react-router-dom'
import {ThemeProvider} from '@mui/material/styles'
import {AppTheme} from '../../Theme'
jest.mock('react-redux',()=>({useDispatch:()=>jest.fn()}))
jest.mock('../../Core/Request',()=>({__esModule:true,default:{get:jest.fn().mockResolvedValue({data:{data:{results:[]}}}),post:jest.fn()}}))
import {fireEvent,render as renderUI,screen,within,waitFor} from '@testing-library/react'
import {EstateActivityList} from './EstateActivityList'
function render(element: React.ReactElement) {return renderUI(<ThemeProvider theme={AppTheme}><MemoryRouter>{element}</MemoryRouter></ThemeProvider>)}
const rows=[{id:1,file_name:'آپارتمان سالاریه',full_name:'علی',phone_number:'09120000001',date:'2026-08-15T12:00:00',description:'بازدید',status:'در حال پیگیری'},{id:2,file_name:'ویلای چمران',full_name:'مریم',date:'2026-08-15T12:00:00',description:'تماس',status:'انجام شده'}]
jest.setTimeout(20000)
beforeEach(()=>localStorage.clear())
test('follow-up reference view searches rows, opens details, and edits the selected record',async()=>{
 const save=jest.fn();render(<EstateActivityList onRetry={jest.fn()} kind="follow-ups" rows={rows} onSave={save}/>);
 expect(screen.getByRole('heading',{name:'مدیریت پیگیری‌ها'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'جستجو و فیلترها'}));fireEvent.change(screen.getByRole('textbox',{name:'جستجو در پیگیری‌ها…'}),{target:{value:'سالاریه'}});expect(screen.queryByText('ویلای چمران')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'مشاهده جزئیات'}));expect(screen.getByRole('dialog')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'بستن'}));
 fireEvent.click(await screen.findByRole('button',{name:'ویرایش آپارتمان سالاریه'}));const dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/نام ملک/),{target:{value:'آپارتمان ویرایش‌شده'}});fireEvent.click(within(dialog).getByRole('button',{name:'ذخیره'}));expect(save).toHaveBeenCalledWith(expect.objectContaining({id:1,file_name:'آپارتمان ویرایش‌شده'}))
})
test('contracts show the contract amount and a usable contract detail dialog',()=>{
 render(<EstateActivityList onRetry={jest.fn()} kind="contracts" rows={[{id:8,file_name:'دفتر امین',meeting_manager:'سارا',contract_datetime:'2026-08-15T12:00:00',agreed_price:850000000,description:'توافق طرفین',status:'در انتظار امضا'}]}/>);
 expect(screen.getByRole('heading',{name:'مدیریت قراردادها'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'مشاهده قرارداد'}));expect(within(screen.getByRole('dialog')).getByText('توافق طرفین')).toBeTruthy()
})

test('failed saves retain the draft and allow retry',async()=>{
 const save=jest.fn().mockRejectedValueOnce(new Error('خطای ارتباط')).mockResolvedValueOnce(undefined)
 render(<EstateActivityList onRetry={jest.fn()} kind="contracts" rows={[]} onSave={save}/>);fireEvent.click(screen.getByRole('button',{name:/ثبت قرارداد جدید/}));fireEvent.change(screen.getByLabelText(/نام ملک/),{target:{value:'قرارداد حفظ‌شده'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره',exact:true}));
 expect(await screen.findByRole('alert')).toBeTruthy();expect((screen.getByLabelText(/نام ملک/) as HTMLInputElement).value).toBe('قرارداد حفظ‌شده');fireEvent.click(screen.getByRole('button',{name:'ذخیره',exact:true}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());expect(save).toHaveBeenCalledTimes(2)
})


test('follow-ups use the panel table and retain the selected view on return', async () => {
 const first=render(<EstateActivityList kind="follow-ups" rows={rows} onRetry={jest.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'انتخاب نوع نمایش'}))
 fireEvent.click(screen.getByRole('menuitemradio',{name:'نمای لیستی'}))
 const list=screen.getByRole('table',{name:'فهرست پیگیری‌ها'})
 expect(within(list).getAllByRole('row')).toHaveLength(3)
 fireEvent.click(within(list).getByRole('button',{name:'مشاهده جزئیات ویلای چمران'}))
 expect(within(screen.getByRole('dialog',{name:'جزئیات پیگیری'})).getByText('مریم')).toBeVisible()
 fireEvent.click(screen.getByRole('button',{name:'بستن'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
 first.unmount()
 render(<EstateActivityList kind="follow-ups" rows={rows} onRetry={jest.fn()}/>)
 expect(screen.getByRole('table',{name:'فهرست پیگیری‌ها'})).toBeVisible()
 expect(screen.getByRole('button',{name:'انتخاب نوع نمایش'})).toHaveTextContent('نمای لیستی')
})

test('desktop follow-up list exposes a table with all rows and accessible row actions', async () => {
 const original=window.matchMedia
 window.matchMedia=jest.fn().mockImplementation(query=>({matches:query==='(min-width: 1100px)',media:query,addListener:jest.fn(),removeListener:jest.fn()}))
 try {
  render(<EstateActivityList kind="follow-ups" rows={rows} onRetry={jest.fn()} onSave={jest.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'انتخاب نوع نمایش'}))
  fireEvent.click(screen.getByRole('menuitemradio',{name:'نمای لیستی'}))
  const table=screen.getByRole('table',{name:'فهرست پیگیری‌ها'})
  expect(within(table).getAllByRole('row')).toHaveLength(3)
  expect(within(table).getByRole('link',{name:'09120000001'})).toHaveAttribute('href','tel:09120000001')
  fireEvent.click(within(table).getByRole('button',{name:'مشاهده جزئیات آپارتمان سالاریه'}))
  expect(screen.getByRole('dialog',{name:'جزئیات پیگیری'})).toHaveTextContent('آپارتمان سالاریه')
 } finally {window.matchMedia=original}
})

test('follow-up details group notes and contact data and preserve protected attachment and property links', async () => {
 const row={...rows[0],id:15,property_id:31,office_id:2,priority:'high',result:'زمان بازدید تأیید شد',statusDescription:'هماهنگی انجام شد',notes:'مشتری بعدازظهر پاسخ‌گو است',attachment_url:'/private/attachment',created_at:'2026-12-17T10:00:00Z'}
 render(<EstateActivityList kind="follow-ups" rows={[row]} onRetry={jest.fn()} onSave={jest.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'مشاهده جزئیات'}))
 const detail=within(screen.getByRole('dialog',{name:'جزئیات پیگیری'}))
 expect(document.querySelectorAll('#followup-detail-title')).toHaveLength(1)
 expect(detail.getByText('اولویت فوری')).toBeVisible()
 for(const value of [row.result,row.statusDescription,row.notes])expect(detail.getByText(value)).toBeVisible()
 expect(detail.getByRole('link',{name:'تماس با مشتری'})).toHaveAttribute('href','tel:09120000001')
 expect(detail.getByRole('link',{name:'مشاهده ملک مرتبط'})).toHaveAttribute('href','/files?demo=0&detail=31')
 expect(detail.getByRole('link',{name:'دریافت پیوست'}).getAttribute('href')).toContain('/workflows/activities/15/attachment/')
 fireEvent.click(detail.getByRole('button',{name:'اطلاعات ثبت و موارد تکمیلی'}))
 expect(detail.getByText('شناسه دفتر')).toBeVisible()
 fireEvent.click(detail.getByRole('button',{name:'ویرایش پیگیری'}))
 const edit=within(await screen.findByRole('dialog',{name:'ویرایش'}))
 expect(edit.getByLabelText('نام ملک')).toHaveValue(row.file_name)
})

test('recording a result from follow-up details selects the correct row and closes details', async () => {
 const change=jest.fn()
 render(<EstateActivityList kind="follow-ups" rows={rows} onRetry={jest.fn()} onStatus={change}/>)
 fireEvent.click(screen.getAllByRole('button',{name:'مشاهده جزئیات'})[1])
 fireEvent.click(screen.getByRole('button',{name:'ثبت نتیجه'}))
 expect(change).toHaveBeenCalledWith(rows[1])
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})
