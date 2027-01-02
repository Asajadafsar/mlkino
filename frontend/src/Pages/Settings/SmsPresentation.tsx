import type {ReactNode} from 'react'
import {Box, Button, Chip, Paper, Stack, Typography} from '@mui/material'
import {CheckCircleOutlineRounded, ErrorOutlineRounded, KeyRounded, SmsOutlined, SwapHorizRounded} from '@mui/icons-material'

export type SmsProvider = {
    provider: string; key_configured: boolean; key_expires_at: string | null; ready?: boolean
    last_success: string | null; last_failure: string | null; failures: number; last_error: string; retry_at: string | null
}
export type SmsHistory = {provider: string; created_at: string; outcome: string; reason: string; test: boolean}
export type SmsSnapshot = {
    primary: string; fallback_ready: boolean; signal_ready?: boolean
    signalads?: {sender: string; pattern_id: string}
    providers: SmsProvider[]; history: SmsHistory[]
}
export const providerNames: Record<string, string> = {melipayamak: 'ملی‌پیامک', signalads: 'سیگنال'}
export const outcomeNames: Record<string, string> = {accepted: 'پذیرش ارسال', failed: 'خطای ارسال', failover: 'تغییر به فرستندهٔ جایگزین', recovered: 'بازگشت به فرستندهٔ اصلی'}
export function smsDate(value: string | null) {
    if (!value || Number.isNaN(new Date(value).valueOf())) return 'ثبت نشده'
    return new Date(value).toLocaleString('fa-IR', {timeZone: 'Asia/Tehran'})
}

export function smsCredit(value: string) {
    const [whole, fraction] = value.split('.')
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '٬')
    return (grouped + (fraction ? '٫' + fraction : '')).replace(/\d/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])
}

export function SmsSectionHeading({icon, title, description, action}: {icon: ReactNode; title: string; description: string; action?: ReactNode}) {
    return <Box className="sms-section-heading">
        <Box className="sms-icon" aria-hidden="true">{icon}</Box>
        <Box className="sms-heading-copy"><Typography component="h2" fontSize={16} fontWeight={800}>{title}</Typography><Typography variant="body2" color="text.secondary">{description}</Typography></Box>
        {action && <Box className="sms-heading-action">{action}</Box>}
    </Box>
}

export function SmsProviderCard({item, primary, busy, onCredential, onPrimary}: {
    item: SmsProvider; primary: boolean; busy: boolean; onCredential: () => void; onPrimary: () => void
}) {
    const status = !item.key_configured ? 'کلید تنظیم نشده' : item.ready === false ? 'تنظیمات ناقص' : item.retry_at ? 'در انتظار آزمون مجدد' : item.failures ? 'خطای اخیر' : item.last_success ? 'پذیرش ارسال ثبت شده' : 'در انتظار اولین ارسال'
    const color = !item.key_configured || item.ready === false || item.retry_at || item.failures ? 'warning' : item.last_success ? 'success' : 'default'
    return <Paper variant="outlined" component="section" aria-label={'وضعیت '+(providerNames[item.provider] || item.provider)} className="sms-surface sms-provider-card">
        <Stack direction="row" justifyContent="space-between" gap={1} alignItems="center">
            <Stack direction="row" alignItems="center" gap={1.5}><Box className="sms-icon"><SmsOutlined/></Box><Box><Typography component="h2" fontWeight={900}>{providerNames[item.provider] || item.provider}</Typography><Typography variant="caption" color="text.secondary">{primary ? 'فرستندهٔ اصلی' : 'فرستندهٔ جایگزین'}</Typography></Box></Stack>
            <Chip className="sms-chip" size="small" variant="outlined" color={color} label={status}/>
        </Stack>
        <Box className="sms-provider-dates"><Box><Typography component="span" variant="caption">آخرین پذیرش ارسال</Typography><Typography variant="body2">{smsDate(item.last_success)}</Typography></Box><Box><Typography component="span" variant="caption">آخرین خطای ارسال</Typography><Typography variant="body2">{smsDate(item.last_failure)}</Typography></Box></Box>
        <Box className="sms-key-summary"><KeyRounded fontSize="small"/><Typography variant="caption">کلید {item.key_configured ? 'تنظیم شده' : 'تنظیم نشده'}{item.key_expires_at ? ' · انقضا '+smsDate(item.key_expires_at) : ''}</Typography></Box>
        {(item.failures > 0 || item.retry_at || item.last_error) && <Box className="sms-provider-issue"><Typography variant="caption">خطاهای پیاپی: {item.failures.toLocaleString('fa-IR')}{item.last_error && <> · <bdi>{item.last_error}</bdi></>}</Typography>{item.retry_at && <Typography variant="caption" display="block">بررسی مجدد: {smsDate(item.retry_at)}</Typography>}</Box>}
        <Stack gap={1} className="sms-provider-action">
            <Button disabled={busy} variant="outlined" size="small" startIcon={<KeyRounded/>} onClick={onCredential}>به‌روزرسانی کلید {providerNames[item.provider] || item.provider}</Button>
            {!primary && <Button disabled={busy || item.ready === false || !item.key_configured} size="small" onClick={onPrimary}>انتخاب به‌عنوان فرستندهٔ اصلی</Button>}
        </Stack>
    </Paper>
}

export function SmsHistoryRow({event}: {event: SmsHistory}) {
    const accepted = event.outcome === 'accepted' || event.outcome === 'recovered'
    const failed = event.outcome === 'failed'
    return <Box component="li" className={`sms-history-row${failed ? ' is-failed' : ''}`}>
        <Box className="sms-event-icon" sx={{color: failed ? 'error.main' : accepted ? 'success.main' : 'primary.main'}}>{failed ? <ErrorOutlineRounded/> : accepted ? <CheckCircleOutlineRounded/> : <SwapHorizRounded/>}</Box>
        <Box className="sms-event-copy"><Typography variant="body2" fontWeight={800}>{outcomeNames[event.outcome] || event.outcome}</Typography><Typography variant="caption" color="text.secondary">{providerNames[event.provider] || event.provider}{event.reason && <> · <bdi>{event.reason}</bdi></>}</Typography></Box>
        <Chip className="sms-chip" size="small" variant="outlined" label={event.test ? 'آزمایشی' : 'عملیاتی'}/>
        <Typography component="time" dateTime={event.created_at} className="sms-event-date" color="text.secondary">{smsDate(event.created_at)}</Typography>
    </Box>
}
