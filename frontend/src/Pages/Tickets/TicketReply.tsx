import {useRef, useState, type FormEvent} from 'react'
import {Alert, Box, Button, IconButton, Paper, Stack, ToggleButton, ToggleButtonGroup, Typography} from '@mui/material'
import AttachFileRounded from '@mui/icons-material/AttachFileRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import SendRounded from '@mui/icons-material/SendRounded'
import LockOutlined from '@mui/icons-material/LockOutlined'
import {useDispatch, useSelector} from 'react-redux'
import {CustomTextField} from '../../Components/Input/CustomTextField'
import {DataProvider} from '../../Core/DataProvider'
import {apiErrorMessage} from '../../Core/ApiError'
import {setUtil} from '../../redux/UtilSlice'
import type {TicketsType} from './Tickets'
import {selectIsSuperAdmin} from '../../redux/RoleSlice'
import styles from './ticketDetail.module.css'

export function TicketReply({ticketId, onUpdated, disabled = false}: {ticketId: number; onUpdated?: (ticket: TicketsType) => void; disabled?: boolean}) {
    const dispatch = useDispatch(), isAdmin = useSelector(selectIsSuperAdmin)
    const [body, setBody] = useState(''), [isInternal, setIsInternal] = useState(false)
    const [attachment, setAttachment] = useState<File | null>(null), [loading, setLoading] = useState(false), [error, setError] = useState('')
    const pending = useRef(false)
    const internal = isAdmin && isInternal, length = body.trim().length, valid = length >= 2 && length <= 20000, busy = loading || disabled
    const sendReply = async (event: FormEvent) => {
        event.preventDefault()
        if (!valid || busy || pending.current) return
        pending.current = true; setLoading(true); setError('')
        try {
            let data: FormData | {message: string; is_internal: boolean} = {message: body.trim(), is_internal: internal}
            if (attachment) {data = new FormData(); data.append('message', body.trim()); data.append('is_internal', String(internal)); data.append('attachment', attachment)}
            const response = await DataProvider.post<TicketsType>(`tickets/${ticketId}/replies/`, {data})
            onUpdated?.(response.data)
            setBody(''); setAttachment(null); setIsInternal(false)
            dispatch(setUtil({open: true, message: response.message || 'پاسخ با موفقیت ارسال شد', severity: 'success'}))
        } catch (reason) {setError(apiErrorMessage(reason, 'ارسال پاسخ انجام نشد. دوباره تلاش کنید.'))}
        finally {pending.current = false; setLoading(false)}
    }
    return <Paper component="form" aria-label="فرم پاسخ به تیکت" variant="outlined" onSubmit={sendReply} className={styles.composer} sx={internal ? {borderColor: 'warning.main'} : undefined}>
        <div className={styles.composerHeading}>
            <Typography component="h2" fontSize={15} fontWeight={800}>نوشتن پاسخ</Typography>
            {isAdmin && <ToggleButtonGroup exclusive size="small" value={internal ? 'internal' : 'public'} disabled={busy} onChange={(_, value) => {if (value) setIsInternal(value === 'internal')}} aria-label="نوع پاسخ">
                <ToggleButton value="public">پاسخ به کاربر</ToggleButton><ToggleButton value="internal">یادداشت داخلی پشتیبانی</ToggleButton>
            </ToggleButtonGroup>}
        </div>
        {internal && <Stack direction="row" alignItems="center" gap={1} sx={{mb: 2, color: 'warning.main'}}><LockOutlined fontSize="small"/><Typography fontSize={12}>این یادداشت فقط برای پشتیبانی قابل مشاهده است.</Typography></Stack>}
        {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
        <CustomTextField name="body" label="متن پاسخ" value={body} change={event => setBody(event.target.value)} multiline minRows={4} disabled={busy} inputProps={{maxLength: 20000}} helperText={`${length.toLocaleString('fa-IR')} از ۲۰٬۰۰۰ کاراکتر`}/>
        {attachment && <Box className={styles.selectedFile}><AttachFileRounded color="action" fontSize="small"/><span>{attachment.name}</span><IconButton size="small" aria-label="حذف پیوست پاسخ" disabled={busy} onClick={() => setAttachment(null)}><CloseRounded fontSize="small"/></IconButton></Box>}
        <div className={styles.composerFooter}>
            <Button component="label" variant="text" disabled={busy} startIcon={<AttachFileRounded/>}>پیوست فایل<input hidden type="file" aria-label="فایل پیوست پاسخ" disabled={busy} onChange={event => {setAttachment(event.target.files?.[0] || null); event.target.value = ''}}/></Button>
            <Button type="submit" variant="contained" disabled={!valid || busy} endIcon={<SendRounded sx={{transform: 'rotate(180deg)'}}/>}>{loading ? 'در حال ارسال…' : internal ? 'ثبت یادداشت' : 'ارسال پاسخ'}</Button>
        </div>
    </Paper>
}
