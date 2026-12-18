import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {useCallback, useEffect, useState, type FormEvent} from 'react'
import {useSearchParams} from 'react-router-dom'
import {Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, LinearProgress, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import CampaignOutlined from '@mui/icons-material/CampaignOutlined'
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import {fieldSuggestions, locationSuggestion, type Option, type Rule, type Schema} from './divarDraft'

const endpoint = 'advertisements/'
const followupStatuses = new Set(['paying', 'payment_unknown', 'review', 'unknown'])
const statusInterval = 30_000
const fa = (value: number) => value.toLocaleString('fa-IR')
const statuses: Record<string, string> = {
    draft: 'پیش‌نویس', submitting: 'در حال ارسال', submit_unknown: 'نیازمند بررسی ثبت در دیوار',
    payment_due: 'در انتظار پرداخت', paying: 'در حال ثبت پرداخت', payment_unknown: 'نیازمند بررسی پرداخت',
    review: 'در صف بررسی دیوار', published: 'منتشر شده', needs_edit: 'نیازمند اصلاح در دیوار',
    edit_rejected: 'منتشر شده؛ ویرایش اخیر رد شد', rejected: 'رد شده', deleted: 'حذف شده',
    payment_refunded: 'مبلغ پرداخت مسترد شد', retired: 'منقضی یا غیرفعال', unknown: 'وضعیت جدید در دیوار',
}
const oauthMessages: Record<string, string> = {
    connected: 'حساب دیوار با موفقیت متصل شد.', phone_mismatch: 'شمارهٔ حساب دیوار با شمارهٔ حساب ملکینو یکسان نیست.',
    cancelled: 'اتصال به دیوار لغو شد.', invalid: 'مهلت اتصال تمام شده است. دوباره اقدام کنید.',
    failed: 'اتصال دیوار انجام نشد. دسترسی برنامه و حساب را بررسی کنید.',
}
type Draft = {
    title: string; description: string; category?: string; city?: string; district?: string; business?: string
    hide_phone: boolean; chat_enabled: boolean; fields: Record<string, unknown>; images: string[]
}
type Row = {id: number; record_id: number; kind: 'file' | 'request'; facts: Record<string, unknown>; status: string; draft: Draft; photos: string[]; state: string; reason: string; post_token?: string; url?: string; checked_at?: string}
type Listing = {configured: boolean; connected: boolean; ai_allowed: boolean; ai_configured: boolean; results: Row[]}
type Quote = {cost_rials: number; allowed: boolean}

export default function Divarkoob() {
    const [params, setParams] = useSearchParams()
    const activeId = Number(params.get('ad')) || undefined
    const [state, setState] = useState<Listing>()
    const [draft, setDraft] = useState<Draft>()
    const [search, setSearch] = useState('')
    const [recordsRevision, setRecordsRevision] = useState(0)
    const [kind, setKind] = useState('files')
    const [records, setRecords] = useState<{id: number; title?: string; propertyType?: string; city?: string}[]>([])
    const [catalog, setCatalog] = useState<{categories: Option[]; cities: Option[]}>()
    const [businesses, setBusinesses] = useState<{id: string; name: string}[]>([])
    const [districts, setDistricts] = useState<Option[]>([])
    const [schema, setSchema] = useState<Schema>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [confirm, setConfirm] = useState<'submit' | 'pay'>()
    const [quote, setQuote] = useState<Quote>()
    const [recovery, setRecovery] = useState('')
    const [trackingUnavailable, setTrackingUnavailable] = useState(false)
    const row = state?.results.find(item => item.id === activeId)
    const connectionMessage = oauthMessages[params.get('connection') || '']
    const editing = row?.status === 'draft'
    const track = !!row?.post_token && followupStatuses.has(row.status)
    const suggestedCity = !draft?.city ? locationSuggestion(row?.facts?.city, catalog?.cities || []) : undefined
    const officeCity = locationSuggestion(row?.facts?.city, catalog?.cities || [])
    const suggestedDistrict = draft?.city && draft.city === officeCity?.slug && !draft.district
        ? locationSuggestion(row?.facts?.neighborhood, districts) : undefined
    const suggestedFields = draft && row ? fieldSuggestions(schema, row.facts || {}, draft.fields, row.kind) : {}
    const replaceRow = useCallback((updated: Row) => {
        setState(old => old && ({...old, results: [updated, ...old.results.filter(item => item.id !== updated.id)]}))
    }, [])

    const showError = (reason: unknown) => setError(apiErrorMessage(reason, 'عملیات دیوارکوب انجام نشد.'))
    const load = async () => {
        const {data} = await api.get<Listing>(endpoint)
        setState(data)
    }
    useEffect(() => {void load().catch(showError)}, [])
    const storedDraft = row?.draft
    useEffect(() => {setDraft(storedDraft)}, [storedDraft])
    useEffect(() => {
        setQuote(undefined)
        setRecovery('')
        setTrackingUnavailable(false)
    }, [activeId])
    useEffect(() => {
        if (!track || !state?.connected || !activeId || busy) return
        const controller = new AbortController()
        let checking = false
        let lastAttempt = Date.now()
        const refresh = async () => {
            if (document.visibilityState === 'hidden' || checking || Date.now() - lastAttempt < statusInterval) return
            checking = true
            lastAttempt = Date.now()
            try {
                const {data} = await api.post<Row>(endpoint + activeId + '/status/', {}, {signal: controller.signal})
                if (!controller.signal.aborted) {
                    replaceRow(data)
                    setTrackingUnavailable(false)
                }
            } catch {
                if (!controller.signal.aborted) setTrackingUnavailable(true)
            } finally {checking = false}
        }
        const timer = window.setInterval(refresh, statusInterval)
        document.addEventListener('visibilitychange', refresh)
        return () => {
            controller.abort()
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', refresh)
        }
    }, [activeId, busy, replaceRow, state?.connected, track])
    useEffect(() => {
        const controller = new AbortController()
        const timer = window.setTimeout(() => {
            api.get(kind + '/', {params: {search, page_size: 24, stats: '0'}, signal: controller.signal}).then(response => {
                if (!controller.signal.aborted) setRecords(response.data.data.results)
            }).catch(reason => {if (!controller.signal.aborted) showError(reason)})
        }, 220)
        return () => {controller.abort(); window.clearTimeout(timer)}
    }, [kind, search, recordsRevision])
    useEffect(() => {
        if (!state?.configured || !editing) return
        const controller = new AbortController()
        api.get(endpoint + 'assets/catalog/', {signal: controller.signal}).then(({data}) => setCatalog(data))
            .catch(reason => {if (!controller.signal.aborted) showError(reason)})
        if (state.connected) {
            api.get(endpoint + 'assets/businesses/', {signal: controller.signal}).then(({data}) => setBusinesses(data.businesses))
                .catch(reason => {if (!controller.signal.aborted) showError(reason)})
        }
        return () => controller.abort()
    }, [state?.configured, state?.connected, editing])
    useEffect(() => {
        setSchema(undefined)
        if (!state?.configured || !editing || !draft?.category) return
        const controller = new AbortController()
        api.get(endpoint + 'assets/schema/', {params: {category: draft.category}, signal: controller.signal}).then(({data}) => setSchema(data.schema))
            .catch(reason => {if (!controller.signal.aborted) showError(reason)})
        return () => controller.abort()
    }, [state?.configured, editing, draft?.category])
    useEffect(() => {
        setDistricts([])
        if (!state?.configured || !editing || !draft?.city) return
        const controller = new AbortController()
        api.get(endpoint + 'assets/districts/', {params: {city: draft.city}, signal: controller.signal}).then(({data}) => setDistricts(data.districts))
            .catch(reason => {if (!controller.signal.aborted) showError(reason)})
        return () => controller.abort()
    }, [state?.configured, editing, draft?.city])

    const run = async (action: () => Promise<void>) => {
        if (busy) return
        setBusy(true); setError(''); setNotice('')
        try {await action()} catch (reason) {showError(reason)} finally {setBusy(false)}
    }
    const open = (id: number) => setParams({ad: String(id)})
    const create = (recordId: number) => run(async () => {
        const {data} = await api.post<Row>(endpoint, {record_id: recordId})
        replaceRow(data); open(data.id)
    })
    const patch = (change: Partial<Draft>) => setDraft(old => old && ({...old, ...change}))
    const setField = (key: string, value: unknown) => {
        if (!draft) return
        const fields = {...draft.fields}
        if (value === '' || value === undefined) delete fields[key]
        else fields[key] = value
        patch({fields})
    }
    const save = async () => {
        if (!row || !draft) return
        const {data} = await api.patch<Row>(endpoint + row.id + '/', draft)
        replaceRow(data)
    }
    const operate = async (action: string, data: object = {}) => {
        try {
            const response = await api.post<Row>(endpoint + row!.id + '/' + action + '/', data)
            replaceRow(response.data)
            if (action === 'status') setTrackingUnavailable(false)
        } catch (reason) {
            await load().catch(() => {})
            throw reason
        }
    }
    const field = (name: string, rule: Rule) => {
        const label = rule.title || name
        const value = draft?.fields[name]
        const choices = rule.type === 'array' ? rule.items?.enum : rule.enum
        if (rule.type === 'array' && choices) return <Box key={name}>
            <Typography fontWeight={700} variant="body2">{label}</Typography>
            {choices.map((option, index) => <FormControlLabel key={index} label={rule.items?.enumNames?.[index] || String(option)}
                control={<Checkbox checked={Array.isArray(value) && value.includes(option)} onChange={(_, checked) =>
                    setField(name, checked ? [...(Array.isArray(value) ? value : []), option] : (Array.isArray(value) ? value : []).filter(item => item !== option))}/>}/>)}
        </Box>
        if (rule.type === 'boolean' || choices) {
            const options = choices || [true, false]
            const selected = options.findIndex(item => item === value)
            return <TextField key={name} select label={label} size="small" required={schema?.required?.includes(name)}
                value={selected < 0 ? '' : String(selected)} onChange={event => setField(name, event.target.value === '' ? '' : options[Number(event.target.value)])}>
                <MenuItem value="">انتخاب کنید</MenuItem>
                {options.map((item, index) => <MenuItem key={index} value={String(index)}>{rule.enumNames?.[index] || (typeof item === 'boolean' ? item ? 'دارد' : 'ندارد' : item)}</MenuItem>)}
            </TextField>
        }
        const numeric = rule.type === 'integer' || rule.type === 'number' || rule.type === 'float'
        return <TextField key={name} label={label} size="small" required={schema?.required?.includes(name)}
            type={numeric ? 'number' : 'text'} inputProps={numeric ? {step: rule.type === 'integer' ? 1 : 'any'} : undefined}
            value={Array.isArray(value) ? value.join('، ') : value ?? ''}
            onChange={event => {
                const entered = event.target.value
                setField(name, numeric && entered ? Number(entered) : rule.type === 'array' ? entered.split(/[،,]/).map(item=>item.trim()).filter(Boolean) : entered)
            }}/>
    }

    return <Stack spacing={2.5} sx={{maxWidth: 1400, mx:'auto', pb: 4}}>
        <Paper variant="outlined" sx={{p:{xs:2,md:3}, borderRadius:4}}>
            <Stack direction={{xs:'column',md:'row'}} gap={2} alignItems={{md:'center'}} justifyContent="space-between">
                <Stack direction="row" gap={1.5} alignItems="center">
                    <Box sx={{display:'flex', p:1.5, borderRadius:3, bgcolor:'primary.main', color:'primary.contrastText'}}><CampaignOutlined/></Box>
                    <Box><Typography component="h1" variant="h5" fontWeight={900}>دیوارکوب</Typography><Typography color="text.secondary">آماده‌سازی آگهی ملک، ارسال به دیوار و پیگیری وضعیت</Typography></Box>
                </Stack>
                {state?.configured && (state.connected ?
                    <Stack direction="row" gap={1}><Chip label="حساب دیوار متصل است" color="success"/><Button disabled={busy} onClick={()=>run(async()=>{await api.delete(endpoint+'connection/'); await load()})}>قطع اتصال</Button></Stack> :
                    <Button disabled={busy} variant="contained" onClick={()=>run(async()=>{const {data}=await api.post(endpoint+'connection/', {}); window.location.assign(data.url)})}>اتصال حساب دیوار</Button>)}
            </Stack>
        </Paper>
        {state && !state.configured && <Alert severity="info">پیش‌نویس را آماده کنید. ثبت در دیوار پس از فعال‌سازی اتصال رسمی کنار دیوار در دسترس است.</Alert>}
        {connectionMessage && <Alert severity={params.get('connection')==='connected'?'success':'warning'}>{connectionMessage}</Alert>}
        {error && <Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        {busy && <LinearProgress aria-label="در حال انجام عملیات دیوارکوب"/>}
        <Box sx={{display:'grid', gap:2.5, gridTemplateColumns:{xs:'1fr',lg:'minmax(260px,1fr) minmax(0,2fr)'}}}>
            <Paper variant="outlined" sx={{borderRadius:3,p:2,minWidth:0}}>
                <Stack spacing={1.4}>
                    <Typography fontWeight={900}>انتخاب پرونده</Typography>
                    {params.get('record') && <Button variant="contained" disabled={busy} onClick={()=>create(Number(params.get('record')))}>آماده‌سازی پروندهٔ انتخاب‌شده</Button>}
                    <FilterPanel onRefresh={()=>setRecordsRevision(value=>value+1)} refreshing={busy} onReset={()=>{setKind('files');setSearch('')}}><Stack spacing={1.4}><TextField select size="small" label="نوع پرونده" value={kind} onChange={event=>setKind(event.target.value)}>
                        <MenuItem value="files">فایل ملکی</MenuItem><MenuItem value="requests">درخواست ملک</MenuItem>
                    </TextField>
                    <TextField size="small" label="جست‌وجوی عنوان پرونده" value={search} onChange={event=>setSearch(event.target.value)}/></Stack></FilterPanel>
                    <Stack spacing={0.5} sx={{maxHeight:215,overflowY:'auto'}}>
                        {records.map(record=><Button key={record.id} disabled={busy||!state} onClick={()=>create(record.id)} sx={{justifyContent:'start',textAlign:'start'}}>
                            {record.title || [record.propertyType,record.city].filter(Boolean).join(' · ') || 'پرونده'} · {fa(record.id)}
                        </Button>)}
                        {!records.length && <Typography variant="caption" color="text.secondary">پرونده‌ای در فهرست نیست.</Typography>}
                    </Stack>
                    <Divider/>
                    <Typography fontWeight={900}>آگهی‌های من</Typography>
                    {state?.results.map(item=><Button key={item.id} variant={item.id===activeId?'outlined':'text'} onClick={()=>open(item.id)}
                        sx={{justifyContent:'space-between',textAlign:'start',gap:1}}>{item.draft.title}<Chip size="small" label={statuses[item.status] || statuses.unknown}/></Button>)}
                </Stack>
            </Paper>
            <Paper variant="outlined" sx={{borderRadius:3,p:{xs:2,md:3},minWidth:0}}>
                {!row || !draft ? <Typography color="text.secondary">برای آماده‌سازی آگهی، یک فایل یا درخواست انتخاب کنید.</Typography> :
                    <Stack spacing={2} component="form" onSubmit={(event: FormEvent)=>{event.preventDefault(); void run(async()=>{await save(); setNotice('پیش‌نویس ذخیره شد.')})}}>
                        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
                            <Typography component="h2" variant="h6" fontWeight={900}>{row.status==='draft'?'پیش‌نویس آگهی':draft.title}</Typography>
                            <Chip label={statuses[row.status] || statuses.unknown} color={row.status==='published'?'success':'default'}/>
                        </Stack>
                        {row.status==='draft' ? <>
                            {state?.ai_allowed && state.ai_configured ? <Button disabled={busy} variant="outlined" startIcon={<AutoAwesomeOutlined/>} sx={{alignSelf:'flex-start'}} onClick={()=>run(async()=>{
                                const {data}=await api.post<Pick<Draft,'title'|'description'>>(endpoint+row.id+'/copy/', {})
                                patch(data);setNotice('پیشنهاد هوش مصنوعی آماده است. متن را بررسی و در صورت نیاز ویرایش کنید.')
                            })}>پیشنهاد عنوان و متن با هوش مصنوعی</Button> : <Typography variant="caption" color="text.secondary">
                                {state?.ai_allowed ? 'پیشنهاد هوش مصنوعی پس از راه‌اندازی سرویس در دسترس است.' : 'پیشنهاد هوش مصنوعی در پلن فعال دفتر در دسترس نیست.'}
                            </Typography>}
                            <TextField required label="عنوان آگهی" value={draft.title} inputProps={{maxLength:100}} onChange={event=>patch({title:event.target.value})}/>
                            <TextField required label="توضیحات آگهی" value={draft.description} inputProps={{maxLength:4000}} multiline minRows={4} onChange={event=>patch({description:event.target.value})}/>
                            {catalog && <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:1.5}}>
                                <TextField select label="دسته‌بندی در دیوار" value={draft.category || ''} onChange={event=>patch({category:event.target.value,fields:{}})}>
                                    <MenuItem value="">انتخاب دسته‌بندی</MenuItem>{catalog.categories.map(item=><MenuItem key={item.slug} value={item.slug}>{item.display}</MenuItem>)}
                                </TextField>
                                <TextField select label="شهر در دیوار" value={draft.city || ''} onChange={event=>patch({city:event.target.value,district:''})}>
                                    <MenuItem value="">انتخاب شهر</MenuItem>{catalog.cities.map(item=><MenuItem key={item.slug} value={item.slug}>{item.display}</MenuItem>)}
                                </TextField>
                                <TextField select label="محله در دیوار" disabled={!draft.city} value={draft.district || ''} onChange={event=>patch({district:event.target.value})}>
                                    <MenuItem value="">بدون محله</MenuItem>{districts.map(item=><MenuItem key={item.slug} value={item.slug}>{item.display}</MenuItem>)}
                                </TextField>
                                {state?.connected&&<TextField select label="کسب‌وکار دیوار" value={draft.business || ''} onChange={event=>patch({business:event.target.value})}>
                                    <MenuItem value="">انتخاب کسب‌وکار</MenuItem>{businesses.map(item=><MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
                                </TextField>}
                                {Object.entries(schema?.properties || {}).map(([name, rule])=>field(name,rule))}
                            </Box>}
                            {(suggestedCity || suggestedDistrict || Object.keys(suggestedFields).length > 0) &&
                                <Stack direction="row" gap={1} flexWrap="wrap">
                                    {suggestedCity && <Button size="small" variant="outlined" onClick={()=>patch({city:suggestedCity.slug})}>استفاده از شهر پرونده · {suggestedCity.display}</Button>}
                                    {suggestedDistrict && <Button size="small" variant="outlined" onClick={()=>patch({district:suggestedDistrict.slug})}>استفاده از محلهٔ پرونده · {suggestedDistrict.display}</Button>}
                                    {Object.keys(suggestedFields).length > 0 && <Button size="small" variant="outlined" onClick={()=>patch({fields:{...draft.fields,...suggestedFields}})}>استفاده از متراژ و مبالغ پرونده</Button>}
                                </Stack>}
                            {state?.connected && !businesses.length && <Button component="a" href="https://divar.ir/pro/new" target="_blank" rel="noopener noreferrer" sx={{alignSelf:'flex-start'}}>ساخت کسب‌وکار در دیوار</Button>}
                            {!!row.photos.length&&<Stack spacing={1}><Typography fontWeight={700}>تصاویر آگهی</Typography><Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(104px,1fr))',gap:1}}>
                                {row.photos.map((image,index)=><Box key={image} sx={{minWidth:0,overflow:'hidden',borderRadius:2,border:'1px solid',borderColor:'divider'}}>
                                    <Box component="img" src={image} alt={'تصویر پرونده '+fa(index+1)} loading="lazy" decoding="async" sx={{display:'block',width:'100%',height:80,objectFit:'cover'}}/>
                                    <FormControlLabel sx={{m:0}} label={'تصویر '+fa(index+1)} control={<Checkbox size="small" checked={draft.images.includes(image)}
                                        disabled={!draft.images.includes(image)&&draft.images.length>=10} onChange={(_,checked)=>patch({images:checked?[...draft.images,image]:draft.images.filter(item=>item!==image)})}/>}/>
                                </Box>)}
                            </Box></Stack>}
                            <Stack direction="row" flexWrap="wrap">
                                <FormControlLabel control={<Checkbox checked={draft.chat_enabled} onChange={(_, chat_enabled)=>patch({chat_enabled})}/>} label="گفتگو در دیوار"/>
                                <FormControlLabel control={<Checkbox checked={draft.hide_phone} onChange={(_, hide_phone)=>patch({hide_phone})}/>} label="مخفی کردن شمارهٔ دیوار"/>
                            </Stack>
                            <Stack direction="row" gap={1.5} flexWrap="wrap">
                                <Button type="submit" disabled={busy} variant="outlined">ذخیرهٔ پیش‌نویس</Button>
                                <Button type="button" disabled={busy||!state?.connected||!draft.category||!draft.city||!draft.business||!schema} variant="contained" onClick={()=>setConfirm('submit')}>ارسال به دیوار</Button>
                            </Stack>
                        </> : <>
                            {row.reason&&<Alert severity="warning">{row.reason}</Alert>}
                            {track && state?.connected && <Typography variant="caption" color="text.secondary">
                                {trackingUnavailable ? 'بررسی خودکار انجام نشد. دوباره تلاش می‌شود.' : 'در این صفحه، وضعیت آگهی هر ۳۰ ثانیه به‌روز می‌شود.'}
                            </Typography>}
                            {row.checked_at&&<Typography variant="caption">آخرین بررسی {new Date(row.checked_at).toLocaleString('fa-IR')}</Typography>}
                            {row.post_token&&<Typography>شناسهٔ دیوار <bdi>{row.post_token}</bdi></Typography>}
                            {row.status==='payment_unknown'&&<Alert severity="warning">نتیجهٔ پرداخت هنوز مشخص نیست. وضعیت را دوباره از دیوار دریافت کنید.</Alert>}
                            <Stack direction="row" gap={1} flexWrap="wrap">
                                {row.post_token&&<Button disabled={busy||!state?.connected} onClick={()=>run(()=>operate('status'))} variant="outlined">بررسی وضعیت دیوار</Button>}
                                {row.url&&<Button component="a" href={row.url} target="_blank" rel="noopener noreferrer">مشاهدهٔ آگهی در دیوار</Button>}
                                {row.status==='payment_due'&&<Button disabled={busy||!state?.connected} variant="contained" onClick={()=>run(async()=>{
                                    const {data}=await api.post<Quote>(endpoint+row.id+'/quote/', {})
                                    setQuote(data);setConfirm('pay')
                                })}>مشاهدهٔ هزینهٔ انتشار</Button>}
                            </Stack>
                            {['submit_unknown','submitting'].includes(row.status)&&<Stack spacing={1}>
                                <Alert severity="info">ارسال را در «دیوار من» بررسی کنید. اگر آگهی تشکیل شده است، شناسهٔ آن را وارد کنید.</Alert>
                                <TextField size="small" label="شناسهٔ آگهی دیوار" value={recovery} onChange={event=>setRecovery(event.target.value)}/>
                                <Button disabled={!recovery.trim()||busy||!state?.connected} onClick={()=>run(()=>operate('recover',{post_token:recovery.trim()}))}>اتصال آگهی ثبت‌شده</Button>
                            </Stack>}
                        </>}
                    </Stack>}
            </Paper>
        </Box>
        <Dialog open={Boolean(confirm)} onClose={()=>!busy&&setConfirm(undefined)} fullWidth maxWidth="xs">
            <DialogTitle>{confirm==='pay'?'تأیید هزینهٔ انتشار':'تأیید ارسال آگهی'}</DialogTitle>
            <DialogContent>
                {confirm==='pay'&&quote ? <Stack spacing={1}>
                    <Typography fontWeight={900}>{fa(quote.cost_rials)} ریال</Typography>
                    <Typography>این مبلغ از اعتبار برنامه در کنار دیوار کسر می‌شود و آگهی وارد صف بررسی می‌شود.</Typography>
                    {!quote.allowed&&<Alert severity="warning">مبلغ از سقف اعتبار تعیین‌شده توسط مدیر سامانه بیشتر است.</Alert>}
                </Stack> : <Typography>عنوان، توضیحات، تصاویر انتخابی و مشخصات آگهی به دیوار ارسال می‌شود. ثبت اولیه مرحلهٔ جداگانه‌ای از پرداخت و انتشار است.</Typography>}
            </DialogContent>
            <DialogActions>
                <Button disabled={busy} onClick={()=>setConfirm(undefined)}>انصراف</Button>
                <Button disabled={busy||(confirm==='pay'&&!quote?.allowed)} variant="contained" onClick={()=>run(async()=>{
                    const action=confirm
                    setConfirm(undefined)
                    if(action==='submit'){await save();await operate('submit',{confirmed:true});setNotice('آگهی در دیوار ثبت شد و در انتظار پرداخت است.')}
                    if(action==='pay'&&quote){await operate('pay',{confirmed:true,cost_rials:quote.cost_rials});setNotice('پرداخت تأیید شد و آگهی برای بررسی دیوار ارسال شد.')}
                })}>{confirm==='pay'?'تأیید پرداخت و ارسال برای بررسی':'تأیید و ارسال'}</Button>
            </DialogActions>
        </Dialog>
    </Stack>
}
