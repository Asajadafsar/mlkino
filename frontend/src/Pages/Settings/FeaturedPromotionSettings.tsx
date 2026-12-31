import {useEffect, useState} from 'react'
import {Alert, Box, Button, InputAdornment, Paper, Stack, Typography} from '@mui/material'
import {NumericFormat} from 'react-number-format'
import StarRounded from '@mui/icons-material/StarRounded'
import {Link} from 'react-router-dom'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import {latinDigits} from '../../Core/PersianDate'
import FileInput from '../Files/FileInput'

type Policy = {owner_price_toman: number | null; duration_days: number; base_weekly_limit: number}
const validInteger = (value: string, min: number, max: number) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
export default function FeaturedPromotionSettings() {
    const [policy, setPolicy] = useState<Policy>()
    const [price, setPrice] = useState('')
    const [duration, setDuration] = useState('')
    const [quota, setQuota] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [attempt, setAttempt] = useState(0)
    const applyPolicy = (data: Policy) => {
        setPolicy(data); setPrice(data.owner_price_toman?.toString() || '')
        setDuration(String(data.duration_days)); setQuota(String(data.base_weekly_limit))
    }
    useEffect(() => {
        const controller = new AbortController()
        setError('')
        api.get<Policy>('featured-policy/', {signal: controller.signal}).then(({data}) => {
            if (!controller.signal.aborted) applyPolicy(data)
        }).catch(error => {if (!controller.signal.aborted) setError(apiErrorMessage(error, 'تنظیمات دریافت نشد.'))})
        return () => controller.abort()
    }, [attempt])
    const validPrice = price === '' || validInteger(price, 1, 1e12)
    const validDuration = validInteger(duration, 1, 365)
    const validQuota = validInteger(quota, 0, 10000)
    const valid = validPrice && validDuration && validQuota
    return <Paper variant="outlined" sx={{p:{xs:2,sm:3}, borderRadius:3, minWidth:0}}>
        <Stack spacing={2.5} component="form" noValidate onSubmit={async event => {
            event.preventDefault()
            if (!policy || !valid || busy) return
            setBusy(true); setError(''); setMessage('')
            try {
                const {data} = await api.patch<Policy>('featured-policy/', {
                    owner_price_toman: price === '' ? null : Number(price),
                    duration_days: Number(duration), base_weekly_limit: Number(quota),
                })
                applyPolicy(data)
                setMessage('تنظیمات فایل‌های ویژه ذخیره شد؛ اعتبار فایل‌های قبلی و شرایط پرداخت‌های آغازشده حفظ می‌شوند.')
            } catch (error) {setError(apiErrorMessage(error, 'ذخیرهٔ تنظیمات انجام نشد.'))}
            finally {setBusy(false)}
        }}>
            <Stack direction="row" gap={1} alignItems="center"><StarRounded color="primary"/><Typography variant="h6">تنظیمات فایل‌های ویژه</Typography></Stack>
            <Typography color="text.secondary" variant="body2">سهمیهٔ پایهٔ دفاتر، اعتبار فعال‌سازی‌های جدید و هزینهٔ ویژه‌کردن فایل برای مالک عادی را تعیین کنید. تغییر این تنظیمات فقط در اختیار سوپرادمین است.</Typography>
            {error && <Alert severity="error" action={!policy && <Button onClick={() => setAttempt(v=>v+1)}>تلاش دوباره</Button>}>{error}</Alert>}
            {message && <Alert severity="success">{message}</Alert>}
            {policy && <>
                <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:2}}>
                    <FileInput label="سهمیهٔ پایهٔ دفتر در هفته" value={quota} disabled={busy} required
                        onChange={event => {setQuota(latinDigits(event.target.value)); setMessage('')}}
                        error={!validQuota} inputProps={{inputMode:'numeric',maxLength:10}}
                        helperText={!validQuota ? 'یک عدد صحیح بین صفر و ۱۰٬۰۰۰ وارد کنید.' : 'سهمیهٔ هر دفتر، مقدار بیشتر بین سهمیهٔ پایه و پلن آن است. صفر، سهمیهٔ رایگان پایه را غیرفعال می‌کند.'}/>
                    <FileInput label="اعتبار فایل ویژه (روز)" value={duration} disabled={busy} required
                        onChange={event => {setDuration(latinDigits(event.target.value)); setMessage('')}}
                        error={!validDuration} inputProps={{inputMode:'numeric',maxLength:10}}
                        helperText={!validDuration ? 'یک عدد صحیح بین ۱ و ۳۶۵ وارد کنید.' : 'برای فعال‌سازی‌های جدید دفتر، مالک و سوپرادمین اعمال می‌شود؛ اعتبار قبلی تمدید یا کوتاه نمی‌شود.'}/>
                </Box>
                <NumericFormat customInput={FileInput} label="هزینهٔ ویژه‌کردن مالک (تومان)" value={price} thousandSeparator="," valueIsNumericString decimalScale={0}
                    allowNegative disabled={busy} onValueChange={({value})=>{setPrice(value);setMessage('')}}
                    error={!validPrice} helperText={!validPrice ? 'مبلغ باید بیشتر از صفر و حداکثر یک تریلیون تومان باشد.' : 'خالی گذاشتن مبلغ، شروع پرداخت جدید برای مالک را غیرفعال می‌کند.'}
                    inputProps={{inputMode:'numeric'}} InputProps={{endAdornment:<InputAdornment position="end">تومان</InputAdornment>}}/>
                <Alert severity="info">سهمیهٔ دفتر از شنبه تا جمعه به وقت تهران محاسبه می‌شود. حذف علامت ویژه، سهمیه را برنمی‌گرداند. تغییر سهمیه، فایل‌های ویژهٔ فعلی را لغو نمی‌کند. سهمیهٔ بیشتر از بخش پلن‌ها تنظیم می‌شود؛ سوپرادمین محدودیت تعداد ندارد.</Alert>
                <Typography variant="body2">پرداخت مالک از درگاه زیبالِ ثبت‌شده در <Button component={Link} to="/settings?section=gateway">تنظیمات درگاه پرداخت</Button> استفاده می‌کند. مبلغ و مدت اعتبار هنگام شروع پرداخت ثبت می‌شوند و تغییرات بعدی، شرایط همان پرداخت را عوض نمی‌کنند.</Typography>
                <Button type="submit" variant="contained" disabled={busy || !valid} sx={{alignSelf:{sm:'flex-start'}}}>{busy ? 'در حال ذخیره…' : 'ذخیره تنظیمات فایل‌های ویژه'}</Button>
            </>}
        </Stack>
    </Paper>
}
