import {FormEvent, useCallback, useContext, useEffect, useRef, useState} from 'react'
import {Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Paper, Skeleton, Stack, Tab, Tabs, Typography} from '@mui/material'
import {AddRounded, PaymentsOutlined, ReceiptLongOutlined, AccountBalanceWalletOutlined} from '@mui/icons-material'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import {Link} from 'react-router-dom'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import DatePickerFilter from '../../Components/Filter/DatePicker'
import FileInput from '../Files/FileInput'
import {dateTime, persianNumber, requestKey, unpack, workflowError} from '../Workflows/workflowClient'
import './officeAccounting.css'
import MoneyInput from './MoneyInput'
import OfficeShareEditor, {prepareShares} from './OfficeShareEditor'
import {distributionPreview, exactCurrency, moneyCents, type Allocation} from './officeDistribution'
import AllocationSummary from './AllocationSummary'

const endpoint = 'workflows/office-accounting/'
type Party = {name: string; phone: string; referrer: string; commission: string; due?:string; tax?:string}
type Commission = {
    transfers?:any[];allocations?: Allocation[]; distribution_version?: number; tax_mode?: 'included'|'added'; id: number; title: string; expert_id: number; expert_name: string; owner: Party; customer: Party
    amount: string; received: string; outstanding: string; expert_share: string; expert_earned: string
    expert_paid: string; expert_balance: string; owner_received: string; customer_received: string
    receipts: {id: number; amount: string; side: string; date: string; reference: string}[]
    settlements: {id:number;amount:string;date:string;reference:string;name?:string;allocation_key?:string}[]
}
type Option = {id: number; name: string}
type Result = {results: any[]; total_results: number; summary: Record<string, string>; experts: Option[]; partner_offices?:Option[]; tax_mode?:'included'|'added'; can_manage: boolean}
type Draft = Record<string, any> & {kind: 'commission' | 'expense' | 'income' | 'receive' | 'settle' | 'transfer'; idempotency_key: string}
const emptyParty = (): Party => ({name: '', phone: '', referrer: '', commission: ''})
const currency = exactCurrency
const balance = (row: Commission, side: 'owner' | 'customer') => Number(row[side].due ?? row[side].commission) - Number(row[`${side}_received`])

export default function OfficeAccounting() {
    const {user} = useContext(CurrentUserContext)
    const [office, setOffice] = useState(user.role === 'agency' ? String(user.id) : '')
    const [offices, setOffices] = useState<Option[]>([])
    const [view, setView] = useState('commissions'), [search, setSearch] = useState(''), [page, setPage] = useState(1)
    const [result, setResult] = useState<Result>(), [fetching, setBusy] = useState(true), [refresh, setRefresh] = useState(0)
    const [loadedKey, setLoadedKey] = useState('')
    const queryKey = JSON.stringify([user.id,user.role,office,view,search,page])
    const busy = fetching || (Boolean(office) && loadedKey !== queryKey)
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), [draft, setDraft] = useState<Draft | null>(null)
    const [detail, setDetail] = useState<Commission | null>(null), [saving, setSaving] = useState(false), [formError, setFormError] = useState('')
    const posting = useRef(false)
    const expenseAmount = draft && draft.kind!=='commission' ? String(draft.amount ?? '') : ''
    const expenseAmountError = !expenseAmount ? '' : expenseAmount.startsWith('-') ? (draft?.kind==='income'?'مبلغ ورودی نمی‌تواند منفی باشد.':draft?.kind==='expense'?'مبلغ هزینه نمی‌تواند منفی باشد.':'مبلغ نمی‌تواند منفی باشد.') :
        !Number.isFinite(Number(expenseAmount)) ? 'مبلغ هزینه معتبر وارد کنید.' : Number(expenseAmount) <= 0 ? 'مبلغ هزینه باید بیشتر از صفر باشد.' : ''
    const expenseAmountInvalid = draft && draft.kind!=='commission' && (!expenseAmount || Boolean(expenseAmountError)||moneyCents(expenseAmount)===null)
    const commissionTotal = Number((Number(draft?.owner?.commission || 0) + Number(draft?.customer?.commission || 0)).toFixed(2))
    const shareValue = draft?.kind === 'commission' ? String(draft.share_value ?? '') : ''
    const shareAmount = Number(shareValue)
    const commissionShareError = !shareValue ? '' : !Number.isFinite(shareAmount) ? 'سهم کارشناس معتبر وارد کنید.' :
        shareAmount < 0 ? 'سهم کارشناس نمی‌تواند منفی باشد.' :
        draft?.share_mode === 'percent' && shareAmount > 100 ? 'سهم کارشناس باید بین ۰ تا ۱۰۰ درصد باشد.' :
        draft?.share_mode === 'amount' && moneyCents(shareValue)!==null && moneyCents(draft.owner?.commission||'0')!==null && moneyCents(draft.customer?.commission||'0')!==null && moneyCents(shareValue)!>moneyCents(draft.owner?.commission||'0')!+moneyCents(draft.customer?.commission||'0')! ? 'سهم ثابت کارشناس نباید از جمع کمیسیون بیشتر باشد.' : ''
    const commissionShareInvalid = draft?.kind === 'commission' && ((!!draft.expert_id||!!shareValue) && (!draft.expert_id || !shareValue || Boolean(commissionShareError)))
    const shareDraft = draft?.kind==='commission' ? prepareShares(draft) : {rows:[],error:''}
    const preview = draft?.kind==='commission' ? distributionPreview(draft.owner.commission,draft.customer.commission,shareDraft.rows,result?.tax_mode||'included') : undefined
    const transferInvalid=draft?.kind==='transfer'&&(!draft.reason.trim()||Number(draft.amount)>Number(draft.source?.balance)||draft.source?.key===(draft.target_kind==='office'?'office':draft.target_kind+':'+draft.target_id)||(draft.target_kind!=='office'&&!draft.target_id))
    const allocationInvalid = draft?.kind==='commission' && Boolean(shareDraft.error||preview?.error||!preview?.total||moneyCents(preview.total)===BigInt(0))
    useEffect(() => {
        const controller = new AbortController()
        api.get(endpoint, {params: {options: 'true'}, signal: controller.signal}).then(response => {
            if(controller.signal.aborted)return
            const rows = unpack<{offices: Option[]}>(response).offices
            setOffices(rows)
            setOffice(previous => previous || (rows.length === 1 ? String(rows[0].id) : ''))
            setBusy(false)
        }).catch(failure => {if (!controller.signal.aborted) {setError(workflowError(failure)); setBusy(false)}})
        return () => controller.abort()
    }, [refresh,user.id,user.role])
    const load = useCallback(async (signal: AbortSignal) => {
        if (!office) return
        setBusy(true); setError('')
        try {
            const response = await api.get(endpoint, {params: {workspace_id: office, view, search, page, page_size: 12}, signal})
            if (!signal.aborted) setResult(unpack<Result>(response))
        } catch (failure) {if (!signal.aborted) setError(workflowError(failure))}
        finally {if (!signal.aborted) {setBusy(false); setLoadedKey(queryKey)}}
    }, [office, view, search, page, queryKey])
    useEffect(() => {
        const controller = new AbortController(), timer = setTimeout(() => {void load(controller.signal)}, 200)
        return () => {clearTimeout(timer); controller.abort()}
    }, [load, refresh])
    const change = (key: string, value: any) => {setFormError('');setDraft(previous => previous ? {...previous, [key]: value} : previous)}
    const start = (kind: Draft['kind'], row?: Commission, source?:Allocation) => {
        setFormError(''); setDetail(null)
        setDraft({kind, idempotency_key: requestKey(), title: '', date: '', amount: '', category: '', payee: '', reference: '',
            owner: emptyParty(), customer: emptyParty(), expert_id: '', share_mode: 'percent', share_value: '', extra_shares:[], tax_value:'', tax_mode_input:'percent', office_auto:true, office_mode:'amount', office_value:'', side:'owner', source, target_kind:'office',target_id:'',reason:'',allocation_key:row?.allocations?.find(a=>a.can_settle&&Number(a.balance)>0)?.key||'', row})
    }
    const save = async (event: FormEvent) => {
        event.preventDefault()
        if (!draft || posting.current || !office || expenseAmountInvalid || commissionShareInvalid || allocationInvalid || transferInvalid) return
        const amount = Number(draft.amount)
        if (draft.kind !== 'commission' && (!Number.isFinite(amount) || amount <= 0)) {setFormError('مبلغ مثبت و معتبر وارد کنید.'); return}
        if (draft.kind === 'commission') {
            if ([draft.owner,draft.customer].some(party=>(Number(party.commission)>0&&!party.name.trim()) || ((Number(party.commission)>0||party.phone)&&!/^09\d{9}$/.test(party.phone)))) {
                setFormError('برای طرف دارای کمیسیون، نام و موبایل معتبر را کامل کنید.'); return
            }
            if (!Number.isFinite(commissionTotal) || commissionTotal <= 0) {setFormError('کمیسیون کل باید مثبت و معتبر باشد.'); return}
        }
        if (draft.kind === 'receive' && amount > balance(draft.row, draft.side)) {setFormError('مبلغ از ماندهٔ این طرف بیشتر است.'); return}
        if (draft.kind === 'settle' && amount > Number(draft.row.allocations?.find((a:Allocation)=>a.key===draft.allocation_key)?.balance ?? draft.row.expert_balance)) {setFormError('مبلغ از سهم قابل پرداخت کارشناس بیشتر است.'); return}
        if(draft.kind==='transfer'&&(amount>Number(draft.source?.balance)||!draft.reason.trim())){setFormError('علت را وارد کنید؛ مبلغ کسر باید در حد سهم وصول‌شده و پرداخت‌نشده باشد.');return}
        let payload: Record<string, any> = {idempotency_key: draft.idempotency_key, date: draft.date || null}
        let path = endpoint
        if (draft.kind === 'commission') payload = {...payload, kind: 'commission', workspace_id: Number(office), title: draft.title,
            owner: {...draft.owner, commission: draft.owner.commission || '0'}, customer: {...draft.customer, commission: draft.customer.commission || '0'},
            allocations: shareDraft.rows, expected_tax_mode:result?.tax_mode||'included'}
        else if (draft.kind === 'expense'||draft.kind === 'income') payload = {...payload, kind:draft.kind, workspace_id: Number(office), title: draft.title,
            amount: draft.amount, category: draft.category, payee: draft.payee, reference: draft.reference}
        else if(draft.kind==='transfer'){path+=draft.row.id+'/transfer/';payload={idempotency_key:draft.idempotency_key,source_key:draft.source.key,target_kind:draft.target_kind,...(draft.target_kind!=='office'?{target_id:Number(draft.target_id)}:{}),amount:draft.amount,reason:draft.reason}}
        else {
            path += draft.row.id + '/' + draft.kind + '/'
            payload = {...payload, amount: draft.amount, reference: draft.reference, ...(draft.kind === 'receive' ? {side: draft.side} : draft.row.allocations ? {allocation_key:draft.allocation_key} : {})}
        }
        posting.current = true; setSaving(true); setFormError('')
        try {
            await api.post(path, payload)
            setDraft(null); setDetail(null); setPage(1); setRefresh(value => value + 1)
            setNotice(draft.kind === 'settle' ? 'پرداخت ثبت شد و جمع دریافتی کارشناس به‌روز شد.' : 'عملیات مالی ثبت شد و مانده‌ها به‌روز شدند.')
        } catch (failure) {setFormError(workflowError(failure))}
        finally {posting.current = false; setSaving(false)}
    }
    const managed = result?.can_manage === true && !busy
    const selected = draft?.row as Commission | undefined
    return <Box className="office-accounting" dir="rtl">
        <Button component={Link} to="/commission-agreements" sx={{alignSelf:'flex-start'}}>توافق و تاریخچهٔ کمیسیون</Button>
        <Stack direction={{xs: 'column', sm: 'row'}} sx={{gap: 2, alignItems: {sm: 'center'}, justifyContent: 'space-between'}}>
            <Box><Typography component="h2" variant="h6" fontWeight={800}>حسابداری دفتر</Typography><Typography variant="body2" color="text.secondary">ورودی و هزینهٔ روزانه، کمیسیون طرفین و سهم دریافت‌کنندگان</Typography></Box>
            {managed && <Stack direction="row" sx={{gap: 1, flexWrap: 'wrap'}}><Button variant="contained" startIcon={<AddRounded/>} onClick={() => start('commission')}>ثبت کمیسیون</Button><Button variant="outlined" startIcon={<PaymentsOutlined/>} onClick={() => start('income')}>ثبت ورودی مالی</Button><Button variant="outlined" startIcon={<ReceiptLongOutlined/>} onClick={() => start('expense')}>ثبت هزینه</Button></Stack>}
        </Stack>
        {offices.length > 1 && <FileInput select label="دفتر املاک" value={office} onChange={event => {setOffice(event.target.value);setResult(undefined);setDraft(null);setDetail(null);setSearch('');setPage(1)}}><MenuItem value="">دفتر را انتخاب کنید</MenuItem>{offices.map(row => <MenuItem key={row.id} value={row.id}>{row.name}</MenuItem>)}</FileInput>}
        {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
        {error && <Alert severity="error" action={<Button onClick={() => setRefresh(value => value + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
        {result && !busy && <>
            <Typography variant="caption" color="text.secondary">{managed ? 'آمار کل حسابداری دفتر؛ مستقل از فیلتر فهرست' : 'آمار کمیسیون‌های اختصاص‌یافته به شما'}</Typography>
            <Grid container spacing={1.5}>{(managed ? [['received','وصول از طرفین'],['incomes','سایر ورودی‌های مالی'],['expenses','هزینه‌های پرداخت‌شده'],['shares_paid','جمع پرداخت سهم‌ها'],['office_earned','سهم دفتر از وصول'],['tax_balance','ماندهٔ مالیات از وصول'],['partner_office_balance','ماندهٔ دفاتر همکار'],['cash_balance','ماندهٔ نقدی این بخش']] : [['expert_share', 'کل سهم توافق‌شده'], ['expert_earned', 'سهم حاصل از وصول'], ['expert_paid', 'جمع دریافتی من'], ['expert_balance', 'ماندهٔ قابل پرداخت']]).map(([key, title]) => <Grid item xs={12} sm={6} lg={3} key={key}><Paper variant="outlined" className="office-accounting-stat"><AccountBalanceWalletOutlined color="primary"/><Typography variant="body2" color="text.secondary">{title}</Typography><Typography fontWeight={900}>{currency(result.summary[key])}</Typography></Paper></Grid>)}</Grid>
        </>}
        <Paper variant="outlined" sx={{borderRadius: 3, p: {xs: 1.5, md: 2}, minWidth: 0}}>
            <Tabs value={view} onChange={(_, value) => {setView(value); setPage(1)}} variant="scrollable" allowScrollButtonsMobile aria-label="بخش‌های حسابداری دفتر" sx={{mb: 2}}><Tab value="commissions" label="پرونده‌های کمیسیون"/>{managed && <Tab value="expenses" label="هزینه‌های دفتر"/>}{managed&&<Tab value="incomes" label="ورودی‌های مالی"/>}<Tab value="experts" label="دریافتی کارشناسان"/></Tabs>
            <FilterPanel onRefresh={() => setRefresh(value => value + 1)} refreshing={busy} onReset={() => {setSearch(''); setPage(1)}}>
                <FileInput label="جستجو در حسابداری" placeholder="نام طرفین، معرف، کارشناس یا شرح…" value={search} onChange={event => {setSearch(event.target.value); setPage(1)}}/>
            </FilterPanel>
            {!office ? <ListEmptyState title="دفتر املاک را انتخاب کنید."/> : busy ? <Stack sx={{gap: 2, pt: 2}} aria-label="دریافت حسابداری">{[1, 2, 3].map(key => <Skeleton key={key} variant="rounded" height={120}/>)}</Stack> : error ? null : !result?.results.length ? <ListEmptyState title={view === 'expenses' ? 'هزینه‌ای ثبت نشده است.' : view==='incomes'?'ورودی مالی ثبت نشده است.': view === 'experts' ? 'هنوز سهمی برای کارشناسان ثبت نشده است.' : 'پروندهٔ کمیسیونی ثبت نشده است.'} description="اطلاعات ثبت‌شده در دفتر در این بخش نمایش داده می‌شود."/> : <Stack sx={{gap: 2, pt: 2}}>
                {result.results.map(row => view === 'commissions' ? <Paper key={row.id} variant="outlined" className="office-commission-card">
                    <Stack direction="row" sx={{gap: 1, justifyContent: 'space-between', flexWrap: 'wrap'}}><Typography component="h3" fontWeight={800}>{row.title}</Typography><Chip size="small" color={Number(row.outstanding) ? 'warning' : 'success'} label={Number(row.outstanding) ? 'دارای مانده' : 'وصول کامل'}/></Stack>
                    <Grid container spacing={2}>{(['owner', 'customer'] as const).filter(side=>row[side].name||Number(row[side].commission)||Number(row[side+'_received'])).map(side => <Grid item xs={12} md={6} key={side}><Box className="office-party-summary"><Typography variant="caption" color="text.secondary">{side === 'owner' ? 'مالک / فروشنده' : 'خریدار / مستأجر'}</Typography><Typography fontWeight={700}>{row[side].name}</Typography><Typography variant="body2" dir="ltr">{row[side].phone}</Typography><Typography variant="body2" color="text.secondary">معرف: {row[side].referrer || 'ثبت نشده'}</Typography><Typography variant="body2">کمیسیون: {currency(row[side].commission)}</Typography>{Number(row[side].tax)>0&&<Typography variant="body2">مالیات افزوده: {currency(row[side].tax)} · تعهد کل: {currency(row[side].due)}</Typography>}<Typography variant="body2" color="success.main">دریافتی: {currency(row[side + '_received'])}</Typography></Box></Grid>)}</Grid>
                    {row.allocations?<AllocationSummary allocations={row.allocations} compact/>:<Stack sx={{gap: .5}}><Typography variant="body2">کارشناس: {row.expert_name} · سهم توافق‌شده: {currency(row.expert_share)}</Typography><Typography variant="body2" color="text.secondary">سهم حاصل از وصول: {currency(row.expert_earned)} · دریافتی واقعی: {currency(row.expert_paid)}</Typography></Stack>}
                    <Stack direction="row" sx={{gap: 1, flexWrap: 'wrap'}}><Button onClick={() => setDetail(row)}>جزئیات و گردش‌ها</Button>{managed && <><Button variant="outlined" startIcon={<PaymentsOutlined/>} disabled={Number(row.outstanding) <= 0} onClick={() => start('receive', row)}>ثبت دریافتی طرفین</Button><Button variant="contained" disabled={row.allocations?!row.allocations.some((a:Allocation)=>a.can_settle&&Number(a.balance)>0):Number(row.expert_balance)<=0} onClick={() => start('settle', row)}>{row.allocations?'ثبت پرداخت سهم':'پرداخت سهم کارشناس'}</Button></>}</Stack>
                </Paper> : ['expenses','incomes'].includes(view) ? <Paper key={row.id} variant="outlined" className="office-expense-row"><Box><Typography fontWeight={800}>{row.title}</Typography><Typography variant="body2" color="text.secondary">{row.category} · طرف حساب: {row.payee || 'ثبت نشده'} · {dateTime(row.date).split('،')[0]}</Typography>{row.reference && <Typography variant="caption">پیگیری: {row.reference}</Typography>}</Box><Typography fontWeight={900}>{currency(row.amount)}</Typography></Paper> : <Paper key={row.id} variant="outlined" className="office-commission-card"><Typography component="h3" fontWeight={800}>{row.name}</Typography><Grid container spacing={2}>{[['share', 'سهم توافق‌شده'], ['earned', 'سهم حاصل از وصول'], ['received', 'جمع دریافتی واقعی'], ['balance', 'ماندهٔ قابل پرداخت']].map(([key, title]) => <Grid item xs={12} sm={6} lg={3} key={key}><Typography variant="caption" color="text.secondary">{title}</Typography><Typography fontWeight={800}>{currency(row[key])}</Typography></Grid>)}</Grid><Typography variant="caption">{persianNumber(row.count)} پروندهٔ کمیسیون</Typography></Paper>)}
            </Stack>}
            {result && result.total_results > 12 && <PanelPagination count={Math.ceil(result.total_results / 12)} page={page} total={result.total_results} pageSize={12} onChange={(_, value) => setPage(value)}/>}
        </Paper>
        <Dialog open={Boolean(draft)} onClose={() => !saving && setDraft(null)} fullWidth maxWidth={draft?.kind === 'commission' ? 'md' : 'sm'} PaperProps={{className: 'finance-dialog'}}>
            <Box component="form" onSubmit={save} sx={{display:'flex',flexDirection:'column',minHeight:0,flex:'1 1 auto',overflow:'hidden'}}><DialogTitle>{draft?.kind === 'commission' ? 'ثبت پروندهٔ کمیسیون' : draft?.kind === 'expense' ? 'ثبت هزینهٔ پرداخت‌شدهٔ دفتر' : draft?.kind==='income'?'ثبت ورودی مالی دفتر':draft?.kind==='transfer'?'کسر و انتقال سهم': draft?.kind === 'receive' ? 'ثبت دریافتی از طرف معامله' : 'ثبت پرداخت به کارشناس'}</DialogTitle><DialogContent><Stack component="fieldset" disabled={saving} sx={{gap:2,pt:1,pb:0,px:0,m:0,border:0,minWidth:0}}>
                {formError && <Alert severity="error" action={<Button disabled={saving} onClick={()=>{setFormError('');setRefresh(v=>v+1)}}>بازخوانی</Button>}>{formError}</Alert>}
                {['commission', 'expense', 'income'].includes(draft?.kind || '') && <FileInput required label="شرح" value={draft?.title || ''} onChange={event => change('title', event.target.value)}/>}
                {draft?.kind!=='transfer'&&<DatePickerFilter mode="controlled" item={{label: 'تاریخ ثبت (خالی: امروز)'}} value={draft?.date || null} onChange={value => change('date',value?.slice(0,10)||'')}/>}
                {draft?.kind === 'commission' && <>
                    <Alert severity="info">در این مرحله مبلغ تعهد هر طرف ثبت می‌شود. دریافتی واقعی را پس از وصول از دکمهٔ «ثبت دریافتی طرفین» ثبت کنید.</Alert>
                    <Grid container spacing={2}>{(['owner', 'customer'] as const).map(side => <Grid item xs={12} md={6} key={side}><Paper variant="outlined" sx={{p: 2, borderRadius: 3}}><Stack sx={{gap: 2}}><Typography fontWeight={800}>{side === 'owner' ? 'مالک / فروشنده' : 'خریدار / مستأجر'}</Typography>
                        <FileInput required={Number(draft[side].commission)>0} label={side === 'owner' ? 'نام مالک / فروشنده' : 'نام خریدار / مستأجر'} value={draft[side].name} onChange={event => change(side, {...draft[side], name: event.target.value})}/>
                        <FileInput required={Number(draft[side].commission)>0} label={side === 'owner' ? 'موبایل مالک / فروشنده' : 'موبایل خریدار / مستأجر'} value={draft[side].phone} onChange={event => change(side, {...draft[side], phone: event.target.value.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 1776 : 1632)))})} inputProps={{inputMode: 'tel', maxLength: 11, dir: 'ltr'}}/>
                        <FileInput label={side === 'owner' ? 'معرف مالک / فروشنده' : 'معرف خریدار / مستأجر'} value={draft[side].referrer} onChange={event => change(side, {...draft[side], referrer: event.target.value})}/>
                        <MoneyInput label={side === 'owner' ? 'کمیسیون مالک / فروشنده (تومان)' : 'کمیسیون خریدار / مستأجر (تومان)'} value={draft[side].commission} onChange={value => change(side, {...draft[side], commission: value})} allowNegative helperText="خالی: کمیسیون این طرف صفر است."/>
                    </Stack></Paper></Grid>)}</Grid>
                    <OfficeShareEditor draft={draft} change={change} experts={result?.experts||[]} partners={result?.partner_offices||[]} taxMode={result?.tax_mode||'included'} shareError={commissionShareError}/>
                    <Typography fontWeight={800}>جمع کمیسیون: {currency(preview?.total)}</Typography>
                </>}
                {draft && ['expense','income'].includes(draft.kind) && <><FileInput required label={draft.kind==='income'?'دستهٔ ورودی':'دستهٔ هزینه'} placeholder={draft.kind==='income'?'مثلاً خدمات دفتر یا برگشت هزینه':'مثلاً اجاره، قبوض یا تبلیغات'} value={draft.category} onChange={event => change('category', event.target.value)}/><FileInput label={draft.kind==='income'?'پرداخت‌کنندهٔ ورودی':'دریافت‌کنندهٔ هزینه'} value={draft.payee} onChange={event => change('payee', event.target.value)}/></>}
                {draft?.kind==='transfer'&&<><Alert severity="info">مبدأ: {draft.source?.name} · ماندهٔ مجاز: {currency(draft.source?.balance)}. این عملیات سهم وصول‌شده و پرداخت‌نشده را منتقل می‌کند؛ وجه نقد و تعهد طرفین تغییر نمی‌کنند.</Alert><FileInput select label="انتقال به" value={draft.target_kind} onChange={e=>{change('target_kind',e.target.value);change('target_id','')}}><MenuItem value="office">دفتر اصلی</MenuItem><MenuItem value="expert">کارشناس دفتر</MenuItem><MenuItem value="partner_office">دفتر املاک همکار</MenuItem></FileInput>{draft.target_kind!=='office'&&<FileInput select required label="دریافت‌کنندهٔ انتقال" value={draft.target_id} onChange={e=>change('target_id',e.target.value)}><MenuItem value="">انتخاب کنید</MenuItem>{(draft.target_kind==='expert'?result?.experts:result?.partner_offices)?.map(e=><MenuItem key={e.id} value={e.id}>{e.name}</MenuItem>)}</FileInput>}<FileInput required label="علت کسر و انتقال" value={draft.reason} onChange={e=>change('reason',e.target.value)} multiline minRows={2} inputProps={{maxLength:500}}/></>}
                {draft?.kind === 'receive' && selected && <><Typography>{selected.title}</Typography><FileInput select label="پرداخت‌کننده" value={draft.side} onChange={event => change('side', event.target.value)}><MenuItem value="owner">مالک / فروشنده: {selected.owner.name}</MenuItem><MenuItem value="customer">خریدار / مستأجر: {selected.customer.name}</MenuItem></FileInput><Alert severity="info">ماندهٔ این طرف: {currency(balance(selected, draft.side))}</Alert></>}
                {draft?.kind==='settle'&&selected?.allocations&&<FileInput select label="دریافت‌کنندهٔ سهم" value={draft.allocation_key} onChange={event=>change('allocation_key',event.target.value)}><MenuItem value="">انتخاب دریافت‌کننده</MenuItem>{selected.allocations.filter(a=>a.can_settle).map(a=><MenuItem key={a.key} value={a.key}>{a.name} · {currency(a.balance)}</MenuItem>)}</FileInput>}
                {draft?.kind === 'settle' && selected && <Alert severity="info">{selected.allocations?.find(a=>a.key===draft?.allocation_key)?.name||selected.expert_name} · ماندهٔ قابل پرداخت: {currency(selected.allocations?.find(a=>a.key===draft?.allocation_key)?.balance??selected.expert_balance)}. این ثبت به جمع دریافتی واقعی کارشناس اضافه می‌شود.</Alert>}
                {draft && draft.kind !== 'commission' && <><MoneyInput required label="مبلغ (تومان)" value={draft.amount} onChange={value => change('amount', value)} allowNegative error={Boolean(expenseAmountError)} helperText={expenseAmountError || undefined}/>{draft.kind!=='transfer'&&<FileInput label="شماره پیگیری / مرجع" value={draft.reference} onChange={event => change('reference',event.target.value)}/>}</>}
                <Alert severity="warning">ثبت نهایی، سند حسابداری قطعی ایجاد می‌کند؛ پیش از تأیید اطلاعات را بررسی کنید.</Alert>
            </Stack></DialogContent><DialogActions><Button disabled={saving} onClick={() => setDraft(null)}>انصراف</Button><Button variant="contained" disabled={saving || expenseAmountInvalid || commissionShareInvalid || allocationInvalid || transferInvalid} type="submit">{saving ? 'در حال ثبت…' : 'ثبت نهایی'}</Button></DialogActions></Box>
        </Dialog>
        <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} fullWidth maxWidth="md"><DialogTitle>{detail?.title}</DialogTitle><DialogContent><Stack sx={{gap: 2}}>
            {detail?.allocations?<AllocationSummary allocations={detail.allocations} onTransfer={managed?a=>start('transfer',detail,a):undefined}/>:<Typography>کارشناس: {detail?.expert_name}</Typography>}<Typography>کل کمیسیون: {currency(detail?.amount)} · ماندهٔ طرفین: {currency(detail?.outstanding)}</Typography>
            {detail&&'transfers' in detail&&Array.isArray(detail.transfers)&&detail.transfers.length>0&&<Stack spacing={1}><Typography fontWeight={800}>سوابق کسر و انتقال</Typography>{detail.transfers.map((t:any)=><Paper key={t.id} variant="outlined" sx={{p:1.5,borderRadius:2}}><Typography variant="body2">{t.source_name} ← {t.target_name} · {currency(t.amount)}</Typography><Typography variant="caption">{dateTime(t.created_at)} · علت: {t.reason}</Typography></Paper>)}</Stack>}
            <Typography fontWeight={800}>دریافتی از طرفین</Typography>{detail?.receipts.length ? detail.receipts.map(row => <Typography key={row.id} variant="body2">{row.side === 'owner' ? 'مالک / فروشنده' : 'خریدار / مستأجر'} · {currency(row.amount)} · {dateTime(row.date).split('،')[0]} {row.reference && `· پیگیری ${row.reference}`}</Typography>) : <Typography color="text.secondary">دریافتی ثبت نشده است.</Typography>}
            <Typography fontWeight={800}>پرداخت سهم‌ها</Typography>{detail?.settlements.length ? detail.settlements.map(row => <Typography key={row.id} variant="body2">{row.name||''} · {currency(row.amount)} · {dateTime(row.date).split('،')[0]} {row.reference && `· پیگیری ${row.reference}`}</Typography>) : <Typography color="text.secondary">پرداختی ثبت نشده است.</Typography>}
            <Alert severity="info">سهم قابل پرداخت متناسب با کمیسیون وصول‌شده محاسبه می‌شود؛ جمع دریافتی فقط شامل پرداخت‌های ثبت‌شده به کارشناس است.</Alert>
        </Stack></DialogContent><DialogActions><Button onClick={() => setDetail(null)}>بستن</Button></DialogActions></Dialog>
    </Box>
}
