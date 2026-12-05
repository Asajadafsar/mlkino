import {useCallback, useEffect, useRef, useState} from 'react'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import type {ChatPeer, Conversation, RealtimeEvent} from './types'

type Phase = 'preparing' | 'dialing' | 'ringing' | 'connecting' | 'active' | 'reconnecting'
type Sender = (event: string, data: Record<string, unknown>) => boolean

export type CallView = {
    peer: ChatPeer; video: boolean; incoming: boolean; phase: Phase
    startedAt?: number; local?: MediaStream; remote?: MediaStream; muted: boolean; cameraOff: boolean
}

type CallSession = {
    id: string; conversation: number; view: CallView; offer?: RTCSessionDescriptionInit
    pc?: RTCPeerConnection; local?: MediaStream; remote?: MediaStream
    localIce: RTCIceCandidateInit[]; remoteIce: RTCIceCandidateInit[]
    mediaSent?: boolean; descriptionSeen?: boolean; timer?: number
}

function failureMessage(reason: unknown) {
    if (reason instanceof Error) {
        if (reason.name === 'NotAllowedError' || reason.name === 'SecurityError') return 'اجازهٔ دسترسی به میکروفون یا دوربین را در مرورگر فعال کنید.'
        if (reason.name === 'NotFoundError') return 'میکروفون یا دوربین موردنیاز پیدا نشد.'
        if (reason.name === 'NotReadableError') return 'میکروفون یا دوربین در دسترس نیست یا برنامهٔ دیگری از آن استفاده می‌کند.'
        if (/[\u0600-\u06ff]/.test(reason.message)) return reason.message
    }
    return apiErrorMessage(reason, 'برقراری تماس انجام نشد. دوباره تلاش کنید.')
}

export function usePeerCall(send: Sender, connected: boolean, managed: boolean, notify: (message: string) => void) {
    const current = useRef<CallSession>()
    const [call, setCall] = useState<CallView>()
    const same = (session: CallSession) => current.current === session

    const signal = (session: CallSession, event: string, fields: Record<string, unknown> = {}) => send(event, {
        conversation: session.conversation, call_id: session.id, ...fields,
    })

    const update = (session: CallSession, view: Partial<CallView>) => {
        if (!same(session)) return
        session.view = {...session.view, ...view}
        setCall(session.view)
    }

    const cleanup = useCallback(() => {
        const session = current.current
        current.current = undefined
        if (session) {
            window.clearTimeout(session.timer)
            if (session.pc) {
                session.pc.onconnectionstatechange = null
                session.pc.ontrack = null
                session.pc.onicecandidate = null
                session.pc.close()
            }
            session.local?.getTracks().forEach(track => track.stop())
        }
        setCall(undefined)
    }, [])

    const end = useCallback(() => {
        const session = current.current
        if (session?.view.incoming || session?.mediaSent) {
            const event = session.view.incoming && session.view.phase === 'ringing' ? 'call.reject' : 'call.end'
            send(event, {conversation:session.conversation, call_id:session.id})
        }
        cleanup()
    }, [send, cleanup])

    useEffect(() => cleanup, [cleanup])

    function deadline(session: CallSession, duration: number, message: string) {
        window.clearTimeout(session.timer)
        session.timer = window.setTimeout(() => {
            if (!same(session)) return
            notify(message)
            end()
        }, duration)
    }

    function fail(session: CallSession, reason: unknown) {
        if (same(session)) {notify(failureMessage(reason)); end()}
    }

    async function peerConnection(session: CallSession) {
        if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
            throw new Error('تماس در این مرورگر در دسترس نیست. از نشانی HTTPS و مرورگر به‌روز استفاده کنید.')
        }
        // Request capture during the click that starts or answers the call.
        const stream = await navigator.mediaDevices.getUserMedia({audio: {
            echoCancellation:true, noiseSuppression:true, autoGainControl:true,
        }, video: session.view.video ? {facingMode:'user', width:{ideal:960}, height:{ideal:540}} : false})
        if (!same(session)) {stream.getTracks().forEach(track => track.stop()); return}
        session.local = stream
        update(session, {local:stream})
        const {data} = await api.get<{data: {ice_servers: RTCIceServer[]; relay_available?: boolean}}>('chats/call-config/')
        if (!same(session)) return
        const pc = new RTCPeerConnection({iceServers: data.data.ice_servers})
        session.pc = pc
        stream.getTracks().forEach(track => pc.addTrack(track, stream))
        pc.ontrack = ({streams, track}) => {
            if (!same(session)) return
            if (streams[0]) {
                session.remote = streams[0]
            } else {
                session.remote ||= new MediaStream()
                if (!session.remote.getTracks().some(item => item.id === track.id)) session.remote.addTrack(track)
            }
            update(session, {remote:session.remote})
        }
        pc.onicecandidate = ({candidate}) => {
            if (!same(session) || !candidate) return
            if (!session.mediaSent || !signal(session, 'call.ice', {candidate:candidate.toJSON()})) {
                if (session.localIce.length < 100) session.localIce.push(candidate.toJSON())
            }
        }
        pc.onconnectionstatechange = () => {
            if (!same(session)) return
            if (pc.connectionState === 'connected') {
                window.clearTimeout(session.timer)
                update(session, {phase:'active', startedAt:session.view.startedAt ?? Date.now()})
            } else if (pc.connectionState === 'disconnected') {
                update(session, {phase:'reconnecting'})
                deadline(session, 10000, 'ارتباط تماس قطع شد.')
            } else if (pc.connectionState === 'failed') {
                notify(data.data.relay_available === false
                    ? 'اتصال مستقیم برقرار نشد. این شبکه به سرور واسط تماس نیاز دارد.'
                    : 'اتصال صوت یا تصویر برقرار نشد. شبکه را بررسی کنید و دوباره تماس بگیرید.')
                end()
            }
        }
        return pc
    }

    async function flushRemoteIce(session: CallSession, pc: RTCPeerConnection) {
        while (same(session) && session.remoteIce.length) {
            try {await pc.addIceCandidate(session.remoteIce.shift()!)} catch { /* Another candidate may still connect. */ }
        }
    }

    function signalingRestored() {
        const session = current.current
        if (!session?.mediaSent) return
        while (session.localIce.length && signal(session, 'call.ice', {candidate:session.localIce[0]})) {
            session.localIce.shift()
        }
    }

    function deliverDescription(session: CallSession, pc: RTCPeerConnection, kind: 'offer' | 'answer') {
        if (!same(session)) return false
        if (!signal(session, 'call.' + kind, {description:pc.localDescription?.toJSON(), ...(kind === 'offer' ? {video:session.view.video} : {})})) {
            throw new Error('اتصال به سامانهٔ تماس قطع شد. دوباره تلاش کنید.')
        }
        session.mediaSent = true
        signalingRestored()
        return true
    }

    function begin(conversation: number, peer: ChatPeer, video: boolean, incoming: boolean, id: string, offer?: RTCSessionDescriptionInit) {
        const view: CallView = {peer, video, incoming, phase:incoming ? 'ringing' : 'preparing', muted:false, cameraOff:false}
        const session: CallSession = {id, conversation, view, offer, localIce:[], remoteIce:[]}
        current.current = session
        setCall(view)
        return session
    }

    async function startCall(conversation: Conversation, video = false) {
        if (current.current) {notify('ابتدا تماس فعلی را پایان دهید.'); return}
        if (managed) {notify('تماس از حساب اصلی در دسترس است.'); return}
        if (!connected) {notify('برای تماس، اتصال لحظه‌ای باید برقرار باشد.'); return}
        const id = typeof window.crypto?.randomUUID === 'function' ? window.crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)
        const session = begin(conversation.id, conversation.peer, video, false, id)
        deadline(session, 25000, 'دسترسی به میکروفون یا دوربین به‌موقع تأیید نشد.')
        try {
            const pc = await peerConnection(session)
            if (!pc) return
            await pc.setLocalDescription(await pc.createOffer())
            if (!same(session)) return
            update(session, {phase:'dialing'})
            if (deliverDescription(session, pc, 'offer')) {
                deadline(session, 15000, 'مخاطب در دسترس نیست یا اتصال لحظه‌ای او قطع است.')
            }
        } catch (reason) {fail(session, reason)}
    }

    async function accept() {
        const session = current.current
        if (!session?.offer || !session.view.incoming || session.view.phase !== 'ringing') return
        update(session, {phase:'connecting'})
        deadline(session, 35000, 'برقراری تماس بیش از حد طول کشید.')
        try {
            const pc = await peerConnection(session)
            if (!pc || !same(session)) return
            await pc.setRemoteDescription(session.offer)
            await flushRemoteIce(session, pc)
            if (!same(session)) return
            await pc.setLocalDescription(await pc.createAnswer())
            deliverDescription(session, pc, 'answer')
        } catch (reason) {fail(session, reason)}
    }

    async function handleSignal(event: RealtimeEvent) {
        const data = event.data
        const session = current.current
        if (!data || typeof data.call_id !== 'string' || typeof data.conversation !== 'number') return
        if (event.event === 'call.offer') {
            if (!data.sender?.id || !data.description || data.description.type !== 'offer') return
            if (managed || session) {
                if (session?.id !== data.call_id) send('call.reject', {conversation:data.conversation, call_id:data.call_id})
                return
            }
            const incoming = begin(data.conversation, {id:data.sender.id, full_name:data.sender.name, role:''},
                Boolean(data.video), true, data.call_id, data.description)
            signal(incoming, 'call.ringing')
            deadline(incoming, 50000, 'تماس ورودی پاسخ داده نشد.')
            return
        }
        if (!session || session.id !== data.call_id || session.conversation !== data.conversation) return
        if (event.event === 'call.error') {
            notify(data.message || 'این گفتگو برای تماس در دسترس نیست.')
            cleanup()
            return
        }
        if (data.sender?.id !== session.view.peer.id) return
        const pc = session.pc
        try {
            if (event.event === 'call.ringing' && !session.view.incoming && session.view.phase === 'dialing') {
                update(session, {phase:'ringing'})
                deadline(session, 50000, 'مخاطب به تماس پاسخ نداد.')
            } else if (event.event === 'call.ice' && data.candidate) {
                if (pc?.remoteDescription?.type) {
                    try {await pc.addIceCandidate(data.candidate)} catch { /* Ignore a candidate the browser cannot use. */ }
                } else if (session.remoteIce.length < 100) session.remoteIce.push(data.candidate)
            } else if (event.event === 'call.answer' && !session.view.incoming && pc && !session.descriptionSeen) {
                session.descriptionSeen = true
                update(session, {phase:'connecting'})
                deadline(session, 35000, 'برقراری تماس بیش از حد طول کشید.')
                await pc.setRemoteDescription(data.description)
                await flushRemoteIce(session, pc)
            } else if (event.event === 'call.end' || event.event === 'call.reject') {
                notify(event.event === 'call.reject' ? 'مخاطب تماس را رد کرد یا در تماس دیگری است.' : 'تماس پایان یافت.')
                cleanup()
            }
        } catch (reason) {fail(session, reason)}
    }

    function toggleTrack(kind: 'audio' | 'video') {
        const session = current.current
        if (!session?.local) return
        const enabled = kind === 'audio' ? session.view.muted : session.view.cameraOff
        const tracks = kind === 'audio' ? session.local.getAudioTracks() : session.local.getVideoTracks()
        tracks.forEach(track => {track.enabled = enabled})
        update(session, kind === 'audio' ? {muted:!enabled} : {cameraOff:!enabled})
    }

    return {call, startCall, accept, end, cleanup, handleSignal, signalingRestored, toggleTrack}
}
