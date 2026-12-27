import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {ThemeProvider} from '@mui/material/styles'
import {AppTheme} from '../../Theme'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {DataProvider} from '../../Core/DataProvider'
import api from '../../Core/Request'
import {ContractsList} from '../../Pages/Contracts/List/ContractsList'
import {ContractsEdit} from '../../Pages/Contracts/Edit/ContractsEdit'

jest.mock('react-redux', () => ({useDispatch: () => jest.fn()}))
jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))
jest.mock('../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), patch: jest.fn(), post: jest.fn()}}))

let dto: any
beforeEach(() => {
    jest.clearAllMocks(); localStorage.clear()
    dto = {id: 1, file_name: 'قرارداد بدون طرف', description: 'توضیحات حفظ‌شده', status: 'پیش‌نویس',
        agreed_price: 0, contract_datetime: '', contract_type: 'فروش', property_id: null,
        party_id: null, party_ids: [], expert_id: null, office_id: 2, attachment_url: null,
        priority: 'normal', created_at: '2026-12-27T08:00:00Z', updated_at: '2026-12-27T08:00:00Z'}
    ;(DataProvider.get as jest.Mock).mockImplementation((resource: string) => Promise.resolve({data: resource === 'contracts/' ? {results: [dto]} : dto}))
    ;(DataProvider.patch as jest.Mock).mockImplementation((_resource: string, {data}: any) => Promise.resolve({data: {...dto, ...data}}))
    ;(api.get as jest.Mock).mockImplementation((resource: string) => Promise.resolve({data: {data: {results:
        resource.startsWith('files/') ? [{id: 3, title: 'ملک مرتبط'}] : resource.startsWith('users/') ? [{id: 7, full_name: 'کارشناس مرتبط'}] :
        [{id: 10, name: 'طرف اول'}, {id: 11, name: 'طرف دوم'}],
    }}}))
})

function show(page: 'list' | 'detail' = 'list') {
    return render(<ThemeProvider theme={AppTheme}><CurrentUserContext.Provider value={{user: {id: 2, role: 'agency'} as any, setUser: jest.fn()}}>
        <MemoryRouter initialEntries={[page === 'detail' ? '/contracts/1' : '/contracts']}><Routes>
            <Route path="/contracts" element={<ContractsList/>}/>
            <Route path="/contracts/:id" element={<ContractsEdit/>}/>
        </Routes></MemoryRouter>
    </CurrentUserContext.Provider></ThemeProvider>)
}

async function edit() {
    fireEvent.click(await screen.findByRole('button', {name: 'ویرایش قرارداد بدون طرف'}))
    return within(await screen.findByRole('dialog', {name: 'ویرایش'}))
}

test.each(['list', 'detail'] as const)('%s archives a draft with no parties using only the changed editable field', async page => {
    show(page)
    const form = await edit()
    fireEvent.mouseDown(form.getByRole('combobox', {name: 'وضعیت'}))
    fireEvent.click(screen.getByRole('option', {name: 'بایگانی‌شده'}))
    fireEvent.click(form.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('contracts/1/', {data: {status: 'بایگانی‌شده'}}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText('بایگانی‌شده')).toBeVisible()
})

test('editing status leaves all existing parties out of the PATCH payload', async () => {
    dto = {...dto, party_id: 10, party_ids: [10, 11]}
    show()
    const form = await edit()
    fireEvent.mouseDown(form.getByRole('combobox', {name: 'وضعیت'}))
    fireEvent.click(screen.getByRole('option', {name: 'بایگانی‌شده'}))
    fireEvent.click(form.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('contracts/1/', {data: {status: 'بایگانی‌شده'}}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('selecting a new party does not resend the previous party_ids array', async () => {
    dto = {...dto, party_id: 10, party_ids: [10, 11]}
    show()
    const form = await edit()
    fireEvent.mouseDown(form.getByRole('combobox', {name: 'مشتری یا طرف قرارداد'}))
    fireEvent.click(await screen.findByRole('option', {name: 'طرف دوم'}))
    fireEvent.click(form.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('contracts/1/', {data: {party_id: 11}}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test.each([
    ['ملک مرتبط', 'property_id', 'انتخاب ملک'],
    ['مشتری یا طرف قرارداد', 'party_id', 'انتخاب شخص'],
    ['کارشناس مسئول', 'expert_id', 'ثبت‌کننده پرونده'],
])('clearing %s sends an explicit null instead of dropping the change', async (label, field, option) => {
    dto = {...dto, property_id: 3, party_id: 10, party_ids: [10], expert_id: 7}
    show()
    const form = await edit()
    fireEvent.mouseDown(form.getByRole('combobox', {name: label}))
    fireEvent.click(await screen.findByRole('option', {name: option}))
    fireEvent.click(form.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('contracts/1/', {data: {[field]: null}}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('creating a draft still posts the editable defaults without response metadata', async () => {
    ;(DataProvider.post as jest.Mock).mockResolvedValue({data: {...dto, id: 2, file_name: 'قرارداد جدید آزمایش'}})
    show()
    await screen.findByRole('button', {name: 'ویرایش قرارداد بدون طرف'})
    fireEvent.click(screen.getByRole('button', {name: /ثبت قرارداد جدید/}))
    const form = within(await screen.findByRole('dialog', {name: 'قرارداد جدید'}))
    fireEvent.change(form.getByRole('textbox', {name: /نام ملک/}), {target: {value: 'قرارداد جدید آزمایش'}})
    fireEvent.click(form.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('contracts/', {data: {
        file_name: 'قرارداد جدید آزمایش', description: '', status: 'پیش‌نویس', meeting_manager: '',
        contract_datetime: '', contract_type: 'فروش', agreed_price: 0,
    }}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})


test('BUG-33 translated legacy cancellation does not add an unsolicited status change to a description-only PATCH', async () => {
    dto = {...dto, status: 'لغوشده'}
    show()
    const form = await edit()
    expect(form.getByRole('combobox', {name: 'وضعیت'})).toHaveTextContent('لغو شده')
    fireEvent.change(form.getByRole('textbox', {name: 'توضیحات'}), {target: {value: 'اصلاح متن بدون تغییر وضعیت'}})
    fireEvent.click(form.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('contracts/1/', {data: {description: 'اصلاح متن بدون تغییر وضعیت'}}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText('لغو شده')).toBeVisible()
})
