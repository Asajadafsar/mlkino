import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {useCallback, useContext, useEffect, useRef, useState, type FormEvent} from 'react'
import {Link, useSearchParams} from 'react-router-dom'
import {Alert, Box, Button, ButtonBase, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, MenuItem, Paper, Skeleton, Stack, Step, StepLabel, Stepper, ToggleButton, ToggleButtonGroup, Typography} from '@mui/material'
import {alpha, type Theme} from '@mui/material/styles'
import {ApartmentRounded, ArticleOutlined, ArrowBackRounded, CheckCircleOutlineRounded, CloudUploadOutlined, NoteAltRounded, ImageOutlined, LinkRounded, LocationOnOutlined, PaymentsOutlined, PreviewOutlined, RefreshRounded, SaveOutlined, SendRounded} from '@mui/icons-material'
import {EstateHero} from '../../Components/Estate/EstateWorkspace'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import FileInput from '../Files/FileInput'
import {AdPreview, EditorSection, ListingStatus} from './DivarkoobPresentation'
import './divarkoob.css'
import CampaignOutlined from '@mui/icons-material/CampaignOutlined'
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {categorySuggestion, draftIssues, fieldSuggestions, locationSuggestion, type AdDraft as Draft, type Option, type Rule, type Schema} from './divarDraft'

const surfaceTheme = (theme: Theme) => ({
    '--dk-primary': theme.palette.primary.main, '--dk-on-primary': theme.palette.primary.contrastText,
    '--dk-paper': theme.palette.background.paper, '--dk-muted': theme.palette.text.secondary,
    '--dk-border': alpha(theme.palette.primary.main, .12), '--dk-soft': alpha(theme.palette.primary.main, .055),
    '--dk-shadow': alpha(theme.palette.primary.main, .035),
})
const endpoint = 'advertisements/'
const followupStatuses = new Set(['payment_due', 'paying', 'payment_unknown', 'review', 'unknown'])
const statusInterval = 30_000
const fa = (value: number) => value.toLocaleString('fa-IR')
const oauthMessages: Record<string, string> = {
    connected: 'حساب دیوار با موفقیت متصل شد.', phone_mismatch: 'شمارهٔ حساب دیوار با شمارهٔ حساب ملکینو یکسان نیست.',
    cancelled: 'اتصال به دیوار لغو شد.', invalid: 'مهلت اتصال تمام شده است. دوباره اقدام کنید.',
    failed: 'اتصال دیوار انجام نشد. دسترسی برنامه و حساب را بررسی کنید.',
}
type Row = {id: number; record_id: number; kind: 'file' | 'request'; facts: Record<string, unknown>; status: string; draft: Draft; photos: string[]; state: string; reason: string; post_token?: string; url?: string; checked_at?: string}
type Listing = {configured: boolean; connected: boolean; ai_allowed: boolean; ai_configured: boolean; results: Row[]}
type Quote = {cost_rials: number; allowed: boolean; payment_mode?: 'user' | 'provider'}

export default function Divarkoob() {
    const {user} = useContext(CurrentUserContext)
    if (user.role === 'superadmin') return <Box className="divarkoob-workspace" dir="rtl" sx={surfaceTheme}>
        <EstateHero title="دیوارکوب" description="آماده‌سازی و انتشار آگهی از پرونده‌های ملکینو" icon={<CampaignOutlined/>}/>
        <Alert severity="info">انتشار آگهی با حساب مالک، متقاضی، کارشناس یا دفتر املاک انجام می‌شود. حساب مدیریت سامانه برای انتشار شخصی آگهی در نظر گرفته نشده است.</Alert>
        <Button component={Link} to="/settings" variant="outlined" sx={{alignSelf: 'flex-start'}}>تنظیمات سامانه</Button>
    </Box>
    return <DivarkoobWorkspace/>
}

function DivarkoobWorkspace() {
    const [params, setParams] = useSearchParams()
    const activeId = Number(params.get('ad')) || undefined
    const [state, setState] = useState<Listing>()
    const [initialLoading, setInitialLoading] = useState(true)
    const [pickerExpanded, setPickerExpanded] = useState(false)
    const [draft, setDraft] = useState<Draft>()
    const [draftRecordId, setDraftRecordId] = useState<number>()
    const [search, setSearch] = useState('')
    const [recordsRevision, setRecordsRevision] = useState(0)
    const [recordsLoading, setRecordsLoading] = useState(true)
    const [recordsError, setRecordsError] = useState('')
    const [previewOpen, setPreviewOpen] = useState(false)
    const [kind, setKind] = useState('files')
    const [records, setRecords] = useState<{id: number; title?: string; propertyType?: string; city?: string}[]>([])
    const [catalog, setCatalog] = useState<{categories: Option[]; cities: Option[]}>()
    const [businesses, setBusinesses] = useState<{id: string; name: string}[]>([])
    const [districts, setDistricts] = useState<Option[]>([])
    const [schemaResponse, setSchema] = useState<Schema>()
    const [schemaCategory, setSchemaCategory] = useState('')
    const schema = schemaCategory === draft?.category ? schemaResponse : undefined
    const [preparedFieldsFor, setPreparedFieldsFor] = useState<{id: number; schema: Schema}>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [confirm, setConfirm] = useState<'submit' | 'pay'>()
    const [quote, setQuote] = useState<Quote>()
    const [recovery, setRecovery] = useState('')
    const [trackingUnavailable, setTrackingUnavailable] = useState(false)
    const [assetsRevision, setAssetsRevision] = useState(0)
    const [assetErrors, setAssetErrors] = useState<Record<string, string>>({})
    const [businessesLoading, setBusinessesLoading] = useState(false)
    const [validationMode, setValidationMode] = useState<'draft' | 'publication'>()
    const prepared = useRef<number>()
    const pending = useRef(false)
    const formRef = useRef<HTMLFormElement>(null)
    const row = state?.results.find(item => item.id === activeId)
    const connectionMessage = oauthMessages[params.get('connection') || '']
    const editing = row?.status === 'draft'
    const track = !!row?.post_token && followupStatuses.has(row.status)
    const suggestedCity = !draft?.city ? locationSuggestion(row?.facts?.city, catalog?.cities || []) : undefined
    const officeCity = locationSuggestion(row?.facts?.city, catalog?.cities || [])
    const suggestedDistrict = draft?.city && draft.city === officeCity?.slug && !draft.district
        ? locationSuggestion(row?.facts?.neighborhood, districts) : undefined
    const suggestedFields = draft && row ? fieldSuggestions(schema, row.facts || {}, draft.fields, row.kind) : {}
    const fieldErrors = draft && validationMode ? draftIssues(draft, schema, validationMode === 'publication') : {}
    const assetError = useCallback((key: string, reason?: unknown) => setAssetErrors(previous => ({...previous, [key]: reason ? apiErrorMessage(reason, 'اطلاعات دیوار دریافت نشد؛ دوباره بازخوانی کنید.') : ''})), [])
    useEffect(() => {prepared.current = undefined; setValidationMode(undefined)}, [activeId])
    useEffect(() => {
        if (!row || !draft || draftRecordId !== row.id || !editing || !catalog) return
        if (prepared.current === row.id) return
        prepared.current = row.id
        const city = locationSuggestion(row.facts.city, catalog.cities)
        const category = categorySuggestion(row.kind, row.facts, catalog.categories)
        setDraft(previous => previous && ({...previous, city: previous.city || city?.slug || '', category: previous.category || category?.slug || ''}))
    }, [row, draft, draftRecordId, editing, catalog])
    useEffect(() => {
        if (!row || draftRecordId !== row.id || !schema || !editing) return
        setDraft(previous => {
            if (!previous) return previous
            const fields = fieldSuggestions(schema, row.facts, previous.fields, row.kind)
            return Object.keys(fields).length ? {...previous, fields: {...previous.fields, ...fields}} : previous
        })
        setPreparedFieldsFor({id: row.id, schema})
    }, [row, draftRecordId, schema, editing])
    useEffect(() => {
        if (businesses.length === 1 && editing && draftRecordId === row?.id) setDraft(previous => previous && !previous.business ? {...previous, business: businesses[0].id} : previous)
    }, [businesses, editing, draftRecordId, row?.id])
    const replaceRow = useCallback((updated: Row) => {
        setState(old => old && ({...old, results: [updated, ...old.results.filter(item => item.id !== updated.id)]}))
    }, [])

    const showError = (reason: unknown) => setError(apiErrorMessage(reason, 'عملیات دیوارکوب انجام نشد.'))
    const load = async () => {
        setInitialLoading(true)
        try {
            const {data} = await api.get<Listing>(endpoint)
            setState(data)
        } finally {setInitialLoading(false)}
    }
    useEffect(() => {void load().catch(showError)}, [])
    const storedDraft = row?.draft
    useEffect(() => {setDraft(storedDraft);setDraftRecordId(row?.id)}, [storedDraft, row?.id])
    useEffect(() => {
        setQuote(undefined)
        setRecovery('')
        setTrackingUnavailable(false)
    }, [activeId])
    useEffect(() => {
        if (!track || !state?.connected || !activeId || busy) return
        const controller = new AbortController()
        let checking = false
        let lastAttempt = 0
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
        void refresh()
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
        setRecordsLoading(true); setRecords([]); setRecordsError('')
        const timer = window.setTimeout(() => {
            api.get(kind + '/', {params: {search, page_size: 24, stats: '0'}, signal: controller.signal}).then(response => {
                if (!controller.signal.aborted) setRecords(response.data.data.results)
            }).catch(reason => {if (!controller.signal.aborted) setRecordsError(apiErrorMessage(reason, 'پرونده‌ها دریافت نشدند؛ از بازخوانی استفاده کنید.'))}).finally(() => {if (!controller.signal.aborted) setRecordsLoading(false)})
        }, 220)
        return () => {controller.abort(); window.clearTimeout(timer)}
    }, [kind, search, recordsRevision])
    useEffect(() => {
        if (!state?.configured || !editing) return
        const controller = new AbortController()
        assetError('catalog'); assetError('businesses')
        api.get(endpoint + 'assets/catalog/', {signal: controller.signal}).then(({data}) => {if (!controller.signal.aborted) setCatalog(data)})
            .catch(reason => {if (!controller.signal.aborted) {setCatalog(undefined); assetError('catalog', reason)}})
        if (state.connected) {
            setBusinessesLoading(true)
            api.get(endpoint + 'assets/businesses/', {signal: controller.signal}).then(({data}) => {if (!controller.signal.aborted) setBusinesses(data.businesses)})
                .catch(reason => {if (!controller.signal.aborted) {setBusinesses([]); assetError('businesses', reason)}})
                .finally(() => {if (!controller.signal.aborted) setBusinessesLoading(false)})
        } else {setBusinesses([]); setBusinessesLoading(false)}
        return () => controller.abort()
    }, [state?.configured, state?.connected, editing, assetsRevision, assetError])
    useEffect(() => {
        setSchema(undefined)
        if (!state?.configured || !editing || !draft?.category) return
        const controller = new AbortController()
        const category = draft.category
        assetError('schema')
        api.get(endpoint + 'assets/schema/', {params: {category}, signal: controller.signal}).then(({data}) => {if(!controller.signal.aborted){setSchema(data.schema);setSchemaCategory(category)}})
            .catch(reason => {if (!controller.signal.aborted) assetError('schema', reason)})
        return () => controller.abort()
    }, [state?.configured, editing, draft?.category, assetsRevision, assetError])
    useEffect(() => {
        setDistricts([])
        if (!state?.configured || !editing || !draft?.city) return
        const controller = new AbortController()
        assetError('districts')
        api.get(endpoint + 'assets/districts/', {params: {city: draft.city}, signal: controller.signal}).then(({data}) => {if (!controller.signal.aborted) setDistricts(data.districts)})
            .catch(reason => {if (!controller.signal.aborted) assetError('districts', reason)})
        return () => controller.abort()
    }, [state?.configured, editing, draft?.city, assetsRevision, assetError])

    const run = async (action: () => Promise<void>) => {
        if (pending.current) return
        pending.current = true
        setBusy(true); setError(''); setNotice('')
        try {await action()} catch (reason) {showError(reason)} finally {pending.current = false; setBusy(false)}
    }
    const open = (id: number) => {setPickerExpanded(false);setParams({ad: String(id)})}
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
    const validate = (publication: boolean) => {
        if (!draft || draftRecordId !== row?.id) return false
        setValidationMode(publication ? 'publication' : 'draft')
        const issues = draftIssues(draft, schema, publication)
        if (publication) {
            if (!catalog?.categories.some(option => option.slug === draft.category)) issues.category = 'دسته‌بندی را از فهرست رسمی دیوار انتخاب کنید.'
            if (!catalog?.cities.some(option => option.slug === draft.city)) issues.city = 'شهر را از فهرست رسمی دیوار انتخاب کنید.'
            if (!businesses.some(option => option.id === draft.business)) issues.business = 'کسب‌وکار متعلق به حساب متصل را انتخاب کنید.'
            if (Object.values(assetErrors).some(Boolean)) issues.assets = 'اطلاعات انتشار کامل دریافت نشده است؛ آن را بازخوانی کنید.'
        }
        if (Object.keys(issues).length) {
            setError(Object.values(issues).join(' '))
            window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
            return false
        }
        setError('')
        return true
    }
    const save = async () => {
        if (!row || !draft || !validate(false)) return false
        const {data} = await api.patch<Row>(endpoint + row.id + '/', draft)
        replaceRow(data)
        return true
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
        const problem = fieldErrors['fields.' + name]
        const value = draft?.fields[name]
        const choices = rule.type === 'array' ? rule.items?.enum : rule.enum
        if (rule.type === 'array' && choices) return <Box key={name}>
            <Typography fontWeight={700} variant="body2">{label}</Typography>{problem && <Typography color="error" fontSize={12}>{problem}</Typography>}
            {choices.map((option, index) => <FormControlLabel key={index} label={rule.items?.enumNames?.[index] || String(option)}
                control={<Checkbox disabled={busy} checked={Array.isArray(value) && value.includes(option)} onChange={(_, checked) =>
                    setField(name, checked ? [...(Array.isArray(value) ? value : []), option] : (Array.isArray(value) ? value : []).filter(item => item !== option))}/>}/>)}
        </Box>
        if (rule.type === 'boolean' || choices) {
            const options = choices || [true, false]
            const selected = options.findIndex(item => item === value)
            return <FileInput key={name} disabled={busy} select label={label} size="small" error={!!problem} helperText={problem} required={schema?.required?.includes(name)}
                value={selected < 0 ? '' : String(selected)} onChange={event => setField(name, event.target.value === '' ? '' : options[Number(event.target.value)])}>
                <MenuItem value="">انتخاب کنید</MenuItem>
                {options.map((item, index) => <MenuItem key={index} value={String(index)}>{rule.enumNames?.[index] || (typeof item === 'boolean' ? item ? 'دارد' : 'ندارد' : item)}</MenuItem>)}
            </FileInput>
        }
        const numeric = rule.type === 'integer' || rule.type === 'number' || rule.type === 'float'
        return <FileInput key={name} disabled={busy} label={label} size="small" error={!!problem} helperText={problem} required={schema?.required?.includes(name)}
            type={numeric ? 'number' : 'text'} inputProps={numeric ? {step: rule.type === 'integer' ? 1 : 'any', min: rule.minimum, max: rule.maximum} : undefined}
            value={Array.isArray(value) ? value.join('، ') : value ?? ''}
            onChange={event => {
                const entered = event.target.value
                setField(name, numeric && entered ? Number(entered) : rule.type === 'array' ? entered.split(/[،,]/).map(item=>item.trim()).filter(Boolean) : entered)
            }}/>
    }

    const published = !!row && ['published', 'edit_rejected'].includes(row.status)
    const activeStep = !row ? 0 : editing ? 1 : published ? 3 : 2
    const preview = row && draft ? <AdPreview title={draft.title} description={draft.description} images={draft.images} facts={row.facts} kind={row.kind}/> : null

    return <Box className={`divarkoob-workspace${row ? ' has-active-ad' : ''}`} dir="rtl" sx={surfaceTheme}>
        <EstateHero title="دیوارکوب" description="از پروندهٔ ملکینو تا آگهی دیوار؛ آماده‌سازی، ارسال و پیگیری در یک مسیر" icon={<CampaignOutlined/>}/>
        <Box className="divarkoob-top">
            <Paper variant="outlined" className="divarkoob-surface divarkoob-journey">
                <Typography color="text.secondary">مسیر انتشار آگهی</Typography>
                <Stepper activeStep={activeStep} alternativeLabel>
                    {['انتخاب پرونده', 'آماده‌سازی آگهی', 'ارسال و انتشار'].map(label => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
                </Stepper>
            </Paper>
            <Paper variant="outlined" className="divarkoob-surface divarkoob-connection">
                <Box className="divarkoob-connection-copy">
                    <Box className="divarkoob-section-icon"><LinkRounded/></Box>
                    <Box><Typography fontWeight={800}>اتصال به حساب دیوار</Typography>
                        {state ? <Typography variant="body2" color="text.secondary">{state.connected ? 'حساب دیوار متصل است' : state.configured ? 'با شمارهٔ همراه حساب ملکینو متصل شوید.' : 'آماده‌سازی فعال است؛ اتصال رسمی هنوز راه‌اندازی نشده.'}</Typography> : initialLoading ? <Skeleton width={150}/> : <Typography variant="body2" color="text.secondary">وضعیت اتصال دریافت نشد.</Typography>}
                    </Box>
                </Box>
                {state?.configured && (state.connected ?
                    <Button disabled={busy} size="small" variant="outlined" onClick={()=>run(async()=>{await api.delete(endpoint+'connection/'); await load()})}>قطع اتصال</Button> :
                    <Button disabled={busy} variant="contained" startIcon={<LinkRounded/>} onClick={()=>run(async()=>{const {data}=await api.post(endpoint+'connection/', {}); window.location.assign(data.url)})}>اتصال حساب دیوار</Button>)}
            </Paper>
        </Box>
        {state && !state.configured && <Alert severity="info">پیش‌نویس را آماده کنید. ثبت در دیوار پس از فعال‌سازی اتصال رسمی کنار دیوار در دسترس است.</Alert>}
        {connectionMessage && <Alert severity={params.get('connection')==='connected'?'success':'warning'}>{connectionMessage}</Alert>}
        {error && <Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        {busy && <LinearProgress aria-label="در حال انجام عملیات دیوارکوب" sx={{borderRadius: 2}}/>}
        <Box className="divarkoob-layout">
            <Box component="aside" id="divarkoob-record-picker" className={`divarkoob-sidebar${pickerExpanded?' is-open':''}`} aria-label="پرونده‌ها و آگهی‌های دیوارکوب">
                <Paper variant="outlined" className="divarkoob-surface divarkoob-sidebar-panel">
                    <Box className="divarkoob-side-heading"><Typography component="h2">انتخاب پرونده</Typography><ArticleOutlined color="primary" fontSize="small"/></Box>
                    {params.get('record') && <Button fullWidth variant="contained" sx={{mb:2}} disabled={busy} startIcon={<CloudUploadOutlined/>} onClick={()=>create(Number(params.get('record')))}>آماده‌سازی پروندهٔ انتخاب‌شده</Button>}
                    <FilterPanel onRefresh={()=>setRecordsRevision(value=>value+1)} refreshing={recordsLoading} onReset={()=>{setKind('files');setSearch('')}}>
                        <Stack spacing={2}>
                            <FileInput select label="نوع پرونده" value={kind} onChange={event=>setKind(event.target.value)}><MenuItem value="files">فایل ملکی</MenuItem><MenuItem value="requests">درخواست ملک</MenuItem></FileInput>
                            <FileInput label="جست‌وجوی عنوان پرونده" placeholder="عنوان یا مشخصات پرونده…" value={search} onChange={event=>setSearch(event.target.value)}/>
                        </Stack>
                    </FilterPanel>
                    <Box className="divarkoob-records after-filter" aria-busy={recordsLoading}>
                        {recordsLoading ? [1,2,3].map(key=><Skeleton key={key} variant="rounded" height={74}/>) : recordsError ? <Alert severity="error">{recordsError}</Alert> : records.length ? records.map(record =>
                            <ButtonBase key={record.id} className="divarkoob-record" disabled={busy||!state} aria-pressed={row?.record_id===record.id} onClick={()=>create(record.id)}>
                                <Box className="divarkoob-record-icon">{kind==='files'?<ApartmentRounded fontSize="small"/>:<ArticleOutlined fontSize="small"/>}</Box>
                                <Box className="divarkoob-record-copy"><Typography className="divarkoob-record-title">{record.title || [record.propertyType,record.city].filter(Boolean).join(' · ') || 'پرونده'}</Typography><Typography className="divarkoob-record-meta" color="text.secondary">{kind==='files'?'فایل ملکی':'درخواست ملک'} · {fa(record.id)}</Typography></Box>
                                <ArrowBackRounded sx={{fontSize:16,color:'primary.main',flexShrink:0}}/>
                            </ButtonBase>) : <ListEmptyState compact title="پرونده‌ای پیدا نشد" description="فایل یا درخواست ثبت‌شدهٔ شما در این بخش نمایش داده می‌شود."/>}
                    </Box>
                </Paper>
                <Paper variant="outlined" className="divarkoob-surface divarkoob-sidebar-panel">
                    <Box className="divarkoob-side-heading"><Typography component="h2">آگهی‌های من</Typography>{state && <Chip size="small" label={fa(state.results.length)}/>}</Box>
                    {!state ? initialLoading ? <Skeleton variant="rounded" height={100}/> : <Typography variant="body2" color="text.secondary">اطلاعات آگهی‌ها دریافت نشد.</Typography> : state.results.length ? <Box className="divarkoob-records">
                        {state.results.map(item=><ButtonBase key={item.id} className="divarkoob-record" disabled={busy} aria-pressed={item.id===activeId} onClick={()=>open(item.id)}>
                            <Box className="divarkoob-record-copy"><Typography className="divarkoob-record-title">{item.draft.title}</Typography><ListingStatus status={item.status}/></Box>
                            <ArrowBackRounded sx={{fontSize:16,color:'primary.main',flexShrink:0}}/>
                        </ButtonBase>)}
                    </Box> : <ListEmptyState compact title="هنوز آگهی‌ای آماده نکرده‌اید" description="با انتخاب یک پرونده، اولین پیش‌نویس را بسازید."/>}
                </Paper>
            </Box>
            {!state ? initialLoading ? <Stack spacing={2} aria-label="دریافت اطلاعات دیوارکوب"><Skeleton variant="rounded" height={90}/><Skeleton variant="rounded" height={360}/></Stack> : <ListEmptyState title="اطلاعات دیوارکوب دریافت نشد" description="اتصال را بررسی و دوباره تلاش کنید." action={<Button variant="outlined" disabled={busy} onClick={()=>run(load)}>تلاش مجدد</Button>}/> : !row || !draft ?
                <Paper variant="outlined" className="divarkoob-surface" sx={{p:{xs:2,sm:3}}}>
                    <ListEmptyState title="از پروندهٔ ملکینو شروع کنید" description="یک فایل ملکی یا درخواست ثبت‌شده را انتخاب کنید. عنوان، متن و تصاویر اولیه آماده می‌شوند و پیش از ارسال می‌توانید آن‌ها را بررسی کنید."/>
                    <Stack direction={{xs:'column',sm:'row'}} gap={2.5} sx={{mt:3,p:1}}>
                        {[{icon:<NoteAltRounded/>,title:'متن با لحن شما',copy:'عنوان و توضیحات بر پایهٔ اطلاعات پرونده'}, {icon:<ImageOutlined/>,title:'تصاویر واقعی ملک',copy:'انتخاب و آماده‌سازی عکس‌های ثبت‌شده'}, {icon:<CheckCircleOutlineRounded/>,title:'انتشار با تأیید شما',copy:'ارسال به دیوار و پیگیری وضعیت'}].map(item=><Stack key={item.title} flex={1} gap={1}><Box color="primary.main">{item.icon}</Box><Typography variant="body2" fontWeight={800}>{item.title}</Typography><Typography variant="caption" color="text.secondary" lineHeight={1.9}>{item.copy}</Typography></Stack>)}
                    </Stack>
                </Paper> : <Box component="form" ref={formRef} noValidate className="divarkoob-editor" onSubmit={(event: FormEvent)=>{event.preventDefault(); void run(async()=>{if (await save()) setNotice('پیش‌نویس ذخیره شد.')})}}>
                <Box className="divarkoob-editor-heading">
                    <Box><Typography component="h2" variant="h6" fontWeight={900}>{editing?'پیش‌نویس آگهی':'پیگیری آگهی'}</Typography><Typography variant="body2" color="text.secondary">{row.kind==='file'?'فایل ملکی':'درخواست ملک'} · پروندهٔ {fa(row.record_id)}</Typography></Box>
                    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><ListingStatus status={row.status}/><Button sx={{display:{xs:'inline-flex',md:'none'}}} type="button" size="small" variant="outlined" aria-expanded={pickerExpanded} aria-controls="divarkoob-record-picker" onClick={()=>setPickerExpanded(value=>!value)}>پرونده‌ها و آگهی‌ها</Button></Stack>
                </Box>
                {editing ? <>
                    <EditorSection icon={<NoteAltRounded/>} title="محتوای آگهی" description="لحن را انتخاب کنید و متن آماده‌شده را با سلیقهٔ خودتان نهایی کنید.">
                        <Box><Typography variant="body2" fontWeight={700} sx={{mb:1}}>لحن آگهی</Typography><ToggleButtonGroup className="divarkoob-tone" exclusive value={draft.tone || 'professional'} aria-label="لحن آگهی" disabled={busy} onChange={(_,value)=>{if(value)patch({tone:value})}}>
                            <ToggleButton value="professional"><strong>رسمی و حرفه‌ای</strong><small>شفاف و قابل اعتماد</small></ToggleButton><ToggleButton value="friendly"><strong>صمیمی و روشن</strong><small>ساده و خوش‌خوان</small></ToggleButton><ToggleButton value="concise"><strong>کوتاه و مستقیم</strong><small>تمرکز بر مشخصات</small></ToggleButton>
                        </ToggleButtonGroup></Box>
                        <Box className="divarkoob-copy-tools">
                            <Button disabled={busy} variant="outlined" startIcon={<AutoAwesomeOutlined/>} onClick={()=>run(async()=>{
                                const {data}=await api.post<Pick<Draft,'title'|'description'>>(endpoint+row.id+'/copy/', {tone:draft.tone || 'professional',use_ai:false})
                                patch({title:data.title,description:data.description});setNotice('عنوان و متن با لحن انتخابی از اطلاعات پرونده ساخته شد.')
                            })}>ساخت خودکار عنوان و متن</Button>
                            {state.ai_allowed && state.ai_configured && <Button disabled={busy} startIcon={<AutoAwesomeOutlined/>} onClick={()=>run(async()=>{
                                const {data}=await api.post<Pick<Draft,'title'|'description'>>(endpoint+row.id+'/copy/', {tone:draft.tone || 'professional',use_ai:true})
                                patch({title:data.title,description:data.description});setNotice('پیشنهاد هوش مصنوعی آماده است. متن را بررسی و در صورت نیاز ویرایش کنید.')
                            })}>پیشنهاد با هوش مصنوعی</Button>}
                        </Box>
                        <FileInput required disabled={busy} label="عنوان آگهی" placeholder="عنوانی روشن و کوتاه برای آگهی" value={draft.title} inputProps={{maxLength:100}} error={!!fieldErrors.title} helperText={fieldErrors.title || `${fa(draft.title.length)} از ${fa(100)} نویسه`} onChange={event=>patch({title:event.target.value})}/>
                        <FileInput required disabled={busy} label="توضیحات آگهی" placeholder="مشخصات و توضیحات آگهی…" value={draft.description} inputProps={{maxLength:4000}} multiline minRows={5} error={!!fieldErrors.description} helperText={fieldErrors.description || 'اطلاعات پرونده مبنای متن است؛ محتوای نهایی را پیش از ارسال بررسی کنید.'} onChange={event=>patch({description:event.target.value})}/>
                    </EditorSection>
                    <EditorSection icon={<ImageOutlined/>} title="تصاویر آگهی" description="عکس‌ها از پروندهٔ ملکینو دریافت و هنگام ارسال برای دیوار بهینه می‌شوند." action={<Chip size="small" color="primary" variant="outlined" label={`${fa(draft.images.length)} از ${fa(10)} تصویر`}/>}>
                        {row.photos.length ? <Box className="divarkoob-photos">{row.photos.map((image,index)=><Box component="label" key={image} className={`divarkoob-photo${draft.images.includes(image)?' selected':''}`}>
                            <Box component="img" src={image} alt={'تصویر پرونده '+fa(index+1)} loading="lazy" decoding="async"/>
                            <Box className="divarkoob-photo-caption"><Checkbox size="small" checked={draft.images.includes(image)} inputProps={{'aria-label':'انتخاب تصویر '+fa(index+1)}} disabled={busy||(!draft.images.includes(image)&&draft.images.length>=10)} onChange={(_,checked)=>patch({images:checked?[...draft.images,image]:draft.images.filter(item=>item!==image)})}/><span>تصویر {fa(index+1)}</span></Box>
                        </Box>)}</Box> : <ListEmptyState compact title="این پرونده تصویری ندارد" description="برای افزودن عکس، تصاویر پروندهٔ اصلی را در ملکینو تکمیل کنید."/>}
                    </EditorSection>
                    <EditorSection icon={<LocationOnOutlined/>} title="اطلاعات انتشار در دیوار" description="دسته‌بندی، موقعیت و مشخصات موردنیاز دیوار را تکمیل کنید." action={state.configured && <Button type="button" size="small" disabled={busy} startIcon={<RefreshRounded/>} onClick={() => setAssetsRevision(value => value + 1)}>بازخوانی اطلاعات دیوار</Button>}>
                        {Object.values(assetErrors).filter(Boolean).map((message, index) => <Alert key={index} severity="error">{message}</Alert>)}
                        {catalog ? <Box className="divarkoob-fields">
                            <FileInput select required disabled={busy} error={!!fieldErrors.category} helperText={fieldErrors.category} label="دسته‌بندی در دیوار" value={draft.category || ''} onChange={event=>patch({category:event.target.value,fields:{}})}><MenuItem value="">انتخاب دسته‌بندی</MenuItem>{catalog.categories.map(item=><MenuItem key={item.slug} value={item.slug}>{item.display}</MenuItem>)}</FileInput>
                            <FileInput select required disabled={busy} error={!!fieldErrors.city} helperText={fieldErrors.city} label="شهر در دیوار" value={draft.city || ''} onChange={event=>patch({city:event.target.value,district:''})}><MenuItem value="">انتخاب شهر</MenuItem>{catalog.cities.map(item=><MenuItem key={item.slug} value={item.slug}>{item.display}</MenuItem>)}</FileInput>
                            <FileInput select label="محله در دیوار" disabled={busy||!draft.city} value={districts.some(item => item.slug === draft.district) ? draft.district : ''} onChange={event=>patch({district:event.target.value})}><MenuItem value="">بدون محله</MenuItem>{districts.map(item=><MenuItem key={item.slug} value={item.slug}>{item.display}</MenuItem>)}</FileInput>
                            {state.connected && <FileInput select required disabled={busy || businessesLoading} error={!!fieldErrors.business} helperText={fieldErrors.business || (businessesLoading ? 'در حال دریافت کسب‌وکارها…' : '')} label="کسب‌وکار دیوار" value={businesses.some(item => item.id === draft.business) ? draft.business : ''} onChange={event=>patch({business:event.target.value})}><MenuItem value="">انتخاب کسب‌وکار</MenuItem>{businesses.map(item=><MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}</FileInput>}
                            {Object.entries(schema?.properties || {}).map(([name,rule])=>field(name,rule))}
                        </Box> : state.configured ? !assetErrors.catalog && <Skeleton variant="rounded" height={100}/> : <Typography variant="body2" color="text.secondary">پس از راه‌اندازی اتصال رسمی، دسته‌بندی‌ها و فیلدهای دیوار اینجا نمایش داده می‌شوند.</Typography>}
                        {(suggestedCity || suggestedDistrict || Object.keys(suggestedFields).length > 0) && <Stack direction="row" gap={1} flexWrap="wrap">
                            {suggestedCity && <Button disabled={busy} size="small" variant="outlined" onClick={()=>patch({city:suggestedCity.slug})}>استفاده از شهر پرونده · {suggestedCity.display}</Button>}
                            {suggestedDistrict && <Button disabled={busy} size="small" variant="outlined" onClick={()=>patch({district:suggestedDistrict.slug})}>استفاده از محلهٔ پرونده · {suggestedDistrict.display}</Button>}
                            {Object.keys(suggestedFields).length > 0 && <Button disabled={busy} size="small" variant="outlined" onClick={()=>patch({fields:{...draft.fields,...suggestedFields}})}>استفاده از مشخصات پرونده</Button>}
                        </Stack>}
                        {state.connected && !businessesLoading && !assetErrors.businesses && !businesses.length && <Alert severity="info" action={<Button component="a" href="https://divar.ir/pro/new" target="_blank" rel="noopener noreferrer">ساخت کسب‌وکار</Button>}>برای ارسال، یک کسب‌وکار متعلق به حساب دیوار شما لازم است. پس از ساخت، اطلاعات دیوار را بازخوانی کنید.</Alert>}
                        <Box className="divarkoob-contact-options"><FormControlLabel control={<Checkbox disabled={busy} checked={draft.chat_enabled} onChange={(_,chat_enabled)=>patch({chat_enabled})}/>} label="فعال بودن گفتگو در دیوار"/><FormControlLabel control={<Checkbox disabled={busy} checked={draft.hide_phone} onChange={(_,hide_phone)=>patch({hide_phone})}/>} label="مخفی کردن شمارهٔ دیوار"/></Box>{fieldErrors.contact && <Alert severity="error">{fieldErrors.contact}</Alert>}
                    </EditorSection>
                    <Paper variant="outlined" className="divarkoob-surface divarkoob-submit-bar">
                        <Typography variant="caption" color="text.secondary">ارسال فقط پس از تأیید نهایی شما انجام می‌شود.</Typography>
                        <Box className="divarkoob-submit-actions"><Button type="button" disabled={busy} startIcon={<PreviewOutlined/>} onClick={()=>setPreviewOpen(true)}>پیش‌نمایش آگهی</Button><Button type="submit" disabled={busy} variant="outlined" startIcon={<SaveOutlined/>}>ذخیرهٔ پیش‌نویس</Button><Button type="button" disabled={busy||!state.connected||!draft.category||!draft.city||!draft.business||!schema||businessesLoading||preparedFieldsFor?.id!==row.id||preparedFieldsFor?.schema!==schema} variant="contained" endIcon={<ArrowBackRounded/>} onClick={()=>{if (validate(true)) setConfirm('submit')}}>ارسال به دیوار</Button></Box>
                    </Paper>
                </> : <EditorSection icon={<CampaignOutlined/>} title={draft.title} description="وضعیت ثبت و انتشار این آگهی را از همین‌جا دنبال کنید." action={<Button type="button" startIcon={<PreviewOutlined/>} onClick={()=>setPreviewOpen(true)}>مشاهدهٔ محتوا</Button>}>
                    <Box className="divarkoob-status-banner"><Box className="divarkoob-section-icon">{published?<CheckCircleOutlineRounded/>:row.status==='payment_due'?<PaymentsOutlined/>:<SendRounded/>}</Box><Box><ListingStatus status={row.status}/><Typography variant="body2" color="text.secondary">{published?'دیوار انتشار آگهی را تأیید کرده است. می‌توانید نسخهٔ منتشرشده را مشاهده کنید.':row.status==='payment_due'?'آگهی ثبت شده است. برای تکمیل انتشار، هزینه را بررسی و در دیوار ادامه دهید.':'نتیجهٔ ثبت و بررسی آگهی از دیوار دریافت می‌شود.'}</Typography></Box></Box>
                    {row.reason && <Alert severity="warning">{row.reason}</Alert>}
                    {(row.post_token || row.checked_at) && <Box className="divarkoob-post-info">{row.post_token && <Box><Typography variant="caption">شناسهٔ دیوار</Typography><Typography variant="body2" component="bdi">{row.post_token}</Typography></Box>}{row.checked_at && <Box><Typography variant="caption">آخرین بررسی وضعیت</Typography><Typography variant="body2">{new Date(row.checked_at).toLocaleString('fa-IR')}</Typography></Box>}</Box>}
                    {track && state.connected && <Typography variant="caption" color="text.secondary">{trackingUnavailable?'بررسی خودکار انجام نشد. دوباره تلاش می‌شود.':'در این صفحه، وضعیت آگهی هر ۳۰ ثانیه به‌روز می‌شود.'}</Typography>}
                    {row.status==='payment_unknown' && <Alert severity="warning">نتیجهٔ پرداخت هنوز مشخص نیست. وضعیت را دوباره از دیوار دریافت کنید.</Alert>}
                    <Stack direction="row" gap={1} flexWrap="wrap">
                        {row.status==='payment_due' && <Button disabled={busy||!state.connected} variant="contained" startIcon={<PaymentsOutlined/>} onClick={()=>run(async()=>{const {data}=await api.post<Quote>(endpoint+row.id+'/quote/',{});setQuote(data);setConfirm('pay')})}>مشاهدهٔ هزینهٔ انتشار</Button>}
                        {row.post_token && <Button disabled={busy||!state.connected} onClick={()=>run(()=>operate('status'))} variant="outlined">بررسی وضعیت دیوار</Button>}
                        {row.url && <Button component="a" href={row.url} target="_blank" rel="noopener noreferrer" endIcon={<ArrowBackRounded/>}>مشاهدهٔ آگهی در دیوار</Button>}
                    </Stack>
                    {['submit_unknown','submitting'].includes(row.status) && <Stack spacing={2}><Alert severity="info">ارسال را در «دیوار من» بررسی کنید. اگر آگهی تشکیل شده است، شناسهٔ آن را وارد کنید.</Alert><FileInput label="شناسهٔ آگهی دیوار" value={recovery} onChange={event=>setRecovery(event.target.value)}/><Button disabled={!recovery.trim()||busy||!state.connected} onClick={()=>run(()=>operate('recover',{post_token:recovery.trim()}))}>اتصال آگهی ثبت‌شده</Button></Stack>}
                </EditorSection>}
            </Box>}
        </Box>
        <Dialog className="divarkoob-dialog" sx={surfaceTheme} open={previewOpen} onClose={()=>setPreviewOpen(false)} fullWidth maxWidth="sm">
            <DialogTitle>پیش‌نمایش آگهی</DialogTitle><DialogContent>{preview}</DialogContent><DialogActions><Button onClick={()=>setPreviewOpen(false)}>بازگشت به آگهی</Button></DialogActions>
        </Dialog>
        <Dialog className="divarkoob-dialog" sx={surfaceTheme} open={Boolean(confirm)} onClose={()=>!busy&&setConfirm(undefined)} fullWidth maxWidth="sm">
            <DialogTitle>{confirm==='pay'?'تأیید هزینهٔ انتشار':'تأیید ارسال آگهی'}</DialogTitle>
            <DialogContent>{confirm==='pay'&&quote ? <Stack spacing={2.5}>
                <Box className="divarkoob-payment-amount"><PaymentsOutlined/><Typography variant="body2">هزینهٔ اعلام‌شدهٔ دیوار</Typography><Typography variant="h5">{fa(quote.cost_rials)} ریال</Typography></Box>
                <Typography variant="body2" lineHeight={2}>{quote.payment_mode==='user'?'برای تکمیل هزینه به «دیوار من» هدایت می‌شوید؛ همان آگهی را انتخاب و پرداخت را در دیوار انجام دهید. ملکینو این مبلغ را از شما دریافت نمی‌کند.':'این مبلغ از اعتبار برنامه در کنار دیوار کسر می‌شود و آگهی وارد صف بررسی می‌شود.'}</Typography>
                {!quote.allowed && <Alert severity="warning">مبلغ از سقف اعتبار تعیین‌شده توسط مدیر سامانه بیشتر است.</Alert>}
            </Stack> : <Stack spacing={2}><Typography variant="body2" lineHeight={2}>عنوان، توضیحات، تصاویر انتخابی و مشخصات آگهی به دیوار ارسال می‌شود. ثبت اولیه مرحلهٔ جداگانه‌ای از پرداخت و انتشار است.</Typography>{preview}</Stack>}</DialogContent>
            <DialogActions><Button disabled={busy} onClick={()=>setConfirm(undefined)}>انصراف</Button><Button disabled={busy||(confirm==='pay'&&!quote?.allowed)} variant="contained" endIcon={<ArrowBackRounded/>} onClick={()=>run(async()=>{
                const action=confirm;setConfirm(undefined)
                if(action==='submit'){if (!validate(true) || !await save()) return;await operate('submit',{confirmed:true});setNotice('آگهی در دیوار ثبت شد و در انتظار پرداخت است.')}
                if(action==='pay'&&quote){
                    if(quote.payment_mode==='user'){
                        const {data}=await api.post<{url:string;listing:Row}>(endpoint+row!.id+'/checkout/',{confirmed:true})
                        if(data.listing)replaceRow(data.listing)
                        if(new URL(data.url).origin!=='https://divar.ir')throw Error('آدرس پرداخت دیوار معتبر نیست.')
                        window.location.assign(data.url)
                    }else{await operate('pay',{confirmed:true,cost_rials:quote.cost_rials});setNotice('پرداخت تأیید شد و آگهی برای بررسی دیوار ارسال شد.')}
                }
            })}>{confirm==='pay'?(quote?.payment_mode==='user'?'ادامه در دیوار':'تأیید پرداخت و ارسال برای بررسی'):'تأیید و ارسال'}</Button></DialogActions>
        </Dialog>
    </Box>
}
