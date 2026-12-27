import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {ThemeProvider} from '@mui/material/styles'
import {AppTheme} from '../../Theme'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {EstateActivityList, ActivityRow} from './EstateActivityList'
import api from '../../Core/Request'

jest.mock('react-redux', () => ({useDispatch: () => jest.fn()}))
jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn().mockResolvedValue({data: {data: {results: []}}})}}))
const base: ActivityRow = {id: 1, file_name: 'قرارداد آزمایش', description: 'توضیحات قرارداد حفظ می‌شود', status: 'لغوشده',
    party_id: 10, party_ids: [10, 11], office_id: 2, expert_id: 7, property_id: 3, priority: 'normal',
    agreed_price: 0, owner_commission: 1250000, archive: false, contract_type: 'فروش',
    created_at: '2026-12-27T09:00:00Z', updated_at: '2026-12-27T09:30:00Z', contract_datetime: '2026-12-28T10:00:00Z'}
function show(rows = [base], role = 'agency', onSave?: jest.Mock) {
    return render(<ThemeProvider theme={AppTheme}><CurrentUserContext.Provider value={{user: {id: 2, role} as any, setUser: jest.fn()}}>
        <MemoryRouter><EstateActivityList kind="contracts" rows={rows} onRetry={jest.fn()} onSave={onSave}/></MemoryRouter>
    </CurrentUserContext.Provider></ThemeProvider>)
}
function detail() {fireEvent.click(screen.getAllByRole('button', {name: 'مشاهده قرارداد'})[0]); return within(screen.getByRole('dialog'))}
function openFilters() {fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))}
beforeEach(() => {
    localStorage.clear()
    ;(api.get as jest.Mock).mockImplementation((path: string) => Promise.resolve({data: {data: {results:
        path.startsWith('files/') ? [{id: 3, title: base.file_name}] : path.startsWith('users/') ? [{id: 7, full_name: 'کارشناس'}] : [{id: 10, name: 'طرف اول'}],
    }}}))
})
jest.setTimeout(15000)

test.each(['agency', 'expert', 'superadmin'])('%s sees Persian contract fields and enum values with correct empty/zero handling', role => {
    show([base], role)
    const dialog = detail()
    for (const text of ['شناسه طرف‌های قرارداد', 'شناسه دفتر', 'اولویت', 'عادی', 'تاریخ ثبت', 'آخرین ویرایش']) expect(dialog.getByText(text)).toBeVisible()
    for (const text of ['party_ids', 'office_id', 'normal', 'created_at', 'updated_at']) expect(dialog.queryByText(text)).not.toBeInTheDocument()
    expect(dialog.getByText('۱۰، ۱۱')).toBeVisible()
    expect(dialog.getByText('۰ تومان')).toBeVisible()
    expect(dialog.getByText('۱٬۲۵۰٬۰۰۰ تومان')).toBeVisible()
    expect(dialog.getByText('خیر')).toBeVisible()
    expect(dialog.getByText(base.description)).toBeVisible()
    expect(dialog.getByText('لغو شده')).toBeVisible()
    expect(dialog.queryByText(base.contract_datetime!)).not.toBeInTheDocument()
})

test('all known relation fields are localized even for an empty-party draft', () => {
    show([{...base, party_ids: [], party_id: null, status: 'پیش‌نویس', assignee_id: null, due_at: '', attachment_url: undefined, notes: '', call_result: '', visit_id: null, result: ''}])
    const dialog = detail()
    for (const text of ['شناسه طرف‌های قرارداد', 'شناسه مسئول', 'مهلت اقدام', 'یادداشت', 'نتیجه تماس', 'شناسه بازدید']) expect(dialog.getByText(text)).toBeVisible()
    expect(dialog.queryByText('[object Object]')).not.toBeInTheDocument()
    expect(dialog.getAllByText('—').length).toBeGreaterThan(0)
})

test('nested supplementary data retains its values without exposing raw field keys', () => {
    show([{...base, extra_information: {priority: 'normal', office_id: 2, future_api_field: 'مقدار تکمیلی'}}])
    const dialog = detail()
    expect(dialog.queryByText(/future_api_field|\[object Object\]/)).not.toBeInTheDocument()
    expect(dialog.getByText(/مقدار تکمیلی/)).toBeVisible()
})

test('one cancellation filter includes both legacy spellings in cards and lists', async () => {
    show([{...base, file_name: 'لغو اول'}, {...base, id: 2, file_name: 'لغو دوم', status: 'لغو شده'}, {...base, id: 3, file_name: 'فعال سوم', status: 'فعال'}])
    openFilters()
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'وضعیت'}))
    expect(screen.getAllByRole('option', {name: /لغو/})).toHaveLength(1)
    fireEvent.click(screen.getByRole('option', {name: 'لغو شده', exact: true}))
    expect(screen.getByText('لغو اول')).toBeVisible()
    expect(screen.getByText('لغو دوم')).toBeVisible()
    expect(screen.queryByText('فعال سوم')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    fireEvent.click(screen.getByRole('menuitemradio', {name: 'نمای لیستی'}))
    expect(screen.getByText('لغو اول')).toBeVisible()
    expect(screen.getByText('لغو دوم')).toBeVisible()
    expect(screen.queryByText('فعال سوم')).not.toBeInTheDocument()
})

test.each(['لغوشده', 'لغو شده', 'لغو‌شده'])('editing legacy cancellation %s offers one selected cancellation without mutating the draft', async status => {
    const save = jest.fn().mockResolvedValue(undefined)
    show([{...base, status}], 'agency', save)
    fireEvent.click(screen.getByRole('button', {name: 'ویرایش قرارداد آزمایش'}))
    const dialog = within(screen.getByRole('dialog', {name: 'ویرایش'}))
    expect(dialog.getByRole('combobox', {name: 'وضعیت'})).toHaveTextContent('لغو شده')
    fireEvent.mouseDown(dialog.getByRole('combobox', {name: 'وضعیت'}))
    expect(screen.getAllByRole('option', {name: /لغو/})).toHaveLength(1)
    fireEvent.click(screen.getByRole('option', {name: 'فعال', exact: true}))
    fireEvent.mouseDown(dialog.getByRole('combobox', {name: 'وضعیت'}))
    fireEvent.click(screen.getByRole('option', {name: 'لغو شده', exact: true}))
    fireEvent.change(dialog.getByRole('textbox', {name: 'توضیحات'}), {target: {value: 'توضیحات جدید'}})
    fireEvent.click(dialog.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({status: status === 'لغو شده' ? status : 'لغو شده', description: 'توضیحات جدید'})))
})

test('description-only editing preserves the stored spelling until the user changes status', async () => {
    const save = jest.fn().mockResolvedValue(undefined)
    show([base], 'agency', save)
    fireEvent.click(screen.getByRole('button', {name: 'ویرایش قرارداد آزمایش'}))
    const dialog = within(screen.getByRole('dialog', {name: 'ویرایش'}))
    fireEvent.change(dialog.getByRole('textbox', {name: 'توضیحات'}), {target: {value: 'توضیحات جدید'}})
    fireEvent.click(dialog.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({status: base.status, description: 'توضیحات جدید'})))
})
