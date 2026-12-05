import {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react'
import {Alert, Snackbar} from '@mui/material'
import {useDispatch} from 'react-redux'
import CallDialog from '../Pages/Chats/CallDialog'
import {usePeerCall} from '../Pages/Chats/usePeerCall'
import api from './Request'
import {WS_URL, ACCOUNTS_URL} from './APP_URL'
import AccountNoticeToast, {isRoleNotice, type RoleNotice} from './AccountNoticeToast'
import {CurrentUserContext} from './CurrentUser'
import {setUtil} from '../redux/UtilSlice'
import {setRole, UserRole} from '../redux/RoleSlice'
import type {Conversation, RealtimeEvent} from '../Pages/Chats/types'

const ROLE_CHECK_INTERVAL = 15000
type RealtimeValue = {pendingProfileReviews: number; pendingRoleReviews: number; refreshRoleReviews: () => void; connected: boolean; conversations: Conversation[]; lastEvent: RealtimeEvent | null; reload: () => Promise<void>; send: (event: string, data: any) => boolean; startCall: (conversation: Conversation, video?: boolean) => Promise<void>; error: string}
const Context = createContext<RealtimeValue>({pendingProfileReviews: 0, pendingRoleReviews: 0, refreshRoleReviews: () => {}, connected: false, conversations: [], lastEvent: null, reload: async () => {}, send: () => false, startCall: async () => {}, error: ''})
export const useRealtime = () => useContext(Context)

export function RealtimeProvider({children}: {children: React.ReactNode}) {
    const {user, setUser} = useContext(CurrentUserContext)
    const dispatch = useDispatch()
    const [connected, setConnected] = useState(false)
    const [conversations, setConversations] = useState<Conversation[]>([])
    const [lastEvent, setLastEvent] = useState<RealtimeEvent | null>(null)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [roleNotice, setRoleNotice] = useState<{userId: number; item: RoleNotice}>()
    const socket = useRef<WebSocket | null>(null)
    const roleRef = useRef(user.role)
    roleRef.current = user.role
    const pauseRef = useRef(Boolean(user.office_paused))
    pauseRef.current = Boolean(user.office_paused)
    const reopenRef = useRef(Boolean(user.office_reopen_requested))
    reopenRef.current = Boolean(user.office_reopen_requested)
    const [reviewSummary, setReviewSummary] = useState<{userId: number; count: number; profileCount: number}>()
    const refreshRoleReviewsRef = useRef<() => void>(() => {})
    const refreshRoleReviews = useCallback(() => refreshRoleReviewsRef.current(), [])
    const receiveRoleNotice = useRef<(event: RoleNotice) => void>(() => {})

    useEffect(() => {
        const userId = user.id
        if (!userId || user.managed_session) return
        let disposed = false
        let checking = false
        let queued = false
        const seenKey = `mlkino:shown-account-notices:${userId}`
        const seen = new Set<number>()
        try {
            const saved = JSON.parse(localStorage.getItem(seenKey) || '[]')
            if (Array.isArray(saved)) saved.filter(Number.isSafeInteger).slice(-200).forEach(id => seen.add(id))
        } catch { /* The in-memory set still prevents repeat delivery in this session. */ }

        const showRoleNotice = (item: RoleNotice, recovered = false) => {
            if (!Number.isSafeInteger(item?.id) || !item.title || seen.has(item.id)) return
            seen.add(item.id)
            try {localStorage.setItem(seenKey, JSON.stringify(Array.from(seen).slice(-200)))} catch {}
            setRoleNotice({userId, item})
            if (recovered) setLastEvent({event: 'account.notification', data: item})
        }

        const checkRole = async () => {
            if (checking) {
                queued = true
                return
            }
            checking = true
            try {
                const {data: {data: status}} = await api.get(`${ACCOUNTS_URL}/notifications/?view=role-decisions`)
                if (disposed || status?.user_id !== userId) return
                const count = Number.isSafeInteger(status.review_pending_count) ? Math.max(0, status.review_pending_count) : 0
                const profileCount = Number.isSafeInteger(status.profile_review_pending_count) ? Math.max(0, status.profile_review_pending_count) : 0
                setReviewSummary(current => current?.userId === userId && current.count === count && current.profileCount === profileCount
                    ? current : {userId, count, profileCount})
                if (status.latest) showRoleNotice(status.latest, true)
                if (!Object.values(UserRole).includes(status.role) ||
                    (status.role === roleRef.current && Boolean(status.office_paused) === pauseRef.current && Boolean(status.office_reopen_requested) === reopenRef.current)) return

                const {data: {data: profile}} = await api.get(`${ACCOUNTS_URL}/profile/`)
                if (!disposed && profile?.id === userId && !profile.managed_session &&
                    Object.values(UserRole).includes(profile.role) &&
                    (profile.role !== roleRef.current || Boolean(profile.office_paused) !== pauseRef.current || Boolean(profile.office_reopen_requested) !== reopenRef.current)) {
                    roleRef.current = profile.role
                    pauseRef.current = Boolean(profile.office_paused)
                    reopenRef.current = Boolean(profile.office_reopen_requested)
                    setUser(profile)
                    dispatch(setRole(profile.role))
                }
            } catch {
                // Retry a transient failure on the next interval or focus.
            } finally {
                checking = false
                if (queued && !disposed) {
                    queued = false
                    void checkRole()
                }
            }
        }

        receiveRoleNotice.current = item => {
            showRoleNotice(item)
            void checkRole()
        }
        refreshRoleReviewsRef.current = () => {void checkRole()}
        const checkVisible = () => {if (!document.hidden) void checkRole()}
        checkVisible()
        const timer = window.setInterval(checkVisible, ROLE_CHECK_INTERVAL)
        document.addEventListener('visibilitychange', checkVisible)
        window.addEventListener('focus', checkVisible)
        return () => {
            disposed = true
            receiveRoleNotice.current = () => {}
            refreshRoleReviewsRef.current = () => {}
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', checkVisible)
            window.removeEventListener('focus', checkVisible)
        }
    }, [user.id, user.managed_session, setUser, dispatch])

    const reload = useCallback(async () => {
        try {const response = await api.get('chats/'); setConversations(response.data.data); setError('')}
        catch (error: any) {setError(error.message || 'دریافت گفتگوها انجام نشد')}
    }, [])
    const send = useCallback((event: string, data: any) => {
        if (socket.current?.readyState !== WebSocket.OPEN) return false
        try {socket.current.send(JSON.stringify({event, data})); return true}
        catch {return false}
    }, [])
    const calls = usePeerCall(send, connected, Boolean(user.managed_session), setNotice)
    const callHandlers = useRef(calls)
    callHandlers.current = calls
    const {cleanup} = calls
    useEffect(() => {
        let disposed = false
        let timer: ReturnType<typeof setTimeout>
        let refreshTimer: ReturnType<typeof setTimeout>
        let attempts = 0
        const connect = () => {
            if (disposed) return
            const url = new URL('/ws/inbox/', WS_URL)
            const ws = new WebSocket(url.toString()); socket.current = ws
            ws.onopen = () => {if (disposed) {ws.close(); return} attempts = 0; setConnected(true); callHandlers.current.signalingRestored(); reload()}
            ws.onmessage = event => {
                let parsed: RealtimeEvent
                try {parsed = JSON.parse(event.data)} catch {return}
                if (!parsed || typeof parsed.event !== 'string') return
                if(parsed.event==='identity.changed'){window.location.replace('/panel/dashboard');return}
                if (parsed.event.startsWith('call.')) void callHandlers.current.handleSignal(parsed)
                else if (parsed.event !== 'chat.pong' && parsed.event !== 'inbox.connected') {
                    setLastEvent(parsed)
                    if (parsed.event === 'account.notification') {
                        if (isRoleNotice(parsed.data?.kind)) receiveRoleNotice.current(parsed.data)
                        else if (!document.hidden && typeof parsed.data?.title === 'string') {
                            dispatch(setUtil({open:true, severity:'info', message: parsed.data.title}))
                        }
                    }
                    if (['chat.message','account.notification'].includes(parsed.event) && !isRoleNotice(parsed.data?.kind) && document.hidden && typeof Notification!=='undefined' && Notification.permission==='granted') {
                        api.get(`${ACCOUNTS_URL}/preferences/`).then(response=>{
                            if(!response.data.data.notifications.browser)return
                            const data=parsed.data
                            if(parsed.event==='chat.message'&&data.message?.sender===user.id)return
                            const notification=new Notification(data.title||'پیام جدید در ملکینو',{body:data.body||data.message?.body||'یک پیام جدید دریافت کردید.',icon:'/assets/melkino-logo-hd.webp',tag:parsed.event+':'+(data.id||data.conversation||'new')})
                            notification.onclick=()=>{window.focus();notification.close()}
                        }).catch(()=>{})
                    }
                    if (['chat.message', 'chat.message.read', 'chat.message.deleted'].includes(parsed.event)) {
                        clearTimeout(refreshTimer); refreshTimer = setTimeout(reload, 200)
                    }
                }
            }
            ws.onclose = event => {
                if (disposed) return
                setConnected(false)
                timer = setTimeout(async () => {
                    if (event.code === 4401 || event.code === 1006 && attempts >= 2) {
                        try {await api.get(`${ACCOUNTS_URL}/profile/`)} catch { /* A transient refresh failure must not stop reconnection. */ }
                    }
                    connect()
                }, Math.min(15000, 1000 * 2 ** attempts++))
            }
            ws.onerror = () => ws.close()
        }
        reload(); connect()
        const heartbeat = setInterval(() => {send('chat.ping', {})}, 25000)
        return () => {disposed = true; clearTimeout(timer); clearTimeout(refreshTimer); clearInterval(heartbeat); socket.current?.close(); cleanup()}
    }, [user.id, user.managed_session, reload, send, cleanup])
    const summary = !user.managed_session && reviewSummary?.userId === user.id ? reviewSummary : undefined
    const pendingRoleReviews = summary?.count || 0
    const pendingProfileReviews = summary?.profileCount || 0
    return <Context.Provider value={{pendingProfileReviews, pendingRoleReviews, refreshRoleReviews, connected, conversations, lastEvent, reload, send, startCall:calls.startCall, error}}>
        {children}
        <CallDialog call={calls.call} accept={calls.accept} end={calls.end} toggleTrack={calls.toggleTrack}/>
        <AccountNoticeToast notice={!user.managed_session && roleNotice?.userId === user.id ? roleNotice?.item : undefined}
            close={() => setRoleNotice(undefined)}/>
        <Snackbar open={Boolean(notice)} autoHideDuration={6000} onClose={() => setNotice('')}><Alert severity="info" onClose={() => setNotice('')}>{notice}</Alert></Snackbar>
    </Context.Provider>
}
