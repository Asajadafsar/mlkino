import {useEffect, useRef, useState} from 'react'
import {Alert, Avatar, Box, Button, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, ListItemButton, Stack, Typography} from '@mui/material'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined'
import FileInput from '../Files/FileInput'
import {DataProvider} from '../../Core/DataProvider'
import {apiErrorMessage} from '../../Core/ApiError'
import type {ChatPeer, Conversation} from './types'

const normalizePhone = (value: string) => {
    const digits = value.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632))).replace(/[ -]/g, '')
    return digits.startsWith('+98') ? '0' + digits.slice(3) : digits.startsWith('98') && digits.length === 12 ? '0' + digits.slice(2) : digits
}

export default function NewConversationDialog({open, call, onClose, onStarted}: {
    open: boolean; call: boolean; onClose: () => void; onStarted: (conversation: Conversation) => void
}) {
    const [phone, setPhone] = useState('')
    const [peer, setPeer] = useState<ChatPeer | null>(null)
    const [contacts, setContacts] = useState<ChatPeer[]>([])
    const [loading, setLoading] = useState(false)
    const [looking, setLooking] = useState(false)
    const [starting, setStarting] = useState(false)
    const [error, setError] = useState('')
    const [contactsError, setContactsError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const revision = useRef(0)
    const startPending = useRef(false)
    const canonical = normalizePhone(phone)
    const valid = /^09[0-9]{9}$/.test(canonical)

    useEffect(() => {
        revision.current++
        setPhone(''); setPeer(null); setError(''); setLooking(false)
    }, [open])
    useEffect(() => {
        if (!open) return
        let active = true
        setContacts([]); setContactsError(''); setLoading(true)
        DataProvider.get<ChatPeer[]>('chats/contacts/').then(response => {
            if (active) setContacts(response.data)
        }).catch(reason => {
            if (active) setContactsError(apiErrorMessage(reason, 'دریافت مخاطبین ذخیره‌شده انجام نشد.'))
        }).finally(() => {if (active) setLoading(false)})
        return () => {active = false}
    }, [open, attempt])
    useEffect(() => () => {revision.current++}, [])

    const lookup = async () => {
        if (!valid || looking || starting) return
        const current = ++revision.current
        setPeer(null); setError(''); setLooking(true)
        try {
            const response = await DataProvider.post<ChatPeer>('chats/contacts/', {data: {phone: canonical}})
            if (current === revision.current) setPeer(response.data)
        } catch (reason) {
            if (current === revision.current) setError(apiErrorMessage(reason, 'مخاطبی با این شماره برای شروع گفتگو در دسترس نیست.'))
        } finally {if (current === revision.current) setLooking(false)}
    }
    const start = async (target: ChatPeer, saved: boolean) => {
        if (startPending.current) return
        startPending.current = true; setStarting(true); setError('')
        try {
            const response = await DataProvider.post<Conversation>('chats/', {data: saved ? {user_id: target.id} : {phone: canonical}})
            onStarted(response.data)
        } catch (reason) {
            setError(apiErrorMessage(reason, 'شروع گفتگو انجام نشد؛ دوباره تلاش کنید.'))
        } finally {startPending.current = false; setStarting(false)}
    }
    return <Dialog open={open} onClose={starting ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="new-conversation-title">
        <DialogTitle id="new-conversation-title" sx={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1}}>
            {call ? 'شروع تماس جدید' : 'شروع گفتگوی جدید'}
            <IconButton aria-label="بستن انتخاب مخاطب" disabled={starting} onClick={onClose}><CloseRoundedIcon/></IconButton>
        </DialogTitle>
        <DialogContent>
            <Stack spacing={2} sx={{pt: 1}}>
                <Typography color="text.secondary" fontSize={13}>برای ارتباط با مخاطب جدید، شماره موبایل کامل او را وارد کنید. پس از شروع گفتگو، نامش در مخاطبین شما ذخیره می‌شود.</Typography>
                <Box component="form" onSubmit={event => {event.preventDefault(); void lookup()}}>
                    <Stack spacing={1.5}>
                        <FileInput label="شماره موبایل مخاطب" type="tel" fullWidth autoFocus value={phone} disabled={starting}
                            onChange={event => {revision.current++; setPhone(event.target.value); setPeer(null); setError(''); setLooking(false)}}
                            placeholder="۰۹۱۲۳۴۵۶۷۸۹" helperText="شماره کامل ۱۱ رقمی؛ جستجو بر اساس نام انجام نمی‌شود."
                            inputProps={{dir: 'ltr', inputMode: 'tel', maxLength: 32, autoComplete: 'off'}}/>
                        <Button type="submit" variant="outlined" disabled={!valid || looking || starting} startIcon={looking ? <CircularProgress size={16}/> : <PhoneOutlinedIcon/>}>
                            {looking ? 'در حال بررسی…' : 'بررسی شماره'}
                        </Button>
                    </Stack>
                </Box>
                {error && <Alert severity="error">{error}</Alert>}
                {peer && <Stack spacing={1.5} sx={{p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'action.hover'}}>
                    <Stack direction="row" gap={1.5} alignItems="center"><Avatar src={peer.avatar || undefined}>{peer.full_name?.[0] || 'م'}</Avatar><Typography fontWeight={700} sx={{overflowWrap: 'anywhere'}}>{peer.full_name || 'مخاطب'}</Typography></Stack>
                    <Button variant="contained" disabled={starting} onClick={() => void start(peer, false)}>{starting ? 'در حال شروع…' : call ? 'شروع تماس' : 'شروع گفتگو'}</Button>
                </Stack>}
                <Typography component="h3" fontSize={14} fontWeight={700}>مخاطبین ذخیره‌شده</Typography>
                {contactsError && <Alert severity="warning" action={<Button onClick={() => setAttempt(value => value + 1)}>تلاش مجدد</Button>}>{contactsError}</Alert>}
                {loading ? <CircularProgress size={22} aria-label="دریافت مخاطبین ذخیره‌شده"/> : contacts.length ?
                    <Stack spacing={.5}>{contacts.map(contact => <ListItemButton component="button" type="button" key={contact.id} aria-label={contact.full_name || 'مخاطب'} disabled={starting} onClick={() => void start(contact, true)} sx={{gap: 1.5, borderRadius: 2}}>
                        <Avatar src={contact.avatar || undefined}>{contact.full_name?.[0] || 'م'}</Avatar><Typography sx={{overflowWrap: 'anywhere'}}>{contact.full_name || 'مخاطب'}</Typography>
                    </ListItemButton>)}</Stack> : !contactsError && <Typography color="text.secondary" fontSize={13}>هنوز مخاطبی ذخیره نشده است.</Typography>}
            </Stack>
        </DialogContent>
    </Dialog>
}
