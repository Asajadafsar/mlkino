import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import NewConversationDialog from './NewConversationDialog'
import {DataProvider} from '../../Core/DataProvider'

jest.mock('../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), post: jest.fn()}}))
const peer = {id: 2, full_name: 'مخاطب مشخص', role: 'expert'}
const conversation = {id: 8, peer, unread_count: 0, updated_at: '2026-12-01T10:00:00Z'}
const started = jest.fn(), close = jest.fn()
beforeEach(() => {
    jest.clearAllMocks()
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: []})
    ;(DataProvider.post as jest.Mock).mockImplementation(async path => ({data: path === 'chats/contacts/' ? peer : conversation}))
})
function show(call = false) {
    return render(<NewConversationDialog open call={call} onClose={close} onStarted={started}/>)
}
function input(value: string) {
    fireEvent.change(screen.getByRole('textbox', {name: 'شماره موبایل مخاطب'}), {target: {value}})
}
test('opening lists only saved contacts and never searches the directory while typing', async () => {
    show()
    await screen.findByText('هنوز مخاطبی ذخیره نشده است.')
    expect(DataProvider.get).toHaveBeenCalledWith('chats/contacts/')
    input('مخاطب'); expect(screen.getByRole('button', {name: 'بررسی شماره'})).toBeDisabled()
    input('0900'); expect(screen.getByRole('button', {name: 'بررسی شماره'})).toBeDisabled()
    expect(DataProvider.post).not.toHaveBeenCalled()
    expect(screen.queryByText(peer.full_name)).toBeNull()
})
test('exact lookup confirms one person, then starts using the normalized phone', async () => {
    show(); input('+۹۸ ۹۰۰-۰۰۰-۸۱۰۲')
    fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    await screen.findByText(peer.full_name)
    expect(DataProvider.post).toHaveBeenCalledWith('chats/contacts/', {data: {phone: '09000008102'}})
    expect(started).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'شروع گفتگو', exact: true}))
    await waitFor(() => expect(started).toHaveBeenCalledWith(conversation))
    expect(DataProvider.post).toHaveBeenCalledWith('chats/', {data: {phone: '09000008102'}})
})
test('editing the number invalidates a match and discards an older lookup response', async () => {
    let resolve!: (value: any) => void
    ;(DataProvider.post as jest.Mock).mockImplementationOnce(() => new Promise(done => {resolve = done}))
    show(); input('09000008102')
    fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    input('09000008103')
    await act(async () => {resolve({data: peer})})
    expect(screen.queryByText(peer.full_name)).toBeNull()
    expect(screen.queryByRole('button', {name: 'شروع گفتگو', exact: true})).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    await screen.findByText(peer.full_name)
    input('0900')
    expect(screen.queryByText(peer.full_name)).toBeNull()
    expect(screen.getByRole('button', {name: 'بررسی شماره'})).toBeDisabled()
})
test('unavailable number shows an error without a person and permits a retry', async () => {
    ;(DataProvider.post as jest.Mock).mockRejectedValueOnce(Error('مخاطبی در دسترس نیست.'))
    show(); input('09000008102')
    fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('مخاطبی در دسترس نیست.')
    expect(screen.queryByText(peer.full_name)).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    expect(await screen.findByText(peer.full_name)).toBeVisible()
})
test('saved contacts can reopen the same conversation for a call without phone lookup', async () => {
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: [peer]})
    show(true)
    fireEvent.click(await screen.findByRole('button', {name: peer.full_name}))
    await waitFor(() => expect(started).toHaveBeenCalledWith(conversation))
    expect(DataProvider.post).toHaveBeenCalledTimes(1)
    expect(DataProvider.post).toHaveBeenCalledWith('chats/', {data: {user_id: peer.id}})
})
test('failed start preserves the phone and match while concurrent starts are prevented', async () => {
    let reject!: (reason: any) => void
    ;(DataProvider.post as jest.Mock).mockImplementation(async (path: string) => {
        if (path === 'chats/contacts/') return {data: peer}
        return new Promise((_resolve, fail) => {reject = fail})
    })
    show(); input('09000008102'); fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    await screen.findByText(peer.full_name)
    const start = screen.getByRole('button', {name: 'شروع گفتگو', exact: true})
    fireEvent.click(start); fireEvent.click(start)
    expect(DataProvider.post).toHaveBeenCalledTimes(2)
    await act(async () => {reject(Error('شروع انجام نشد.'))})
    expect(await screen.findByRole('alert')).toHaveTextContent('شروع انجام نشد.')
    expect(screen.getByRole('textbox', {name: 'شماره موبایل مخاطب'})).toHaveValue('09000008102')
    ;(DataProvider.post as jest.Mock).mockResolvedValue({data: conversation})
    fireEvent.click(screen.getByRole('button', {name: 'شروع گفتگو', exact: true}))
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1))
})
test('a later dialog opening reloads named saved contacts and clears the previous phone', async () => {
    const view = show(); input('09000008102')
    fireEvent.click(screen.getByRole('button', {name: 'بررسی شماره'}))
    await screen.findByText(peer.full_name)
    view.rerender(<NewConversationDialog open={false} call={false} onClose={close} onStarted={started}/>)
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: [peer]})
    view.rerender(<NewConversationDialog open call={false} onClose={close} onStarted={started}/>)
    expect(await screen.findByRole('button', {name: peer.full_name})).toBeVisible()
    expect(screen.getByRole('textbox', {name: 'شماره موبایل مخاطب'})).toHaveValue('')
    expect(screen.queryByRole('button', {name: 'شروع گفتگو', exact: true})).toBeNull()
})
