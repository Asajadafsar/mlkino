import {useState, type Dispatch, type FormEvent, type SetStateAction} from 'react'
import {Alert, Box, Button, Paper, Stack, Typography} from '@mui/material'
import SendRounded from '@mui/icons-material/SendRounded'
import {useDispatch, useSelector} from 'react-redux'
import {useNavigate} from 'react-router-dom'
import {selectIsSuperAdmin} from '../../../redux/RoleSlice'
import {setUtil} from '../../../redux/UtilSlice'
import {DataProvider} from '../../../Core/DataProvider'
import {apiErrorMessage} from '../../../Core/ApiError'
import {Tickets, ticketCreateDefaults, isTicketCreateValid, type TicketCreateInput} from '../Tickets'

export function TicketsCreate({data, setData, onSuccess, embedded = false, onPendingChange}: {
    onSuccess?: () => void | Promise<void>
    data: Partial<TicketCreateInput>
    setData: Dispatch<SetStateAction<any>>
    embedded?: boolean
    onPendingChange?: (pending: boolean) => void
}) {
    const isAdmin = useSelector(selectIsSuperAdmin), dispatch = useDispatch(), navigate = useNavigate()
    const [loading, setLoading] = useState(false), [error, setError] = useState('')
    const values: TicketCreateInput = {
        category: data.category ?? ticketCreateDefaults.category,
        subject: data.subject ?? '', message: data.message ?? '', attachment: data.attachment ?? null,
    }
    const submit = async (event: FormEvent) => {
        event.preventDefault()
        if (isAdmin || loading || !isTicketCreateValid(values)) return
        setLoading(true); setError(''); onPendingChange?.(true)
        const payload = {category: values.category, subject: values.subject.trim(), message: values.message.trim()}
        try {
            let request: typeof payload | FormData = payload
            if (values.attachment instanceof File) {
                request = new FormData()
                Object.entries(payload).forEach(([key, value]) => (request as FormData).append(key, value))
                request.append('attachment', values.attachment)
            }
            const response = await DataProvider.post('tickets/', {data: request})
            if (onSuccess) await onSuccess()
            else navigate('/tickets')
            dispatch(setUtil({open: true, message: response.message || 'تیکت با موفقیت ثبت شد.', severity: 'success'}))
        } catch (reason) {
            setError(apiErrorMessage(reason, 'ثبت تیکت انجام نشد. دوباره تلاش کنید.'))
        } finally {setLoading(false); onPendingChange?.(false)}
    }
    if (isAdmin) return <Alert severity="info">سوپرادمین از بخش تیکت‌ها درخواست‌های کاربران را مشاهده و پاسخ می‌دهد.</Alert>
    return <Paper variant={embedded ? undefined : 'outlined'} elevation={0} sx={{p: embedded ? 0 : {xs: 2, sm: 3}, borderRadius: 4, minWidth: 0}}>
        <Box component="form" onSubmit={submit} aria-label="فرم ثبت تیکت">
            {!embedded && <Stack spacing={1} sx={{mb: 3}}><Typography component="h1" fontSize={22} fontWeight={800}>ثبت تیکت جدید</Typography><Typography color="text.secondary" fontSize={13}>موضوع و جزئیات درخواست را برای پشتیبانی بنویسید.</Typography></Stack>}
            {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
            <Tickets embedded disabled={loading} tickets={values} setTickets={setData} resource="tickets"/>
            <Stack direction="row" justifyContent="flex-end" sx={{pt: 2.5, mt: 2.5, borderTop: '1px solid', borderColor: 'divider'}}>
                <Button type="submit" variant="contained" disabled={loading || !isTicketCreateValid(values)} endIcon={<SendRounded sx={{transform: 'rotate(180deg)'}}/>} sx={{borderRadius: 2.5, minWidth: 140, minHeight: 42, fontSize: 13}}>{loading ? 'در حال ثبت…' : 'ثبت تیکت'}</Button>
            </Stack>
        </Box>
    </Paper>
}
