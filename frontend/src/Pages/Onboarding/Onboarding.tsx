import {CommissionAgreements, CommissionOfferCard} from '../Finance/CommissionAgreements'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {FormEvent, useCallback, useContext, useEffect, useRef, useState} from 'react'
import {Alert, Avatar, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Paper, Skeleton, Stack, Tab, Tabs, Typography, useTheme, Step, StepLabel, Stepper, useMediaQuery} from '@mui/material'
import {Link, useLocation, useSearchParams} from 'react-router-dom'
import {useSelector} from 'react-redux'
import PersonAddAltRounded from '@mui/icons-material/PersonAddAltRounded'
import StorefrontRounded from '@mui/icons-material/StorefrontRounded'
import CheckRounded from '@mui/icons-material/CheckRounded'
import SearchRounded from '@mui/icons-material/SearchRounded'
import SendOutlined from '@mui/icons-material/SendOutlined'
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import EditOutlined from '@mui/icons-material/EditOutlined'
import CloseRounded from '@mui/icons-material/CloseRounded'
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined'
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {useRealtime} from '../../Core/RealtimeContext'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import api from '../../Core/Request'
import {selectRole, UserRole} from '../../redux/RoleSlice'
import {alpha} from '@mui/material/styles'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded'
import {PageHero} from '../../Components/Workspace/PageHero'
import FileInput from '../Files/FileInput'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import {ActivityAreas, ApplicationHeading, ChoiceChips, DocumentUpload, ExpertiseFields, OfficeIdentity, PlanCards, PlanComparison, SectionTitle} from './ApplicationDesign'
import {Application, Office, WorkflowState, applicationNames, date, number, profileLabels, statuses} from './workflowTypes'
import OfficeLocation from './OfficeLocation'
import OfficeHandovers from './OfficeHandovers'
import OfficeReopenings from './OfficeReopenings'
import {ReviewApplicant, type Applicant} from '../Profile/ReviewApplicant'
import ReviewDocuments from './ReviewDocuments'
import DemoCheckout from './DemoCheckout'
import './onboarding.css'

const applicationsUrl = ACCOUNTS_URL + '/role-applications/'
const paymentMessages = {
    verified: {severity: 'success', text: 'پرداخت در زیبال تأیید و برای بررسی اشتراک ثبت شد.'},
    incomplete: {severity: 'warning', text: 'پرداخت کامل نشد. می‌توانید دوباره به درگاه بروید.'},
    retry: {severity: 'warning', text: 'نتیجهٔ پرداخت هنوز دریافت نشده است. گزینهٔ بررسی دوباره را بزنید.'},
    review: {severity: 'warning', text: 'پرداخت نیاز به بررسی پشتیبانی دارد.'},
} as const
const promotionUrl = ACCOUNTS_URL + '/office-promotions/'
const fieldErrors = (value: unknown): string => {
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value.map(fieldErrors).filter(Boolean).join(' ')
    if (value && typeof value === 'object') return Object.entries(value).map(([key, entry]) => (profileLabels[key] ? profileLabels[key] + ': ' : '') + fieldErrors(entry)).join(' ')
    return ''
}
const statusColors = {approved: 'success', rejected: 'error', pending: 'warning', await_pay: 'info', fix: 'warning'} as const
const Status = ({status}: {status: Application['status']}) => <Chip className={'workflow-status status-' + status} size="small" color={statusColors[status]} variant="outlined" label={statuses[status]}/>

export default function Onboarding() {
    const {user} = useContext(CurrentUserContext)
    const theme = useTheme()
    const mobile = useMediaQuery('(max-width: 800px)')
    const {lastEvent, pendingRoleReviews, refreshRoleReviews} = useRealtime()
    const sessionRole = useSelector(selectRole)
    const role = (user.role as UserRole | undefined) || sessionRole
    const paused = role === UserRole.EXPERT && !!user.office_paused
    const roleName = role === UserRole.EXPERT ? 'کارشناس' : role === UserRole.AGENCY ? 'املاکی' : 'کاربر عادی'
    const [params] = useSearchParams()
    const {hash} = useLocation()
    const entry = params.get('request')
    const linkedApplication = Number(params.get('application')) || undefined
    const paymentStatus = paymentMessages[params.get('payment') as keyof typeof paymentMessages]
    const canApply = (kind: string) => kind === 'expert'
        ? role === UserRole.USER || role === UserRole.AGENCY || paused
        : role === UserRole.USER || (role === UserRole.EXPERT && !paused)
    const [mode, setMode] = useState<'expert' | 'office' | 'upgrade' | null>((entry === 'expert' || entry === 'office') && canApply(entry) ? entry : null)
    const [section, setSection] = useState(role === UserRole.AGENCY || role === UserRole.SUPERADMIN ? 'reviews' : linkedApplication ? 'history' : 'account')
    const [state, setState] = useState<WorkflowState>()
    const resolvedOwnLink = useRef<number>()
    useEffect(() => {
        if (hash === '#office-reopenings' && role === UserRole.SUPERADMIN) setSection('reopenings')
    }, [hash, role])
    useEffect(() => {
        if (!linkedApplication) resolvedOwnLink.current = undefined
        if (linkedApplication && state?.own.some(row => row.id === linkedApplication) && resolvedOwnLink.current !== linkedApplication) {
            resolvedOwnLink.current = linkedApplication
            setSection(role === UserRole.AGENCY ? 'account' : 'history')
        }
    }, [linkedApplication, state, role])
    const [busy, setBusy] = useState(true)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [code, setCode] = useState('')
    const [office, setOffice] = useState<Office>()
    const [confirmed, setConfirmed] = useState(false)
    const [commissionAccepted,setCommissionAccepted]=useState(false)
    const [reuseProfile, setReuseProfile] = useState(false)
    const [tier, setTier] = useState('')
    const [terms, setTerms] = useState(false)
    const [acceptedTransitionVersion, setAcceptedTransitionVersion] = useState('')
    const [tenant, setTenant] = useState(false)
    const [license, setLicense] = useState(false)
    const [reviewHistory, setReviewHistory] = useState<boolean>()
    const [reviewQuery, setReviewQuery] = useState('')
    const [reviewFilter, setReviewFilter] = useState('all')
    const [reviewKind, setReviewKind] = useState('all')
    const [selectedReview, setSelectedReview] = useState<number | null>()
    const [reviewPage, setReviewPage] = useState(1)
    const [paymentOpen, setPaymentOpen] = useState(false)
    const [manualCopy, setManualCopy] = useState(false)
    const [resumeStarted, setResumeStarted] = useState(false)
    const [reviewNote, setReviewNote] = useState('')
    const [teamRevision, setTeamRevision] = useState(0)
    const [reference, setReference] = useState<Record<number, string>>({})
    const [expandedResume, setExpandedResume] = useState(false)
    const [openApplicant, setOpenApplicant] = useState<number>()
    const [applicant, setApplicant] = useState<Applicant>()
    const [applicantError, setApplicantError] = useState('')
    useEffect(() => {
        if (!openApplicant) return
        const controller = new AbortController()
        setApplicant(undefined)
        setApplicantError('')
        api.get<Applicant>(applicationsUrl + openApplicant + '/', {signal: controller.signal}).then(({data}) => {
            if (!controller.signal.aborted) setApplicant(data)
        }).catch(() => {
            if (!controller.signal.aborted) setApplicantError('اطلاعات متقاضی دریافت نشد.')
        })
        return () => controller.abort()
    }, [openApplicant])
    const [files, setFiles] = useState<{id: number; title: string}[]>()
    const [facts, setFacts] = useState('')
    const [copy, setCopy] = useState('')
    const [demoTier, setDemoTier] = useState('pro')
    const hasLoaded = useRef(false)
    const load = useCallback(async (signal?: AbortSignal) => {
        const {data} = await api.get<WorkflowState>(applicationsUrl, {
            params: linkedApplication ? {application: linkedApplication} : undefined, signal,
        })
        if (!signal?.aborted) {
            hasLoaded.current = true
            setState(data)
        }
    }, [linkedApplication])
    const run = async (action: () => Promise<void>) => {
        setBusy(true);setError('');setNotice('')
        try { await action() } catch (reason: any) {setError(fieldErrors(reason.response?.data) || 'ارتباط با سامانه برقرار نشد. دوباره تلاش کنید.')} finally {setBusy(false)}
    }
    const handoverNotice = lastEvent?.event === 'account.notification' && lastEvent.data?.kind === 'office_handover'
        ? lastEvent.data.id : undefined
    const applicationNotice = lastEvent?.event === 'account.notification'
        && ['role_application', 'role_application_review', 'office_reopening'].includes(lastEvent.data?.kind)
        && lastEvent.data?.link?.startsWith('/role-applications')
        ? lastEvent.data.id : undefined
    useEffect(() => {
        const controller = new AbortController()
        const initial = !hasLoaded.current
        if (initial) setBusy(true)
        const timer = window.setTimeout(async () => {
            try {await load(controller.signal)} catch (reason: any) {
                if (!controller.signal.aborted && initial) setError(fieldErrors(reason.response?.data) || 'دریافت درخواست‌ها انجام نشد.')
            } finally {if (!controller.signal.aborted && initial) setBusy(false)}
        }, initial ? 0 : 100)
        return () => {controller.abort(); window.clearTimeout(timer)}
    }, [role, load, applicationNotice, pendingRoleReviews])
    useEffect(() => {
        if (!linkedApplication) return
        setReviewHistory(undefined)
        setReviewPage(1)
        setSelectedReview(undefined)
        setReviewFilter('all')
        setReviewKind('all')
        setReviewQuery('')
        setReviewNote('')
        setExpandedResume(false)
    }, [linkedApplication])
    const selectMode = (next: typeof mode) => {
        setMode(next);setTerms(false);setAcceptedTransitionVersion('');setConfirmed(false);setResumeStarted(false);setCommissionAccepted(false);setOffice(undefined);setCode('');setError('')
        const plans = state?.plans || []
        const paidPlans = plans.filter(plan => plan.id !== 'free' && plan.price > 0)
        const activePlan = next === 'upgrade' ? paidPlans.find(plan => plan.id === state?.subscription?.active_tier) : undefined
        setTier(activePlan?.id || (next === 'office' ? plans.find(plan => !['pro-plus', 'pro-max'].includes(plan.id))?.id : paidPlans[0]?.id) || '')
    }
    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (busy) return
        const data = new FormData(event.currentTarget)
        if(mode==='expert'&&office?.commission_offer?.percent!=null&&!commissionAccepted){setError('درصد کمیسیون دفتر را بخوانید و تأیید کنید.');return}
        if (mode === 'expert' && !reuseProfile && !String(data.get('specialties') || '').trim()) {setError('حداقل یک مهارت را انتخاب کنید.');return}
        void run(async () => {
            let submitted: Application | undefined
            if (mode === 'expert') {
                data.set('kind', 'expert');data.set('code', code.trim());data.set('confirm_office',String(confirmed));data.set('accept_commission',String(commissionAccepted));data.set('commission_version',office?.commission_offer?.version||'unset')
                if (reuseProfile) {
                    data.set('reuse_profile', 'true')
                    submitted = (await api.post<Application>(applicationsUrl, data)).data
                } else {
                    data.set('specialties', String(data.get('specialties')).split(/[,،]/).map(value => value.trim()).filter(Boolean).join('|'))
                    // Preserve these choices in the API's existing, reviewer-visible resume text.
                    const extra = [['نوع همکاری', data.get('cooperation_types')], ['حوزه فعالیت', data.get('transaction_types')]].filter(([, value]) => value).map(([label, value]) => label + ': ' + value)
                    data.set('job_details', [...extra, String(data.get('job_details') || '')].filter(Boolean).join('\n'))
                    data.delete('cooperation_types');data.delete('transaction_types')
                    const resume = data.get('resume')
                    if (resume instanceof File && !resume.size) data.delete('resume')
                    submitted = (await api.post<Application>(applicationsUrl, data)).data
                }
            } else if (mode === 'office') {
                data.set('kind', 'office');data.set('tier', tier);data.set('accept_terms', String(terms));data.set('has_business_license', String(license))
                if (role === UserRole.EXPERT) {
                    data.set('accept_transition_terms', String(Boolean(acceptedTransitionVersion)))
                    data.set('transition_rules_version', acceptedTransitionVersion)
                }
                try {
                    submitted = (await api.post<Application>(applicationsUrl, data)).data
                } catch (reason: any) {
                    if (reason.response?.data?.transition_rules) {
                        setAcceptedTransitionVersion('')
                        await load()
                    }
                    throw reason
                }
            } else {
                submitted = (await api.post<Application>(applicationsUrl, {kind: 'upgrade', tier, accept_terms: terms})).data
            }
            if (submitted?.id) {
                const row = submitted
                setState(current => current && {...current, own: [row, ...current.own.filter(item => item.id !== row.id)]})
            }
            setMode(null)
            setNotice('درخواست برای بررسی ارسال شد. نتیجه در بخش اطلاعیه‌های من اعلام می‌شود.')
            void load().catch(() => {})
        })
    }
    const decide = (row: Application, decision: string) => run(async () => {
        if ((decision === 'fix' || (decision === 'reject' && row.kind !== 'upgrade')) && !reviewNote.trim()) {
            setError('علت رد یا توضیح اصلاح را وارد کنید.');return
        }
        const {data: result} = await api.post<Application>(applicationsUrl + row.id + '/decision/', {
            decision, payment_reference: row.details.payment_reference, review_note: reviewNote,
        })
        setReviewNote('');await load()
        refreshRoleReviews?.()
        if (row.kind === 'expert' && result?.status === 'approved') setTeamRevision(value => value + 1)
        if (result?.status === 'await_pay') {
            setNotice(row.kind === 'office'
                ? 'نقش املاکی و کد دفتر فعال شد. امکانات پلن انتخابی پس از تأیید پرداخت فعال می‌شود.'
                : 'درخواست تأیید شد و متقاضی اکنون می‌تواند پرداخت کند.')
        } else if (result?.status === 'pending' && row.kind === 'expert') {
            setNotice('تأیید دفتر ثبت شد. تغییر نقش در انتظار تأیید مدیر سامانه است.')
        } else if (result?.status === 'approved' && row.kind !== 'upgrade') {
            setNotice(row.kind === 'expert' ? 'درخواست تأیید شد و نقش کارشناس فعال شد.' : 'درخواست تأیید شد و نقش املاکی فعال شد.')
        } else {
            setNotice('نتیجهٔ بررسی ثبت شد.')
        }
    })
    useEffect(() => {
        if (state?.can_reuse_expert_profile) setReuseProfile(true)
    }, [state?.can_reuse_expert_profile])
    const pending = state?.own.some(row => row.status === 'pending' || row.status === 'await_pay')
    const awaiting = state?.own.find(row => row.status === 'await_pay')
    const transition = role === UserRole.EXPERT ? state?.office_transition : null
    const canSubmitOffice = role !== UserRole.EXPERT || !!(transition && acceptedTransitionVersion === transition.version)
    const correction = state?.own[0]?.status === 'fix' ? state.own[0] : undefined
    const subscription = state?.subscription
    const officePlans = (state?.plans || []).filter(plan => !['pro-plus', 'pro-max'].includes(plan.id))
    const planName = (id?: string) => state?.plans.find(plan => plan.id === id)?.label || (id === 'free' ? 'رایگان' : id || '—')
    const showReviewHistory = reviewHistory ?? (role === UserRole.SUPERADMIN && !!linkedApplication && !!state?.reviewed.some(row => row.id === linkedApplication))
    const reviewRowsById = new Map<number, Application>()
    for (const row of [...(state?.incoming || []), ...(state?.reviewed || [])]) {
        if (!reviewRowsById.has(row.id)) reviewRowsById.set(row.id, row)
    }
    const allReviewRows = Array.from(reviewRowsById.values())
    const rows = (showReviewHistory ? state?.reviewed || [] : role === UserRole.AGENCY ? allReviewRows : state?.incoming || []).filter(row => (reviewFilter === 'all' || row.status === reviewFilter) && (reviewKind === 'all' || row.kind === reviewKind) && [row.name, row.phone, row.profile?.agency_name, row.profile?.office_city].join(' ').includes(reviewQuery.trim()))
    const profileReviews = (role === UserRole.SUPERADMIN || role === UserRole.AGENCY) && !user.managed_session &&
        <Button component={Link} to="/profile-review" variant="outlined">بررسی ویرایش پروفایل‌ها</Button>
    const ownHistory = <section className="workflow-history"><SectionTitle>وضعیت درخواست‌های قبلی شما</SectionTitle>{state?.own.length ? state.own.map(row => <div className={'workflow-history-row' + (row.id === linkedApplication ? ' is-linked' : '')} key={row.id}><PersonAddAltRounded/><strong>{applicationNames[row.kind]}</strong><time>{date(row.created_at)}</time><Status status={row.status}/>{row.details.commission_consent&&<p>درصد پذیرفته‌شده: {Number(row.details.commission_consent.percent).toLocaleString('fa-IR')}٪ · {date(row.details.commission_consent.accepted_at)}</p>}{row.completion_percent !== undefined && <span>تکمیل اطلاعات دفتر · {number(row.completion_percent)}٪</span>}{(row.status === 'rejected' || row.status === 'fix') && row.details.review_note && <p className="workflow-history-note">{row.status === 'rejected' ? 'علت رد: ' : 'توضیح اصلاح: '}{row.details.review_note}</p>}</div>) : <ListEmptyState compact title="هنوز درخواستی ثبت نشده است."/>}</section>
    const chooseTier = (id: string) => {setTier(id);setMode('upgrade');setTerms(false);setError('')}
    const formField = (name: string, label: string, required = true, initial?: string | boolean | null) => <FileInput name={name} label={label} required={required} defaultValue={typeof initial === 'string' ? initial : undefined} size="small" fullWidth/>
    const reviewPanel = (row: Application) => {
        if (row.summary_only) return <section className="workflow-review-detail" key={row.id}>
            <SectionTitle>درخواست همکاری {row.name}</SectionTitle>
            <Status status={row.status}/>
            {row.awaiting_office_review && <Alert severity="info">این درخواست در انتظار بررسی دفتر مقصد است.</Alert>}
        </section>
        const profile = row.profile || {}
        const actions = row.review_actions || []
        const actionable = actions.length > 0
        const decision = row.status === 'await_pay' ? 'confirm_payment' : 'approve'
        const completeness = row.completion_percent
        return <section className={'workflow-review-detail ' + (row.kind === 'expert' ? 'expert-detail' : '')} key={row.id}>
            <div className="workflow-review-topline"><SectionTitle>{row.kind === 'expert' ? 'جزئیات درخواست همکاری' : row.kind === 'upgrade' ? 'جزئیات درخواست اشتراک' : 'جزئیات درخواست دفتر املاک'}</SectionTitle><Status status={row.status}/></div>
            <div className="workflow-review-detail-body"><div className="workflow-review-copy"><div className="workflow-review-person"><Avatar src={String(profile.logo || '')}>{row.name[0]}</Avatar><div><strong>{String(profile.agency_name || row.name)}</strong><span>درخواست: <Chip size="small" label={row.kind === 'expert' ? 'کارشناس املاک' : planName(row.tier)}/></span></div></div><div className="workflow-review-contact"><bdi>{row.phone}</bdi>{profile.email && <bdi>{String(profile.email)}</bdi>}</div>
            {row.details.commission_consent&&<CommissionOfferCard offer={row.details.commission_consent}/>}
            {row.kind === 'expert' ? <><SectionTitle icon={<EditOutlined/>}>خلاصه رزومه</SectionTitle><p className="workflow-resume-summary">{row.details.job_details || 'توضیحی ثبت نشده است.'}</p><div className="workflow-review-tags"><b>مهارت‌ها:</b>{row.details.specialties?.map(value => <Chip size="small" key={value} label={value}/>)}</div><dl className="workflow-review-facts"><div><dt>مناطق فعالیت:</dt><dd>{row.details.focus_areas || '—'}</dd></div><div><dt>سابقه فعالیت:</dt><dd>{number(row.details.experience_years || 0)} سال</dd></div><div><dt>وضعیت درخواست:</dt><dd><Status status={row.status}/></dd></div></dl></> : <>{completeness !== undefined && <div className="workflow-progress-box"><strong style={{'--progress': completeness + '%'} as React.CSSProperties}>{number(completeness)}٪</strong><span>تکمیل اطلاعات دفتر</span></div>}<dl className="workflow-review-facts"><div><dt>پلن انتخابی:</dt><dd>{planName(row.tier)}</dd></div>{row.kind === 'office' ? <><div><dt>شهر:</dt><dd>{String(profile.office_city || '—')}</dd></div><div><dt>منطقه:</dt><dd>{String(profile.office_district || '—')}</dd></div></> : <div><dt>هزینهٔ ماهانه:</dt><dd>{number(row.details.monthly_price ?? state?.plans.find(plan => plan.id === row.tier)?.price ?? 0)} تومان</dd></div>}<div><dt>کد درخواست:</dt><dd><bdi>REQ-{row.id}</bdi></dd></div></dl></>}
            {!!row.details.office_transition_rules?.length && <section className="workflow-transition-terms">
                <SectionTitle>قوانین پذیرفته‌شده هنگام ارسال</SectionTitle>
                <ol>{row.details.office_transition_rules.map((rule, index) => <li key={index}>{rule}</li>)}</ol>
            </section>}
            {row.awaiting_office_review && <Alert severity="info">این درخواست در انتظار بررسی دفتر مقصد است.</Alert>}
            {row.kind !== 'upgrade' && <ReviewDocuments row={row}/>}
            {role === UserRole.SUPERADMIN && <Button size="small" variant="outlined" onClick={() => setOpenApplicant(row.id)}
                sx={{mt: 1}}>مشاهدهٔ پروندهٔ کامل متقاضی</Button>}
            </div><aside className="workflow-review-aside">{row.kind === 'expert' ? <><span className="workflow-aside-icon"><PersonAddAltRounded/></span><p>با تأیید این درخواست، نقش کاربر به «کارشناس» تغییر داده شده و به دفتر مقصد افزوده می‌شود.</p></> : row.kind === 'upgrade' ? <><SectionTitle>خلاصهٔ اشتراک</SectionTitle><p>درخواست برای پلن {planName(row.tier)} ثبت شده است. امکانات اشتراک پس از تأیید پرداخت فعال می‌شود.</p></> : <><SectionTitle>نتیجه بررسی</SectionTitle>{[['اطلاعات دفتر', !!profile.agency_name], ['نشانی دفتر', !!profile.office_address], ['لوگوی دفتر', !!profile.logo], ['پذیرش قوانین', !!row.terms_accepted_at]].map(([label, present]) => <p key={String(label)} className={present ? 'document-present' : ''}>{present ? <CheckCircleRounded/> : <DescriptionOutlined/>}{label}</p>)}</>}</aside></div>
            {row.kind !== 'expert' && actionable && <Alert severity="info">{row.kind === 'office' && row.status === 'pending' ? 'با تأیید، نقش املاکی و کد دفتر فوراً فعال می‌شود.' : ''} {row.tier !== 'free' && row.status !== 'approved' ? `امکانات پلن ${planName(row.tier)} پس از تأیید پرداخت فعال می‌شود.` : ''}</Alert>}
            {row.zibal_checkout?.review_required && <Alert severity="warning">پرداخت زیبال نیاز به بررسی دارد. شناسهٔ تراکنش <bdi>{row.zibal_checkout.track_id}</bdi></Alert>}
            {row.status === 'await_pay' && !row.zibal_checkout?.review_required && <Alert severity="info">{row.details.payment_reference ? 'شناسه پرداخت: ' + row.details.payment_reference : 'متقاضی هنوز شناسه پرداخت ثبت نکرده است.'}</Alert>}
            {expandedResume && <div className="workflow-expanded-resume"><p>{row.details.job_title} · {number(row.details.experience_years || 0)} سال سابقه</p><p>{row.details.job_details}</p>{Object.entries(profileLabels).map(([key,label]) => profile[key] ? <p key={key}>{label}: {String(profile[key])}</p> : null)}</div>}
            {actionable && <FileInput className="workflow-review-note" label="علت رد یا توضیح اصلاحات" inputProps={{maxLength:1000}} value={reviewNote} onChange={event => setReviewNote(event.target.value)} multiline minRows={1} size="small" fullWidth/>}
            {row.status === 'pending' && !actionable && row.details.office_approved && role === UserRole.AGENCY &&
                <Alert severity="info">تأیید دفتر ثبت شده است. تصمیم نهایی با سوپرادمین است.</Alert>}
            {user.managed_session && ['pending', 'await_pay'].includes(row.status) &&
                <Alert severity="info">برای ثبت تصمیم از حساب اصلی بازبین وارد شوید.</Alert>}
            <div className="workflow-review-actions">
                {actions.includes(decision) && <Button variant="contained" startIcon={<CheckRounded/>}
                    disabled={busy || (decision === 'confirm_payment' && !row.details.payment_reference)}
                    onClick={() => decide(row, decision)}>
                    {decision === 'confirm_payment' ? 'تأیید دریافت وجه و فعال‌سازی' : row.kind === 'expert' ? 'تأیید همکاری' : 'تأیید درخواست'}
                </Button>}
                {actions.includes('reject') && <Button className="workflow-danger" startIcon={<CloseRounded/>}
                    disabled={busy} onClick={() => decide(row, 'reject')}>رد درخواست</Button>}
                {actions.includes('fix') && <Button className="workflow-warning" startIcon={<EditOutlined/>}
                    disabled={busy || !reviewNote.trim()} onClick={() => decide(row, 'fix')}>بازگشت برای اصلاح</Button>}
                {row.kind !== 'upgrade' && <Button variant="outlined" startIcon={<VisibilityOutlined/>} onClick={() => setExpandedResume(value => !value)}>
                    {row.kind === 'expert' ? (expandedResume ? 'بستن رزومه کامل' : 'مشاهده رزومه کامل')
                        : (expandedResume ? 'بستن اطلاعات دفتر' : 'مشاهده اطلاعات کامل دفتر')}
                </Button>}
            </div>
        </section>
    }
    const inApplication = (mode === 'expert' || mode === 'office') && canApply(mode) && !pending && !!state
    const closeApplication = () => {
        if (busy) return
        setMode(null)
        setError('')
    }
    const forms = state && <>
                    {mode === 'expert' && canApply('expert') && !pending && <Paper hidden={confirmed} component="section" className="workflow-panel workflow-lookup-panel" variant="outlined"><ApplicationHeading title={paused ? "درخواست همکاری با دفتر جدید" : "درخواست تبدیل به کارشناس"} subtitle="ورود کد دفتر املاک و ثبت درخواست همکاری" role={roleName}/><div className="workflow-panel-body"><section className="workflow-code-section"><SectionTitle icon={<StorefrontRounded/>}>ورود کد دفتر املاک</SectionTitle><p>کد اختصاصی دفتر املاک را از مدیر دفتر دریافت و وارد کنید.</p><FileInput label="کد دفتر املاک" disabled={busy || confirmed} value={code} onChange={event => {setCode(event.target.value);setOffice(undefined);setConfirmed(false);setResumeStarted(false);setCommissionAccepted(false)}} fullWidth size="small" inputProps={{dir:'ltr'}}/>{!office && <Button startIcon={<SearchRounded/>} variant="outlined" disabled={busy || !code.trim()} onClick={() => run(async () => {setOffice((await api.get<Office>(ACCOUNTS_URL + '/office-lookup/', {params:{code:code.trim()}})).data)})}>بررسی کد</Button>}</section>{office && <><OfficeIdentity office={office}/>{office.commission_offer&&<CommissionOfferCard offer={office.commission_offer}/>}<Alert severity="success">آیا این دفتر املاک را تأیید می‌کنید؟</Alert><div className="workflow-lookup-actions"><Button variant="contained" startIcon={<CheckRounded/>} disabled={confirmed} onClick={() => {setConfirmed(true);setResumeStarted(true)}}>تأیید دفتر و ادامه</Button><Button variant="outlined" startIcon={<SearchRounded/>} disabled={busy} onClick={() => {setOffice(undefined);setConfirmed(false);setResumeStarted(false);setCommissionAccepted(false)}}>جستجوی مجدد</Button></div></>}</div></Paper>}
                    {mode === 'expert' && canApply('expert') && resumeStarted && office && !pending && <Paper hidden={!confirmed} component="section" className="workflow-panel workflow-resume-panel" variant="outlined"><ApplicationHeading title="تکمیل رزومه کارشناس" subtitle="ثبت اطلاعات حرفه‌ای و ارسال درخواست همکاری" role={roleName}/><form aria-label="رزومه کارشناس" className="workflow-panel-body workflow-resume-form" onSubmit={submit}><SectionTitle>اطلاعات حرفه‌ای و همکاری</SectionTitle>{office.commission_offer&&<CommissionOfferCard offer={office.commission_offer}/>}{state.can_reuse_expert_profile && <FormControlLabel control={<Checkbox checked={reuseProfile} onChange={(_, checked) => setReuseProfile(checked)}/>} label="با رزومهٔ کارشناسی قبلی ادامه می‌دهم."/>}{!reuseProfile && <><div className="workflow-resume-identity"><div className="workflow-resume-basic"><FileInput label="نام و نام خانوادگی" value={user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ")} InputProps={{readOnly:true}} size="small"/><FileInput label="نقش در دفتر" name="job_title" value="کارشناس" InputProps={{readOnly:true}} size="small"/><FileInput label="سابقه فعالیت" name="experience_years" type="number" required defaultValue={0} inputProps={{min:0,max:80,step:1}} InputProps={{endAdornment:<small>سال</small>}} size="small"/><FileInput label="شماره تماس" value={user.phone || ''} InputProps={{readOnly:true}} inputProps={{dir:'ltr'}} size="small"/></div><div className="workflow-resume-office"><Chip size="small" className="workflow-role-chip" label={roleName}/><OfficeIdentity office={office} compact/></div></div><ChoiceChips name="cooperation_types" label="نوع همکاری" choices={['تمام‌وقت','پاره‌وقت','مشاوره ملکی']}/><ChoiceChips name="transaction_types" label="حوزه فعالیت" choices={['خرید و فروش','رهن و اجاره']}/><ActivityAreas office={office}/><ExpertiseFields/><FileInput label="توضیحات" name="job_details" required multiline minRows={2} inputProps={{maxLength:3400}} fullWidth size="small"/><DocumentUpload name="resume" label="بارگذاری رزومه و مدارک" accept="application/pdf,image/*"/></>}{office.commission_offer?.percent!==undefined&&office.commission_offer?.percent!==null&&<FormControlLabel control={<Checkbox checked={commissionAccepted} onChange={(_,checked)=>setCommissionAccepted(checked)}/>} label="درصد کمیسیون و مبنای محاسبهٔ این دفتر را خواندم و می‌پذیرم."/>}<Button type="submit" variant="contained" fullWidth endIcon={<SendOutlined sx={{transform:"rotate(180deg)"}}/>} disabled={busy||(office.commission_offer?.percent!==undefined&&office.commission_offer?.percent!==null&&!commissionAccepted)}>ارسال درخواست همکاری</Button></form></Paper>}
                    {mode === 'office' && canApply('office') && !pending && <Paper component="section" className="workflow-panel workflow-office-panel" variant="outlined"><ApplicationHeading title="اطلاعات دفتر و انتخاب اشتراک" subtitle="تکمیل اطلاعات دفتر املاک و انتخاب پلن اشتراک" role={role === UserRole.EXPERT ? "کارشناس" : "کاربر عادی"}/><form aria-label="درخواست دفتر املاک" className="workflow-panel-body workflow-office-form" onSubmit={submit}><SectionTitle>اطلاعات دفتر املاک</SectionTitle><div className="workflow-office-profile"><DocumentUpload name="logo" label="لوگوی دفتر" accept="image/*" required logo/><div>{formField('agency_name','نام دفتر',true,correction?.profile?.agency_name)}<FileInput name="commission_default_percent" label="درصد پیش‌فرض کمیسیون کارشناسان دفتر" defaultValue={correction?.details.commission_default_percent||''} inputProps={{inputMode:'decimal'}} helperText="اختیاری، صفر تا صد؛ در هنگام ورود کد دفتر به متقاضی استخدام نشان داده می‌شود و از تنظیمات دفتر قابل تغییر است."/><OfficeLocation initial={correction?.profile}/></div></div><section className="workflow-office-more"><SectionTitle>نشانی و مدارک دفتر</SectionTitle><div className="workflow-office-more-fields">{formField('landline','تلفن ثابت',true,correction?.profile?.landline)}{formField('office_address','نشانی دفتر',true,correction?.profile?.office_address)}<FileInput select name="occupancy_type" label="نوع مالکیت" value={tenant ? 'tenant' : 'owner'} onChange={event => setTenant(event.target.value === 'tenant')} size="small"><MenuItem value="owner">ملکی</MenuItem><MenuItem value="tenant">اجاره‌ای</MenuItem></FileInput>{tenant && <FileInput name="lease_end_date" label="تاریخ پایان اجاره" type="date" required size="small"/>}<FormControlLabel control={<Checkbox checked={license} onChange={event => setLicense(event.target.checked)}/>} label="دفتر پروانه کسب دارد"/>{license && <>{formField('license_number','شماره پروانه')}<FileInput name="license_expires_at" label="تاریخ اعتبار پروانه" type="date" required size="small"/><DocumentUpload name="license_image" label="تصویر پروانه کسب" accept="image/*" required/></>}</div></section><Alert severity="info">نتیجه در بخش اطلاعیه‌های من اعلام می‌شود. نقش املاکی پس از تأیید درخواست فعال می‌شود. امکانات پلن پولی پس از تأیید پرداخت در دسترس است.</Alert><SectionTitle icon={<CreditCardOutlined/>}>انتخاب پلن اشتراک</SectionTitle><PlanCards plans={officePlans} selected={tier} onSelect={setTier}/><SectionTitle>مقایسه امکانات پلن‌ها</SectionTitle><PlanComparison plans={state.plans}/><FormControlLabel className="workflow-terms" control={<Checkbox checked={terms} onChange={event => setTerms(event.target.checked)}/>} label="قوانین ملکینو را می‌پذیرم."/><small className="workflow-terms-copy">{state.terms}</small>{transition && <section className="workflow-transition-terms"><SectionTitle>قوانین تبدیل کارشناس به املاکی</SectionTitle><ol>{transition.rules.map((rule, index) => <li key={index}>{rule}</li>)}</ol><FormControlLabel control={<Checkbox checked={canSubmitOffice} onChange={(_, checked) => setAcceptedTransitionVersion(checked ? transition.version : '')}/>} label="قوانین تبدیل کارشناس به املاکی را خواندم و می‌پذیرم."/></section>}<Button type="submit" variant="contained" fullWidth endIcon={<SendOutlined sx={{transform:"rotate(180deg)"}}/>} disabled={busy || !terms || !tier || !canSubmitOffice}>ارسال درخواست و ارتقای حساب</Button></form></Paper>}
    </>
    const subscriptionPanel = state && subscription ? (<Paper component="section" className="workflow-panel workflow-subscription-panel"><ApplicationHeading title="اشتراک و امکانات دفتر" subtitle="مشاهده وضعیت اشتراک، ارتقا و پرداخت تمدید" role="املاکی"/><div className="workflow-panel-body"><SectionTitle icon={<CreditCardOutlined/>}>وضعیت اشتراک فعلی</SectionTitle><section className="workflow-current-subscription"><Avatar variant="rounded" src={subscription.logo}><StorefrontRounded/></Avatar><div><strong>{subscription.office_name}</strong><dl><div><dt>پلن فعلی:</dt><dd>{planName(subscription.active_tier)}</dd></div><div><dt>تاریخ شروع:</dt><dd>{date(subscription.started_at)}</dd></div><div><dt>تاریخ پایان:</dt><dd>{date(subscription.paid_until)}</dd></div></dl></div><Chip className="workflow-role-chip" size="small" label={subscription.tier === subscription.active_tier ? 'فعال' : 'نیاز به تمدید'}/></section><Button variant="contained" fullWidth startIcon={<CreditCardOutlined/>} disabled={busy || pending} onClick={() => selectMode('upgrade')}>پرداخت و تمدید اشتراک</Button><SectionTitle icon={<CreditCardOutlined/>}>ارتقای پلن اشتراک</SectionTitle><PlanCards plans={state.plans} active={subscription.active_tier} selected={mode === 'upgrade' ? tier : undefined} onSelect={chooseTier} disabledIds={['free', subscription.active_tier]} disabled={busy || pending}/><SectionTitle>مقایسه امکانات پلن‌ها</SectionTitle><PlanComparison plans={state.plans} active={subscription.active_tier}/><details className="workflow-subscription-management">
                    <summary>مدیریت اشتراک و پرداخت‌ها</summary>
                    <div className="workflow-management-body">
                        <FileInput label="کد دفتر برای همکاری" value={subscription.code} InputProps={{readOnly:true}} size="small" fullWidth/>
                        <div className="workflow-management-actions">
                            <Button component={Link} to="/users/expert">فهرست کارشناسان</Button>
                            <Button variant="outlined" disabled={busy} onClick={() => run(async () => setFiles((await api.get(promotionUrl)).data))}>مدیریت فایل‌های ویژه</Button>
                        </div>
                        <Typography variant="body2" color="text.secondary">اعتبار هر فعال‌سازی جدید {(subscription.promotion_duration_days ?? 7).toLocaleString('fa-IR')} روز است. سهمیهٔ باقی‌ماندهٔ هفته: {subscription.weekly_remaining ?? subscription.promotion_limit} از {subscription.weekly_limit ?? subscription.promotion_limit}؛ حذف فایل سهمیه را برنمی‌گرداند.</Typography>{files && <div className="workflow-management-files">{!files.length ? <Typography fontSize={13} color="text.secondary">دفتر فایل منتشرشده ندارد.</Typography> : files.map(file => <Button variant="outlined" key={file.id} disabled={busy} onClick={() => run(async () => {await api.post(promotionUrl,{file_id:file.id});await load()})}>{subscription.promoted_files.includes(file.id) ? 'حذف از ویژه‌ها' : 'ویژه کردن'} · {file.title}</Button>)}</div>}
                        {subscription.ai_entitled && <section className="workflow-management-copy">
                            <SectionTitle>پیشنهاد متن آگهی با هوش مصنوعی</SectionTitle>
                            {subscription.ai_available ? <>
                                <FileInput label="مشخصات عمومی ملک" inputProps={{maxLength:1500}} value={facts} onChange={event => setFacts(event.target.value)} fullWidth multiline minRows={2} helperText="نشانی دقیق و اطلاعات تماس را وارد نکنید."/>
                                <Button disabled={busy || !facts.trim()} onClick={() => run(async () => setCopy((await api.post(ACCOUNTS_URL + '/diamond-ad-copy/', {facts})).data.copy))}>پیشنهاد متن</Button>
                                {copy && <FileInput value={copy} onChange={event => setCopy(event.target.value)} label="متن پیشنهادی" fullWidth multiline/>}
                            </> : <Typography fontSize={13} color="text.secondary">سرویس هوش مصنوعی در انتظار راه‌اندازی است.</Typography>}
                        </section>}
                    </div>
                </details></div></Paper>) : null
    const paymentPanel = state && awaiting ? (<Paper className="workflow-panel workflow-payment">
                    <SectionTitle icon={<CreditCardOutlined/>}>درخواست تأیید شد · پرداخت اشتراک {planName(awaiting.tier)}</SectionTitle>
                    <strong>{number(awaiting.details.monthly_price || 0)} تومان</strong>
                    {awaiting.details.payment_reference && (awaiting.details.payment_provider === 'zibal' || state.payment_provider === 'zibal')
                        ? <Alert severity="info">شناسهٔ پرداخت <bdi>{awaiting.details.payment_reference}</bdi> برای بررسی ثبت شده است.</Alert>
                        : awaiting.zibal_checkout?.review_required ? <Alert severity="warning">پرداخت نیاز به بررسی پشتیبانی دارد.</Alert>
                        : state.payment_provider === 'zibal' || awaiting.zibal_checkout ? <>
                            <Button variant="contained" disabled={busy} onClick={() => run(async () => {
                                const {data} = await api.post<{url: string}>(applicationsUrl + awaiting.id + '/zibal/')
                                window.location.assign(data.url)
                            })}>پرداخت از طریق زیبال</Button>
                            {awaiting.zibal_checkout?.retry_verification_url && <Button component="a" href={awaiting.zibal_checkout.retry_verification_url}>بررسی دوبارهٔ نتیجهٔ پرداخت</Button>}
                        </> : <>
                            <p>{state.demo_gateway?.payment_instructions || 'برای دریافت روش واریز، با پشتیبانی ملکینو در تماس باشید.'}</p>
                            <FileInput label="شناسه پیگیری پرداخت" size="small" value={reference[awaiting.id] ?? awaiting.details.payment_reference ?? ''} onChange={event => setReference({...reference,[awaiting.id]:event.target.value})}/>
                            <Button variant="contained" disabled={busy || !reference[awaiting.id]?.trim()} onClick={() => run(async () => {
                                await api.post(applicationsUrl + awaiting.id + '/payment/', {payment_reference:reference[awaiting.id]?.trim()})
                                await load()
                                setNotice('شناسه پرداخت برای بررسی ارسال شد.')
                                setPaymentOpen(false)
                            })}>ثبت شناسه پرداخت</Button>
                        </>}
                </Paper>) : null
    const tabs = role === UserRole.AGENCY
        ? [{id:'reviews', label:'درخواست‌های همکاری'}, {id:'subscription', label:'اشتراک دفتر'}, {id:'handovers', label:'کارشناسان و پرونده‌ها'}, {id:'account', label:'درخواست‌های من'}]
        : role === UserRole.SUPERADMIN ? [{id:'reviews', label:'درخواست‌ها'}, {id:'reopenings', label:'بازگشایی دفترها'}]
        : [{id:'account', label:'همکاری و ارتقای حساب'}, {id:'history', label:'سوابق درخواست‌ها'}]
    if (state?.demo_gateway?.enabled) tabs.push({id:'demo',label:'محیط آزمایشی'})
    const activeSection = tabs.some(tab=>tab.id===section) ? section : tabs[0].id
    const latest = state?.own[0]
    const selectedApplication = selectedReview === undefined ? linkedApplication : selectedReview
    const detail = allReviewRows.find(row=>row.id===selectedApplication)
    const maxPage = Math.max(1,Math.ceil(rows.length/10)), safePage = Math.min(reviewPage,maxPage)
    const shown = rows.slice((safePage-1)*10,safePage*10)
    const title = role===UserRole.AGENCY ? 'همکاری و اشتراک دفتر' : role===UserRole.SUPERADMIN ? 'مدیریت درخواست‌های همکاری' : 'همکاری و ارتقای حساب'
    const description = role===UserRole.AGENCY ? 'درخواست‌های کارشناسان، اشتراک و پرونده‌های دفتر را از یک جای مشخص مدیریت کنید.' : role===UserRole.SUPERADMIN ? 'درخواست‌ها را بررسی کنید و نتیجهٔ رسیدگی را به متقاضی اعلام کنید.' : 'مسیر فعالیت خود را انتخاب کنید و وضعیت درخواست‌تان را دنبال کنید.'
    const themeVariables = {'--workflow-ink':theme.palette.text.primary,'--workflow-muted':theme.palette.text.secondary,'--workflow-line':theme.palette.divider,'--workflow-paper':theme.palette.background.paper,'--workflow-soft':alpha(theme.palette.primary.main,.05),'--workflow-accent':theme.palette.primary.main,'--workflow-warning':theme.palette.warning.main,'--workflow-danger':theme.palette.error.main,'& .file-field > label':{color:'text.secondary'},'& .file-field .MuiInputBase-root':{bgcolor:'background.paper'},'& .file-field .MuiInputBase-root.Mui-disabled':{bgcolor:'action.disabledBackground'},'& .file-field .Mui-disabled:not(.MuiInputBase-root)':{backgroundColor:'transparent !important',color:theme.palette.text.disabled+' !important'},'& .file-field .MuiOutlinedInput-notchedOutline':{borderColor:theme.palette.divider+' !important'},'& .file-field .Mui-focused .MuiOutlinedInput-notchedOutline':{borderColor:theme.palette.primary.main+' !important'}}
    return <Box className="onboarding-page" dir="rtl" sx={themeVariables}>
        {role===UserRole.AGENCY&&<CommissionAgreements compact/>}
        <div className="collaboration-hero"><PageHero title={title} description={description} illustration="/assets/users-3d.webp" action={<Stack direction="row" flexWrap="wrap" gap={1}>{profileReviews}{role===UserRole.AGENCY&&<Button component={Link} to="/users/expert" variant="outlined">کارشناسان دفتر</Button>}</Stack>}/></div>
        {paymentStatus&&<Alert severity={paymentStatus.severity}>{paymentStatus.text}</Alert>}
        {state&&error&&!inApplication&&!detail&&!paymentOpen&&mode!=='upgrade'&&<Alert severity="error">{error}</Alert>}{notice&&!detail&&<Alert severity="success" onClose={()=>setNotice('')}>{notice}</Alert>}
        {!state ? busy ? <Stack spacing={2} aria-label="دریافت درخواست‌ها"><Skeleton variant="rounded" height={70}/><Skeleton variant="rounded" height={280}/></Stack> : <Alert severity="error" action={<Button onClick={()=>run(()=>load())}>تلاش دوباره</Button>}>{error||'اطلاعات همکاری دریافت نشد.'}</Alert> : <>
            <Paper variant="outlined" className="collaboration-navigation"><Tabs value={activeSection} onChange={(_,value)=>setSection(value)} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="بخش‌های همکاری">{tabs.map(tab=><Tab id={'collaboration-tab-'+tab.id} aria-controls={'collaboration-panel-'+tab.id} key={tab.id} value={tab.id} label={tab.label}/>)}</Tabs></Paper>
            {role!==UserRole.SUPERADMIN&&latest&&activeSection!=='history'&&<Paper variant="outlined" className="collaboration-current-request">
                <Box className="collaboration-status-icon" sx={{bgcolor:'action.hover',color:'primary.main'}}><DescriptionOutlined/></Box><div><Typography fontSize={14} fontWeight={800}>{applicationNames[latest.kind]}</Typography><Typography fontSize={12} color="text.secondary">{latest.status==='pending'?(latest.kind==='expert'&&latest.details.office_approved?'در انتظار تأیید نهایی مدیر سامانه':'درخواست ثبت شده و در انتظار بررسی است.'):latest.status==='await_pay'?'درخواست تأیید شده است؛ برای فعال‌سازی اشتراک، پرداخت را تکمیل کنید.':latest.status==='fix'?'اطلاعات درخواست را طبق توضیح بازبین تکمیل کنید.':latest.status==='approved'?'درخواست شما تأیید شده است.':'درخواست تأیید نشد؛ توضیح بازبین را در سوابق ببینید.'}</Typography></div><Status status={latest.status}/>
                {awaiting?<Button variant="contained" onClick={()=>setPaymentOpen(true)}>ادامه پرداخت</Button>:<Button onClick={()=>setSection(role===UserRole.AGENCY?'account':'history')}>پیگیری درخواست</Button>}
            </Paper>}
            <Box role="tabpanel" id={'collaboration-panel-'+activeSection} aria-labelledby={'collaboration-tab-'+activeSection} className="collaboration-section">
                {activeSection==='account'&&<>
                    <Paper variant="outlined" className="collaboration-account"><Stack direction="row" alignItems="center" gap={1.5}><Avatar src={typeof user.avatar==='string'?user.avatar:undefined}>{user.first_name?.[0]}</Avatar><div><Typography fontSize={15} fontWeight={800}>{user.full_name||[user.first_name,user.last_name].filter(Boolean).join(' ')||'حساب من'}</Typography><Typography fontSize={12} color="text.secondary">حساب {roleName}</Typography></div></Stack>{(role===UserRole.EXPERT||role===UserRole.AGENCY)&&<Button component={Link} to="/profile?tab=professional">{role===UserRole.AGENCY?'ویرایش پروفایل دفتر':'ویرایش اطلاعات کارشناسی'}</Button>}</Paper>
                    <div className="collaboration-options">
                        {canApply('expert')&&<Paper component="article" variant="outlined" className="collaboration-option"><Box className="collaboration-option-icon" sx={{bgcolor:'action.selected',color:'primary.main'}}><PersonAddAltRounded/></Box><Typography component="h2" fontSize={18} fontWeight={800}>{role===UserRole.USER?'شروع فعالیت کارشناسی':'همکاری با دفتر دیگر'}</Typography><Typography color="text.secondary" fontSize={13}>کد دفتر مقصد را بررسی کنید، رزومه را تکمیل کنید و درخواست همکاری بفرستید.</Typography><Button disabled={pending||busy} variant="contained" onClick={()=>selectMode('expert')}>{paused?'ورود کد دفتر جدید':'درخواست کارشناسی'}</Button></Paper>}
                        {canApply('office')&&<Paper component="article" variant="outlined" className="collaboration-option"><Box className="collaboration-option-icon" sx={{bgcolor:'action.selected',color:'primary.main'}}><StorefrontRounded/></Box><Typography component="h2" fontSize={18} fontWeight={800}>راه‌اندازی دفتر املاک</Typography><Typography color="text.secondary" fontSize={13}>اطلاعات دفتر و مدارک را ثبت کنید و پلن متناسب با فعالیت خود را انتخاب کنید.</Typography><Button disabled={pending||busy} variant="contained" onClick={()=>selectMode('office')}>درخواست املاکی</Button></Paper>}
                    </div>
                    {correction&&<Alert severity="warning" action={<Button disabled={busy} onClick={()=>correction.kind==='upgrade'?chooseTier(correction.tier):selectMode(correction.kind==='expert'?'expert':'office')}>اصلاح درخواست</Button>}>{correction.details.review_note||'اطلاعات درخواست نیاز به اصلاح دارد.'}</Alert>}
                    {role===UserRole.AGENCY&&<Paper variant="outlined" className="collaboration-panel">{ownHistory}</Paper>}
                    {!canApply('expert')&&!canApply('office')&&<Alert severity="info">درخواست‌های فعلی خود را در بخش سوابق پیگیری کنید.</Alert>}
                </>}
                {activeSection==='history'&&<Paper variant="outlined" className="collaboration-panel">{ownHistory}</Paper>}
                {activeSection==='reviews'&&<>
                    {role===UserRole.AGENCY&&<Paper variant="outlined" className="collaboration-office-code"><Box sx={{color:'primary.main'}}><StorefrontRounded/></Box><div><Typography fontSize={14} fontWeight={800}>{subscription?.office_name||'دفتر املاک شما'}</Typography><Typography fontSize={12} color="text.secondary">کد دفتر را برای ثبت درخواست همکاری در اختیار کارشناس بگذارید.</Typography></div><Typography component="bdi" fontSize={16} fontWeight={800}>{subscription?.code||user.office_code||'کد دفتر موجود نیست'}</Typography>{(subscription?.code||user.office_code)&&<Button onClick={async()=>{try{await navigator.clipboard.writeText(subscription?.code||user.office_code||'');setNotice('کد دفتر کپی شد.')}catch{setManualCopy(true)}}}>کپی کد</Button>}{manualCopy&&<FileInput fullWidth label="کد همکاری دفتر" value={subscription?.code||user.office_code||''} InputProps={{readOnly:true}}/>}</Paper>}
                    <div className="collaboration-metrics">{[{label:'در انتظار بررسی',value:allReviewRows.filter(row=>row.status==='pending').length},{label:'نیاز به اصلاح',value:allReviewRows.filter(row=>row.status==='fix').length},{label:'بررسی‌شده',value:(state.reviewed||[]).length}].map(item=><Paper variant="outlined" key={item.label}><Typography fontSize={12} color="text.secondary">{item.label}</Typography><Typography fontSize={24} fontWeight={800}>{number(item.value)}</Typography></Paper>)}</div>
                    <FilterPanel onRefresh={()=>run(()=>load())} refreshing={busy} onReset={()=>{setReviewFilter('all');setReviewKind('all');setReviewQuery('');setReviewPage(1)}}><div className="collaboration-filters"><FileInput label="جستجو در درخواست‌ها" value={reviewQuery} placeholder="نام متقاضی، دفتر یا شماره تماس…" onChange={event=>{setReviewQuery(event.target.value);setReviewPage(1)}}/><FileInput select label="وضعیت" value={reviewFilter} onChange={event=>{setReviewFilter(event.target.value);setReviewPage(1)}}><MenuItem value="all">همه وضعیت‌ها</MenuItem>{Object.entries(statuses).map(([key,label])=><MenuItem value={key} key={key}>{label}</MenuItem>)}</FileInput>{role===UserRole.SUPERADMIN&&<FileInput select label="نوع درخواست" value={reviewKind} onChange={event=>{setReviewKind(event.target.value);setReviewPage(1)}}><MenuItem value="all">همه درخواست‌ها</MenuItem><MenuItem value="office">درخواست دفتر</MenuItem><MenuItem value="expert">درخواست همکاری</MenuItem><MenuItem value="upgrade">ارتقای اشتراک</MenuItem></FileInput>}</div></FilterPanel>
                    <Paper variant="outlined" className="collaboration-inbox"><div className="collaboration-inbox-heading"><Typography component="h2" fontSize={16} fontWeight={800}>{role===UserRole.AGENCY?'درخواست‌های همکاری کارشناسان':'درخواست‌های همکاری و ارتقای حساب'}</Typography>{role===UserRole.SUPERADMIN?<Tabs value={showReviewHistory?'history':'active'} onChange={(_,value)=>{setReviewHistory(value==='history');setSelectedReview(null);setReviewPage(1)}} aria-label="نوع درخواست‌های بازبینی"><Tab value="active" label="درخواست‌های در جریان"/><Tab value="history" label="تاریخچه"/></Tabs>:<Typography fontSize={12} color="text.secondary">{number(rows.length)} درخواست</Typography>}</div>
                        {shown.length?<div className="collaboration-request-list">{shown.map(row=><article className="collaboration-request-row" key={row.id}><Avatar src={String(row.profile?.logo||'')}>{row.name?.[0]}</Avatar><div className="collaboration-request-name"><Typography component="h3" fontSize={14} fontWeight={800}>{String(row.profile?.agency_name||row.name)}</Typography><Typography fontSize={11} color="text.secondary">{applicationNames[row.kind]} · {date(row.created_at)}</Typography></div><Status status={row.status}/><Button disabled={busy} aria-label={'مشاهده درخواست '+row.name} onClick={()=>{setSelectedReview(row.id);setReviewNote('');setExpandedResume(false);setError('')}} endIcon={<ArrowBackRounded/>}>بررسی درخواست</Button></article>)}</div>:<ListEmptyState title={<>درخواستی برای نمایش وجود ندارد.</>} description={reviewQuery||reviewFilter!=='all'||reviewKind!=='all'?'عبارت جستجو یا فیلترها را تغییر دهید.':'درخواست‌های جدید و نتیجهٔ بررسی‌ها در این بخش نمایش داده می‌شوند.'}/>}
                        {rows.length>10&&<PanelPagination total={rows.length} pageSize={10} page={safePage} count={maxPage} onChange={(_,value)=>setReviewPage(value)} itemLabel="درخواست" sx={{p:2}}/>}
                    </Paper>
                    {role===UserRole.SUPERADMIN&&<Button component={Link} to="/plans" sx={{alignSelf:'flex-start'}}>مدیریت پلن‌ها و تعرفه‌ها</Button>}
                </>}
                {activeSection==='subscription'&&(subscription?subscriptionPanel:<Paper variant="outlined" className="collaboration-empty"><CreditCardOutlined color="primary"/><Typography fontWeight={800}>اطلاعات اشتراک دفتر در دسترس نیست.</Typography><Button onClick={()=>run(()=>load())}>بازخوانی اطلاعات</Button></Paper>)}
                {activeSection==='handovers'&&<OfficeHandovers refresh={`${handoverNotice??0}:${teamRevision}`}/>}
                {activeSection==='reopenings'&&!user.managed_session&&((state.office_reopenings||[]).length?<OfficeReopenings rows={state.office_reopenings||[]} onReview={()=>{refreshRoleReviews();return load()}}/>:<ListEmptyState title={<>درخواست بازگشایی دفتر وجود ندارد.</>}/>)}
                {activeSection==='demo'&&state.demo_gateway?.enabled&&<Paper variant="outlined" className="collaboration-panel collaboration-demo-panel">
                    <SectionTitle>پیش‌نمایش پرداخت اشتراک</SectionTitle>
                    <Alert severity="info">این پرداخت آزمایشی است و روی اعتبار اشتراک واقعی اثر ندارد.</Alert>
                    <div className="collaboration-demo-controls">
                        <FileInput select label="پلن نمونه" value={demoTier} onChange={event=>setDemoTier(event.target.value)}>{state.plans.filter(plan=>plan.price>0).map(plan=><MenuItem key={plan.id} value={plan.id}>{plan.label}</MenuItem>)}</FileInput>
                        {state.plans.filter(plan=>plan.id===demoTier).map(plan=><DemoCheckout key={plan.id} gateway={state.demo_gateway} tier={plan.id} label={plan.label} amount={plan.price}/>)}
                    </div>
                </Paper>}
            </Box>
        </>}
        <Dialog open={inApplication} onClose={(_,reason)=>{if(reason!=='backdropClick')closeApplication()}} fullWidth maxWidth="md" fullScreen={mobile} aria-labelledby="collaboration-form-title" PaperProps={{sx:{borderRadius:{xs:0,sm:4}}}}><DialogTitle id="collaboration-form-title" className="collaboration-dialog-heading">{mode==='expert'?'درخواست تبدیل به کارشناس':'درخواست تبدیل به املاکی'}<IconButton aria-label="بستن فرم درخواست" disabled={busy} onClick={closeApplication}><CloseRounded/></IconButton></DialogTitle><DialogContent dividers className="onboarding-page collaboration-form-body" sx={themeVariables}>{error&&<Alert severity="error">{error}</Alert>}{mode==='expert'&&<Stepper alternativeLabel activeStep={confirmed?2:office?1:0}>{['ورود کد دفتر','تأیید دفتر املاک','تکمیل رزومه'].map(label=><Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}{mode==='expert'&&confirmed&&<Button disabled={busy} onClick={()=>setConfirmed(false)} sx={{alignSelf:'flex-start'}} startIcon={<ArrowForwardRounded/>}>بازگشت به انتخاب دفتر</Button>}{forms}</DialogContent></Dialog>
        <Dialog open={mode==='upgrade'&&!pending&&!!subscription} onClose={()=>!busy&&setMode(null)} fullWidth maxWidth="md" fullScreen={mobile} aria-labelledby="collaboration-renewal-title"><DialogTitle id="collaboration-renewal-title" className="collaboration-dialog-heading">تمدید یا ارتقای اشتراک<IconButton aria-label="بستن تمدید اشتراک" onClick={()=>!busy&&setMode(null)} disabled={busy}><CloseRounded/></IconButton></DialogTitle><DialogContent dividers className="onboarding-page collaboration-form-body" sx={themeVariables}>{error&&<Alert severity="error">{error}</Alert>}<PlanCards plans={state?.plans||[]} active={subscription?.active_tier} selected={tier} onSelect={setTier} disabled={busy} disabledIds={['free']}/><form className="workflow-renew-form" onSubmit={submit}><FormControlLabel control={<Checkbox checked={terms} onChange={event=>setTerms(event.target.checked)}/>} label="قوانین ملکینو را می‌پذیرم."/><Typography fontSize={12} color="text.secondary">{state?.terms}</Typography><Button type="submit" variant="contained" disabled={busy||!terms||!tier||tier==='free'}>ارسال درخواست</Button></form></DialogContent></Dialog>
        <Dialog open={paymentOpen&&!!awaiting} onClose={()=>!busy&&setPaymentOpen(false)} fullWidth maxWidth="sm" fullScreen={mobile} aria-labelledby="collaboration-payment-title"><DialogTitle id="collaboration-payment-title" className="collaboration-dialog-heading">پرداخت اشتراک<IconButton aria-label="بستن پرداخت اشتراک" disabled={busy} onClick={()=>setPaymentOpen(false)}><CloseRounded/></IconButton></DialogTitle><DialogContent dividers className="onboarding-page collaboration-form-body" sx={themeVariables}>{error&&<Alert severity="error">{error}</Alert>}{paymentPanel}</DialogContent></Dialog>
        <Dialog open={!!detail} onClose={()=>!busy&&setSelectedReview(null)} fullWidth maxWidth="md" fullScreen={mobile} aria-labelledby="collaboration-review-title"><DialogTitle id="collaboration-review-title" className="collaboration-dialog-heading">بررسی درخواست<IconButton aria-label="بستن جزئیات درخواست" disabled={busy} onClick={()=>setSelectedReview(null)}><CloseRounded/></IconButton></DialogTitle><DialogContent dividers className="onboarding-page collaboration-review-body" sx={themeVariables}>{error&&<Alert severity="error">{error}</Alert>}{notice&&<Alert severity="success" onClose={()=>setNotice('')}>{notice}</Alert>}{detail&&reviewPanel(detail)}</DialogContent></Dialog>
        <Dialog open={Boolean(openApplicant)} onClose={()=>setOpenApplicant(undefined)} fullWidth maxWidth="md"><DialogTitle className="collaboration-dialog-heading">پروندهٔ متقاضی<IconButton aria-label="بستن پروندهٔ متقاضی" onClick={()=>setOpenApplicant(undefined)}><CloseRounded/></IconButton></DialogTitle><DialogContent dividers>{applicantError?<Alert severity="error">{applicantError}</Alert>:applicant?<ReviewApplicant applicant={applicant}/>:<CircularProgress size={24} aria-label="دریافت پرونده"/>}</DialogContent></Dialog>
    </Box>
}
