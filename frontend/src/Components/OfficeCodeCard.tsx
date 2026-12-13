import {useContext, useId, useRef, useState, type CSSProperties} from 'react'
import {Alert, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Paper, TextField} from '@mui/material'
import {alpha, useTheme} from '@mui/material/styles'
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined'
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined'
import CheckRounded from '@mui/icons-material/CheckRounded'
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined'
import SettingsOutlined from '@mui/icons-material/SettingsOutlined'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import PauseCircleOutlineRounded from '@mui/icons-material/PauseCircleOutlineRounded'
import PlayCircleOutlineRounded from '@mui/icons-material/PlayCircleOutlineRounded'
import {ACCOUNTS_URL} from '../Core/APP_URL'
import {apiErrorMessage} from '../Core/ApiError'
import {CurrentUserContext} from '../Core/CurrentUser'
import api from '../Core/Request'
import styles from './officeCodeCard.module.css'

export function OfficeCodeCard({readOnly = false}: {readOnly?: boolean}) {
    const {user, setUser} = useContext(CurrentUserContext)
    const theme = useTheme()
    const titleId = useId()
    const dialogId = useId()
    const descriptionId = useId()
    const code = user.office_code
    const paused = Boolean(user.office_paused)
    const pending = Boolean(user.office_reopen_requested)
    const inactive = user.is_active === false || Boolean(user.account_status && user.account_status !== 'active')
    const canManage = !readOnly && !user.managed_session && user.is_active && user.account_status === 'active'
    const [confirm, setConfirm] = useState(false)
    const [copyStatus, setCopyStatus] = useState('')
    const [manualCopy, setManualCopy] = useState(false)
    const [copying, setCopying] = useState(false)
    const copyingRef = useRef(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const status = inactive ? 'دفتر غیرفعال' : pending ? 'در انتظار بازگشایی' : paused ? 'موقتاً تعطیل' : 'دفتر فعال'

    const copyCode = async () => {
        if (!code || copyingRef.current) return
        copyingRef.current = true
        setCopying(true)
        setManualCopy(false)
        setCopyStatus('')
        try {
            await navigator.clipboard.writeText(code)
            setCopyStatus('کد دفتر کپی شد.')
        } catch {
            setManualCopy(true)
            setCopyStatus('کپی خودکار انجام نشد. کد زیر را انتخاب و کپی کنید.')
        } finally {
            copyingRef.current = false
            setCopying(false)
        }
    }

    const toggleOffice = async () => {
        if (busy || pending || !canManage) return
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

    return <Paper component="section" variant="outlined" className={styles.card} aria-labelledby={titleId} style={{
        '--office-code-accent': theme.palette.primary.main,
        '--office-code-contrast': theme.palette.primary.contrastText,
        '--office-code-tint': alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.14 : 0.055),
        '--office-code-border': alpha(theme.palette.primary.main, 0.16),
        '--office-code-ink': theme.palette.text.primary,
        '--office-code-muted': theme.palette.text.secondary,
        '--office-code-paper': theme.palette.background.paper,
        '--office-code-line': theme.palette.divider,
        '--office-code-success': theme.palette.success.main,
        '--office-code-warning': theme.palette.warning.main,
    } as CSSProperties}>
        <div className={styles.content}>
            <div className={styles.instructions}>
                <div className={styles.heading}>
                    <div className={styles.identity}><span className={styles.icon}><StorefrontOutlined/></span><h2 id={titleId}>کد دفتر املاک</h2></div>
                    <Chip className={styles.status} size="small" variant="outlined" color={inactive || (paused && !pending) ? 'warning' : pending ? 'info' : 'success'} label={status}/>
                </div>
                <p>این کد را در اختیار کارشناس قرار دهید تا درخواست همکاری با دفتر شما را ثبت کند.</p>
                <span className={styles.approvalHint}><PersonAddAltOutlined/>همکاری پس از بررسی و تأیید شما فعال می‌شود.</span>
            </div>
            <div className={styles.codePanel}>
                <span className={styles.codeLabel}>کد همکاری دفتر</span>
                {code ? <bdi dir="ltr" className={styles.code}>{code}</bdi> : <p className={styles.emptyCode}>کد دفتر هنوز در دسترس نیست.</p>}
                <Button type="button" className={styles.copyButton} variant="contained" disabled={!code || copying}
                    aria-label="کپی کد دفتر" aria-busy={copying} onClick={copyCode}
                    startIcon={copying ? <CircularProgress size={17} color="inherit"/> : copyStatus && !manualCopy ? <CheckRounded/> : <ContentCopyOutlined/>}>
                    {copying ? 'در حال کپی…' : copyStatus && !manualCopy ? 'کپی شد' : 'کپی کد'}
                </Button>
                <span className={styles.copyFeedback} role="status" aria-live="polite" aria-atomic="true" data-manual={manualCopy || undefined}>{copyStatus}</span>
                {manualCopy && <TextField className={styles.manualField} label="کد دفتر برای کپی دستی" value={code || ''} fullWidth size="small" autoFocus
                    onFocus={event => event.target.select()} InputProps={{readOnly: true}} inputProps={{dir: 'ltr'}}/>}
            </div>
        </div>
        {paused && <Alert severity="warning" className={styles.alert}>دفتر موقتاً تعطیل است. پذیرش همکاری، نمایش عمومی و عملیات کاری دفتر و کارشناسان آن متوقف است.</Alert>}
        {pending && <Alert severity="info" className={styles.alert}>درخواست بازگشایی برای سوپرادمین ثبت شده است. نتیجه در اعلان‌ها به شما اطلاع داده می‌شود.</Alert>}
        {error && <Alert severity="error" className={styles.alert} onClose={() => setError('')}>{error}</Alert>}
        {canManage && <details className={styles.management}>
            <summary><SettingsOutlined/><span>مدیریت فعالیت دفتر</span><ExpandMoreRounded/></summary>
            <div className={styles.managementBody}>
                <p>{paused ? 'برای شروع دوباره فعالیت دفتر، درخواست بازگشایی بفرستید. فعالیت پس از تأیید سوپرادمین از سر گرفته می‌شود.' : 'در صورت نیاز می‌توانید فعالیت دفتر را موقتاً متوقف کنید. این تغییر بر فعالیت تمام کارشناسان دفتر اثر می‌گذارد.'}</p>
                <Button type="button" className={styles.managementButton} variant="outlined" color={paused ? 'primary' : 'warning'}
                    startIcon={busy ? <CircularProgress size={17} color="inherit"/> : paused ? <PlayCircleOutlineRounded/> : <PauseCircleOutlineRounded/>}
                    disabled={busy || pending} onClick={() => setConfirm(true)}>
                    {busy ? 'در حال ثبت…' : pending ? 'بازگشایی در انتظار بررسی' : paused ? 'درخواست بازگشایی دفتر' : 'تعطیلی موقت دفتر'}
                </Button>
            </div>
        </details>}
        <Dialog open={confirm && Boolean(canManage)} onClose={() => setConfirm(false)} fullWidth maxWidth="xs" aria-labelledby={dialogId} aria-describedby={descriptionId}>
            <DialogTitle id={dialogId}>{paused ? 'درخواست بازگشایی دفتر' : 'تعطیلی موقت دفتر'}</DialogTitle>
            <DialogContent id={descriptionId}>{paused ? 'درخواست بررسی برای سوپرادمین ارسال می‌شود. فعالیت دفتر پس از تأیید از سر گرفته می‌شود.' : 'فعالیت دفتر و کارشناسان آن تا تأیید بازگشایی متوقف می‌شود.'}</DialogContent>
            <DialogActions className={styles.dialogActions}><Button onClick={() => setConfirm(false)}>انصراف</Button><Button variant="contained" color={paused ? 'primary' : 'warning'} disabled={busy || pending} onClick={toggleOffice}>{paused ? 'ارسال درخواست' : 'تأیید تعطیلی'}</Button></DialogActions>
        </Dialog>
    </Paper>
}
