import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {TicketConversation} from './TicketsEdit'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {DataProvider} from '../../../Core/DataProvider'
let mockAdmin = false
const mockDispatch = jest.fn()
jest.mock('react-redux', () => ({useSelector: () => mockAdmin, useDispatch: () => mockDispatch}))
jest.mock('../../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), post: jest.fn(), patch: jest.fn()}}))
const ticket = {id: 4, subject: 'بررسی فایل ملکی', creator: 7, creator_name: 'سارا احمدی', category: 'technical', category_display: 'فنی', status: 'open', assigned_to: null, assigned_to_name: null, created_at: '2026-12-10', updated_at: '2026-12-11', messages: [{id: 1, author: 7, author_name: 'سارا احمدی', body: 'متن درخواست اولیه', created_at: '2026-12-10', is_internal: false}, {id: 2, author: 9, author_name: 'کارشناس پشتیبانی', body: 'پاسخ پشتیبانی', created_at: '2026-12-11', is_internal: false}, {id: 3, author: 9, author_name: 'کارشناس پشتیبانی', body: 'جزئیات محرمانهٔ رسیدگی', created_at: '2026-12-11', is_internal: true}]}
function show(embedded = false) {return render(<CurrentUserContext.Provider value={{user: {id: 7, role: mockAdmin ? 'superadmin' : 'user'} as any, setUser: jest.fn()}}><MemoryRouter><TicketConversation ticketId={4} embedded={embedded}/></MemoryRouter></CurrentUserContext.Provider>)}
beforeEach(() => {jest.clearAllMocks(); mockAdmin = false; (DataProvider.get as jest.Mock).mockResolvedValue({data: ticket})})

test('user detail has a chronological thread and never exposes internal messages or staff directory', async () => {
    show(); await screen.findByRole('heading', {name: ticket.subject})
    const thread = screen.getByRole('region', {name: 'تاریخچه گفتگو'})
    expect(within(thread).getAllByRole('article')).toHaveLength(2)
    expect(within(within(thread).getAllByRole('article')[0]).getByText('متن درخواست اولیه')).toBeInTheDocument()
    expect(screen.queryByText('جزئیات محرمانهٔ رسیدگی')).not.toBeInTheDocument()
    expect(DataProvider.get).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('form', {name: 'فرم پاسخ به تیکت'})).toBeInTheDocument()
})

test('refresh preserves the reply draft and does not replace the thread with a loader', async () => {
    show(); await screen.findByText('متن درخواست اولیه')
    fireEvent.change(screen.getByLabelText('متن پاسخ'), {target: {value: 'پیش‌نویس پاسخ من'}})
    fireEvent.click(screen.getByRole('button', {name: 'بازخوانی گفتگو'}))
    await waitFor(() => expect(DataProvider.get).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole('button', {name: 'بازخوانی گفتگو'})).toBeEnabled())
    expect(screen.getByLabelText('متن پاسخ')).toHaveValue('پیش‌نویس پاسخ من')
    expect(screen.getByText('متن درخواست اولیه')).toBeInTheDocument()
})

test('admin detail uses the scoped ticket assignees and existing assignment endpoint', async () => {
    mockAdmin = true
    ;(DataProvider.get as jest.Mock).mockImplementation((path: string) => Promise.resolve({data: path === 'tickets/4/' ? ticket : {assignees: [{id: 9, first_name: 'مدیر', last_name: 'پشتیبانی'}]}}))
    ;(DataProvider.patch as jest.Mock).mockResolvedValue({data: {...ticket, assigned_to: 9, assigned_to_name: 'مدیر پشتیبانی'}})
    show(); await screen.findByText('جزئیات محرمانهٔ رسیدگی')
    await waitFor(() => expect(screen.getByRole('combobox', {name: 'مسئول رسیدگی'})).toBeEnabled())
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'مسئول رسیدگی'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: 'مدیر پشتیبانی'}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('tickets/4/assign/', {data: {assigned_to: 9}}))
    expect((DataProvider.get as jest.Mock).mock.calls.map(([path]) => path)).toEqual(expect.arrayContaining(['tickets/4/', 'tickets/?page_size=1']))
    expect((DataProvider.get as jest.Mock).mock.calls.some(([path]) => path.startsWith('users/'))).toBe(false)
})

test('compact detail keeps information collapsible without hiding the conversation', async () => {
    show(true); await screen.findByText('متن درخواست اولیه')
    expect(screen.queryByRole('button', {name: 'بستن تیکت'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'اطلاعات و رسیدگی به تیکت'}))
    expect(screen.getByRole('button', {name: 'بستن تیکت'})).toBeVisible()
    expect(screen.getByText('فنی')).toBeVisible()
})

test('closed tickets provide a single reopen action before replying', async () => {
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {...ticket, status: 'closed', closed_at: '2026-12-12'}})
    ;(DataProvider.patch as jest.Mock).mockResolvedValue({data: ticket})
    show(); await screen.findByText('این تیکت بسته شده است')
    expect(screen.queryByRole('form', {name: 'فرم پاسخ به تیکت'})).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', {name: 'بازگشایی تیکت'})).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', {name: 'بازگشایی تیکت'}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('tickets/4/status/', {data: {status: 'open'}}))
    expect(await screen.findByRole('form', {name: 'فرم پاسخ به تیکت'})).toBeInTheDocument()
})


test('an older refresh response cannot overwrite a reply that just succeeded', async () => {
    let resolveRefresh: (value: any) => void = () => {}
    ;(DataProvider.get as jest.Mock).mockResolvedValueOnce({data: ticket}).mockImplementation(() => new Promise(resolve => {resolveRefresh = resolve}))
    const latest = {...ticket, messages: [...ticket.messages, {id: 4, author: 7, author_name: 'سارا احمدی', body: 'پاسخ جدید من', created_at: '2026-12-12', is_internal: false}]}
    ;(DataProvider.post as jest.Mock).mockResolvedValue({data: latest})
    show(); await screen.findByText('متن درخواست اولیه')
    fireEvent.click(screen.getByRole('button', {name: 'بازخوانی گفتگو'}))
    await waitFor(() => expect(DataProvider.get).toHaveBeenCalledTimes(2))
    fireEvent.change(screen.getByLabelText('متن پاسخ'), {target: {value: 'پاسخ جدید من'}})
    fireEvent.click(screen.getByRole('button', {name: 'ارسال پاسخ'}))
    await screen.findByText('پاسخ جدید من')
    await act(async () => {resolveRefresh({data: ticket})})
    expect(screen.getByText('پاسخ جدید من')).toBeInTheDocument()
})
