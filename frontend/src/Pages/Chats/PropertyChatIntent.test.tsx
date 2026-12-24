import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {Link, MemoryRouter, useLocation} from 'react-router-dom'
import ChatPage from './ChatPage'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {DataProvider} from '../../Core/DataProvider'
import {useRealtime} from '../../Core/RealtimeContext'

jest.mock('../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), post: jest.fn(), delete: jest.fn()}}))
jest.mock('../../Core/RealtimeContext', () => ({useRealtime: jest.fn()}))

const conversation = {id: 41, peer: {id: 8, full_name: 'مسئول همین پرونده', role: 'expert'},
    properties: [{id: 20, kind: 'file', title: 'ملک انتخاب‌شده'}], unread_count: 0}
const reload = jest.fn().mockResolvedValue(undefined)
function Location() {
    const location = useLocation()
    return <output aria-label="مسیر گفتگو">{location.pathname + location.search}</output>
}
function show(initial = '/chats?property=20', role = 'user') {
    render(<CurrentUserContext.Provider value={{user: {id: 7, role} as any, setUser: jest.fn()}}>
        <MemoryRouter initialEntries={[initial]}>
            <Link to="/chats?property=21">پرونده دیگر</Link><Location/><ChatPage/>
        </MemoryRouter>
    </CurrentUserContext.Provider>)
}
beforeEach(() => {
    jest.clearAllMocks()
    Element.prototype.scrollIntoView = jest.fn()
    ;(useRealtime as jest.Mock).mockReturnValue({connected: true, conversations: [], reload,
        send: jest.fn(), startCall: jest.fn(), error: '', lastEvent: null})
    ;(DataProvider.get as jest.Mock).mockImplementation(async path => ({data:
        path.includes('messages') ? {results: [], has_more: false} : conversation}))
    ;(DataProvider.post as jest.Mock).mockResolvedValue({data: {chat_id: 41, property_id: 20}})
})

test.each(['user', 'agency', 'expert', 'superadmin'])('%s opens the server-selected property conversation from a landing intent', async role => {
    show('/chats?property=20', role)
    expect(await screen.findByRole('textbox', {name: 'متن پیام'})).toBeVisible()
    expect(document.querySelector('.chat-thread-heading')).toHaveTextContent('مسئول همین پرونده')
    expect(screen.getByLabelText('مسیر گفتگو')).toHaveTextContent('/chats?conversation=41&property=20')
    expect(DataProvider.post).toHaveBeenCalledTimes(1)
    expect(DataProvider.post).toHaveBeenCalledWith('workflows/properties/20/chat/', {data: {}})
    expect(DataProvider.get).toHaveBeenCalledWith('chats/41/')
    expect(DataProvider.get).toHaveBeenCalledWith('chats/41/messages/')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('opening an already resolved conversation does not create it again', async () => {
    show('/chats?conversation=41&property=20')
    await screen.findByRole('textbox', {name: 'متن پیام'})
    expect(DataProvider.post).not.toHaveBeenCalled()
})

test('a permission or privacy refusal is displayed instead of opening an unrelated conversation', async () => {
    ;(DataProvider.post as jest.Mock).mockRejectedValue(Error('این کاربر گفتگوی جدید را غیرفعال کرده است.'))
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('این کاربر گفتگوی جدید را غیرفعال کرده است.')
    expect(screen.queryByRole('textbox', {name: 'متن پیام'})).not.toBeInTheDocument()
    expect(DataProvider.get).not.toHaveBeenCalledWith('chats/41/')
    expect(screen.getByLabelText('مسیر گفتگو')).toHaveTextContent('/chats?property=20')
})

test('a slow response for a previous property cannot replace the newly selected conversation', async () => {
    let finish!: (value: unknown) => void
    ;(DataProvider.post as jest.Mock).mockImplementation(path => path.includes('/20/')
        ? new Promise(resolve => {finish = resolve}) : Promise.resolve({data: {chat_id: 42, property_id: 21}}))
    show()
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('workflows/properties/20/chat/', {data: {}}))
    fireEvent.click(screen.getByRole('link', {name: 'پرونده دیگر'}))
    await waitFor(() => expect(screen.getByLabelText('مسیر گفتگو')).toHaveTextContent('/chats?conversation=42&property=21'))
    finish({data: {chat_id: 41, property_id: 20}})
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('مسیر گفتگو')).toHaveTextContent('/chats?conversation=42&property=21')
    expect(DataProvider.get).not.toHaveBeenCalledWith('chats/41/')
})
