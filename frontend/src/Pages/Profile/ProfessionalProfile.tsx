import {FormEvent, useCallback, useEffect, useState} from 'react'
import {Alert, Box, Button, Checkbox, Chip, FormControlLabel, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import api from '../../Core/Request'
import {apiErrorMessage} from '../../Core/ApiError'
import {useRealtime} from '../../Core/RealtimeContext'

type Value = string | number | boolean | string[] | null
type Change = {id: number; applicant: string; role: string; status: string; reason: string; changes: Record<string, Value>; files: Record<string, string>}
type ProfileResponse = {profile?: Record<string, Value>; pending?: Change[]; history: Change[]}

const url = ACCOUNTS_URL + '/professional-profile/'
const fieldLabels: Record<string, string> = {
    agency_name: 'نام دفتر', occupancy_type: 'نوع مالکیت', lease_end_date: 'پایان اجاره', landline: 'تلفن ثابت',
    office_province: 'استان', office_city: 'شهر', office_district: 'منطقه', office_neighborhood: 'محله',
    office_address: 'نشانی دفتر', description: 'توضیحات دفتر', has_business_license: 'پروانهٔ کسب',
    license_number: 'شمارهٔ پروانه', license_expires_at: 'پایان اعتبار پروانه', job_title: 'عنوان شغلی',
    specialties: 'تخصص‌ها', experience_years: 'سابقهٔ کار (سال)', job_details: 'توضیحات و رزومه',
}
const officeFields = ['agency_name', 'landline', 'office_province', 'office_city', 'office_district', 'office_neighborhood', 'office_address', 'description']
const expertFields = ['job_title', 'specialties', 'experience_years', 'job_details']
const statusLabels: Record<string, string> = {pending: 'در انتظار بررسی', approved: 'تأیید شده', rejected: 'رد شده'}
function display(value: Value) {
    if (typeof value === 'boolean') return value ? 'دارد' : 'ندارد'
    if (Array.isArray(value)) return value.join('، ')
    if (value === 'owner') return 'ملکی'
    if (value === 'tenant') return 'اجاره‌ای'
    return value ?? '—'
}
function fieldsError(error: unknown, fallback: string) {
    const data = (error as {response?: {data?: unknown}})?.response?.data
    if (typeof data === 'object' && data && !Array.isArray(data)) {
        const fields = Object.entries(data).flatMap(([key, value]) => Array.isArray(value)
            ? value.filter(item => typeof item === 'string').map(item => [fieldLabels[key], item].filter(Boolean).join(' — '))
            : [])
        if (fields.length) return fields.join(' ')
    }
    return apiErrorMessage(error, fallback)
}

export default function ProfessionalProfile({role, linkedId}: {role: string; linkedId?: number}) {
    const admin = role === 'superadmin'
    const office = role === 'agency'
    const reviewerName = office ? 'سوپرادمین' : 'مدیر دفتر املاک'
    const {lastEvent} = useRealtime()
    const [state, setState] = useState<ProfileResponse>()
    const [draft, setDraft] = useState<Record<string, Value>>({})
    const [pending, setPending] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [reason, setReason] = useState<Record<number, string>>({})
    const [uploads, setUploads] = useState<Record<string, File | undefined>>({})
    const load = useCallback(async () => {
        const {data} = await api.get<ProfileResponse>(url, linkedId ? {params: {change: linkedId}} : undefined)
        setState(data)
        return data
    }, [linkedId])
    useEffect(() => {
        let active = true
        load().then(data => {if (active && data.profile) setDraft(data.profile)})
            .catch(error => {if (active) setError(fieldsError(error, 'اطلاعات پروفایل دریافت نشد.'))})
        return () => {active = false}
    }, [load])
    useEffect(() => {
        if (lastEvent?.event === 'account.notification' && lastEvent.data?.link?.startsWith('/profile?tab=professional')) {
            void load().then(data => {if (data.profile) setDraft(data.profile)}).catch(() => {})
        }
    }, [lastEvent, load])
    const run = async (action: () => Promise<void>) => {
        setPending(true)
        setError('')
        setNotice('')
        try {await action()} catch (error) {setError(fieldsError(error, 'عملیات انجام نشد.'))} finally {setPending(false)}
    }
    const change = (key: string, value: Value) => setDraft(previous => ({...previous, [key]: value}))
    const input = (key: string) => <TextField key={key} label={fieldLabels[key]}
        type={key === 'experience_years' ? 'number' : key.endsWith('_date') || key.endsWith('_at') ? 'date' : 'text'}
        multiline={['office_address', 'description', 'job_details'].includes(key)} size="small"
        InputLabelProps={key.endsWith('_date') || key.endsWith('_at') ? {shrink: true} : undefined}
        inputProps={key === 'experience_years' ? {min: 0, max: 80, step: 1} : undefined}
        value={Array.isArray(draft[key]) ? (draft[key] as string[]).join('، ') : draft[key] ?? ''}
        onChange={event => change(key, event.target.value)}/>
    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const form = event.currentTarget
        const data = new FormData()
        for (const [name, file] of Object.entries(uploads)) {
            if (file) data.set(name, file)
        }
        const keys = office
            ? [...officeFields, 'occupancy_type', 'lease_end_date', 'has_business_license', 'license_number', 'license_expires_at']
            : expertFields
        for (const key of keys) {
            const value = draft[key]
            if (value === undefined || value === null || value === state?.profile?.[key]) continue
            if (key === 'specialties') {
                const terms = String(value).split(/[,،]/).map(item => item.trim()).filter(Boolean)
                data.set('specialties', JSON.stringify(terms))
            } else {
                data.set(key, String(value))
            }
        }
        void run(async () => {
            await api.post(url, data)
            form.reset()
            setUploads({})
            await load()
            setNotice(`درخواست برای بررسی ${reviewerName} ثبت شد.`)
        })
    }
    const upload = (name: string, label: string, accept: string) => <Stack spacing={0.5} alignItems="flex-start">
        <Button component="label" variant="outlined">{label}<input hidden name={name} type="file" accept={accept}
            onChange={event => setUploads(previous => ({...previous, [name]: event.target.files?.[0]}))}/></Button>
        {uploads[name] && <Typography variant="caption" sx={{overflowWrap: 'anywhere'}}>{uploads[name]?.name}</Typography>}
    </Stack>
    const show = (row: Change) => <Paper key={row.id} variant="outlined" sx={{p: 2, borderColor: row.id === linkedId ? 'primary.main' : undefined}}>
        <Stack spacing={1.5}>
            <Stack direction="row" gap={1} alignItems="center" justifyContent="space-between">
                <Typography fontWeight={700}>{admin ? (row.applicant || (row.role === 'agency' ? 'دفتر املاک' : 'کارشناس')) : 'درخواست ویرایش پروفایل'}</Typography>
                <Chip size="small" label={statusLabels[row.status] || row.status}/>
            </Stack>
            {Object.entries(row.changes).map(([field, value]) => <Typography key={field} variant="body2" sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>
                {fieldLabels[field] || field} — {display(value)}
            </Typography>)}
            {Object.entries(row.files).map(([kind, href]) => <Button key={kind} component="a" href={href} target="_blank" rel="noopener noreferrer" sx={{alignSelf: 'start'}}>
                {kind === 'logo' ? 'مشاهدهٔ لوگوی پیشنهادی' : 'مشاهدهٔ مدرک پیشنهادی'}
            </Button>)}
            {row.reason && <Alert severity="warning">علت رد: {row.reason}</Alert>}
            {admin && row.status === 'pending' && <>
                <TextField size="small" label="علت رد" multiline value={reason[row.id] || ''} inputProps={{maxLength: 1000}}
                    onChange={event => setReason({...reason, [row.id]: event.target.value})}/>
                <Stack direction="row" gap={1}>
                    <Button variant="contained" disabled={pending} onClick={() => run(async () => {
                        await api.post(url + row.id + '/decision/', {decision: 'approve'})
                        await load()
                        setNotice('تغییرات تأیید و اعمال شد.')
                    })}>تأیید ویرایش</Button>
                    <Button color="error" disabled={pending || !reason[row.id]?.trim()} onClick={() => run(async () => {
                        await api.post(url + row.id + '/decision/', {decision: 'reject', reason: reason[row.id]})
                        await load()
                        setNotice('نتیجهٔ بررسی برای متقاضی ارسال شد.')
                    })}>رد ویرایش</Button>
                </Stack>
            </>}
        </Stack>
    </Paper>
    const waiting = state?.history.some(row => row.status === 'pending')
    return <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        {state && (admin ? <>
            {state.pending?.length ? state.pending.map(show) : <Alert severity="info">درخواستی در انتظار بررسی نیست.</Alert>}
        </> : <>
            {waiting && <Alert severity="info">ویرایش پیشنهادی در انتظار بررسی {reviewerName} است.</Alert>}
            <Box component="form" onSubmit={submit} aria-label={office ? 'ویرایش پروفایل دفتر' : 'ویرایش پروفایل کارشناسی'}>
                <Stack component="fieldset" spacing={2} disabled={pending || waiting} sx={{m: 0, p: 0, minWidth: 0, border: 0}}>
                    {office && typeof state.profile?.logo === 'string' && <Box component="img" src={state.profile.logo} alt="لوگوی فعلی دفتر" sx={{width: 72, height: 72, objectFit: 'contain'}}/>}
                    <Box sx={{display: 'grid', gridTemplateColumns: {xs: '1fr', sm: '1fr 1fr'}, gap: 1.5}}>
                        {(office ? officeFields : expertFields).map(input)}
                    </Box>
                    {office && <>
                        <TextField select size="small" label={fieldLabels.occupancy_type} value={draft.occupancy_type || ''}
                            onChange={event => change('occupancy_type', event.target.value)}>
                            <MenuItem value="owner">ملکی</MenuItem><MenuItem value="tenant">اجاره‌ای</MenuItem>
                        </TextField>
                        {draft.occupancy_type === 'tenant' && input('lease_end_date')}
                        {upload('logo', 'انتخاب لوگوی جدید دفتر', 'image/*')}
                        <FormControlLabel control={<Checkbox checked={Boolean(draft.has_business_license)} onChange={(_, checked) => change('has_business_license', checked)}/>}
                            label="دفتر پروانهٔ کسب دارد"/>
                        {Boolean(draft.has_business_license) && <>{input('license_number')}{input('license_expires_at')}
                            {upload('license_image', 'انتخاب تصویر پروانه', 'image/*')}
                        </>}
                    </>}
                    {!office && upload('professional_document', 'انتخاب مدرک کارشناسی', 'application/pdf,image/*')}
                    <Button type="submit" variant="contained" disabled={pending || waiting}>ارسال برای تأیید</Button>
                </Stack>
            </Box>
        </>)}
        {!!state?.history?.length && <><Typography variant="h6">سابقهٔ درخواست‌ها</Typography>{state.history.map(show)}</>}
    </Stack>
}
