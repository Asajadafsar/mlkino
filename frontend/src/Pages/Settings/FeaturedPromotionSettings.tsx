import {useEffect, useState} from 'react'
import {Alert, Button, Chip, InputAdornment, Paper, Stack, Typography} from '@mui/material'
import {NumericFormat} from 'react-number-format'
import StarRounded from '@mui/icons-material/StarRounded'
import {Link} from 'react-router-dom'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import FileInput from '../Files/FileInput'

type Policy = {owner_price_toman: number | null; duration_days: number; base_weekly_limit: number}
export default function FeaturedPromotionSettings() {
    const [policy, setPolicy] = useState<Policy>()
    const [price, setPrice] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [attempt, setAttempt] = useState(0)
    useEffect(() => {
        const controller = new AbortController()
        setError('')
        api.get<Policy>('featured-policy/', {signal: controller.signal}).then(({data}) => {
            setPolicy(data); setPrice(data.owner_price_toman?.toString() || '')
        }).catch(error => {if (!controller.signal.aborted) setError(apiErrorMessage(error, 'تنظیمات دریافت نشد.'))})
        return () => controller.abort()
    }, [attempt])
    const valid = price === '' || /^[0-9]+$/.test(price) && Number(price) > 0 && Number(price) <= 1e12
    return <Paper variant="outlined" sx={{p:{xs:2,sm:3}, borderRadius:3, minWidth:0}}>
        <Stack spacing={2.5} component="form" onSubmit={async event => {
            event.preventDefault()
            if (!policy || !valid || busy) return
            setBusy(true); setError(''); setMessage('')
            try {
                const {data} = await api.patch<Policy>('featured-policy/', {owner_price_toman: price === '' ? null : Number(price)})
                setPolicy(data); setPrice(data.owner_price_toman?.toString() || '')
                setMessage('تعرفهٔ ویژه‌کردن ذخیره شد؛ پرداخت‌های آغازشده مبلغ قبلی خود را حفظ می‌کنند.')
            } catch (error) {setError(apiErrorMessage(error, 'ذخیرهٔ تعرفه انجام نشد.'))}
            finally {setBusy(false)}
        }}>
            <Stack direction="row" gap={1} alignItems="center"><StarRounded color="primary"/><Typography variant="h6">تنظیمات فایل‌های ویژه</Typography></Stack>
            <Typography color="text.secondary" variant="body2">تعرفهٔ ویژه‌کردن فایل برای مالک عادی را تعیین کنید. تغییر این مبلغ فقط در اختیار سوپرادمین است.</Typography>
            {error && <Alert severity="error" action={!policy && <Button onClick={() => setAttempt(v=>v+1)}>تلاش دوباره</Button>}>{error}</Alert>}
            {message && <Alert severity="success">{message}</Alert>}
            {policy && <>
                <Stack direction="row" flexWrap="wrap" gap={1}><Chip label={`اعتبار هر فایل: ${policy.duration_days.toLocaleString('fa-IR')} روز`}/><Chip label={`سهمیه پایه دفتر: ${policy.base_weekly_limit.toLocaleString('fa-IR')} فایل در هفته`}/></Stack>
                <NumericFormat customInput={FileInput} label="هزینهٔ ویژه‌کردن مالک (تومان)" value={price} thousandSeparator="," valueIsNumericString decimalScale={0}
                    allowNegative disabled={busy} onValueChange={({value})=>{setPrice(value);setMessage('')}}
                    error={!valid} helperText={!valid ? 'مبلغ باید بیشتر از صفر و حداکثر یک تریلیون تومان باشد.' : 'خالی گذاشتن مبلغ، شروع پرداخت جدید برای مالک را غیرفعال می‌کند.'}
                    inputProps={{inputMode:'numeric'}} InputProps={{endAdornment:<InputAdornment position="end">تومان</InputAdornment>}}/>
                <Alert severity="info">سهمیهٔ دفتر از شنبه تا جمعه به وقت تهران محاسبه می‌شود. حذف علامت ویژه، سهمیه را برنمی‌گرداند. سهمیهٔ بیشتر از بخش پلن‌ها تنظیم می‌شود؛ سوپرادمین محدودیت تعداد ندارد.</Alert>
                <Typography variant="body2">پرداخت مالک از درگاه زیبالِ ثبت‌شده در <Button component={Link} to="/settings?section=gateway">تنظیمات درگاه پرداخت</Button> استفاده می‌کند و تنها پس از تأیید پرداخت، فایل ۷ روز ویژه می‌شود.</Typography>
                <Button type="submit" variant="contained" disabled={busy || !valid} sx={{alignSelf:{sm:'flex-start'}}}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ تعرفه'}</Button>
            </>}
        </Stack>
    </Paper>
}
