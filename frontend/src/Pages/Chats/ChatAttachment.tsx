import {useEffect, useState} from 'react'
import {Alert, Box, Button, Dialog, DialogContent, DialogTitle, IconButton, LinearProgress, Stack, Typography, useMediaQuery} from '@mui/material'
import AttachFileRounded from '@mui/icons-material/AttachFileRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import DownloadRounded from '@mui/icons-material/DownloadRounded'
import OpenInFullRounded from '@mui/icons-material/OpenInFullRounded'
import {PANEL_URL} from '../../Core/APP_URL'
import api from '../../Core/Request'
import type {ChatMessage} from './types'

const imageExtensions: Record<string, string> = {'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/avif': 'avif'}
const voiceExtensions: Record<string, string> = {'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a'}

function attachmentUrl(message: ChatMessage) {
    if (!message.attachment) return null
    try {
        const base = new URL(PANEL_URL)
        const url = new URL(message.attachment, base.origin)
        const path = `/panel/chats/${message.conversation}/messages/${message.id}/attachment/`
        if (url.origin !== base.origin || ![path, '/api' + path].includes(url.pathname)) return null
        return new URL('/api' + path, base.origin)
    } catch {
        return null
    }
}

export function ChatAttachment({message}: {message: ChatMessage}) {
    const [expanded, setExpanded] = useState(false)
    const [downloading, setDownloading] = useState(false)
    const [failed, setFailed] = useState(false)
    const [error, setError] = useState('')
    const mobile = useMediaQuery('(max-width: 600px)')
    const url = attachmentUrl(message)
    const type = message.attachment_type || message.attachment_kind
    const label = type === 'image' ? 'عکس پیوست گفتگو' : type === 'voice' ? 'پیام صوتی' : 'فایل پیوست'
    if (!url) return <Typography variant="caption" color="error">آدرس پیوست معتبر نیست.</Typography>

    const download = async () => {
        setDownloading(true)
        setError('')
        try {
            const target = new URL(url)
            target.searchParams.set('download', '1')
            const {data, headers} = await api.get<Blob>(target.href, {responseType:'blob'})
            const mime = data.type.split(';')[0]
            const extension = type === 'image' ? imageExtensions[mime] : type === 'voice' ? voiceExtensions[mime] : undefined
            if (mime === 'text/html' || mime === 'application/json' || ((type === 'image' || type === 'voice') && !extension)) {
                throw new Error('Invalid attachment response')
            }
            const anchor = document.createElement('a')
            const blob = URL.createObjectURL(data)
            anchor.href = blob
            const suffix = String(headers['content-disposition'] || '').match(/\.([a-z0-9]{2,5})(?:"|$)/i)?.[1]
            anchor.download = `${label}.${extension || suffix || 'bin'}`
            document.body.appendChild(anchor)
            anchor.click()
            anchor.remove()
            window.setTimeout(() => URL.revokeObjectURL(blob), 1200)
        } catch {
            setError('دریافت پیوست انجام نشد. دوباره تلاش کنید.')
        } finally {
            setDownloading(false)
        }
    }

    return <Stack className="chat-attachment" gap={0.75}>
        {type === 'image' && !failed && <button className="chat-photo" type="button" aria-label="باز کردن عکس گفتگو"
            onClick={() => setExpanded(true)}>
            <img src={url.href} alt={label} loading="lazy" decoding="async" onError={() => setFailed(true)}/>
            <span aria-hidden="true"><OpenInFullRounded fontSize="small"/></span>
        </button>}
        {type === 'voice' && !failed && <audio controls preload="metadata" src={url.href} aria-label={label} onError={() => setFailed(true)}/>}
        <Stack direction="row" gap={0.75} alignItems="center" justifyContent="space-between">
            {type === 'file' && <Box className="chat-file-name"><AttachFileRounded fontSize="small"/><Typography variant="caption">{label}</Typography></Box>}
            {failed && <Typography variant="caption" color="text.secondary">پیش‌نمایش در دسترس نیست.</Typography>}
            <Button size="small" startIcon={<DownloadRounded/>} disabled={downloading} onClick={() => void download()}>
                {downloading ? 'در حال دانلود…' : 'دانلود ' + (type === 'image' ? 'عکس' : 'پیوست')}
            </Button>
        </Stack>
        {error && <Alert severity="error">{error}</Alert>}
        {expanded && <Dialog open={expanded} onClose={() => setExpanded(false)} fullWidth maxWidth="md" fullScreen={mobile}
            aria-labelledby={`chat-photo-title-${message.id}`}>
            <DialogTitle id={`chat-photo-title-${message.id}`} sx={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:1}}>
                {label}
                <Stack direction="row" gap={0.5}>
                    <IconButton aria-label="دانلود عکس" disabled={downloading} onClick={() => void download()}><DownloadRounded/></IconButton>
                    <IconButton aria-label="بستن عکس" onClick={() => setExpanded(false)}><CloseRounded/></IconButton>
                </Stack>
            </DialogTitle>
            <DialogContent className="chat-lightbox" dividers>
                <img src={url.href} alt={label}/>
                {error && <Alert severity="error">{error}</Alert>}
            </DialogContent>
        </Dialog>}
    </Stack>
}

export function PendingAttachment({file, progress, onRemove}: {file: File; progress?: number; onRemove: () => void}) {
    const [preview, setPreview] = useState('')
    useEffect(() => {
        if (!/\.(jpe?g|png|webp|avif)$/i.test(file.name)) {
            setPreview('')
            return
        }
        const src = URL.createObjectURL(file)
        setPreview(src)
        return () => URL.revokeObjectURL(src)
    }, [file])

    return <Box className="chat-pending-attachment">
        {preview ? <img src={preview} alt="پیش‌نمایش عکس ارسالی"/> : <AttachFileRounded/>}
        <Stack flex={1} minWidth={0} gap={0.25}>
            <Typography variant="body2" noWrap>{file.name}</Typography>
            <Typography variant="caption" color="text.secondary">
                {progress === undefined ? `${Math.ceil(file.size / 1024).toLocaleString('fa-IR')} کیلوبایت`
                    : progress === 100 ? 'در حال پردازش پیوست…' : `در حال ارسال · ${progress.toLocaleString('fa-IR')}٪`}
            </Typography>
            {progress !== undefined && <LinearProgress variant={progress === 100 ? 'indeterminate' : 'determinate'} value={progress}/>}
        </Stack>
        <IconButton aria-label="حذف پیوست پیش از ارسال" size="small" disabled={progress !== undefined} onClick={onRemove}><CloseRounded/></IconButton>
    </Box>
}
