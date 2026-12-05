import {useEffect, useRef, useState} from 'react'
import {Avatar, Box, Button, Dialog, DialogContent, Stack, Typography, useMediaQuery} from '@mui/material'
import CallEndRounded from '@mui/icons-material/CallEndRounded'
import CallRounded from '@mui/icons-material/CallRounded'
import MicRounded from '@mui/icons-material/MicRounded'
import MicOffRounded from '@mui/icons-material/MicOffRounded'
import VideocamRounded from '@mui/icons-material/VideocamRounded'
import VideocamOffRounded from '@mui/icons-material/VideocamOffRounded'
import VolumeUpRounded from '@mui/icons-material/VolumeUpRounded'
import type {CallView} from './usePeerCall'
import './callDialog.css'

function Stream({stream, video, local = false}: {stream?: MediaStream; video?: boolean; local?: boolean}) {
    const ref = useRef<HTMLMediaElement | null>(null)
    const [playBlocked, setPlayBlocked] = useState(false)
    const setMediaRef = (node: HTMLMediaElement | null) => {ref.current = node}
    useEffect(() => {
        const node = ref.current
        if (!node) return
        let live = true
        node.srcObject = stream || null
        if (stream) node.play().then(() => {if (live) setPlayBlocked(false)}).catch(() => {if (live && !local) setPlayBlocked(true)})
        return () => {live = false; node.srcObject = null}
    }, [stream, local, video])
    return <>
        {video ? <video ref={setMediaRef} autoPlay playsInline muted={local} aria-label={local ? 'تصویر دوربین شما' : 'تصویر مخاطب'}/>
            : <audio ref={setMediaRef} autoPlay aria-label="صدای مخاطب"/>}
        {playBlocked && stream && <Button className="call-play-audio" variant="contained" startIcon={<VolumeUpRounded/>}
            onClick={() => ref.current?.play().then(() => setPlayBlocked(false)).catch(() => {})}>پخش صدا</Button>}
    </>
}

const stateLabel: Record<CallView['phase'], string> = {
    preparing:'در حال آماده‌سازی میکروفون و دوربین…', dialing:'در حال برقراری تماس…',
    ringing:'در حال زنگ خوردن…', connecting:'در حال اتصال صدا و تصویر…',
    active:'تماس برقرار است', reconnecting:'در حال بازیابی اتصال…',
}

export default function CallDialog({call, accept, end, toggleTrack}: {
    call?: CallView; accept: () => void; end: () => void; toggleTrack: (kind: 'audio' | 'video') => void
}) {
    const mobile = useMediaQuery('(max-width: 600px)')
    const [seconds, setSeconds] = useState(0)
    const startedAt = call?.startedAt
    useEffect(() => {
        if (startedAt === undefined) {setSeconds(0); return}
        const tick = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000))
        tick()
        const timer = window.setInterval(tick, 1000)
        return () => window.clearInterval(timer)
    }, [startedAt])
    const waiting = call?.incoming && call.phase === 'ringing'
    const title = call?.video ? 'تماس تصویری' : 'تماس صوتی'
    const status = waiting ? `${title} ورودی`
        : call && !call.video && call.phase === 'preparing' ? 'در انتظار دسترسی به میکروفون…'
        : call && stateLabel[call.phase]
    return <Dialog open={Boolean(call)} fullScreen={mobile} fullWidth maxWidth={call?.video ? 'md' : 'xs'}
        disableEscapeKeyDown aria-labelledby="call-participant">
        {call && <DialogContent className="call-dialog">
            <Box className="call-header">
                <Stack direction="row" gap={1} alignItems="center">{call.video ? <VideocamRounded/> : <CallRounded/>}<span>{title}</span></Stack>
                {startedAt !== undefined && <bdi className="call-duration" aria-label="مدت تماس">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</bdi>}
            </Box>
            <Box className={call.video ? 'call-stage call-stage-video' : 'call-stage'}>
                {call.video && call.remote && <div className="call-remote"><Stream stream={call.remote} video/></div>}
                {!call.video && <Stream stream={call.remote}/>}
                {(!call.video || !call.remote) && <Stack alignItems="center" gap={1.4}>
                    <Avatar className="call-avatar" src={call.peer.avatar || undefined}>{call.peer.full_name?.[0] || 'م'}</Avatar>
                    <Typography component="h2" id="call-participant">{call.peer.full_name || 'مخاطب'}</Typography>
                    <Typography className="call-status" role="status">{status}</Typography>
                </Stack>}
                {call.video && call.remote && <div className="call-video-label">
                    <Typography component="h2" id="call-participant">{call.peer.full_name || 'مخاطب'}</Typography>
                    <Typography role="status">{status}</Typography>
                </div>}
                {call.video && call.local && !call.cameraOff && <div className="call-self"><Stream stream={call.local} local video/></div>}
            </Box>
            <Stack direction="row" justifyContent="center" alignItems="center" className="call-controls">
                {waiting && <Button variant="contained" className="call-accept" onClick={accept} startIcon={<CallRounded/>}>پاسخ به تماس</Button>}
                {call.local && <Button className="call-device" onClick={() => toggleTrack('audio')}
                    aria-pressed={call.muted} startIcon={call.muted ? <MicOffRounded/> : <MicRounded/>}>
                    {call.muted ? 'روشن کردن میکروفون' : 'بی‌صدا کردن میکروفون'}
                </Button>}
                {call.local && call.video && <Button className="call-device" onClick={() => toggleTrack('video')}
                    aria-pressed={call.cameraOff} startIcon={call.cameraOff ? <VideocamOffRounded/> : <VideocamRounded/>}>
                    {call.cameraOff ? 'روشن کردن دوربین' : 'خاموش کردن دوربین'}
                </Button>}
                <Button variant="contained" className="call-end" onClick={end} startIcon={<CallEndRounded/>}>{waiting ? 'رد تماس' : 'پایان تماس'}</Button>
            </Stack>
        </DialogContent>}
    </Dialog>
}
