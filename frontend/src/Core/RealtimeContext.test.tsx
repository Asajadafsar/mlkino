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
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: profile}})
    const view = render(<Provider store={store}><CurrentUserContext.Provider value={{user: {id: 1, role: 'user'} as any, setUser}}>
        <RealtimeProvider><div/></RealtimeProvider>
    </CurrentUserContext.Provider></Provider>)
    act(() => ws.onmessage({data: JSON.stringify({
        event: 'account.notification', data: {kind: 'role_application', title: 'درخواست املاکی تأیید شد'},
    })}))
    expect(await screen.findByText('درخواست املاکی تأیید شد')).toBeTruthy()
    await waitFor(() => expect(setUser).toHaveBeenCalledWith(profile))
    expect(store.getState().role.role).toBe('agency')
    view.unmount()
    store.dispatch(clearRole())
})
