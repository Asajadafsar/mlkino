import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {OfficeCodeCard} from './OfficeCodeCard'
import {CurrentUserContext} from '../Core/CurrentUser'
import api from '../Core/Request'

jest.mock('../Core/Request', () => ({__esModule: true, default: {patch: jest.fn()}}))
const writeText = jest.fn()
const account = {id: 9, role: 'agency', office_code: '0002', is_active: true, account_status: 'active', office_paused: false}
function show(changes = {}, readOnly = false) {
    const user = {...account, ...changes}
    const setUser = jest.fn()
    render(<CurrentUserContext.Provider value={{user: user as any, setUser}}><OfficeCodeCard readOnly={readOnly}/></CurrentUserContext.Provider>)
    return {user, setUser}
}
function manage() {fireEvent.click(screen.getByText('مدیریت فعالیت دفتر'))}
beforeEach(() => {
    jest.clearAllMocks()
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText}})
    writeText.mockResolvedValue(undefined)
})

test('copy preserves leading zeroes and does not change office availability', async () => {
    show()
    fireEvent.click(screen.getByRole('button', {name: 'کپی کد دفتر'}))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('0002'))
    expect(await screen.findByText('کد دفتر کپی شد.')).toBeInTheDocument()
    expect(api.patch).not.toHaveBeenCalled()
})

test('clipboard rejection provides a selected read-only fallback with the original code', async () => {
    writeText.mockRejectedValue(new Error('Clipboard unavailable'))
    show()
    fireEvent.click(screen.getByRole('button', {name: 'کپی کد دفتر'}))
    const field = await screen.findByRole('textbox', {name: 'کد دفتر برای کپی دستی'})
    expect(field).toHaveValue('0002')
    expect(field).toHaveAttribute('readonly')
    expect(field).toHaveFocus()
    expect((field as HTMLInputElement).selectionEnd).toBe(4)
    expect(api.patch).not.toHaveBeenCalled()
})

test('temporary closure requires confirmation and uses the existing account endpoint', async () => {
    const {user, setUser} = show()
    const updated = {office_code: '0002', office_paused: true, office_reopen_requested: false}
    ;(api.patch as jest.Mock).mockResolvedValue({data: updated})
    manage()
    fireEvent.click(screen.getByRole('button', {name: 'تعطیلی موقت دفتر'}))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'انصراف'}))
    expect(api.patch).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', {name: 'تعطیلی موقت دفتر'}))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'تأیید تعطیلی'}))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith(expect.stringContaining('/office-availability/'), {paused: true}))
    await waitFor(() => expect(setUser).toHaveBeenCalledWith({...user, ...updated}))
})

test('reopening requests approval and keeps the paused state from the backend', async () => {
    const {user, setUser} = show({office_paused: true})
    const updated = {office_code: '0002', office_paused: true, office_reopen_requested: true}
    ;(api.patch as jest.Mock).mockResolvedValue({data: updated})
    manage()
    fireEvent.click(screen.getByRole('button', {name: 'درخواست بازگشایی دفتر'}))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'ارسال درخواست'}))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith(expect.stringContaining('/office-availability/'), {paused: false}))
    await waitFor(() => expect(setUser).toHaveBeenCalledWith({...user, ...updated}))
})

test.each([
    [{managed_session: true}, false],
    [{is_active: false}, false],
    [{account_status: 'suspended'}, false],
    [{}, true],
])('restricted office view cannot change availability', (changes, readOnly) => {
    show(changes, readOnly)
    expect(screen.queryByText('مدیریت فعالیت دفتر')).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'کپی کد دفتر'})).toBeEnabled()
    expect(api.patch).not.toHaveBeenCalled()
})

test('pending reopening prevents duplicate requests and keeps copying available', () => {
    show({office_paused: true, office_reopen_requested: true})
    manage()
    expect(screen.getByRole('button', {name: 'بازگشایی در انتظار بررسی'})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'کپی کد دفتر'})).toBeEnabled()
    expect(api.patch).not.toHaveBeenCalled()
})

test('backend error is shown without changing office state', async () => {
    const {setUser} = show()
    ;(api.patch as jest.Mock).mockRejectedValue(new Error('تغییر وضعیت دفتر انجام نشد.'))
    manage()
    fireEvent.click(screen.getByRole('button', {name: 'تعطیلی موقت دفتر'}))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'تأیید تعطیلی'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('تغییر وضعیت دفتر انجام نشد.')
    expect(setUser).not.toHaveBeenCalled()
    expect(screen.getByText('دفتر فعال')).toBeInTheDocument()
})
