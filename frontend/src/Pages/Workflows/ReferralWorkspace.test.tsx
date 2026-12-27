import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {configureStore} from '@reduxjs/toolkit'
import {Provider} from 'react-redux'
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import {ThemeProvider} from '@mui/material'
import {AppTheme} from '../../Theme'
import roleReducer from '../../redux/RoleSlice'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {SETTINGS_DEFAULTS} from '../Settings/defaults'
import api from '../../Core/Request'
import {ReferralWorkspace} from './ReferralWorkspace'
import {canAccessUserRoute} from '../../Core/AccessControl'
import {isRemovedPanelSectionLink} from '../../Core/RemovedPanelSections'
import type {Referral} from './referralPresentation'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))
jest.mock('../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))
const row: Referral = {id: 7, property_id: 21, property_kind: 'file', property_title: 'آپارتمان ارجاع‌شده', location: {city: 'قم', neighborhood: ['صفائیه']}, contract_type: 'فروش', property_type: 'آپارتمان', can_open_property: false, can_accept: true, expert_id: 10, expert_name: 'کارشناس دفتر', office_name: 'دفتر نمونهٔ تست', status: 'pending', expires_at: '2099-01-01T10:00:00Z', attempt: 2, created_at: '2026-12-20T08:00:00Z', history: [{event: 'routing.assigned', actor_id: null, created_at: '2026-12-20T08:00:00Z'}]}
const envelope = (data: any) => ({data: {data}})
function Location() {const location = useLocation(); return <output data-testid="route">{location.pathname + location.search}</output>}
function show(role = 'expert', path = '/assignments', permissions = {}) {
    const store = configureStore({reducer: {role: roleReducer}})
    return render(<Provider store={store}><ThemeProvider theme={AppTheme}><CurrentUserContext.Provider value={{user: {id: 10, role, permissions} as any, setUser: jest.fn()}}><MemoryRouter initialEntries={[path]}><Routes><Route path="/assignments" element={<ReferralWorkspace/>}/><Route path="/assignments/:id" element={<ReferralWorkspace/>}/></Routes><Location/></MemoryRouter></CurrentUserContext.Provider></ThemeProvider></Provider>)
}
beforeEach(() => {
    jest.clearAllMocks(); localStorage.clear()
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: SETTINGS_DEFAULTS})
    ;(api.get as jest.Mock).mockResolvedValue(envelope({results: [row], total_results: 27, page_size: 12}))
    ;(api.post as jest.Mock).mockResolvedValue(envelope({...row, status: 'accepted', can_accept: false, can_open_property: true}))
})

test('loads actual scoped referrals, opens a deep link and preserves private property access', async () => {
    ;(api.get as jest.Mock).mockResolvedValue(envelope({results: [{...row, can_accept: false}], total_results: 27, page_size: 12}))
    show('user', '/assignments?referral=7')
    await screen.findByText(row.property_title)
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('referral=7'), expect.anything())
    expect(screen.getByText('۲۷ نتیجه')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'جزئیات ارجاع'}))
    const dialog = screen.getByRole('dialog', {name: /جزئیات ارجاع/})
    expect(within(dialog).queryByRole('link', {name: 'مشاهده پرونده ملکی'})).toBeNull()
    expect(within(dialog).getByText(/اطلاعات خصوصی این پرونده/)).toBeVisible()
    expect(within(dialog).getByText('پرونده به کارشناس ارجاع شد')).toBeVisible()
    expect(screen.queryByRole('link', {name: 'تنظیمات توزیع'})).toBeNull()
})

test('acceptance requires confirmation, keeps publication opt-in and blocks duplicate requests', async () => {
    let finish!: (value: any) => void
    ;(api.post as jest.Mock).mockImplementation(() => new Promise(resolve => {finish = resolve}))
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'پذیرش پرونده'}))
    expect(api.post).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', {name: 'پذیرش پرونده'})
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()
    fireEvent.click(within(dialog).getByRole('button', {name: 'تأیید و ثبت پاسخ'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/assignments/7/respond/', {decision: 'accept', publish: false}))
    expect(within(dialog).getByRole('button', {name: 'در حال ثبت…'})).toBeDisabled()
    await act(async () => finish(envelope({...row, status: 'accepted', can_accept: false})))
    await screen.findByText('پرونده با موفقیت پذیرفته شد.')
    expect(api.post).toHaveBeenCalledTimes(1)
})

test('publication restrictions remain effective and expired referrals cannot be accepted', async () => {
    ;(api.get as jest.Mock).mockResolvedValue(envelope({results: [{...row, expires_at: '2020-01-01T10:00:00Z'}], total_results: 1}))
    show('expert', '/assignments', {can_publish: false})
    expect(await screen.findByRole('button', {name: 'پذیرش پرونده'})).toBeDisabled()
    expect(screen.getByText('مهلت پاسخ پایان یافته است')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
})

test('a recipient without publication permission accepts without a publication option', async () => {
    show('expert', '/assignments', {can_publish: false})
    fireEvent.click(await screen.findByRole('button', {name: 'پذیرش پرونده'}))
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'تأیید و ثبت پاسخ'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('workflows/assignments/7/respond/', {decision: 'accept', publish: false}))
    await screen.findByText('پرونده با موفقیت پذیرفته شد.')
})

test('ordinary owners can follow their referrals without response actions', async () => {
    ;(api.get as jest.Mock).mockResolvedValue(envelope({results: [{...row, can_accept: false, can_open_property: true}], total_results: 1}))
    show('user')
    fireEvent.click(await screen.findByRole('button', {name: 'جزئیات ارجاع'}))
    expect(screen.queryByRole('button', {name: 'پذیرش پرونده'})).toBeNull()
    expect(screen.getByRole('link', {name: 'مشاهده پرونده ملکی'})).toHaveAttribute('href', '/files?detail=21')
    expect(screen.queryByRole('button', {name: 'ارجاع به کارشناس دیگر'})).toBeNull()
})

test.each(['expert', 'superadmin'])('a closed request shows cancelled history without response or rerouting actions for %s', async role => {
    ;(api.get as jest.Mock).mockResolvedValue(envelope({results: [{
        ...row, property_kind: 'request', status: 'cancelled', can_accept: false, expires_at: null,
        history: [{event: 'routing.cancelled', actor_id: 20, created_at: row.created_at}],
    }], total_results: 1}))
    show(role)
    expect(await screen.findByText('لغوشده')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'جزئیات ارجاع'}))
    const dialog = screen.getByRole('dialog', {name: /جزئیات ارجاع/})
    expect(within(dialog).getByText('ارجاع به علت بسته‌شدن درخواست لغو شد')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'پذیرش پرونده'})).toBeNull()
    expect(screen.queryByRole('button', {name: 'رد و ارجاع بعدی'})).toBeNull()
    expect(screen.queryByRole('button', {name: 'ارجاع به کارشناس دیگر'})).toBeNull()
    expect(api.post).not.toHaveBeenCalled()
})

test('market offices have acceptance but not expert rejection', async () => {
    ;(api.get as jest.Mock).mockResolvedValue(envelope({results: [{...row, status: 'market', expires_at: null}], total_results: 1}))
    show('agency')
    fireEvent.click(await screen.findByRole('button', {name: 'جزئیات ارجاع'}))
    expect(screen.getByRole('button', {name: 'پذیرش پرونده'})).toBeEnabled()
    expect(screen.queryByRole('button', {name: 'رد و ارجاع بعدی'})).toBeNull()
})

test('filters and pagination request the backend and reset the page when filters change', async () => {
    show()
    await screen.findByText(row.property_title)
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ ۲'}))
    await waitFor(() => expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining('page=2'), expect.anything()))
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'جستجوی ارجاع‌ها'}), {target: {value: 'قم'}})
    await waitFor(() => expect(api.get).toHaveBeenLastCalledWith(expect.stringMatching(/page=1.*search=/), expect.anything()))
    expect(screen.getByTestId('route')).toHaveTextContent('search=')
})

test('list selection uses the shared table and persists independently in the browser', async () => {
    show()
    await screen.findByText(row.property_title)
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    fireEvent.click(screen.getByRole('menuitemradio', {name: 'نمای لیستی'}))
    expect(screen.getByRole('table', {name: 'فهرست ارجاع‌ها'})).toBeInTheDocument()
    expect(localStorage.getItem('view-mode:referrals')).toBe('list')
})

test('network errors retain retry feedback rather than a false empty state', async () => {
    ;(api.get as jest.Mock).mockRejectedValue(new Error('دریافت ناموفق بود'))
    show()
    await screen.findByText('دریافت ناموفق بود')
    expect(screen.queryByText('ارجاعی برای نمایش وجود ندارد')).toBeNull()
    expect(screen.getByRole('button', {name: 'بازخوانی'})).toBeEnabled()
})

test('superadmin can search the expert directory and manually refer a non-accepted record', async () => {
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => envelope(path.startsWith('users/') ? {results: [{id: 42, full_name: 'کارشناس مقصد آزمون'}]} : {results: [{...row, can_accept: false}], total_results: 1}))
    show('superadmin')
    fireEvent.click(await screen.findByRole('button', {name: 'جزئیات ارجاع'}))
    fireEvent.click(screen.getByRole('button', {name: 'ارجاع به کارشناس دیگر'}))
    const input = screen.getByRole('combobox', {name: 'کارشناس مقصد'})
    fireEvent.change(input, {target: {value: 'آزمون'}})
    fireEvent.click(await screen.findByRole('option', {name: 'کارشناس مقصد آزمون'}))
    fireEvent.click(screen.getByRole('button', {name: 'ثبت ارجاع'}))
    await screen.findByText('ارجاع به کارشناس مقصد ثبت شد.')
    expect(api.post).toHaveBeenCalledWith('workflows/assignments/7/refer/', {expert_id: 42})
    expect((api.get as jest.Mock).mock.calls.some(([path]) => path.startsWith('users/?group=expert'))).toBe(true)
})

test('rejecting an expired-on-server referral retains the error and refreshes the inbox', async () => {
    ;(api.post as jest.Mock).mockRejectedValueOnce(new Error('مهلت این ارجاع تمام شد'))
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'جزئیات ارجاع'}))
    fireEvent.click(screen.getByRole('button', {name: 'رد و ارجاع بعدی'}))
    fireEvent.click(screen.getByRole('button', {name: 'تأیید و ثبت پاسخ'}))
    await screen.findByText('مهلت این ارجاع تمام شد')
    expect(api.post).toHaveBeenCalledWith('workflows/assignments/7/respond/', {decision: 'reject'})
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
})

test('a page that becomes empty after an action returns to the last available page', async () => {
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => envelope({results: path.includes('page=3') ? [] : [row], total_results: 13}))
    show('expert', '/assignments?page=3')
    await screen.findByText(row.property_title)
    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining('page=2'), expect.anything())
})

test('routing links are restored while seller requests remain removed and settings remain admin-only', () => {
    expect(isRemovedPanelSectionLink('/assignments?referral=7')).toBe(false)
    expect(isRemovedPanelSectionLink('/routing-settings')).toBe(false)
    expect(isRemovedPanelSectionLink('/panel/seller-requests')).toBe(true)
    for (const role of ['user', 'expert', 'agency']) expect(canAccessUserRoute(role, '/routing-settings/')).toBe(false)
    expect(canAccessUserRoute('superadmin', '/routing-settings')).toBe(true)
})
