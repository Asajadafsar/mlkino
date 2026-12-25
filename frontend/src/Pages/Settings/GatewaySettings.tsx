import {useEffect, useState} from 'react'
import {Alert, Button, Chip, Divider, FormControlLabel, MenuItem, Stack, Switch, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import FileInput from '../Files/FileInput'

export type GatewayOptions = {enabled: boolean; title: string; default_result: Result; payment_instructions?: string; provider?: 'manual' | 'zibal'; merchant_configured?: boolean}
export type Result = 'success' | 'failure' | 'cancelled'
export const gatewayResults = {success: 'موفق', failure: 'ناموفق', cancelled: 'لغو شده'}
const url = ACCOUNTS_URL + '/gateway-settings/'

export default function GatewaySettings() {
    const [value, setValue] = useState<GatewayOptions>()
    const [busy, setBusy] = useState(false)
    const [merchant, setMerchant] = useState('')
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    useEffect(() => {
        const controller = new AbortController()
        api.get<GatewayOptions>(url, {signal: controller.signal}).then(({data}) => setValue(data))
            .catch(() => {if (!controller.signal.aborted) setError('تنظیمات درگاه دریافت نشد.')})
        return () => controller.abort()
    }, [])
    return <Stack spacing={2} component="form" onSubmit={async event => {
        event.preventDefault()
        if (!value || busy) return
        setBusy(true)
        setError('')
        setMessage('')
        try {
            setValue((await api.put<GatewayOptions>(url, {
                enabled: value.enabled, title: value.title, default_result: value.default_result,
                payment_instructions: value.payment_instructions || '', provider: value.provider || 'zibal',
                merchant: merchant.trim(),
            })).data)
            setMerchant('')
            setMessage('تنظیمات درگاه ذخیره شد.')
        } catch (error) {
            const fields = (error as {response?: {data?: {merchant?: string[]}}}).response?.data
            setError(fields?.merchant?.[0] || apiErrorMessage(error, 'ذخیرهٔ تنظیمات درگاه انجام نشد.'))
        } finally {
            setBusy(false)
        }
    }}>
        <Typography variant="h6">تنظیمات درگاه پرداخت</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        {message && <Alert severity="success">{message}</Alert>}
        {value && <>
            <Alert severity="info">درگاه واقعی ملکینو از تنظیمات محیط آزمایشی مستقل است. هزینهٔ انتشار دیوار در خود دیوار پرداخت می‌شود.</Alert>
            <FileInput select disabled={busy} label="روش پرداخت اشتراک" value={value.provider || 'zibal'} onChange={event =>
                setValue({...value, provider: event.target.value as GatewayOptions['provider']})}>
                <MenuItem value="manual">ثبت دستی شناسهٔ پرداخت</MenuItem>
                <MenuItem value="zibal">درگاه زیبال</MenuItem>
            </FileInput>
            {(value.provider || 'zibal') === 'zibal' && <><Chip sx={{alignSelf:'flex-start'}} color={value.merchant_configured ? 'success' : 'warning'} label={value.merchant_configured ? 'مرچنت ثبت شده' : 'نیازمند ثبت مرچنت'}/><FileInput disabled={busy} label="کد مرچنت زیبال" type="password" autoComplete="new-password"
                value={merchant} onChange={event => setMerchant(event.target.value)} inputProps={{maxLength: 128}}
                required={!value.merchant_configured}
                helperText={value.merchant_configured ? 'برای اصلاح، مرچنت جدید را وارد کنید. خالی گذاشتن این فیلد، کد قبلی را حفظ می‌کند.' : 'کد مرچنت واقعی حساب زیبال را از پنل پذیرندگی وارد کنید.'}/></>}
            <Divider/>
            <Typography variant="subtitle1">محیط آزمایشی</Typography>
            <Alert severity="info">فقط پرداخت‌های محیط آزمایشی این بخش شبیه‌سازی می‌شوند؛ پرداخت از درگاه زیبال واقعی است.</Alert>
            <FormControlLabel label="فعال‌سازی درگاه آزمایشی" control={<Switch checked={value.enabled} onChange={(_, enabled) => setValue({...value, enabled})}/>}/>
            <FileInput disabled={busy} label="عنوان درگاه آزمایشی" value={value.title} required inputProps={{maxLength: 60}} onChange={event => setValue({...value, title: event.target.value})}/>
            <FileInput disabled={busy} select label="نتیجهٔ پیش‌فرض پرداخت آزمایشی" value={value.default_result} onChange={event => setValue({...value, default_result: event.target.value as Result})}>
                {Object.entries(gatewayResults).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </FileInput>
            <FileInput disabled={busy} label="راهنمای پرداخت اشتراک" helperText="پس از تأیید درخواست به متقاضی نشان داده می‌شود." value={value.payment_instructions || ''} multiline minRows={2} inputProps={{maxLength: 500}} onChange={event => setValue({...value, payment_instructions: event.target.value})}/>
            <Button variant="contained" type="submit" disabled={busy}>ذخیرهٔ تنظیمات درگاه</Button>
        </>}
    </Stack>
}
