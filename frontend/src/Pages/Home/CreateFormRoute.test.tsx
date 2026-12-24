import '@testing-library/jest-dom'
import {useLayoutEffect, useState} from 'react'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {Link, MemoryRouter, Route, Routes, useLocation, useNavigate} from 'react-router-dom'
import {DataProvider} from '../../Core/DataProvider'
import {TicketsCreate} from '../Tickets/Create/TicketsCreate'
import {AnnouncementCreate} from '../Announcement/Create/AnnouncementCreate'
import {CreateFormRoute} from './CreateFormRoute'

jest.mock('react-redux', () => ({useSelector: () => false, useDispatch: () => jest.fn()}))
jest.mock('../../Core/DataProvider', () => ({DataProvider: {post: jest.fn()}}))

type Snapshot = {path: string; subject?: string; title?: string}
function PageControls({snapshots}: {snapshots: Snapshot[]}) {
    const location = useLocation(), navigate = useNavigate()
    useLayoutEffect(() => {
        snapshots.push({path: location.pathname,
            subject: document.querySelector<HTMLInputElement>('input[name="subject"]')?.value,
            title: document.querySelector<HTMLInputElement>('input[name="title"]')?.value})
    }, [location.pathname, snapshots])
    return <nav><Link to="/tickets/create">تیکت تازه</Link><Link to="/other-ticket/create">فرم دیگر</Link><Link to="/announcements/create">اطلاعیه تازه</Link><Link to="/list">فهرست</Link>
        <button onClick={() => navigate(-1)}>صفحهٔ قبل</button></nav>
}
function show(path = '/tickets/create') {
    const snapshots: Snapshot[] = []
    function Pages() {
        const [revision, setRevision] = useState(0)
        return <>
        <Routes>
            <Route path="/tickets/create" element={<CreateFormRoute>{props => <TicketsCreate {...props}/>}</CreateFormRoute>}/>
            <Route path="/other-ticket/create" element={<CreateFormRoute>{props => <TicketsCreate {...props}/>}</CreateFormRoute>}/>
            <Route path="/announcements/create" element={<CreateFormRoute>{props => <AnnouncementCreate {...props}/>}</CreateFormRoute>}/>
            <Route path="/list" element={<p>فهرست رکوردها</p>}/>
        </Routes>
        <PageControls snapshots={snapshots}/>
        <button onClick={() => setRevision(value => value + 1)}>بازرندر {revision}</button>
        </>
    }
    render(<MemoryRouter initialEntries={[path]}><Pages/></MemoryRouter>)
    return snapshots
}
function fillTicket() {
    fireEvent.change(screen.getByRole('textbox', {name: /موضوع تیکت/}), {target: {value: 'موضوع ثبت‌نشده'}})
    fireEvent.change(screen.getByRole('textbox', {name: /متن درخواست/}), {target: {value: 'متن خصوصی ثبت‌نشده'}})
    fireEvent.change(screen.getByLabelText('فایل پیوست'), {target: {files: [new File(['report'], 'unsaved.pdf', {type: 'application/pdf'})]}})
}
function expectEmptyTicket() {
    expect(screen.getByRole('textbox', {name: /موضوع تیکت/})).toHaveValue('')
    expect(screen.getByRole('textbox', {name: /متن درخواست/})).toHaveValue('')
    expect(screen.queryByText('unsaved.pdf')).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'ثبت تیکت'})).toBeDisabled()
}
beforeEach(() => jest.clearAllMocks())

test('leaving an unsent ticket clears text and attachments, including browser back navigation', () => {
    const snapshots = show()
    fillTicket()
    fireEvent.click(screen.getByRole('link', {name: 'فهرست'}))
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ قبل'}))
    expect(snapshots[snapshots.length - 1]).toEqual(expect.objectContaining({path: '/tickets/create', subject: ''}))
    expectEmptyTicket()
    expect(DataProvider.post).not.toHaveBeenCalled()
})

test('an unsaved announcement is cleared after visiting another page and returning', () => {
    const snapshots = show('/announcements/create')
    fireEvent.change(screen.getByRole('textbox', {name: 'عنوان'}), {target: {value: 'عنوان ثبت‌نشده'}})
    fireEvent.change(screen.getByRole('textbox', {name: 'توضیحات'}), {target: {value: 'توضیحات ثبت‌نشده'}})
    fireEvent.click(screen.getByRole('link', {name: 'تیکت تازه'}))
    expectEmptyTicket()
    fireEvent.click(screen.getByRole('link', {name: 'اطلاعیه تازه'}))
    expect(snapshots[snapshots.length - 1]).toEqual(expect.objectContaining({title: ''}))
    expect(screen.getByRole('textbox', {name: 'عنوان'})).toHaveValue('')
    expect(screen.getByRole('textbox', {name: 'توضیحات'})).toHaveValue('')
    expect(DataProvider.post).not.toHaveBeenCalled()
})

test('re-renders on the current page keep the active input, while another pathname starts clean', () => {
    show()
    fillTicket()
    fireEvent.click(screen.getByRole('button', {name: 'بازرندر 0'}))
    expect(screen.getByRole('textbox', {name: /موضوع تیکت/})).toHaveValue('موضوع ثبت‌نشده')
    expect(screen.getByText('unsaved.pdf')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', {name: 'فرم دیگر'}))
    expectEmptyTicket()
})

test('a failed save can be retried on the same page, but its draft and error clear on leaving', async () => {
    ;(DataProvider.post as jest.Mock).mockRejectedValueOnce(Error('خطای آزمایشی ذخیره'))
    show()
    fillTicket()
    fireEvent.click(screen.getByRole('button', {name: 'ثبت تیکت'}))
    await screen.findByText('خطای آزمایشی ذخیره')
    await waitFor(() => expect(screen.getByRole('button', {name: 'ثبت تیکت'})).toBeEnabled())
    expect(screen.getByRole('textbox', {name: /موضوع تیکت/})).toHaveValue('موضوع ثبت‌نشده')
    fireEvent.click(screen.getByRole('link', {name: 'فرم دیگر'}))
    expectEmptyTicket()
    expect(screen.queryByText('خطای آزمایشی ذخیره')).not.toBeInTheDocument()
    expect(DataProvider.post).toHaveBeenCalledTimes(1)
})
