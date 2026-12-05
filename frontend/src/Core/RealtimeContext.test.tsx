import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {Provider} from 'react-redux'
import {store} from '../redux/store'
import {clearRole} from '../redux/RoleSlice'
import {CurrentUserContext} from './CurrentUser'
import {RealtimeProvider, useRealtime} from './RealtimeContext'
import api from './Request'
jest.mock('./Request', () => ({__esModule: true, default: {get: jest.fn()}}))

let ws: any
let peer: any
const stop = jest.fn()
class Socket {
    static OPEN = 1
    readyState = 1
    onopen: any; onclose: any; onmessage: any; onerror: any
    send = jest.fn()
    close = jest.fn()
    constructor() {ws = this}
}
class Peer {
    connectionState = 'new'
    localDescription = {toJSON: () => ({type: 'offer', sdp: 'offer'})}
    onconnectionstatechange: any
    addTrack = jest.fn()
    close = jest.fn()
    createOffer = jest.fn(async () => ({type: 'offer', sdp: 'offer'}))
    setLocalDescription = jest.fn(async () => {})
    constructor(config: any) {peer = this; (this as any).config = config}
}
function Caller() {
    const {startCall, connected} = useRealtime()
    return <button disabled={!connected} onClick={() => startCall({id: 1, peer: {id: 2, full_name: 'مخاطب'}} as any)}>call</button>
}
test('active media survives a signaling disconnect and uses authenticated TURN configuration', async () => {
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    Object.defineProperty(window, 'WebSocket', {configurable: true, value: Socket})
    Object.defineProperty(window, 'RTCPeerConnection', {configurable: true, value: Peer})
    Object.defineProperty(navigator, 'mediaDevices', {configurable: true, value: {getUserMedia: jest.fn(async () => ({getTracks: () => [{stop}]}))}})
    const servers = [{urls: 'turn:example.test:3478', username: 'temporary', credential: 'temporary'}]
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => ({data: {data: path === 'chats/call-config/' ? {ice_servers: servers} : []}}))
    const view = render(<Provider store={store}><CurrentUserContext.Provider value={{user: {id: 1} as any, setUser: () => {}}}><RealtimeProvider><Caller /></RealtimeProvider></CurrentUserContext.Provider></Provider>)
    act(() => ws.onopen())
    fireEvent.click(screen.getByText('call'))
    await waitFor(() => expect(peer?.createOffer).toHaveBeenCalled())
    expect(peer.config.iceServers).toEqual(servers)
    act(() => {peer.connectionState = 'connected'; peer.onconnectionstatechange()})
    expect(screen.getByText('تماس برقرار است')).toBeTruthy()
    act(() => ws.onclose({code: 1006}))
    expect(screen.getByText('تماس برقرار است')).toBeTruthy()
    expect(peer.close).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'پایان تماس'}))
    expect(peer.close).toHaveBeenCalled()
    expect(stop).toHaveBeenCalled()
    view.unmount()
})

test('a role decision shows a live notification and refreshes the approved office session', async () => {
    Object.defineProperty(window, 'WebSocket', {configurable: true, value: Socket})
    const profile = {id: 1, role: 'agency', office_code: 'approved-office-code'}
    const setUser = jest.fn()
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => ({
        data: {data: path.includes('view=role-decisions') ? {user_id: 1, role: 'agency'} : profile},
    }))
    const view = render(<Provider store={store}><CurrentUserContext.Provider value={{user: {id: 1, role: 'user'} as any, setUser}}>
        <RealtimeProvider><div/></RealtimeProvider>
    </CurrentUserContext.Provider></Provider>)
    act(() => ws.onmessage({data: JSON.stringify({
        event: 'account.notification', data: {id: 42, kind: 'role_application', title: 'درخواست املاکی تأیید شد'},
    })}))
    expect(await screen.findByText('درخواست املاکی تأیید شد')).toBeTruthy()
    await waitFor(() => expect(setUser).toHaveBeenCalledWith(profile))
    expect(store.getState().role.role).toBe('agency')
    view.unmount()
    store.dispatch(clearRole())
})

test('a later approval is recovered on the next check with no WebSocket event', async () => {
    jest.useFakeTimers()
    Object.defineProperty(window, 'WebSocket', {configurable: true, value: Socket})
    const profile = {id: 8, role: 'expert', expert_profile: {agency_name: 'دفتر مقصد'}}
    const decision = {id: 43, kind: 'role_application', title: 'درخواست همکاری تأیید شد'}
    const setUser = jest.fn()
    let approved = false
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => ({
        data: {data: path.includes('view=role-decisions')
            ? {user_id: 8, role: approved ? 'expert' : 'user', latest: approved ? decision : null}
            : path.endsWith('/profile/') ? profile : []},
    }))
    const view = render(<Provider store={store}><CurrentUserContext.Provider value={{user: {id: 8, role: 'user'} as any, setUser}}>
        <RealtimeProvider><div/></RealtimeProvider>
    </CurrentUserContext.Provider></Provider>)
    try {
        await act(async () => {})
        expect(setUser).not.toHaveBeenCalled()
        approved = true
        await act(async () => {jest.advanceTimersByTime(15000)})
        expect(screen.getByText('درخواست همکاری تأیید شد')).toBeTruthy()
        expect(setUser).toHaveBeenCalledWith(profile)
        expect(store.getState().role.role).toBe('expert')
    } finally {
        view.unmount()
        jest.useRealTimers()
        store.dispatch(clearRole())
    }
})


function ReviewCounter() {
    const {pendingRoleReviews, refreshRoleReviews} = useRealtime()
    return <><output data-testid="pending-reviews">{pendingRoleReviews}</output>
        <button onClick={refreshRoleReviews}>refresh reviews</button></>
}

test('a reviewer notice updates the pending count and a completed review clears it', async () => {
    Object.defineProperty(window, 'WebSocket', {configurable: true, value: Socket})
    let count = 0
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => ({
        data: {data: path.includes('view=role-decisions')
            ? {user_id: 3, role: 'superadmin', review_pending_count: count}
            : []},
    }))
    const view = render(<Provider store={store}><CurrentUserContext.Provider value={{
        user: {id: 3, role: 'superadmin'} as any, setUser: jest.fn(),
    }}><RealtimeProvider><ReviewCounter/></RealtimeProvider></CurrentUserContext.Provider></Provider>)
    expect(screen.getByTestId('pending-reviews').textContent).toBe('0')
    count = 2
    act(() => ws.onmessage({data: JSON.stringify({
        event: 'account.notification', data: {id: 11, kind: 'role_application_review', title: 'درخواست جدید تبدیل به املاکی'},
    })}))
    expect(await screen.findByText('درخواست جدید تبدیل به املاکی')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('pending-reviews').textContent).toBe('2'))
    count = 0
    fireEvent.click(screen.getByText('refresh reviews'))
    await waitFor(() => expect(screen.getByTestId('pending-reviews').textContent).toBe('0'))
    view.unmount()
})

test('a dismissed role notice stays closed after the provider remounts while the inbox keeps it', async () => {
    Object.defineProperty(window, 'WebSocket', {configurable: true, value: Socket})
    const user = {id: 34, role: 'agency'} as any
    const latest = {id: 2441, kind: 'role_application', title: 'نقش املاکی فعال شد', body: 'به پنل جدید خوش آمدید.'}
    localStorage.removeItem('mlkino:shown-account-notices:34')
    ;(api.get as jest.Mock).mockImplementation(async (path: string) => ({
        data: {data: path.includes('view=role-decisions') ? {user_id: 34, role: 'agency', latest} : []},
    }))
    const show = () => render(<Provider store={store}><CurrentUserContext.Provider value={{user, setUser: jest.fn()}}>
        <RealtimeProvider><ReviewCounter/></RealtimeProvider>
    </CurrentUserContext.Provider></Provider>)
    const first = show()
    expect(await screen.findByText(latest.title)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', {name: 'بستن اعلان'}))
    first.unmount()
    const second = show()
    await act(async () => {})
    expect(screen.queryByText(latest.title)).toBeNull()
    second.unmount()
    localStorage.removeItem('mlkino:shown-account-notices:34')
})
