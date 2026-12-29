import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, useLocation} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {useRealtime} from '../../Core/RealtimeContext'
import api from '../../Core/Request'
import MyAnnouncements from './MyAnnouncements'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Core/RealtimeContext', () => ({useRealtime: jest.fn()}))

const notice = {id: 1, title: 'درخواست همکاری تأیید شد', body: 'نتیجهٔ درخواست شما ثبت شده است.',
    link: '/role-applications?request=expert', created_at: '2026-12-29T08:00:00Z', read_at: null}
const data = (results = [notice], unread_count = results.length) => ({data: {data: {results, unread_count}}})
function Location() {return <output data-testid="location">{useLocation().pathname + useLocation().search}</output>}
function Page({role = 'user', managed = false}: {role?: string; managed?: boolean}) {
    return <MemoryRouter initialEntries={['/my-announcements']}>
        <CurrentUserContext.Provider value={{user: {id: 1, role, managed_session: managed} as any, setUser: jest.fn()}}>
            <MyAnnouncements/><Location/>
        </CurrentUserContext.Provider>
    </MemoryRouter>
}
beforeEach(() => {
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockResolvedValue(data())
    ;(api.patch as jest.Mock).mockResolvedValue({data: {data: {updated: 1}}})
    ;(useRealtime as jest.Mock).mockReturnValue({lastEvent: null})
})

test.each(['user', 'expert', 'agency', 'superadmin'])('%s reads personal notices without opening profile or announcement administration', async role => {
    render(<Page role={role}/>)
    expect(await screen.findByRole('heading', {name: notice.title})).toBeVisible()
    expect(screen.getByRole('heading', {name: 'اطلاعیه‌های من', level: 1})).toBeVisible()
    expect(screen.getByTestId('location')).toHaveTextContent('/my-announcements')
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(api.get).toHaveBeenCalledWith(`${ACCOUNTS_URL}/notifications/`, expect.objectContaining({signal: expect.anything()}))
    expect(screen.getByRole('link', {name: 'مشاهدهٔ جزئیات'})).toHaveAttribute('href', notice.link)
    fireEvent.click(screen.getByRole('link', {name: 'مشاهدهٔ جزئیات'}))
    expect(screen.getByTestId('location')).toHaveTextContent(notice.link)
})

test('marks notices read using the existing API and reloads the server result', async () => {
    render(<Page/>)
    await screen.findByText(notice.title)
    ;(api.get as jest.Mock).mockResolvedValue(data([{...notice, read_at: notice.created_at} as any], 0))
    fireEvent.click(screen.getByRole('button', {name: 'خواندن همه'}))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith(`${ACCOUNTS_URL}/notifications/`, {}))
    await waitFor(() => expect(screen.getByRole('button', {name: 'خواندن همه'})).toBeDisabled())
    expect(screen.queryByText('جدید')).not.toBeInTheDocument()
    expect(api.get).toHaveBeenCalledTimes(2)
})

test('does not permit read mutations during a managed session', async () => {
    render(<Page managed/>)
    await screen.findByText(notice.title)
    expect(screen.getByRole('button', {name: 'خواندن همه'})).toBeDisabled()
    expect(api.patch).not.toHaveBeenCalled()
})

test('uses the shared empty state for an empty backend result', async () => {
    ;(api.get as jest.Mock).mockResolvedValue(data([], 0))
    render(<Page/>)
    expect(await screen.findByRole('region', {name: 'اطلاعیه‌ای ندارید.'})).toBeVisible()
    expect(screen.getByRole('button', {name: 'خواندن همه'})).toBeDisabled()
})

test('shows request errors and supports retry', async () => {
    ;(api.get as jest.Mock).mockRejectedValueOnce(Error('دریافت ناموفق بود'))
    render(<Page/>)
    expect(await screen.findByRole('alert')).toHaveTextContent('دریافت ناموفق بود')
    fireEvent.click(screen.getByRole('button', {name: 'تلاش مجدد'}))
    expect(await screen.findByText(notice.title)).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('refreshes when a new account notification arrives', async () => {
    const view = render(<Page/>)
    await screen.findByText(notice.title)
    ;(api.get as jest.Mock).mockResolvedValue(data([{...notice, title: 'پاسخ جدید تیکت'}]))
    ;(useRealtime as jest.Mock).mockReturnValue({lastEvent: {event: 'account.notification', data: {id: 2}}})
    view.rerender(<Page/>)
    expect(await screen.findByText('پاسخ جدید تیکت')).toBeVisible()
})

test('hides removed sections and rejects unsafe links while normalizing panel links', async () => {
    ;(api.get as jest.Mock).mockResolvedValue(data([
        {...notice, id: 1, link: '/panel/role-applications?request=expert'},
        {...notice, id: 2, title: 'بخش حذف‌شده', link: '/panel/seller-requests/1'},
        ...['javascript:alert(1)', '//example.invalid', '/panel//example.invalid', '/\\example.invalid', '/\nrole-applications', '/\u0000role-applications'].map((link, index) => ({...notice, id: 3 + index, link})),
    ]))
    render(<Page/>)
    const link = await screen.findByRole('link', {name: 'مشاهدهٔ جزئیات'})
    expect(link).toHaveAttribute('href', notice.link)
    expect(screen.queryByText('بخش حذف‌شده')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(1)
})
