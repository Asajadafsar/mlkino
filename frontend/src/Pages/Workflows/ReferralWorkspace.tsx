import {Fragment, useContext, useEffect, useRef, useState, type CSSProperties} from 'react'
import {Link, useParams, useSearchParams} from 'react-router-dom'
import {Alert, Autocomplete, Avatar, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, MenuItem, Paper, Skeleton, Stack, TableCell, TextField, Typography, useMediaQuery, useTheme} from '@mui/material'
import {AltRouteOutlined, ArrowBackRounded, ApartmentOutlined, CheckRounded, CloseRounded, HistoryRounded, LocationOnOutlined, PersonOutlineRounded, ScheduleRounded, SearchRounded, SettingsOutlined, SwapHorizRounded} from '@mui/icons-material'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {useViewMode} from '../../Core/useViewMode'
import {PageHero} from '../../Components/Workspace/PageHero'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import {CustomTable} from '../../Components/Table/CustomTable'
import {dateTime, persianNumber, unpack, workflowError} from './workflowClient'
import {referralColors, referralDeadline, referralEvents, referralExpired, referralLocation, referralStatus, referralStatuses, type Referral, type ReferralResult} from './referralPresentation'
import styles from './referralWorkspace.module.css'

const endpoint = 'workflows/assignments/'
const pageSize = 12
const columns = [['property', 'پرونده'], ['expert', 'مسئول رسیدگی'], ['status', 'وضعیت'], ['deadline', 'مهلت پاسخ'], ['actions', 'عملیات']].map(([name, label]) => ({name, label, sortable: false}))
const positive = (value: string | null) => value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined
type Expert = {id: number; full_name?: string; first_name?: string; last_name?: string; phone?: string}
const expertName = (expert: Expert) => expert.full_name || [expert.first_name, expert.last_name].filter(Boolean).join(' ') || expert.phone || `کارشناس ${persianNumber(expert.id)}`

function Status({row}: {row: Referral}) {
    return <Chip size="small" variant="outlined" color={referralColors[row.status] || 'default'} label={referralStatus(row.status)}/>
}

export function ReferralWorkspace() {
    const {user} = useContext(CurrentUserContext), admin = user.role === 'superadmin'
    const {settings} = usePanelSettings()
    const theme = useTheme(), mobile = useMediaQuery(theme.breakpoints.down('sm'))
    const [params, setParams] = useSearchParams(), route = useParams<{id: string}>()
    const search = (params.get('search') || '').slice(0, 200)
    const status = referralStatuses.some(([key]) => key === params.get('status')) ? params.get('status')! : ''
    const kind = ['file', 'request'].includes(params.get('kind') || '') ? params.get('kind')! : ''
    const source = ['landing', 'panel'].includes(params.get('source') || '') ? params.get('source')! : ''
    const referral = positive(route.id || params.get('referral')), page = positive(params.get('page')) || 1
    const [view, setView] = useViewMode('referrals', 'card')
    const [data, setData] = useState<ReferralResult>(), [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState(''), [actionError, setActionError] = useState(''), [notice, setNotice] = useState('')
    const [attempt, setAttempt] = useState(0), [now, setNow] = useState(Date.now)
    const [detail, setDetail] = useState<Referral | null>(null)
    const [decision, setDecision] = useState<{row: Referral; value: 'accept' | 'reject'} | null>(null)
    const [publish, setPublish] = useState(false), [saving, setSaving] = useState(false), pending = useRef(false)
    const [refer, setRefer] = useState<Referral | null>(null), [expert, setExpert] = useState<Expert | null>(null)
    const [expertSearch, setExpertSearch] = useState(''), [experts, setExperts] = useState<Expert[]>([])
    const [expertsLoading, setExpertsLoading] = useState(false), [expertError, setExpertError] = useState(''), [expertAttempt, setExpertAttempt] = useState(0)
    const colors = {'--ref-primary': theme.palette.primary.main, '--ref-surface': theme.palette.background.paper, '--ref-background': theme.palette.background.default, '--ref-text': theme.palette.text.primary, '--ref-muted': theme.palette.text.secondary, '--ref-line': theme.palette.divider} as CSSProperties
    const query = new URLSearchParams({page: String(page), page_size: String(pageSize), ...(search ? {search} : {}), ...(status ? {status} : {}), ...(kind ? {kind} : {}), ...(source ? {source} : {}), ...(referral ? {referral: String(referral)} : {})}).toString()

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 15000)
        return () => window.clearInterval(timer)
    }, [])
    useEffect(() => {
        const controller = new AbortController()
        setLoading(true); setLoadError(''); setData(undefined)
        const timer = setTimeout(() => {
            api.get(endpoint + '?' + query, {signal: controller.signal}).then(response => {
                if (!controller.signal.aborted) setData(unpack<ReferralResult>(response))
            }).catch(reason => {if (!controller.signal.aborted) setLoadError(workflowError(reason))})
                .finally(() => {if (!controller.signal.aborted) setLoading(false)})
        }, 200)
        return () => {clearTimeout(timer); controller.abort()}
    }, [query, attempt])
    useEffect(() => {
        if (!data) return
        const last = Math.max(1, Math.ceil(data.total_results / pageSize))
        if (page > last) {
            const next = new URLSearchParams(params)
            next.set('page', String(last))
            setParams(next, {replace: true})
        }
    }, [data, page, params, setParams])
    const referId = refer?.id
    useEffect(() => {
        if (!admin || !referId) return
        const controller = new AbortController()
        setExpertsLoading(true); setExpertError(''); setExperts([])
        const timer = setTimeout(() => {
            const query = new URLSearchParams({group: 'expert', page_size: '100', search: expertSearch})
            api.get('users/?' + query, {signal: controller.signal}).then(response => {
                if (!controller.signal.aborted) setExperts(unpack<{results: Expert[]}>(response).results)
            }).catch(reason => {if (!controller.signal.aborted) setExpertError(workflowError(reason))})
                .finally(() => {if (!controller.signal.aborted) setExpertsLoading(false)})
        }, 200)
        return () => {clearTimeout(timer); controller.abort()}
    }, [admin, referId, expertSearch, expertAttempt])

    const changeFilters = (values: Record<string, string>) => {
        const next = new URLSearchParams(params)
        Object.entries(values).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key))
        if (!('page' in values)) next.delete('page')
        setDetail(null); setParams(next, {replace: true})
    }
    const reset = () => {setDetail(null); setParams({}, {replace: true})}
    const act = async (row: Referral, action: 'accept' | 'reject' | 'refer') => {
        if (pending.current) return
        if (action === 'refer' && (!admin || !expert)) return
        if (action !== 'refer' && (!row.can_accept || referralExpired(row, Date.now()))) return
        pending.current = true; setSaving(true); setActionError(''); setNotice('')
        try {
            const payload = action === 'refer' ? {expert_id: expert!.id} : {decision: action, ...(action === 'accept' ? {publish: publish && user.permissions?.can_publish !== false} : {})}
            const response = await api.post(`${endpoint}${row.id}/${action === 'refer' ? 'refer' : 'respond'}/`, payload)
            const updated = unpack<Referral>(response)
            setDetail(current => current?.id === row.id ? updated : current)
            setDecision(null); setRefer(null)
            setNotice(action === 'accept' ? 'پرونده با موفقیت پذیرفته شد.' : action === 'reject' ? 'پاسخ شما ثبت شد و پرونده برای بررسی بعدی ارسال شد.' : 'ارجاع به کارشناس مقصد ثبت شد.')
            setAttempt(value => value + 1)
        } catch (reason) {setActionError(workflowError(reason)); setAttempt(value => value + 1)}
        finally {pending.current = false; setSaving(false)}
    }
    const openDecision = (row: Referral, value: 'accept' | 'reject') => {setPublish(false); setActionError(''); setDecision({row, value})}
    const openRefer = (row: Referral) => {setExpert(null); setExpertSearch(''); setActionError(''); setRefer(row)}
    const actions = (row: Referral) => <Stack direction="row" flexWrap="wrap" gap={1}>
        {row.can_accept && <Button variant="contained" disableElevation size="small" startIcon={<CheckRounded/>} disabled={saving || referralExpired(row, now)} onClick={() => openDecision(row, 'accept')}>پذیرش پرونده</Button>}
        <Button size="small" variant="outlined" onClick={() => setDetail(row)}>جزئیات ارجاع</Button>
    </Stack>
    const rows = data?.results || []
    const selected = rows.find(row => row.id === detail?.id) || detail
    const clearDetailFilter = () => {const next = new URLSearchParams(params); next.delete('referral'); next.delete('page'); setParams(next, {replace: true})}
    return <Box className={styles.workspace} style={colors} dir="rtl">
        <PageHero title="سیستم ارجاع" description={user.role === 'user' ? 'وضعیت بررسی ملک‌ها و درخواست‌های خود را از ثبت تا پذیرش مسئول پرونده دنبال کنید.' : 'کارتابل فایل‌ها و درخواست‌های ارجاع‌شده؛ بررسی، پذیرش و پیگیری مسئول هر پرونده در یک مسیر مشخص.'} illustration="/assets/estate-hero-v1.webp"
            action={admin && settings.features['routing-settings'] !== false ? <Button component={Link} to="/routing-settings" variant="contained" disableElevation startIcon={<SettingsOutlined/>}>تنظیمات توزیع</Button> : undefined}/>
        <FilterPanel onRefresh={() => setAttempt(value => value + 1)} refreshing={loading || saving} onReset={reset} view={{value: view, onChange: value => setView(value as 'card' | 'list')}}>
            <div className={styles.filters}>
                <TextField size="small" label="جستجوی ارجاع‌ها" placeholder="عنوان ملک، شهر یا نام کارشناس" value={search} inputProps={{maxLength: 200}} onChange={event => changeFilters({search: event.target.value})} InputProps={{startAdornment: <InputAdornment position="start"><SearchRounded/></InputAdornment>}}/>
                <TextField size="small" select label="وضعیت ارجاع" value={status} onChange={event => changeFilters({status: event.target.value})}><MenuItem value="">همه وضعیت‌ها</MenuItem>{referralStatuses.map(([value, name]) => <MenuItem key={value} value={value}>{name}</MenuItem>)}</TextField>
                <TextField size="small" select label="نوع پرونده" value={kind} onChange={event => changeFilters({kind: event.target.value})}><MenuItem value="">همه پرونده‌ها</MenuItem><MenuItem value="file">فایل ملکی</MenuItem><MenuItem value="request">درخواست ملک</MenuItem></TextField>
                <TextField size="small" select label="محل ثبت" value={source} onChange={event => changeFilters({source: event.target.value})}><MenuItem value="">همه مبداها</MenuItem><MenuItem value="landing">سایت عمومی</MenuItem><MenuItem value="panel">پنل</MenuItem></TextField>
            </div>
        </FilterPanel>
        {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
        {(loadError || (!decision && !refer && actionError)) && <Alert severity="error">{loadError || actionError}</Alert>}
        <div className={styles.inboxHeading}><div><AltRouteOutlined/><Typography component="h2" fontSize={17} fontWeight={800}>کارتابل ارجاع‌ها</Typography>{data && <Chip size="small" label={`${persianNumber(data.total_results)} نتیجه`}/>}</div><Typography color="text.secondary" fontSize={12}>اطلاعات پرونده بر اساس سطح دسترسی شما نمایش داده می‌شود.</Typography></div>
        {referral && <Alert severity="info" action={route.id ? <Button component={Link} to="/assignments">همه ارجاع‌ها</Button> : <Button onClick={clearDetailFilter}>همه ارجاع‌ها</Button>}>نمایش ارجاع شمارهٔ {persianNumber(referral)}</Alert>}
        {loading ? <div className={styles.cards} role="status" aria-label="دریافت ارجاع‌ها">{[1, 2, 3].map(key => <Skeleton key={key} variant="rounded" height={250}/>)}</div> : !loadError && rows.length === 0 ? <ListEmptyState title="ارجاعی برای نمایش وجود ندارد" description="پس از ثبت و ارجاع پرونده، وضعیت بررسی آن را اینجا می‌بینید. اگر فیلتر دارید، آن را پاک کنید." action={(search || status || kind || source || params.get('referral')) && !route.id ? <Button onClick={reset}>نمایش همه ارجاع‌ها</Button> : undefined}/> : rows.length > 0 && <>
            {view === 'card' ? <div className={styles.cards}>{rows.map(row => <Paper component="article" variant="outlined" key={row.id} className={styles.card}>
                <div className={styles.cardTop}><span><AltRouteOutlined/>ارجاع {persianNumber(row.id)}</span><Status row={row}/></div>
                <div className={styles.property}><span className={styles.propertyIcon}><ApartmentOutlined/></span><div><Typography component="h3" fontSize={16} fontWeight={800}>{row.property_title || 'پرونده ملکی'}</Typography><Typography color="text.secondary" fontSize={11}>{row.property_kind === 'request' ? 'درخواست ملک' : 'فایل ملکی'} · شناسهٔ پرونده {persianNumber(row.property_id)}</Typography></div></div>
                <div className={styles.location}><LocationOnOutlined/><Typography fontSize={12}>{referralLocation(row) || 'موقعیت ثبت نشده است'}</Typography></div>
                <div className={styles.facts}><span>{row.property_type || 'نوع ملک ثبت نشده'}</span><span>{row.contract_type || 'نوع معامله ثبت نشده'}</span></div>
                <div className={styles.owner}><Avatar sx={{width: 34, height: 34, bgcolor: 'action.hover', color: 'primary.main'}}><PersonOutlineRounded fontSize="small"/></Avatar><div><small>مسئول رسیدگی</small><strong>{row.expert_name || 'تعیین نشده'}</strong>{row.office_name && <small>{row.office_name}</small>}</div><span className={styles.attempt}>نوبت {persianNumber(row.attempt)}</span></div>
                <div className={styles.deadline} data-expired={referralExpired(row, now)}><ScheduleRounded fontSize="small"/><span>{referralDeadline(row, now)}</span></div>
                <div className={styles.cardActions}>{actions(row)}</div>
            </Paper>)}</div> : <Box className={styles.listWrap}><CustomTable title="ارجاع" resource="assignments" ariaLabel="فهرست ارجاع‌ها" rows={rows.map(row => ({...row, _id: row.id}))} count={data!.total_results} headCells={columns} loading={false} params={{}} setParams={() => undefined} handleSort={() => undefined} getList={() => undefined} noPagination noDelete noEdit
                tableBodyCells={rows.map(row => <Fragment key={row.id}>
                    <TableCell sx={{minWidth: 200}}><Typography fontSize={13} fontWeight={800}>{row.property_title}</Typography><Typography fontSize={11} color="text.secondary">{referralLocation(row) || 'موقعیت ثبت نشده'} · {row.property_kind === 'request' ? 'درخواست ملک' : 'فایل ملکی'}</Typography></TableCell>
                    <TableCell><Typography fontSize={12}>{row.expert_name || 'تعیین نشده'}</Typography><Typography fontSize={11} color="text.secondary">{row.office_name}</Typography></TableCell>
                    <TableCell><Status row={row}/></TableCell><TableCell sx={{minWidth: 170}}><Typography fontSize={12}>{referralDeadline(row, now)}</Typography></TableCell><TableCell sx={{minWidth: 190}}>{actions(row)}</TableCell>
                </Fragment>)}/></Box>}
            <PanelPagination total={data!.total_results} pageSize={pageSize} count={Math.ceil(data!.total_results / pageSize)} page={page} itemLabel="ارجاع" disabled={saving} onChange={(_, value) => changeFilters({page: String(value)})}/>
        </>}
        <Dialog open={!!selected} onClose={() => setDetail(null)} fullWidth maxWidth="md" fullScreen={mobile} PaperProps={{style: colors}} aria-labelledby="referral-detail-title">
            <DialogTitle id="referral-detail-title"><Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}><span>جزئیات ارجاع {selected && persianNumber(selected.id)}</span><IconButton aria-label="بستن جزئیات" onClick={() => setDetail(null)}><CloseRounded/></IconButton></Stack></DialogTitle>
            <DialogContent>{selected && <Stack gap={2.5} className={styles.detail}>
                <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center"><Status row={selected}/><Typography component="h2" fontSize={19} fontWeight={800}>{selected.property_title}</Typography></Stack>
                <div className={styles.detailFacts}>{[['نوع پرونده', selected.property_kind === 'request' ? 'درخواست ملک' : 'فایل ملکی'], ['موقعیت', referralLocation(selected)], ['مسئول رسیدگی', selected.expert_name], ['دفتر املاک', selected.office_name], ['نوع ملک', selected.property_type], ['نوع معامله', selected.contract_type], ['زمان ثبت ارجاع', dateTime(selected.created_at)], ['پایان مهلت پاسخ', dateTime(selected.expires_at)]].map(([title, value]) => <div key={title}><small>{title}</small><strong>{value || 'ثبت نشده'}</strong></div>)}</div>
                {selected.can_open_property ? <Button component={Link} to={`/${selected.property_kind === 'request' ? 'requests' : 'files'}?detail=${selected.property_id}`} variant="outlined" endIcon={<ArrowBackRounded/>}>مشاهده پرونده ملکی</Button> : <Alert severity="info">اطلاعات خصوصی این پرونده پیش از پذیرش نمایش داده نمی‌شود.</Alert>}
                <section><Typography component="h3" fontSize={15} fontWeight={800} mb={2}><HistoryRounded sx={{verticalAlign: 'middle', ml: 1}}/>مسیر و تاریخچه پرونده</Typography>{selected.history?.length ? <ol className={styles.timeline}>{[...selected.history].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((event, index) => <li key={index}><strong>{referralEvents[event.event] || 'اطلاعات پرونده به‌روزرسانی شد'}</strong><small>{dateTime(event.created_at)}{event.actor_id ? ` · کاربر ${persianNumber(event.actor_id)}` : ' · سامانه'}</small></li>)}</ol> : <ListEmptyState compact title="تاریخچه‌ای برای این پرونده ثبت نشده است" description="رویدادهای جدید پرونده پس از ثبت در این بخش نمایش داده می‌شوند."/>}</section>
                {selected.can_accept && <Stack gap={1}><Typography color="text.secondary" fontSize={12}>{referralDeadline(selected, now)}</Typography><Stack direction="row" flexWrap="wrap" gap={1}><Button variant="contained" disabled={saving || referralExpired(selected, now)} onClick={() => openDecision(selected, 'accept')}>پذیرش پرونده</Button>{selected.status === 'pending' && <Button color="error" variant="outlined" disabled={saving || referralExpired(selected, now)} onClick={() => openDecision(selected, 'reject')}>رد و ارجاع بعدی</Button>}</Stack></Stack>}
                {admin && !['accepted', 'cancelled'].includes(selected.status) && <Button variant="outlined" startIcon={<SwapHorizRounded/>} disabled={saving} onClick={() => openRefer(selected)}>ارجاع به کارشناس دیگر</Button>}
            </Stack>}</DialogContent>
            <DialogActions><Button onClick={() => setDetail(null)}>بستن</Button></DialogActions>
        </Dialog>
        <Dialog open={!!decision} onClose={() => !saving && setDecision(null)} fullWidth maxWidth="sm" aria-labelledby="referral-decision-title"><DialogTitle id="referral-decision-title">{decision?.value === 'accept' ? 'پذیرش پرونده' : 'رد و ارجاع بعدی'}</DialogTitle><DialogContent><Stack gap={2} mt={1}>
            <Typography fontWeight={800}>{decision?.row.property_title}</Typography><Typography color="text.secondary" fontSize={13}>{decision?.value === 'accept' ? 'با پذیرش، مسئولیت رسیدگی به پرونده به حساب یا دفتر شما منتقل می‌شود.' : 'با رد این نوبت، پرونده طبق تنظیمات توزیع به مرحلهٔ بعد می‌رود.'}</Typography>
            {decision?.value === 'accept' && user.permissions?.can_publish !== false && <FormControlLabel control={<Checkbox checked={publish} onChange={event => setPublish(event.target.checked)} disabled={saving}/>} label="پس از پذیرش، پرونده منتشر شود"/>}
            {actionError && <Alert severity="error">{actionError}</Alert>}
        </Stack></DialogContent><DialogActions><Button disabled={saving} onClick={() => setDecision(null)}>انصراف</Button><Button variant="contained" color={decision?.value === 'reject' ? 'error' : 'primary'} disabled={saving || !decision || referralExpired(decision.row, now)} onClick={() => decision && act(decision.row, decision.value)}>{saving ? 'در حال ثبت…' : 'تأیید و ثبت پاسخ'}</Button></DialogActions></Dialog>
        {admin && <Dialog open={!!refer} onClose={() => !saving && setRefer(null)} fullWidth maxWidth="sm" aria-labelledby="referral-refer-title"><DialogTitle id="referral-refer-title">ارجاع به کارشناس</DialogTitle><DialogContent><Stack gap={2} mt={1}><Typography fontWeight={800}>{refer?.property_title}</Typography>
            <Autocomplete options={experts} value={expert} onChange={(_, value) => setExpert(value)} getOptionLabel={expertName} isOptionEqualToValue={(option, value) => option.id === value.id} filterOptions={values => values} loading={expertsLoading} loadingText="در حال دریافت کارشناسان…" noOptionsText="کارشناسی پیدا نشد؛ نام یا شماره را جستجو کنید." disabled={saving} onInputChange={(_, value, reason) => {if (reason === 'input' || reason === 'clear') setExpertSearch(value.slice(0, 200))}} renderInput={props => <TextField {...props} label="کارشناس مقصد" placeholder="جستجوی نام یا شماره کارشناس"/>}/>
            {expertError && <Alert severity="error" action={<Button onClick={() => setExpertAttempt(value => value + 1)}>تلاش مجدد</Button>}>{expertError}</Alert>}
            <Typography color="text.secondary" fontSize={12}>پرونده باید قابل ارجاع و کارشناس مقصد باید برای دریافت آن واجد شرایط باشد.</Typography>{actionError && <Alert severity="error">{actionError}</Alert>}
        </Stack></DialogContent><DialogActions><Button disabled={saving} onClick={() => setRefer(null)}>انصراف</Button><Button variant="contained" disabled={saving || !expert || !!expertError} onClick={() => refer && act(refer, 'refer')}>{saving ? 'در حال ارجاع…' : 'ثبت ارجاع'}</Button></DialogActions></Dialog>}
    </Box>
}
