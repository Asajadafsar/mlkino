import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {useEffect, useState} from 'react'
import {Alert, Button, Checkbox, FormControlLabel, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'

type Provider = {
    provider: string
    key_configured: boolean
    key_expires_at: string | null
    last_success: string | null
    last_failure: string | null
    failures: number
    last_error: string
    retry_at: string | null
}
type History = {provider: string; created_at: string; outcome: string; reason: string; test: boolean}
type Snapshot = {primary: string; fallback_ready: boolean; providers: Provider[]; history: History[]}

const path = 'sms-monitoring/'
const names: Record<string, string> = {melipayamak: 'ملی‌پیامک', signalads: 'سیگنال'}
const outcomes: Record<string, string> = {accepted: 'پذیرش ارسال', failed: 'خطای ارسال', failover: 'تغییر به فرستندهٔ جایگزین', recovered: 'بازگشت به فرستندهٔ اصلی'}
const date = (value: string | null) => value ? new Date(value).toLocaleString('fa-IR', {timeZone:'Asia/Tehran'}) : '—'

export default function SmsMonitoring() {
    const [snapshot, setSnapshot] = useState<Snapshot>()
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [busy, setBusy] = useState(false)
    const [balance, setBalance] = useState('')
    const [provider, setProvider] = useState('signalads')
    const [key, setKey] = useState('')
    const [credentialPassword, setCredentialPassword] = useState('')
    const [testPassword, setTestPassword] = useState('')
    const [phone, setPhone] = useState('')
    const [authorized, setAuthorized] = useState(false)
    const [identifier, setIdentifier] = useState('')
    const [delivery, setDelivery] = useState('')
    const load = async () => setSnapshot((await api.get(path)).data.data)
    const run = async (work: () => Promise<void>) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {await work()}
        catch (reason) {setError(apiErrorMessage(reason, 'عملیات پیامک انجام نشد.'))}
        finally {setBusy(false)}
    }
    useEffect(() => {void run(load)}, [])

    return <Stack spacing={2} sx={{maxWidth: 960, mx: 'auto', p: 2}}>
        <Typography variant="h5" component="h1">مدیریت سامانه‌های پیامکی</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        <Stack direction="row" gap={1} flexWrap="wrap">
            <Button disabled={busy} onClick={() => run(load)}>به‌روزرسانی وضعیت</Button>
            <Button disabled={busy} onClick={() => run(async () => {
                setBalance(String((await api.post(path, {action:'balance'})).data.data.credit))
            })}>استعلام اعتبار سیگنال</Button>
        </Stack>
        {balance !== '' && <Typography>اعتبار اعلام‌شدهٔ سیگنال <bdi>{balance}</bdi></Typography>}
        {snapshot && <>
            <Typography>فرستندهٔ اصلی {names[snapshot.primary]} · سیگنال {snapshot.fallback_ready ? 'آمادهٔ جایگزینی' : 'آمادهٔ ارسال نیست'}</Typography>
            <Stack direction={{xs:'column', md:'row'}} gap={2}>
                {snapshot.providers.map(item => <Paper key={item.provider} variant="outlined" sx={{flex: 1, p: 2}}>
                    <Typography variant="h6">{names[item.provider]}</Typography>
                    <Typography>وضعیت {item.retry_at ? 'در انتظار آزمون مجدد' : item.failures ? 'خطای اخیر' : item.last_success ? 'پذیرش ارسال ثبت شده' : 'در انتظار اولین ارسال'}</Typography>
                    <Typography>آخرین پذیرش ارسال {date(item.last_success)}</Typography>
                    <Typography>آخرین خطا {date(item.last_failure)}</Typography>
                    <Typography>شکست‌های پیاپی {item.failures.toLocaleString('fa-IR')}{item.last_error && <> · <bdi>{item.last_error}</bdi></>}</Typography>
                    {item.retry_at && <Typography>زمان بررسی مجدد {date(item.retry_at)}</Typography>}
                    <Typography>کلید {item.key_configured ? 'تنظیم شده' : 'تنظیم نشده'} · انقضا {date(item.key_expires_at)}</Typography>
                </Paper>)}
            </Stack>
        </>}
        <Paper component="form" variant="outlined" sx={{p: 2}} onSubmit={event => {
            event.preventDefault()
            if (busy) return
            const credentials = {action:'credential', provider, key, password:credentialPassword}
            setKey('')
            setCredentialPassword('')
            void run(async () => {await api.post(path, credentials); await load(); setNotice('کلید جدید ذخیره شد.')})
        }}>
            <Stack spacing={2}>
                <Typography variant="h6">به‌روزرسانی کلید API</Typography>
                <TextField select label="فرستنده" value={provider} onChange={event => setProvider(event.target.value)}>
                    {Object.entries(names).map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
                </TextField>
                <TextField required label="کلید جدید API" type="password" value={key} onChange={event => setKey(event.target.value)} autoComplete="off"/>
                <TextField required label="رمز فعلی سوپرادمین" type="password" value={credentialPassword}
                           onChange={event => setCredentialPassword(event.target.value)} autoComplete="current-password"/>
                <Button type="submit" disabled={busy || !key || !credentialPassword}>ذخیرهٔ کلید</Button>
            </Stack>
        </Paper>
        <Paper component="form" variant="outlined" sx={{p: 2}} onSubmit={event => {
            event.preventDefault()
            if (busy || !authorized) return
            const request = {action:'test', phone, password:testPassword, authorized}
            setTestPassword('')
            setAuthorized(false)
            setIdentifier('')
            setDelivery('')
            void run(async () => {
                setIdentifier((await api.post(path, request)).data.data.id)
                setNotice('سیگنال درخواست ارسال را پذیرفت. تحویل را جداگانه بررسی کنید.')
                await load()
            })
        }}>
            <Stack spacing={2}>
                <Typography variant="h6">آزمون ارسال و تحویل سیگنال</Typography>
                <TextField required label="شمارهٔ موبایل آزمایشی" value={phone} onChange={event => setPhone(event.target.value)} inputProps={{inputMode:'tel'}}/>
                <TextField required label="رمز سوپرادمین برای ارسال آزمون" type="password" value={testPassword}
                           onChange={event => setTestPassword(event.target.value)} autoComplete="current-password"/>
                <FormControlLabel label="اجازهٔ ارسال یک پیامک به این شماره را دارم"
                    control={<Checkbox checked={authorized} onChange={event => setAuthorized(event.target.checked)}/>}/>
                <Button type="submit" disabled={busy || !authorized || !phone || !testPassword}>ارسال پیامک آزمایشی</Button>
                <Stack direction={{xs:'column', sm:'row'}} gap={1} alignItems={{sm:'center'}}>
                    <TextField label="شناسهٔ ارسال برای بررسی تحویل" value={identifier}
                        onChange={event => {setIdentifier(event.target.value); setDelivery('')}}
                        inputProps={{inputMode:'numeric'}} size="small"/>
                    <Button type="button" disabled={busy || !/^[1-9][0-9]{0,22}$/.test(identifier)} onClick={() => run(async () => {
                        const {data} = (await api.post(path, {action:'delivery', id:identifier})).data
                        setDelivery(data.state === 'delivered' ? 'تحویل به گوشی تأیید شد.' : data.state === 'pending_or_unknown'
                            ? 'گزارش نهایی هنوز در دسترس نیست.' : 'تحویل به گوشی هنوز تأیید نشده است.')
                    })}>بررسی تحویل</Button>
                </Stack>
                {delivery && <Typography role="status">{delivery}</Typography>}
            </Stack>
        </Paper>
        {snapshot && <Paper variant="outlined" sx={{p: 2}}>
            <Typography variant="h6">تاریخچهٔ ارسال و جابه‌جایی</Typography>
            {snapshot.history.length ? snapshot.history.map((event, index) =>
                <Typography key={index}>{date(event.created_at)} · {names[event.provider]} · {outcomes[event.outcome]}
                    {event.test && ' · آزمایشی'}{event.reason && <> · <bdi>{event.reason}</bdi></>}</Typography>)
                : <ListEmptyState title="رویدادی ثبت نشده است." compact/>}
        </Paper>}
    </Stack>
}
