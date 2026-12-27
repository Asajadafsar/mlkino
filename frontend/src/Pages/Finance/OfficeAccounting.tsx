import {FormEvent, useCallback, useContext, useEffect, useRef, useState} from 'react'
import {Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Paper, Skeleton, Stack, Tab, Tabs, Typography} from '@mui/material'
import {AddRounded, PaymentsOutlined, ReceiptLongOutlined, AccountBalanceWalletOutlined} from '@mui/icons-material'
import {NumberFormatBase, useNumericFormat} from 'react-number-format'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import DatePickerFilter from '../../Components/Filter/DatePicker'
import FileInput from '../Files/FileInput'
import {dateTime, persianNumber, requestKey, unpack, workflowError} from '../Workflows/workflowClient'
import './officeAccounting.css'

const endpoint = 'workflows/office-accounting/'
type Party = {name: string; phone: string; referrer: string; commission: string}
type Commission = {
    id: number; title: string; expert_id: number; expert_name: string; owner: Party; customer: Party
    amount: string; received: string; outstanding: string; expert_share: string; expert_earned: string
    expert_paid: string; expert_balance: string; owner_received: string; customer_received: string
    receipts: {id: number; amount: string; side: string; date: string; reference: string}[]
    settlements: {id: number; amount: string; date: string; reference: string}[]
}
type Option = {id: number; name: string}
type Result = {results: any[]; total_results: number; summary: Record<string, string>; experts: Option[]; can_manage: boolean}
type Draft = Record<string, any> & {kind: 'commission' | 'expense' | 'receive' | 'settle'; idempotency_key: string}
const emptyParty = (): Party => ({name: '', phone: '', referrer: '', commission: ''})
const currency = (value: string | number | undefined) => `${persianNumber(value ?? '0')} تومان`
const balance = (row: Commission, side: 'owner' | 'customer') => Number(row[side].commission) - Number(row[`${side}_received`])

const normalizeMoneyInput = (value: string) => value
    .replace(/[۰-۹٠-٩]/g, character => String(character.charCodeAt(0) - (character >= '۰' ? 1776 : 1632)))
    .replace(/[−﹣－–—]/g, '-').replace(/٫/g, '.').replace(/٬/g, ',')

function MoneyInput({label, value, onChange, required = false, allowNegative = false, ...props}: {
    label: string; value: string; onChange: (value: string) => void; required?: boolean; helperText?: string; error?: boolean; allowNegative?: boolean
}) {
    const formatting = useNumericFormat({customInput: FileInput, label, value, onValueChange: values => onChange(values.value),
        thousandSeparator: ',', allowNegative, decimalScale: 2, required, inputProps: {inputMode: 'decimal', dir: 'ltr'}, ...props})
    // Normalize equivalent signs/digits before the library strips formatting;
    // otherwise a pasted Unicode minus can silently become a positive amount.
    return <NumberFormatBase {...formatting}
        removeFormatting={(raw, meta) => formatting.removeFormatting!(allowNegative ? normalizeMoneyInput(raw) : raw, meta)}
        isValidInputCharacter={character => formatting.isValidInputCharacter!(allowNegative ? normalizeMoneyInput(character) : character)}
        isCharacterSame={comparison => formatting.isCharacterSame!(allowNegative ? {...comparison,
            currentValue: normalizeMoneyInput(comparison.currentValue), lastValue: normalizeMoneyInput(comparison.lastValue),
            formattedValue: normalizeMoneyInput(comparison.formattedValue)} : comparison)}/>
}

export default function OfficeAccounting() {
    const {user} = useContext(CurrentUserContext)
    const [office, setOffice] = useState(user.role === 'agency' ? String(user.id) : '')
    const [offices, setOffices] = useState<Option[]>([])
    const [view, setView] = useState('commissions'), [search, setSearch] = useState(''), [page, setPage] = useState(1)
    const [result, setResult] = useState<Result>(), [fetching, setBusy] = useState(true), [refresh, setRefresh] = useState(0)
    const [loadedKey, setLoadedKey] = useState('')
    const queryKey = JSON.stringify([office, view, search, page])
    const busy = fetching || (Boolean(office) && loadedKey !== queryKey)
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), [draft, setDraft] = useState<Draft | null>(null)
    const [detail, setDetail] = useState<Commission | null>(null), [saving, setSaving] = useState(false), [formError, setFormError] = useState('')
    const posting = useRef(false)
    const expenseAmount = draft?.kind === 'expense' ? String(draft.amount ?? '') : ''
    const expenseAmountError = !expenseAmount ? '' : expenseAmount.startsWith('-') ? 'مبلغ هزینه نمی‌تواند منفی باشد.' :
        !Number.isFinite(Number(expenseAmount)) ? 'مبلغ هزینه معتبر وارد کنید.' : Number(expenseAmount) <= 0 ? 'مبلغ هزینه باید بیشتر از صفر باشد.' : ''
    const expenseAmountInvalid = draft?.kind === 'expense' && (!expenseAmount || Boolean(expenseAmountError))
    const commissionTotal = Number((Number(draft?.owner?.commission || 0) + Number(draft?.customer?.commission || 0)).toFixed(2))
    const shareValue = draft?.kind === 'commission' ? String(draft.share_value ?? '') : ''
    const shareAmount = Number(shareValue)
    const commissionShareError = !shareValue ? '' : !Number.isFinite(shareAmount) ? 'سهم کارشناس معتبر وارد کنید.' :
        shareAmount < 0 ? 'سهم کارشناس نمی‌تواند منفی باشد.' :
        draft?.share_mode === 'percent' && shareAmount > 100 ? 'سهم کارشناس باید بین ۰ تا ۱۰۰ درصد باشد.' :
        draft?.share_mode === 'amount' && Number.isFinite(commissionTotal) && shareAmount > commissionTotal ? 'سهم ثابت کارشناس نباید از جمع کمیسیون بیشتر باشد.' : ''
    const commissionShareInvalid = draft?.kind === 'commission' && (!shareValue || Boolean(commissionShareError))
    useEffect(() => {
        const controller = new AbortController()
        api.get(endpoint, {params: {options: 'true'}, signal: controller.signal}).then(response => {
            const rows = unpack<{offices: Option[]}>(response).offices
            setOffices(rows)
            setOffice(previous => previous || (rows.length === 1 ? String(rows[0].id) : ''))
            setBusy(false)
        }).catch(failure => {if (!controller.signal.aborted) {setError(workflowError(failure)); setBusy(false)}})
        return () => controller.abort()
    }, [refresh])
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
    const change = (key: string, value: any) => setDraft(previous => previous ? {...previous, [key]: value} : previous)
    const start = (kind: Draft['kind'], row?: Commission) => {
        setFormError(''); setDetail(null)
        setDraft({kind, idempotency_key: requestKey(), title: '', date: '', amount: '', category: '', payee: '', reference: '',
            owner: emptyParty(), customer: emptyParty(), expert_id: '', share_mode: 'percent', share_value: '', side: 'owner', row})
    }
    const save = async (event: FormEvent) => {
        event.preventDefault()
        if (!draft || posting.current || !office || expenseAmountInvalid || commissionShareInvalid) return
        const amount = Number(draft.amount)
        if (draft.kind !== 'commission' && (!Number.isFinite(amount) || amount <= 0)) {setFormError('مبلغ مثبت و معتبر وارد کنید.'); return}
        if (draft.kind === 'commission') {
            if (!draft.expert_id || !draft.owner.name.trim() || !draft.customer.name.trim() || !/^09\d{9}$/.test(draft.owner.phone) || !/^09\d{9}$/.test(draft.customer.phone)) {
                setFormError('نام و موبایل معتبر هر دو طرف و کارشناس پرونده را کامل کنید.'); return
            }
            if (!Number.isFinite(commissionTotal) || commissionTotal <= 0) {setFormError('کمیسیون کل باید مثبت و معتبر باشد.'); return}
        }
        if (draft.kind === 'receive' && amount > balance(draft.row, draft.side)) {setFormError('مبلغ از ماندهٔ این طرف بیشتر است.'); return}
        if (draft.kind === 'settle' && amount > Number(draft.row.expert_balance)) {setFormError('مبلغ از سهم قابل پرداخت کارشناس بیشتر است.'); return}
        let payload: Record<string, any> = {idempotency_key: draft.idempotency_key, date: draft.date || null}
        let path = endpoint
        if (draft.kind === 'commission') payload = {...payload, kind: 'commission', workspace_id: Number(office), title: draft.title,
            owner: {...draft.owner, commission: draft.owner.commission || '0'}, customer: {...draft.customer, commission: draft.customer.commission || '0'},
            expert_id: Number(draft.expert_id), share_mode: draft.share_mode, share_value: draft.share_value}
        else if (draft.kind === 'expense') payload = {...payload, kind: 'expense', workspace_id: Number(office), title: draft.title,
            amount: draft.amount, category: draft.category, payee: draft.payee, reference: draft.reference}
        else {
            path += draft.row.id + '/' + draft.kind + '/'
            payload = {...payload, amount: draft.amount, reference: draft.reference, ...(draft.kind === 'receive' ? {side: draft.side} : {})}
        }
        posting.current = true; setSaving(true); setFormError('')
        try {
            await api.post(path, payload)
            setDraft(null); setDetail(null); setPage(1); setRefresh(value => value + 1)
            setNotice(draft.kind === 'settle' ? 'پرداخت ثبت شد و جمع دریافتی کارشناس به‌روز شد.' : 'عملیات مالی ثبت شد و مانده‌ها به‌روز شدند.')
        } catch (failure) {setFormError(workflowError(failure))}
        finally {posting.current = false; setSaving(false)}
    }
    const managed = result?.can_manage === true
    const selected = draft?.row as Commission | undefined
    return <Box className="office-accounting" dir="rtl">
        <Stack direction={{xs: 'column', sm: 'row'}} sx={{gap: 2, alignItems: {sm: 'center'}, justifyContent: 'space-between'}}>
            <Box><Typography component="h2" variant="h6" fontWeight={800}>حسابداری دفتر</Typography><Typography variant="body2" color="text.secondary">هزینه‌ها، کمیسیون طرفین و دریافتی واقعی کارشناسان</Typography></Box>
            {managed && <Stack direction="row" sx={{gap: 1, flexWrap: 'wrap'}}><Button variant="contained" startIcon={<AddRounded/>} onClick={() => start('commission')}>ثبت کمیسیون</Button><Button variant="outlined" startIcon={<ReceiptLongOutlined/>} onClick={() => start('expense')}>ثبت هزینه</Button></Stack>}
        </Stack>
        {offices.length > 1 && <FileInput select label="دفتر املاک" value={office} onChange={event => {setOffice(event.target.value); setResult(undefined); setPage(1)}}><MenuItem value="">دفتر را انتخاب کنید</MenuItem>{offices.map(row => <MenuItem key={row.id} value={row.id}>{row.name}</MenuItem>)}</FileInput>}
        {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
        {error && <Alert severity="error" action={<Button onClick={() => setRefresh(value => value + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
        {result && <>
            <Typography variant="caption" color="text.secondary">{managed ? 'آمار کل حسابداری دفتر؛ مستقل از فیلتر فهرست' : 'آمار کمیسیون‌های اختصاص‌یافته به شما'}</Typography>
            <Grid container spacing={1.5}>{(managed ? [['received', 'کمیسیون وصول‌شده'], ['expenses', 'هزینه‌های پرداخت‌شده'], ['expert_paid', 'پرداخت به کارشناسان'], ['cash_balance', 'ماندهٔ نقدی این بخش']] : [['expert_share', 'کل سهم توافق‌شده'], ['expert_earned', 'سهم حاصل از وصول'], ['expert_paid', 'جمع دریافتی من'], ['expert_balance', 'ماندهٔ قابل پرداخت']]).map(([key, title]) => <Grid item xs={12} sm={6} lg={3} key={key}><Paper variant="outlined" className="office-accounting-stat"><AccountBalanceWalletOutlined color="primary"/><Typography variant="body2" color="text.secondary">{title}</Typography><Typography fontWeight={900}>{currency(result.summary[key])}</Typography></Paper></Grid>)}</Grid>
        </>}
        <Paper variant="outlined" sx={{borderRadius: 3, p: {xs: 1.5, md: 2}, minWidth: 0}}>
            <Tabs value={view} onChange={(_, value) => {setView(value); setPage(1)}} variant="scrollable" allowScrollButtonsMobile aria-label="بخش‌های حسابداری دفتر" sx={{mb: 2}}><Tab value="commissions" label="پرونده‌های کمیسیون"/>{managed && <Tab value="expenses" label="هزینه‌های دفتر"/>}<Tab value="experts" label="دریافتی کارشناسان"/></Tabs>
            <FilterPanel onRefresh={() => setRefresh(value => value + 1)} refreshing={busy} onReset={() => {setSearch(''); setPage(1)}}>
                <FileInput label="جستجو در حسابداری" placeholder="نام طرفین، معرف، کارشناس یا شرح…" value={search} onChange={event => {setSearch(event.target.value); setPage(1)}}/>
            </FilterPanel>
            {!office ? <ListEmptyState title="دفتر املاک را انتخاب کنید."/> : busy ? <Stack sx={{gap: 2, pt: 2}} aria-label="دریافت حسابداری">{[1, 2, 3].map(key => <Skeleton key={key} variant="rounded" height={120}/>)}</Stack> : error ? null : !result?.results.length ? <ListEmptyState title={view === 'expenses' ? 'هزینه‌ای ثبت نشده است.' : view === 'experts' ? 'هنوز سهمی برای کارشناسان ثبت نشده است.' : 'پروندهٔ کمیسیونی ثبت نشده است.'} description="اطلاعات ثبت‌شده در دفتر در این بخش نمایش داده می‌شود."/> : <Stack sx={{gap: 2, pt: 2}}>
                {result.results.map(row => view === 'commissions' ? <Paper key={row.id} variant="outlined" className="office-commission-card">
                    <Stack direction="row" sx={{gap: 1, justifyContent: 'space-between', flexWrap: 'wrap'}}><Typography component="h3" fontWeight={800}>{row.title}</Typography><Chip size="small" color={Number(row.outstanding) ? 'warning' : 'success'} label={Number(row.outstanding) ? 'دارای مانده' : 'وصول کامل'}/></Stack>
                    <Grid container spacing={2}>{(['owner', 'customer'] as const).map(side => <Grid item xs={12} md={6} key={side}><Box className="office-party-summary"><Typography variant="caption" color="text.secondary">{side === 'owner' ? 'مالک / فروشنده' : 'خریدار / مستأجر'}</Typography><Typography fontWeight={700}>{row[side].name}</Typography><Typography variant="body2" dir="ltr">{row[side].phone}</Typography><Typography variant="body2" color="text.secondary">معرف: {row[side].referrer || 'ثبت نشده'}</Typography><Typography variant="body2">کمیسیون: {currency(row[side].commission)}</Typography><Typography variant="body2" color="success.main">دریافتی: {currency(row[side + '_received'])}</Typography></Box></Grid>)}</Grid>
                    <Stack sx={{gap: .5}}><Typography variant="body2">کارشناس: {row.expert_name} · سهم توافق‌شده: {currency(row.expert_share)}</Typography><Typography variant="body2" color="text.secondary">سهم حاصل از وصول: {currency(row.expert_earned)} · دریافتی واقعی: {currency(row.expert_paid)}</Typography></Stack>
                    <Stack direction="row" sx={{gap: 1, flexWrap: 'wrap'}}><Button onClick={() => setDetail(row)}>جزئیات و گردش‌ها</Button>{managed && <><Button variant="outlined" startIcon={<PaymentsOutlined/>} disabled={Number(row.outstanding) <= 0} onClick={() => start('receive', row)}>ثبت دریافتی طرفین</Button><Button variant="contained" disabled={Number(row.expert_balance) <= 0} onClick={() => start('settle', row)}>پرداخت سهم کارشناس</Button></>}</Stack>
                </Paper> : view === 'expenses' ? <Paper key={row.id} variant="outlined" className="office-expense-row"><Box><Typography fontWeight={800}>{row.title}</Typography><Typography variant="body2" color="text.secondary">{row.category} · دریافت‌کننده: {row.payee || 'ثبت نشده'} · {dateTime(row.date).split('،')[0]}</Typography>{row.reference && <Typography variant="caption">پیگیری: {row.reference}</Typography>}</Box><Typography fontWeight={900}>{currency(row.amount)}</Typography></Paper> : <Paper key={row.id} variant="outlined" className="office-commission-card"><Typography component="h3" fontWeight={800}>{row.name}</Typography><Grid container spacing={2}>{[['share', 'سهم توافق‌شده'], ['earned', 'سهم حاصل از وصول'], ['received', 'جمع دریافتی واقعی'], ['balance', 'ماندهٔ قابل پرداخت']].map(([key, title]) => <Grid item xs={12} sm={6} lg={3} key={key}><Typography variant="caption" color="text.secondary">{title}</Typography><Typography fontWeight={800}>{currency(row[key])}</Typography></Grid>)}</Grid><Typography variant="caption">{persianNumber(row.count)} پروندهٔ کمیسیون</Typography></Paper>)}
            </Stack>}
            {result && result.total_results > 12 && <PanelPagination count={Math.ceil(result.total_results / 12)} page={page} total={result.total_results} pageSize={12} onChange={(_, value) => setPage(value)}/>}
        </Paper>
        <Dialog open={Boolean(draft)} onClose={() => !saving && setDraft(null)} fullWidth maxWidth={draft?.kind === 'commission' ? 'md' : 'sm'} PaperProps={{className: 'finance-dialog'}}>
            <Box component="form" onSubmit={save}><DialogTitle>{draft?.kind === 'commission' ? 'ثبت پروندهٔ کمیسیون' : draft?.kind === 'expense' ? 'ثبت هزینهٔ پرداخت‌شدهٔ دفتر' : draft?.kind === 'receive' ? 'ثبت دریافتی از طرف معامله' : 'ثبت پرداخت به کارشناس'}</DialogTitle><DialogContent><Stack sx={{gap: 2, pt: 1}}>
                {formError && <Alert severity="error">{formError}</Alert>}
                {['commission', 'expense'].includes(draft?.kind || '') && <FileInput required label="شرح" value={draft?.title || ''} onChange={event => change('title', event.target.value)}/>}
                <DatePickerFilter mode="controlled" item={{label: 'تاریخ ثبت (خالی: امروز)'}} value={draft?.date || null} onChange={value => change('date', value?.slice(0, 10) || '')}/>
                {draft?.kind === 'commission' && <>
                    <Alert severity="info">در این مرحله مبلغ تعهد هر طرف ثبت می‌شود. دریافتی واقعی را پس از وصول از دکمهٔ «ثبت دریافتی طرفین» ثبت کنید.</Alert>
                    <Grid container spacing={2}>{(['owner', 'customer'] as const).map(side => <Grid item xs={12} md={6} key={side}><Paper variant="outlined" sx={{p: 2, borderRadius: 3}}><Stack sx={{gap: 2}}><Typography fontWeight={800}>{side === 'owner' ? 'مالک / فروشنده' : 'خریدار / مستأجر'}</Typography>
                        <FileInput required label={side === 'owner' ? 'نام مالک / فروشنده' : 'نام خریدار / مستأجر'} value={draft[side].name} onChange={event => change(side, {...draft[side], name: event.target.value})}/>
                        <FileInput required label={side === 'owner' ? 'موبایل مالک / فروشنده' : 'موبایل خریدار / مستأجر'} value={draft[side].phone} onChange={event => change(side, {...draft[side], phone: event.target.value.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 1776 : 1632)))})} inputProps={{inputMode: 'tel', maxLength: 11, dir: 'ltr'}}/>
                        <FileInput label={side === 'owner' ? 'معرف مالک / فروشنده' : 'معرف خریدار / مستأجر'} value={draft[side].referrer} onChange={event => change(side, {...draft[side], referrer: event.target.value})}/>
                        <MoneyInput label={side === 'owner' ? 'کمیسیون مالک / فروشنده (تومان)' : 'کمیسیون خریدار / مستأجر (تومان)'} value={draft[side].commission} onChange={value => change(side, {...draft[side], commission: value})}/>
                    </Stack></Paper></Grid>)}</Grid>
                    <Grid container spacing={2}><Grid item xs={12} sm={4}><FileInput required select label="کارشناس پرونده" value={draft.expert_id} onChange={event => change('expert_id', event.target.value)}><MenuItem value="">انتخاب کارشناس</MenuItem>{result?.experts.map(row => <MenuItem key={row.id} value={row.id}>{row.name}</MenuItem>)}</FileInput></Grid><Grid item xs={12} sm={4}><FileInput select label="نوع سهم کارشناس" value={draft.share_mode} onChange={event => change('share_mode', event.target.value)}><MenuItem value="percent">درصدی از کل کمیسیون</MenuItem><MenuItem value="amount">مبلغ ثابت</MenuItem></FileInput></Grid><Grid item xs={12} sm={4}><MoneyInput required label={draft.share_mode === 'percent' ? 'سهم کارشناس (درصد)' : 'سهم کارشناس (تومان)'} value={draft.share_value} onChange={value => change('share_value', value)} allowNegative error={Boolean(commissionShareError)} helperText={commissionShareError || (draft.share_mode === 'percent' ? 'مقدار مجاز: ۰ تا ۱۰۰ درصد، با حداکثر دو رقم اعشار.' : 'حداکثر برابر با جمع کمیسیون.')}/></Grid></Grid>
                    <Typography fontWeight={800}>جمع کمیسیون: {currency(Number(draft.owner.commission || 0) + Number(draft.customer.commission || 0))}</Typography>
                </>}
                {draft?.kind === 'expense' && <><FileInput required label="دستهٔ هزینه" placeholder="مثلاً اجاره، قبوض یا تبلیغات" value={draft.category} onChange={event => change('category', event.target.value)}/><FileInput label="دریافت‌کنندهٔ هزینه" value={draft.payee} onChange={event => change('payee', event.target.value)}/></>}
                {draft?.kind === 'receive' && selected && <><Typography>{selected.title}</Typography><FileInput select label="پرداخت‌کننده" value={draft.side} onChange={event => change('side', event.target.value)}><MenuItem value="owner">مالک / فروشنده: {selected.owner.name}</MenuItem><MenuItem value="customer">خریدار / مستأجر: {selected.customer.name}</MenuItem></FileInput><Alert severity="info">ماندهٔ این طرف: {currency(balance(selected, draft.side))}</Alert></>}
                {draft?.kind === 'settle' && selected && <Alert severity="info">{selected.expert_name} · ماندهٔ قابل پرداخت: {currency(selected.expert_balance)}. این ثبت به جمع دریافتی واقعی کارشناس اضافه می‌شود.</Alert>}
                {draft && draft.kind !== 'commission' && <><MoneyInput required label="مبلغ (تومان)" value={draft.amount} onChange={value => change('amount', value)} allowNegative={draft.kind === 'expense'} error={Boolean(expenseAmountError)} helperText={expenseAmountError || undefined}/><FileInput label="شماره پیگیری / مرجع" value={draft.reference} onChange={event => change('reference', event.target.value)}/></>}
                <Alert severity="warning">ثبت نهایی، سند حسابداری قطعی ایجاد می‌کند؛ پیش از تأیید اطلاعات را بررسی کنید.</Alert>
            </Stack></DialogContent><DialogActions><Button disabled={saving} onClick={() => setDraft(null)}>انصراف</Button><Button variant="contained" disabled={saving || expenseAmountInvalid || commissionShareInvalid} type="submit">{saving ? 'در حال ثبت…' : 'ثبت نهایی'}</Button></DialogActions></Box>
        </Dialog>
        <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} fullWidth maxWidth="sm"><DialogTitle>{detail?.title}</DialogTitle><DialogContent><Stack sx={{gap: 2}}>
            <Typography>کارشناس: {detail?.expert_name}</Typography><Typography>کل کمیسیون: {currency(detail?.amount)} · ماندهٔ طرفین: {currency(detail?.outstanding)}</Typography>
            <Typography fontWeight={800}>دریافتی از طرفین</Typography>{detail?.receipts.length ? detail.receipts.map(row => <Typography key={row.id} variant="body2">{row.side === 'owner' ? 'مالک / فروشنده' : 'خریدار / مستأجر'} · {currency(row.amount)} · {dateTime(row.date).split('،')[0]} {row.reference && `· پیگیری ${row.reference}`}</Typography>) : <Typography color="text.secondary">دریافتی ثبت نشده است.</Typography>}
            <Typography fontWeight={800}>پرداخت‌های کارشناس</Typography>{detail?.settlements.length ? detail.settlements.map(row => <Typography key={row.id} variant="body2">{currency(row.amount)} · {dateTime(row.date).split('،')[0]} {row.reference && `· پیگیری ${row.reference}`}</Typography>) : <Typography color="text.secondary">پرداختی ثبت نشده است.</Typography>}
            <Alert severity="info">سهم قابل پرداخت متناسب با کمیسیون وصول‌شده محاسبه می‌شود؛ جمع دریافتی فقط شامل پرداخت‌های ثبت‌شده به کارشناس است.</Alert>
        </Stack></DialogContent><DialogActions><Button onClick={() => setDetail(null)}>بستن</Button></DialogActions></Dialog>
    </Box>
}
