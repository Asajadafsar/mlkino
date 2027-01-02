import {useEffect, useRef, useState} from 'react'
import {Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, InputAdornment, LinearProgress, MenuItem, Paper, Skeleton, Stack, Typography} from '@mui/material'
import {alpha, type Theme} from '@mui/material/styles'
import {AccountBalanceWalletOutlined, ArrowBackRounded, HistoryRounded, KeyRounded, LockOutlined, RefreshRounded, SendRounded, TaskAltRounded} from '@mui/icons-material'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import {PageHero} from '../../Components/Workspace/PageHero'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import FileInput from '../Files/FileInput'
import {outcomeNames, providerNames, smsCredit, SmsHistoryRow, SmsProviderCard, SmsSectionHeading, type SmsSnapshot} from './SmsPresentation'
import './smsMonitoring.css'

const path = 'sms-monitoring/'
const colors = (theme: Theme) => ({
    '--sms-primary':theme.palette.primary.main, '--sms-contrast':theme.palette.primary.contrastText,
    '--sms-paper':theme.palette.background.paper, '--sms-muted':theme.palette.text.secondary,
    '--sms-line':alpha(theme.palette.primary.main,.13), '--sms-soft':alpha(theme.palette.primary.main,.05),
})

export default function SmsMonitoring() {
    const [snapshot, setSnapshot] = useState<SmsSnapshot>()
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(''), [notice, setNotice] = useState('')
    const [busy, setBusy] = useState(false), working = useRef(false)
    const [balance, setBalance] = useState('')
    const [credentialOpen, setCredentialOpen] = useState(false)
    const [provider, setProvider] = useState('signalads'), [key, setKey] = useState(''), [credentialPassword, setCredentialPassword] = useState('')
    const [sender, setSender] = useState(''), [patternId, setPatternId] = useState('')
    const [primaryChange, setPrimaryChange] = useState(false)
    const [credentialError, setCredentialError] = useState('')
    const [testPassword, setTestPassword] = useState(''), [phone, setPhone] = useState(''), [authorized, setAuthorized] = useState(false)
    const [identifier, setIdentifier] = useState(''), [delivery, setDelivery] = useState('')
    const [historyProvider, setHistoryProvider] = useState(''), [outcome, setOutcome] = useState(''), [page, setPage] = useState(1)
    const load = async () => setSnapshot((await api.get(path)).data.data)
    const run = async (work: () => Promise<void>, onError = setError) => {
        if (working.current) return
        working.current = true; setBusy(true);setError('');setNotice('')
        try {await work()}
        catch (reason) {onError(apiErrorMessage(reason,'عملیات پیامک انجام نشد.'))}
        finally {working.current=false;setBusy(false)}
    }
    useEffect(() => {
        const controller = new AbortController()
        api.get(path,{signal:controller.signal}).then(response=>{if(!controller.signal.aborted)setSnapshot(response.data.data)})
            .catch(reason=>{if(!controller.signal.aborted)setError(apiErrorMessage(reason,'دریافت وضعیت پیامک انجام نشد.'))})
            .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
        return ()=>controller.abort()
    }, [])
    const pending = busy || loading
    const openCredential = (name: string, changePrimary = false) => {
        setProvider(name)
        setPrimaryChange(changePrimary)
        setSender(snapshot?.signalads?.sender || '')
        setPatternId(snapshot?.signalads?.pattern_id || '2706')
        setKey('')
        setCredentialPassword('')
        setCredentialError('')
        setCredentialOpen(true)
    }
    const closeCredential = () => {if(busy)return;setCredentialOpen(false);setKey('');setCredentialPassword('');setCredentialError('')}
    const events = (snapshot?.history || []).filter(event=>(!historyProvider || event.provider===historyProvider)&&(!outcome || event.outcome===outcome))
    const currentPage = Math.min(page,Math.max(1,Math.ceil(events.length/8)))

    return <Box className="sms-workspace" dir="rtl" sx={colors}>
        <PageHero title="مدیریت پیامک" description="وضعیت فرستنده‌ها، اعتبار سرویس و نتیجهٔ ارسال‌ها را در یک نگاه بررسی کنید." illustration="/assets/announcement-3d.webp" action={<Button variant="contained" disabled={pending} startIcon={<RefreshRounded/>} onClick={()=>run(load)}>به‌روزرسانی وضعیت</Button>}/>
        {error && <Alert severity="error" onClose={()=>setError('')} action={<Button disabled={pending} onClick={()=>run(load)}>تلاش مجدد</Button>}>{error}</Alert>}
        {notice && <Alert severity="success" onClose={()=>setNotice('')}>{notice}</Alert>}
        {busy && <LinearProgress aria-label="انجام عملیات پیامک" sx={{borderRadius:2}}/>}
        {loading ? <Box className="sms-provider-grid" aria-label="دریافت وضعیت سامانه‌ها">{[1,2,3].map(key=><Skeleton key={key} variant="rounded" height={250}/>)}</Box> : snapshot ? <>
            <Box className="sms-provider-grid">
                {snapshot.providers.map(item=><SmsProviderCard key={item.provider} item={item} primary={snapshot.primary===item.provider} busy={pending} onCredential={()=>openCredential(item.provider)} onPrimary={()=>openCredential(item.provider,true)}/>)}
                <Paper variant="outlined" className="sms-surface sms-credit-card">
                    <Stack direction="row" gap={1.5} alignItems="center"><Box className="sms-icon"><AccountBalanceWalletOutlined/></Box><Box><Typography component="h2" fontWeight={800}>اعتبار سیگنال</Typography><Typography variant="caption" color="text.secondary">استعلام مستقیم از سرویس‌دهنده</Typography></Box></Stack>
                    <Box className="sms-credit-value"><Typography component="strong">{balance ? smsCredit(balance) : '—'}</Typography><Typography variant="caption" color="text.secondary">{balance ? 'اعتبار اعلام‌شدهٔ سیگنال' : 'برای دریافت اعتبار، استعلام بگیرید.'}</Typography></Box>
                    <Chip className="sms-chip" size="small" variant="outlined" color={(snapshot.signal_ready ?? snapshot.fallback_ready)?'success':'warning'} label={(snapshot.signal_ready ?? snapshot.fallback_ready)?'سیگنال آمادهٔ ارسال است':'سیگنال آمادهٔ ارسال نیست'}/>
                    <Button disabled={pending} variant="outlined" fullWidth startIcon={<RefreshRounded/>} onClick={()=>run(async()=>{setBalance(String((await api.post(path,{action:'balance'})).data.data.credit))})}>استعلام اعتبار سیگنال</Button>
                </Paper>
            </Box>
            {!snapshot.providers.length && <ListEmptyState compact title="اطلاعات فرستنده‌ها موجود نیست" description="وضعیت را دوباره از سرویس دریافت کنید."/>}
        </> : <ListEmptyState title="وضعیت سامانه‌ها دریافت نشد" description="اتصال را بررسی و دریافت اطلاعات را دوباره امتحان کنید."/>}
        <Box className="sms-tools-grid">
            <Paper component="form" variant="outlined" className="sms-surface" onSubmit={event=>{
                event.preventDefault();if(pending||!authorized)return
                const request={action:'test',phone,password:testPassword,authorized}
                setTestPassword('');setAuthorized(false);setIdentifier('');setDelivery('')
                void run(async()=>{
                    setIdentifier((await api.post(path,request)).data.data.id)
                    setNotice('سیگنال درخواست ارسال را پذیرفت. تحویل را جداگانه بررسی کنید.')
                    await load()
                })
            }}>
                <SmsSectionHeading icon={<SendRounded/>} title="ارسال پیامک آزمایشی" description="عملکرد ارسال سیگنال را با یک شمارهٔ مجاز بررسی کنید."/>
                <Stack className="sms-section-body" spacing={2.5}>
                    <Box className="sms-form-grid"><FileInput required disabled={pending} label="شمارهٔ موبایل آزمایشی" placeholder="۰۹۱۲۳۴۵۶۷۸۹" value={phone} onChange={event=>setPhone(event.target.value)} inputProps={{inputMode:'tel',dir:'ltr'}}/><FileInput required disabled={pending} label="رمز سوپرادمین برای ارسال آزمون" type="password" value={testPassword} onChange={event=>setTestPassword(event.target.value)} autoComplete="current-password"/></Box>
                    <Box className="sms-consent"><FormControlLabel label="اجازهٔ ارسال یک پیامک به این شماره را دارم" control={<Checkbox disabled={pending} checked={authorized} onChange={event=>setAuthorized(event.target.checked)}/>}/><Typography variant="caption" color="text.secondary">این عملیات یک پیامک واقعی ارسال می‌کند. پذیرش درخواست به معنی تحویل به گوشی نیست.</Typography></Box>
                    <Box className="sms-form-footer"><Typography variant="caption" color="text.secondary">آزمون تحویل از بخش پیگیری انجام می‌شود.</Typography><Button type="submit" variant="contained" endIcon={<ArrowBackRounded/>} disabled={pending||!authorized||!phone||!testPassword}>ارسال پیامک آزمایشی</Button></Box>
                </Stack>
            </Paper>
            <Paper component="form" variant="outlined" className="sms-surface" onSubmit={event=>{
                event.preventDefault();if(pending||!/^[1-9][0-9]{0,22}$/.test(identifier))return
                setDelivery('')
                void run(async()=>{
                    const {data}=(await api.post(path,{action:'delivery',id:identifier})).data
                    setDelivery(data.state==='delivered'?'تحویل به گوشی تأیید شد.':data.state==='pending_or_unknown'?'گزارش نهایی هنوز در دسترس نیست.':'تحویل به گوشی هنوز تأیید نشده است.')
                })
            }}>
                <SmsSectionHeading icon={<TaskAltRounded/>} title="پیگیری تحویل" description="نتیجهٔ نهایی را با شناسهٔ ارسال از سیگنال دریافت کنید."/>
                <Stack className="sms-section-body" spacing={2.5}>
                    <FileInput disabled={pending} label="شناسهٔ ارسال برای بررسی تحویل" placeholder="شناسهٔ دریافت‌شده از سیگنال" helperText="شناسهٔ آزمون موفق به‌صورت خودکار اینجا قرار می‌گیرد." value={identifier} onChange={event=>{setIdentifier(event.target.value);setDelivery('')}} inputProps={{inputMode:'numeric',dir:'ltr'}}/>
                    {delivery ? <Alert role="status" severity={delivery==='تحویل به گوشی تأیید شد.'?'success':'info'}>{delivery}</Alert> : <Box className="sms-delivery-hint"><TaskAltRounded/><Typography variant="body2" color="text.secondary">پس از ارسال، وضعیت تحویل را جداگانه بررسی کنید.</Typography></Box>}
                    <Button type="submit" variant="outlined" disabled={pending||!/^[1-9][0-9]{0,22}$/.test(identifier)}>بررسی تحویل</Button>
                </Stack>
            </Paper>
        </Box>
        <Paper variant="outlined" className="sms-surface">
            <SmsSectionHeading icon={<HistoryRounded/>} title="تاریخچهٔ ارسال و جابه‌جایی" description="رویدادهای اخیر دریافت‌شده از سرور؛ پذیرش، خطا و تغییر فرستنده." action={snapshot && <Chip size="small" label={`${snapshot.history.length.toLocaleString('fa-IR')} رویداد اخیر`}/>}/>
            <Box className="sms-history-body">
                <FilterPanel onRefresh={()=>run(load)} refreshing={pending} onReset={()=>{setHistoryProvider('');setOutcome('');setPage(1)}}>
                    <Box className="sms-form-grid"><FileInput select label="فرستندهٔ رویداد" value={historyProvider} onChange={event=>{setHistoryProvider(event.target.value);setPage(1)}}><MenuItem value="">همهٔ فرستنده‌ها</MenuItem>{Object.entries(providerNames).map(([id,name])=><MenuItem key={id} value={id}>{name}</MenuItem>)}</FileInput><FileInput select label="نوع رویداد" value={outcome} onChange={event=>{setOutcome(event.target.value);setPage(1)}}><MenuItem value="">همهٔ رویدادها</MenuItem>{Object.entries(outcomeNames).map(([id,name])=><MenuItem key={id} value={id}>{name}</MenuItem>)}</FileInput></Box>
                </FilterPanel>
                {loading ? <Skeleton variant="rounded" height={150} sx={{mt:2}}/> : !snapshot ? <ListEmptyState compact title="تاریخچه دریافت نشد" description="برای دریافت مجدد، بازخوانی را بزنید."/> : !events.length ? <ListEmptyState compact title={historyProvider||outcome?'رویدادی با این فیلترها پیدا نشد.':'رویدادی ثبت نشده است.'} description="رویدادهای ارسال و تغییر فرستنده، پس از ثبت در سرور اینجا نمایش داده می‌شوند."/> : <>
                    <Box component="ul" className="sms-history-list">{events.slice((currentPage-1)*8,currentPage*8).map((event,index)=><SmsHistoryRow key={event.created_at+event.provider+index} event={event}/>)}</Box>
                    {events.length>8 && <PanelPagination count={Math.ceil(events.length/8)} page={currentPage} total={events.length} pageSize={8} itemLabel="رویداد دریافت‌شده" onChange={(_,value)=>setPage(value)}/>}
                </>}
            </Box>
        </Paper>
        <Dialog className="sms-credential-dialog" sx={colors} open={credentialOpen} onClose={closeCredential} fullWidth maxWidth="sm">
            <Box component="form" onSubmit={event=>{
                event.preventDefault()
                if (pending || (!primaryChange && !key) || !credentialPassword) return
                const credentials = primaryChange
                    ? {action:'primary',provider,password:credentialPassword}
                    : {action:'credential',provider,key,password:credentialPassword,
                        ...(provider==='signalads' ? {sender,pattern_id:patternId} : {})}
                setKey('');setCredentialPassword('');setCredentialError('')
                void run(async()=>{
                    await api.post(path,credentials)
                    setCredentialOpen(false)
                    setNotice(primaryChange ? 'فرستندهٔ اصلی ذخیره شد.' : 'کلید جدید ذخیره شد.')
                    await load().catch(reason=>setError(apiErrorMessage(reason,'تغییر ذخیره شد اما دریافت وضعیت تازه انجام نشد.')))
                },setCredentialError)
            }}><DialogTitle>{primaryChange ? 'تغییر فرستندهٔ اصلی' : 'به‌روزرسانی کلید API'}</DialogTitle><DialogContent><Stack spacing={2.5} sx={{pt:1}}>
                {primaryChange ? <Typography variant="body2">{providerNames[provider]} سرویس اصلی خواهد بود. هنگام خطای ارسال، سرویس دیگر امتحان می‌شود.</Typography>
                    : <Typography variant="body2" color="text.secondary" lineHeight={2}>کلید جدید جایگزین کلید فعلی سرویس انتخاب‌شده می‌شود. کلید ذخیره‌شده نمایش داده نمی‌شود.</Typography>}
                {credentialError && <Alert severity="error">{credentialError}</Alert>}
                {!primaryChange && <>
                    <FileInput select disabled={pending} label="فرستنده" value={provider} onChange={event=>{setProvider(event.target.value);setKey('');setCredentialPassword('');setCredentialError('')}}>{Object.entries(providerNames).map(([id,name])=><MenuItem key={id} value={id}>{name}</MenuItem>)}</FileInput>
                    <FileInput required disabled={pending} label="کلید جدید API" type="password" value={key} onChange={event=>setKey(event.target.value)} autoComplete="off" inputProps={{dir:'ltr'}}/>
                    {provider==='signalads' && <>
                        <FileInput required disabled={pending} label="شمارهٔ خط ارسال سیگنال" value={sender} onChange={event=>setSender(event.target.value)} inputProps={{inputMode:'tel',dir:'ltr'}}/>
                        <FileInput required disabled={pending} label="شناسهٔ الگوی تأییدشدهٔ سیگنال" value={patternId} onChange={event=>setPatternId(event.target.value)} inputProps={{inputMode:'numeric',dir:'ltr'}}/>
                    </>}
                </>}
                <FileInput required disabled={pending} label="رمز فعلی سوپرادمین" type="password" value={credentialPassword} onChange={event=>setCredentialPassword(event.target.value)} autoComplete="current-password" InputProps={{startAdornment:<InputAdornment position="start"><LockOutlined fontSize="small"/></InputAdornment>}}/>
            </Stack></DialogContent><DialogActions><Button disabled={pending} onClick={closeCredential}>انصراف</Button><Button type="submit" variant="contained" startIcon={<KeyRounded/>} disabled={pending||(!primaryChange&&(!key||(provider==='signalads'&&(!sender||!patternId))))||!credentialPassword}>{primaryChange?'ذخیرهٔ فرستندهٔ اصلی':'ذخیرهٔ کلید'}</Button></DialogActions></Box>
        </Dialog>
    </Box>
}
