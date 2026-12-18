import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {WorkflowPage} from './WorkflowPage'
import {VisitCards} from './VisitCards'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn()}}))
const visit = {id: 4, property_id: 12, property_title: 'آپارتمان نمونه', visitor_name: 'مشتری نمونه', visitor_phone: '09120000000', expert_name: 'کارشناس نمونه', office_name: 'دفتر نمونه', office_address: 'خیابان نمونه', starts_at: '2026-12-16T17:00:00+03:30', ends_at: '2026-12-16T17:30:00+03:30', preferred_days: ['2026-12-16'], preferred_time: '17:00-17:30', notes: 'یادداشت کامل بازدید', status: 'pending', timeline: [{attempt: 1, expert_name: 'کارشناس نمونه', status: 'pending'}]}
function show(row: any = visit, role = 'expert') {
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: [row], total_results: 1}}})
    return render(<CurrentUserContext.Provider value={{user: {id: 7, role} as any, setUser: jest.fn()}}><MemoryRouter><WorkflowPage section="visits"/></MemoryRouter></CurrentUserContext.Provider>)
}
beforeEach(() => {
    jest.clearAllMocks()
    ;(api.patch as jest.Mock).mockResolvedValue({data: {data: {id: 4}}})
})

test('visit card displays Persian time, property link, phone and expandable original information', async () => {
    show()
    const card = await screen.findByRole('article', {name: 'آپارتمان نمونه'})
    expect(within(card).getByText('۱۷:۰۰ تا ۱۷:۳۰')).toBeVisible()
    expect(within(card).getByRole('link', {name: /مشاهدهٔ ملک/})).toHaveAttribute('href', '/files?demo=0&detail=12')
    expect(within(card).getByRole('link', {name: 'تماس با مشتری نمونه'})).toHaveAttribute('href', 'tel:09120000000')
    const details = within(card).getByRole('button', {name: 'جزئیات بازدید'})
    expect(details).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(details)
    expect(await within(card).findByText('خیابان نمونه')).toBeVisible()
    expect(within(card).getByText('روند پیگیری بازدید')).toBeVisible()
    expect(api.patch).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
})

test('confirming a pending visit retains the existing backend decision contract', async () => {
    show()
    const confirm = await screen.findByRole('button', {name: 'تأیید بازدید'})
    await act(async () => {fireEvent.click(confirm)})
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('workflows/visits/4/', {decision: 'accept'}))
})

test('reject is available from the menu without exposing an always-visible destructive action', async () => {
    show()
    expect(await screen.findByRole('button', {name: /گزینه‌های بازدید/})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'رد و ارجاع بعدی'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /گزینه‌های بازدید/}))
    const reject = await screen.findByRole('menuitem', {name: 'رد و ارجاع بعدی'})
    await act(async () => {fireEvent.click(reject)})
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('workflows/visits/4/', {decision: 'reject'}))
})

test('ordinary visitors cannot confirm but can cancel their active booking through the menu', async () => {
    show(visit, 'user')
    fireEvent.click(await screen.findByRole('button', {name: /گزینه‌های بازدید/}))
    expect(screen.queryByRole('button', {name: 'تأیید بازدید'})).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', {name: 'رد و ارجاع بعدی'})).not.toBeInTheDocument()
    const cancel = await screen.findByRole('menuitem', {name: 'لغو بازدید'})
    await act(async () => {fireEvent.click(cancel)})
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('workflows/visits/4/', {status: 'cancelled'}))
})

test('confirmed visit result form still saves the actual result and commissions', async () => {
    show({...visit, status: 'confirmed'}, 'agency')
    const result = await screen.findByRole('button', {name: 'ثبت نتیجهٔ بازدید'})
    await act(async () => {fireEvent.click(result)})
    const dialog = await screen.findByRole('dialog', {name: 'ثبت نتیجهٔ بازدید'})
    fireEvent.mouseDown(within(dialog).getByLabelText(/نتیجه بازدید/))
    fireEvent.click(await screen.findByRole('option', {name: 'پسند شد'}))
    fireEvent.change(within(dialog).getByLabelText(/توضیحات و نظر مشتری/), {target: {value: 'ملک مورد تأیید مشتری بود'}})
    fireEvent.change(within(dialog).getByLabelText('کمیسیون مالک / موجر (تومان)'), {target: {value: '۱۰۰۰۰۰'}})
    fireEvent.change(within(dialog).getByLabelText('کمیسیون خریدار / مستأجر (تومان)'), {target: {value: '۲۰۰۰۰۰'}})
    await act(async () => {fireEvent.click(within(dialog).getByRole('button', {name: 'ثبت اطلاعات'}))})
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('workflows/visits/4/', expect.objectContaining({result: 'liked', description: 'ملک مورد تأیید مشتری بود', owner_commission: '100000', buyer_commission: '200000'})))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('completed results preserve descriptions and full commission information without active visit actions', async () => {
    show({...visit, status: 'completed', result: 'liked', status_description: 'نظر نهایی ثبت‌شده', owner_commission: '100', buyer_commission: '200', commission_total: '300', expert_share: '60', office_share: '240'})
    const card = await screen.findByRole('article', {name: 'آپارتمان نمونه'})
    expect(within(card).getByText('پسند شد')).toBeVisible()
    expect(within(card).queryByRole('button', {name: /گزینه‌های بازدید|تأیید بازدید|ثبت نتیجهٔ بازدید/})).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', {name: 'جزئیات بازدید'}))
    expect(await within(card).findByText('نظر نهایی ثبت‌شده')).toBeVisible()
    expect(within(card).getByText('۳۰۰ تومان')).toBeVisible()
    expect(within(card).getByText('۶۰ تومان')).toBeVisible()
    expect(within(card).getByText('کمیسیون مالک')).toBeVisible()
})

test('invalid optional timestamps are safe, and overnight bookings display the full end date', () => {
    const callbacks = {onDecision: jest.fn(), onCancel: jest.fn(), onResult: jest.fn()}
    const view = render(<MemoryRouter><VisitCards rows={[{...visit, starts_at: '', ends_at: ''}]} professional={false} saving={false} {...callbacks}/></MemoryRouter>)
    expect(screen.getAllByText('زمان ثبت نشده').length).toBeGreaterThan(0)
    view.rerender(<MemoryRouter><VisitCards rows={[{...visit, starts_at: '2026-12-16T23:45:00+03:30', ends_at: '2026-12-17T00:15:00+03:30'}]} professional={false} saving={false} {...callbacks}/></MemoryRouter>)
    expect(screen.getByText('۲۳:۴۵ تا ۰۰:۱۵')).toBeVisible()
    expect(screen.getByText(/^پایان:/)).toBeVisible()
})
