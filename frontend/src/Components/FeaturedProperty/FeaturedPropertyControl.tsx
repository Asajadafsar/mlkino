import {useCallback, useContext, useEffect, useState} from 'react'
import {Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Paper, Stack, Typography} from '@mui/material'
import StarRounded from '@mui/icons-material/StarRounded'
import {Link, useSearchParams} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'

export type PromotionStatus = {
    mode: 'admin' | 'office' | 'owner'; featured: boolean; expires_at: string | null; duration_days: number;
    eligible: boolean; can_activate: boolean; owner_price_toman: number | null; payment_available: boolean;
    reactivation_expires_at?: string | null; weekly_file_expired?: boolean; checkout_pending?: boolean; payment_review_required?: boolean; weekly_limit?: number; weekly_used?: number; weekly_remaining?: number; week_resets_at?: string;
}
const outcomes: Record<string,string> = {
    verified:'پرداخت تأیید شد. وضعیت ویژهٔ فایل در این بخش نمایش داده می‌شود.',
    incomplete:'پرداخت تکمیل نشده است؛ فایل ویژه نشده است.',
    retry:'تأیید پرداخت موقتاً انجام نشد. با همان پرداخت ادامه دهید و دوباره پرداخت نکنید.',
    review:'پرداخت به بررسی پشتیبانی نیاز دارد؛ دوباره پرداخت نکنید.',
}
export default function FeaturedPropertyControl({propertyId, onUpdated}:{propertyId:number; onUpdated?:(featured:boolean)=>void}) {
    const {user} = useContext(CurrentUserContext)
    const enabled = propertyId > 0 && ['agency','superadmin','user'].includes(user.role)
    const [status, setStatus] = useState<PromotionStatus>()
    const [busy, setBusy] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [hidden, setHidden] = useState(false)
    const [confirm, setConfirm] = useState(false)
    const [params] = useSearchParams()
    const outcome = outcomes[params.get('featured_payment') || '']
    const url = `files/${propertyId}/featured/`
    const load = useCallback(async (signal?:AbortSignal) => {
        setLoading(true); setError(''); setHidden(false)
        try {setStatus((await api.get<PromotionStatus>(url, {signal})).data)}
        catch (error:any) {
            if (signal?.aborted) return
            if ([403,404].includes(error.response?.status)) setHidden(true)
            else setError(apiErrorMessage(error, 'وضعیت ویژهٔ فایل دریافت نشد.'))
        } finally {if (!signal?.aborted) setLoading(false)}
    }, [url])
    useEffect(() => {
        setStatus(undefined);setConfirm(false)
        if (!enabled) return
        const controller = new AbortController()
        void load(controller.signal)
        return () => controller.abort()
    }, [enabled, load, user.id])
    if (!enabled || hidden) return null
    const duration = status?.duration_days.toLocaleString('fa-IR')
    const reactivationExpiry = status?.reactivation_expires_at ? new Intl.DateTimeFormat('fa-IR', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Tehran'}).format(new Date(status.reactivation_expires_at)) : null
    const run = async () => {
        if (!status || busy) return
        setBusy(true); setError('')
        try {
            if (status.mode === 'owner') {
                const {data} = await api.post<{url:string}>(url+'checkout/', {expected_price_toman:status.owner_price_toman, expected_duration_days:status.duration_days})
                if (!/^https:\/\/gateway\.zibal\.ir\/start\/[0-9]+$/.test(data.url)) throw Error('نشانی درگاه معتبر نیست.')
                window.location.assign(data.url)
            } else {
                const {data} = await api.post<PromotionStatus>(url, {active: !status.featured})
                setStatus(data); onUpdated?.(data.featured)
            }
            setConfirm(false)
        } catch (error) {setError(apiErrorMessage(error, 'ویژه‌کردن فایل انجام نشد.'))}
        finally {setBusy(false)}
    }
    return <Paper component="section" variant="outlined" sx={{p:2.5,my:2,borderRadius:3,minWidth:0}}>
        <Stack spacing={1.5}>
            <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap"><StarRounded color="primary"/><Typography fontWeight={800}>ویژه‌کردن فایل</Typography>{status && <Chip size="small" color={status.featured?'warning':'default'} label={status.featured?'فایل ویژه':'فایل عادی'}/>}</Stack>
            {loading && <LinearProgress/>}
            {error && <Alert severity="error" action={<Button disabled={busy} onClick={()=>{setConfirm(false);void load()}}>بازخوانی</Button>}>{error}</Alert>}
            {outcome && <Alert severity={params.get('featured_payment') === 'verified' ? 'success':'warning'}>{outcome}</Alert>}
            {status && <>
                <Typography variant="body2" color="text.secondary">فعال‌سازی جدید، {duration} روز اعتبار دارد. اعتبار فایل‌های قبلی تا تاریخ درج‌شده حفظ می‌شود.</Typography>
                {status.expires_at && status.featured && <Typography variant="caption">اعتبار تا {new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(status.expires_at))}</Typography>}
                {status.mode === 'office' && <><Typography variant="body2">سهمیهٔ باقی‌مانده این هفته: {(status.weekly_remaining ?? 0).toLocaleString('fa-IR')} از {(status.weekly_limit ?? 3).toLocaleString('fa-IR')} فایل</Typography><Typography variant="caption" color="text.secondary">حذف از ویژه‌ها سهمیه را برنمی‌گرداند. هفته از شنبه به وقت تهران شروع می‌شود.</Typography></>}
                {status.weekly_file_expired && !status.featured && <Alert severity="info">اعتبار ویژهٔ این فایل تمام شده است؛ برای همین فایل در هفتهٔ بعد دوباره اقدام کنید.</Alert>}
                {reactivationExpiry && <Alert severity="info">فعال‌سازی دوباره، اعتبار قبلی تا {reactivationExpiry} را حفظ می‌کند و مدت تازه‌ای اضافه نمی‌کند.</Alert>}
                {status.mode === 'admin' && <Typography variant="body2">برای سوپرادمین محدودیت تعداد وجود ندارد.</Typography>}
                {!status.eligible && <Alert severity="info">فایل باید فعال و منتشرشده باشد تا در ویژه‌های سایت نمایش داده شود.</Alert>}
                {status.mode === 'owner' ? <>
                    {status.owner_price_toman !== null && <Typography fontWeight={700}>هزینه: {status.owner_price_toman.toLocaleString('fa-IR')} تومان</Typography>}
                    {!status.featured && !status.payment_available && <Alert severity="info">{status.payment_review_required?'پرداخت قبلی نیاز به بررسی پشتیبانی دارد؛ دوباره پرداخت نکنید.':'پرداخت ویژه‌کردن فعلاً در دسترس نیست؛ تعرفه، درگاه و وضعیت انتشار باید تأیید شده باشند.'}</Alert>}
                    {!status.featured && <Button variant="contained" disabled={busy||!status.payment_available} onClick={()=>setConfirm(true)}>{status.checkout_pending?'ادامهٔ پرداخت قبلی':'پرداخت و ویژه‌کردن'}</Button>}
                </> : <Stack direction="row" flexWrap="wrap" gap={1}>
                    <Button variant={status.featured?'outlined':'contained'} disabled={busy||(!status.featured&&!status.can_activate)} onClick={()=>setConfirm(true)}>{status.featured?'حذف از ویژه‌ها':reactivationExpiry ? 'فعال‌سازی دوبارهٔ ویژه' : `ویژه‌کردن برای ${duration} روز`}</Button>
                    {status.mode==='office' && !status.can_activate && status.eligible && !status.weekly_file_expired && <Button component={Link} to="/role-applications">ارتقای پلن دفتر</Button>}
                </Stack>}
            </>}
        </Stack>
        <Dialog open={confirm} onClose={()=>!busy&&setConfirm(false)} fullWidth maxWidth="xs">
            <DialogTitle>{status?.featured?'حذف فایل از ویژه‌ها':status?.mode==='owner'?'تأیید هزینهٔ ویژه‌کردن':'ویژه‌کردن فایل'}</DialogTitle>
            <DialogContent><Typography>{status?.featured?'فایل از بخش ویژه‌ها خارج می‌شود. سهمیهٔ مصرف‌شدهٔ دفتر بازگردانده نمی‌شود.':status?.mode==='owner'?`برای ${duration} روز ویژه‌بودن، ${(status.owner_price_toman || 0).toLocaleString('fa-IR')} تومان از طریق زیبال پرداخت می‌کنید. فعال‌سازی پس از تأیید پرداخت انجام می‌شود.`:reactivationExpiry?`فایل دوباره تا ${reactivationExpiry} ویژه می‌شود؛ مدت اعتبار قبلی تمدید نمی‌شود.`:`فایل برای ${duration} روز ویژه می‌شود و در صورت استفاده از سهمیهٔ دفتر، یک فایل از سهمیهٔ این هفته محسوب می‌شود.`}</Typography>{error&&<Alert severity="error" sx={{mt:2}} action={<Button disabled={busy} onClick={()=>{setConfirm(false);void load()}}>بازخوانی</Button>}>{error}</Alert>}</DialogContent>
            <DialogActions><Button disabled={busy} onClick={()=>setConfirm(false)}>انصراف</Button><Button disabled={busy} variant="contained" onClick={()=>void run()}>{busy?'در حال انجام…':status?.mode==='owner'?'ورود به درگاه':'تأیید'}</Button></DialogActions>
        </Dialog>
    </Paper>
}
