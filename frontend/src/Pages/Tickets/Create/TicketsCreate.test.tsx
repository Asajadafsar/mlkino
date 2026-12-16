import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {TicketsCreate} from './TicketsCreate'
import {DataProvider} from '../../../Core/DataProvider'
import type {TicketCreateInput} from '../Tickets'
let mockAdmin = false
const mockDispatch = jest.fn()
jest.mock('react-redux', () => ({useSelector: () => mockAdmin, useDispatch: () => mockDispatch}))
jest.mock('../../../Core/DataProvider', () => ({DataProvider: {post: jest.fn()}}))
const onSuccess = jest.fn(), onPendingChange = jest.fn()
function Form({attachment = null}: {attachment?: File | null}) {
    const [data, setData] = useState<TicketCreateInput>({category: 'technical', subject: '  مشکل ثبت ملک  ', message: '  لطفاً بررسی کنید  ', attachment})
    return <MemoryRouter><TicketsCreate embedded data={data} setData={setData} onSuccess={onSuccess} onPendingChange={onPendingChange}/></MemoryRouter>
}
beforeEach(() => {jest.clearAllMocks(); mockAdmin = false; (DataProvider.post as jest.Mock).mockResolvedValue({data: {id: 4}, message: 'ثبت شد'})})
test('the redesigned form keeps trimmed API fields and its success callback', async () => {
    render(<Form/>); fireEvent.click(screen.getByRole('button', {name: 'ثبت تیکت'}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('tickets/', {data: {category: 'technical', subject: 'مشکل ثبت ملک', message: 'لطفاً بررسی کنید'}}))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(onPendingChange).toHaveBeenCalledWith(true)
    expect(onPendingChange).toHaveBeenLastCalledWith(false)
})
test('attachments retain the existing multipart contract', async () => {
    const attachment = new File(['report'], 'report.pdf', {type: 'application/pdf'})
    render(<Form attachment={attachment}/>); fireEvent.click(screen.getByRole('button', {name: 'ثبت تیکت'}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalled())
    const payload = (DataProvider.post as jest.Mock).mock.calls[0][1].data as FormData
    expect(payload).toBeInstanceOf(FormData)
    expect(payload.get('attachment')).toBe(attachment)
    expect(payload.get('subject')).toBe('مشکل ثبت ملک')
    expect(payload.get('category')).toBe('technical')
    await waitFor(() => expect(onPendingChange).toHaveBeenLastCalledWith(false))
})
test('a failed creation retains the draft and attachment for retry', async () => {
    ;(DataProvider.post as jest.Mock).mockRejectedValueOnce(Error('ثبت موقتاً انجام نشد'))
    render(<Form attachment={new File(['report'], 'report.pdf')}/>); fireEvent.click(screen.getByRole('button', {name: 'ثبت تیکت'}))
    await screen.findByText('ثبت موقتاً انجام نشد')
    expect(screen.getByRole('textbox', {name: /موضوع تیکت/})).toHaveValue('  مشکل ثبت ملک  ')
    expect(screen.getByText('report.pdf')).toBeInTheDocument()
    expect(onSuccess).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'ثبت تیکت'}))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
})
test('superadmin still cannot create tickets', () => {
    mockAdmin = true; render(<Form/>)
    expect(screen.queryByRole('button', {name: 'ثبت تیکت'})).not.toBeInTheDocument()
    expect(DataProvider.post).not.toHaveBeenCalled()
})
