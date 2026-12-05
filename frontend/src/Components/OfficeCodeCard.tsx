import {useContext, useState} from 'react'
import {Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../Core/APP_URL'
import {apiErrorMessage} from '../Core/ApiError'
import {CurrentUserContext} from '../Core/CurrentUser'
import api from '../Core/Request'

export function OfficeCodeCard({readOnly = false}: {readOnly?: boolean}) {
    const {user, setUser} = useContext(CurrentUserContext)
    const code = user.office_code
    const paused = Boolean(user.office_paused)
    const pending = Boolean(user.office_reopen_requested)
    const [confirm, setConfirm] = useState(false)
    const [copyStatus, setCopyStatus] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')

    const copyCode = async () => {
        if (!code) return
        try {
            await navigator.clipboard.writeText(code)
            setCopyStatus('کد دفتر کپی شد.')
        } catch {
            setCopyStatus('کپی خودکار انجام نشد. متن کد را انتخاب و کپی کنید.')
        }
    }

    const toggleOffice = async () => {
        setConfirm(false)
        setBusy(true)
        setError('')
        try {
            const {data} = await api.patch(`${ACCOUNTS_URL}/office-availability/`, {paused: !paused})
            setUser({...user, ...data})
        } catch (reason) {
            setError(apiErrorMessage(reason, 'تغییر وضعیت دفتر انجام نشد. دوباره تلاش کنید.'))
        } finally {
            setBusy(false)
        }
    }

    return <Paper variant="outlined" sx={{p: 2, borderRadius: 3}}>
        <Stack direction={{xs: 'column', sm: 'row'}} gap={1} alignItems={{sm: 'center'}} justifyContent="space-between">
            <Stack gap={0.5} minWidth={0}>
                <Typography fontWeight={700}>کد دفتر املاک</Typography>
                {code ? <Typography component="bdi" dir="ltr" variant="h4" sx={{
                    alignSelf: 'flex-start', bgcolor: 'primary.main', color: 'primary.contrastText',
                    borderRadius: 2, px: 2, py: 0.75, maxWidth: '100%', fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums', letterSpacing: '0.1em', overflowWrap: 'anywhere', userSelect: 'all',
                }}>
                    {code}
                </Typography> : <Typography color="text.secondary">کد دفتر هنوز در دسترس نیست.</Typography>}
            </Stack>
            <Stack direction={{xs: 'column', sm: 'row'}} gap={1}>
                {code && <Button type="button" variant="outlined" onClick={copyCode}>کپی کد دفتر</Button>}
                {!readOnly && !user.managed_session && user.is_active && user.account_status === 'active' &&
                    <Button type="button" variant="outlined" color={paused ? 'primary' : 'warning'} disabled={busy || pending} onClick={() => setConfirm(true)}>
                        {pending ? 'بازگشایی در انتظار بررسی' : paused ? 'درخواست بازگشایی دفتر' : 'تعطیلی موقت دفتر'}
                    </Button>}
            </Stack>
        </Stack>
        {paused && <Alert severity="warning" sx={{mt: 1}}>دفتر موقتاً تعطیل است. پذیرش همکاری، نمایش عمومی و عملیات کاری دفتر و کارشناسان آن متوقف است.</Alert>}
        {pending && <Alert severity="info" sx={{mt:1}}>درخواست بازگشایی برای سوپرادمین ثبت شده است. نتیجه در اعلان‌ها به شما اطلاع داده می‌شود.</Alert>}
        {error && <Alert severity="error" sx={{mt: 1}}>{error}</Alert>}
        <Typography role="status" variant="caption">{copyStatus}</Typography>
        <Dialog open={confirm} onClose={() => setConfirm(false)} fullWidth maxWidth="xs">
            <DialogTitle>{paused ? 'درخواست بازگشایی دفتر' : 'تعطیلی موقت دفتر'}</DialogTitle>
            <DialogContent>{paused ? 'درخواست بررسی برای سوپرادمین ارسال می‌شود. فعالیت دفتر پس از تأیید از سر گرفته می‌شود.' : 'فعالیت دفتر و کارشناسان آن تا تأیید بازگشایی متوقف می‌شود.'}</DialogContent>
            <DialogActions><Button onClick={() => setConfirm(false)}>انصراف</Button><Button variant="contained" onClick={toggleOffice}>{paused ? 'ارسال درخواست' : 'تأیید تعطیلی'}</Button></DialogActions>
        </Dialog>
    </Paper>
}
