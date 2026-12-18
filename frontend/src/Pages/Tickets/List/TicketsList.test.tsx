import '@testing-library/jest-dom'
import {render, screen, fireEvent, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {TicketsList} from './TicketsList'
import {DataProvider} from '../../../Core/DataProvider'
import {CurrentUserContext} from '../../../Core/CurrentUser'
let mockAdmin = true
const mockDispatch = jest.fn()
jest.mock('../../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), post: jest.fn(), patch: jest.fn()}}))
jest.mock('react-redux', () => ({useSelector: () => mockAdmin, useDispatch: () => mockDispatch}))
jest.mock('../../../Components/Filter/DatePicker', () => ({__esModule: true, default: ({item, value, onChange}: any) => <input aria-label={item.label} value={value || ''} onChange={event => onChange(event.target.value)}/>}))
const ticket = {id: 4, subject: 'اشکال در ثبت ملک', status: 'open', creator: 7, creator_name: 'سارا احمدی', category: 'technical', category_display: 'فنی', updated_at: '2026-11-22', created_at: '2026-11-21', assigned_to: null, messages_count: 1}
const list = (results = [ticket]) => ({data: {results, total_results: results.length, stats: {open: results.length}, assignees: [{id: 9, first_name: 'مدیر', last_name: 'پشتیبانی'}]}})
function show() {render(<CurrentUserContext.Provider value={{user: {id: 9, role: mockAdmin ? 'superadmin' : 'user'} as any, setUser: jest.fn()}}><MemoryRouter><TicketsList/></MemoryRouter></CurrentUserContext.Provider>)}
beforeEach(() => {jest.clearAllMocks(); mockAdmin = true; (DataProvider.get as jest.Mock).mockResolvedValue(list())})

test('management ticket filters retain API scoping and reject inverted dates', async () => {
    show(); await screen.findByText(ticket.subject)
    expect(screen.queryByRole('button', {name: 'ثبت تیکت جدید'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'از تاریخ'}), {target: {value: '2026-11-25'}})
    fireEvent.change(screen.getByRole('textbox', {name: 'تا تاریخ'}), {target: {value: '2026-11-20'}})
    expect(await screen.findByText('تاریخ پایان باید پس از شروع باشد.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'پاک‌کردن فیلترها'}))
    await waitFor(() => expect(screen.queryByText('تاریخ پایان باید پس از شروع باشد.')).toBeNull())
    await screen.findByText(ticket.subject)
})

test('an empty user inbox has one creation action and one empty state', async () => {
    mockAdmin = false; (DataProvider.get as jest.Mock).mockResolvedValue(list([])); show()
    await screen.findByRole('heading', {name: 'هنوز تیکتی ثبت نکرده‌اید'})
    expect(screen.getAllByRole('button', {name: 'ثبت تیکت جدید'})).toHaveLength(1)
    expect(screen.queryByText('پشتیبانی در کنار شماست')).not.toBeInTheDocument()
    expect(screen.getAllByRole('region', {name: 'فهرست تیکت‌ها'})).toHaveLength(1)
})

test('user cards keep the existing conversation route without management actions', async () => {
    mockAdmin = false; show()
    const card = await screen.findByRole('article', {name: ticket.subject})
    expect(within(card).getByRole('link', {name: 'مشاهده گفتگو و پیگیری'})).toHaveAttribute('href', '/tickets/4')
    expect(screen.getAllByRole('button', {name: 'ثبت تیکت جدید'})).toHaveLength(1)
    expect(screen.queryByRole('button', {name: 'مشاهده و پاسخ'})).not.toBeInTheDocument()
})

test('filtered empty results offer a reset and preserve the single create action', async () => {
    mockAdmin = false; show(); await screen.findByText(ticket.subject)
    ;(DataProvider.get as jest.Mock).mockResolvedValue(list([]))
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'جستجوی تیکت'}), {target: {value: 'بدون نتیجه'}})
    await screen.findByRole('heading', {name: 'تیکتی با این فیلترها پیدا نشد'})
    expect(screen.getAllByRole('button', {name: 'ثبت تیکت جدید'})).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', {name: 'نمایش همه تیکت‌ها'}))
    expect(screen.getByRole('textbox', {name: 'جستجوی تیکت'})).toHaveValue('')
    await waitFor(() => expect(DataProvider.get).toHaveBeenLastCalledWith(expect.stringContaining('search=&status=&category=')))
})

test('management conversations open in a focused dialog and keep status and assignee updates', async () => {
    const detail = {...ticket, messages: [{id: 1, author: 7, author_name: 'سارا احمدی', body: 'لطفاً بررسی کنید', created_at: '2026-11-21', is_internal: false}]}
    ;(DataProvider.get as jest.Mock).mockImplementation((path: string) => Promise.resolve(path === 'tickets/4/' ? {data: detail} : list()))
    ;(DataProvider.patch as jest.Mock).mockImplementation((path, {data}) => Promise.resolve({data: {...detail, ...(path.includes('/status/') ? {status: data.status} : {assigned_to: data.assigned_to})}}))
    show(); fireEvent.click(await screen.findByRole('button', {name: 'مشاهده و پاسخ'}))
    const dialog = screen.getByRole('dialog', {name: 'گفتگو و رسیدگی به تیکت'})
    await within(dialog).findByText('لطفاً بررسی کنید')
    fireEvent.click(within(dialog).getByRole('button', {name: 'اطلاعات و رسیدگی به تیکت'}))
    fireEvent.mouseDown(within(dialog).getByRole('combobox', {name: 'وضعیت رسیدگی'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: 'در حال بررسی'}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('tickets/4/status/', {data: {status: 'in_progress'}}))
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await waitFor(() => expect(within(dialog).getByRole('combobox', {name: 'مسئول رسیدگی'})).toBeEnabled())
    fireEvent.mouseDown(within(dialog).getByRole('combobox', {name: 'مسئول رسیدگی'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: 'مدیر پشتیبانی'}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('tickets/4/assign/', {data: {assigned_to: 9}}))
    fireEvent.click(within(dialog).getByRole('button', {name: 'بستن جزئیات تیکت'}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('fetch failures show a retry without a misleading empty state', async () => {
    ;(DataProvider.get as jest.Mock).mockRejectedValue(Error('ارتباط قطع است')); show()
    await screen.findByText('ارتباط قطع است')
    expect(screen.getByRole('button', {name: 'تلاش مجدد'})).toBeEnabled()
    expect(screen.queryByRole('heading', {name: 'صندوق تیکت‌ها خالی است'})).not.toBeInTheDocument()
})

test('the create dialog has one title, one form and one submit action', async () => {
    mockAdmin = false; show(); await screen.findByText(ticket.subject)
    fireEvent.click(screen.getByRole('button', {name: 'ثبت تیکت جدید'}))
    const dialog = screen.getByRole('dialog', {name: 'ثبت تیکت جدید'})
    expect(within(dialog).getAllByRole('heading')).toHaveLength(1)
    expect(within(dialog).getByRole('form', {name: 'فرم ثبت تیکت'})).toBeInTheDocument()
    expect(within(dialog).getAllByRole('button', {name: 'ثبت تیکت'})).toHaveLength(1)
    expect(within(dialog).getByRole('button', {name: 'ثبت تیکت'})).toBeDisabled()
})
