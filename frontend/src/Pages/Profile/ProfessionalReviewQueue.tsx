import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import {useContext, useEffect, useState} from 'react'
import {Link, useSearchParams} from 'react-router-dom'
import {Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, List, ListItemButton, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined'
import SearchOutlined from '@mui/icons-material/SearchOutlined'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {useRealtime} from '../../Core/RealtimeContext'
import {displayProfileValue, fieldLabels, ReviewApplicant} from './ReviewApplicant'
import type {Applicant, ProfileValue} from './ReviewApplicant'

type Row = {id: number; applicant: string; phone: string; role: string; status: string; created_at: string}
type Detail = Row & {applicant_profile: Applicant; changes: Record<string, ProfileValue>; files: Record<string, string>; reason: string}
type Queue = {results: Row[]; has_next: boolean}

const reviewUrl = ACCOUNTS_URL + '/professional-review/'
const states: Record<string, string> = {pending: 'در انتظار بررسی', approved: 'تأیید شده', rejected: 'رد شده'}
const roleLabel = (role: string) => role === 'agency' ? 'املاکی' : 'کارشناس'

export default function ProfessionalReviewQueue() {
    const {user} = useContext(CurrentUserContext)
    const officeReviewer = user.role === 'agency'
    const [params, setParams] = useSearchParams()
    const activeId = Number(params.get('change')) || undefined
    const {pendingProfileReviews, refreshRoleReviews, lastEvent} = useRealtime()
    const [status, setStatus] = useState('pending')
    const [role, setRole] = useState('')
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(1)
    const [queue, setQueue] = useState<Queue>()
    const [detail, setDetail] = useState<Detail>()
    const [listLoading, setListLoading] = useState(true)
    const [detailLoading, setDetailLoading] = useState(false)
    const [saving, setSaving] = useState(false)
    const [rejectOpen, setRejectOpen] = useState(false)
    const [reason, setReason] = useState('')
    const [listError, setListError] = useState('')
    const [detailError, setDetailError] = useState('')
    const [decisionError, setDecisionError] = useState('')
    const [success, setSuccess] = useState('')
    const [revision, setRevision] = useState(0)
    const reviewNotice = lastEvent?.event === 'account.notification' && lastEvent.data?.link?.startsWith('/profile-review')
        ? lastEvent.data.id : undefined

    useEffect(() => {
        const controller = new AbortController()
        setListLoading(true)
        setListError('')
        const timer = window.setTimeout(async () => {
            try {
                const {data} = await api.get<Queue>(reviewUrl, {params: {status, role, search, page}, signal: controller.signal})
                if (!controller.signal.aborted) setQueue(data)
            } catch (error) {
                if (!controller.signal.aborted) setListError(apiErrorMessage(error, 'فهرست درخواست‌ها دریافت نشد.'))
            } finally {
                if (!controller.signal.aborted) setListLoading(false)
            }
        }, search ? 220 : 0)
        return () => {controller.abort(); window.clearTimeout(timer)}
    }, [status, role, search, page, pendingProfileReviews, reviewNotice, revision])

    useEffect(() => {
        setDetailError('')
        setDecisionError('')
        setDetail(undefined)
        setReason('')
        setRejectOpen(false)
        if (!activeId) return
        const controller = new AbortController()
        setDetailLoading(true)
        api.get<Detail>(reviewUrl + activeId + '/', {signal: controller.signal}).then(({data}) => {
            if (!controller.signal.aborted) setDetail(data)
        }).catch(error => {
            if (!controller.signal.aborted) setDetailError(apiErrorMessage(error, 'پرونده دریافت نشد.'))
        }).finally(() => {
            if (!controller.signal.aborted) setDetailLoading(false)
        })
        return () => controller.abort()
    }, [activeId])

    const decide = async (decision: 'approve' | 'reject') => {
        if (!detail || saving || (decision === 'reject' && !reason.trim())) return
        setSaving(true)
        setDecisionError('')
        setSuccess('')
        try {
            const {data} = await api.post<Partial<Detail>>(
                ACCOUNTS_URL + '/professional-profile/' + detail.id + '/decision/', {decision, reason: reason.trim()},
            )
            setDetail(current => current?.id === detail.id ? {...current, ...data} : current)
            setRejectOpen(false)
            setRevision(old => old + 1)
            refreshRoleReviews?.()
            setSuccess(decision === 'approve' ? 'تغییرات اعمال شد و اعلان برای متقاضی ارسال شد.' : 'علت رد برای متقاضی ارسال شد.')
        } catch (error) {
            setDecisionError(apiErrorMessage(error, 'ثبت تصمیم انجام نشد.'))
        } finally {
            setSaving(false)
        }
    }

    return <Stack spacing={2.5} sx={{maxWidth: 1500, mx: 'auto', pb: 4}}>
        <Paper variant="outlined" sx={{p: {xs: 2, md: 3}, borderRadius: 3}}>
            <Stack direction="row" alignItems="center" gap={1.5} flexWrap="wrap">
                <Box sx={{bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 2, p: 1, display: 'flex'}}><FactCheckOutlined/></Box>
                <Box sx={{flex: 1}}>
                    <Typography component="h1" variant="h5" fontWeight={900}>بررسی ویرایش پروفایل‌ها</Typography>
                    <Typography color="text.secondary" variant="body2">{officeReviewer ? 'ویرایش‌های ارسال‌شده توسط کارشناسان دفتر شما' : 'ویرایش‌های ارسال‌شده توسط مدیران دفاتر املاک'}</Typography>
                </Box>
                {!!pendingProfileReviews && <Chip color="warning" label={`${pendingProfileReviews.toLocaleString('fa-IR')} در انتظار بررسی`}/>}
            </Stack>
        </Paper>
        {success && <Alert severity="success" onClose={() => setSuccess('')}>{success}</Alert>}
        <Box sx={{display: 'grid', gridTemplateColumns: {xs: '1fr', lg: 'minmax(290px, 1fr) minmax(0, 2fr)'}, gap: 2.5, alignItems: 'start'}}>
            <Paper variant="outlined" sx={{p: 2, borderRadius: 3, minWidth: 0}}>
                <Stack spacing={1.5}>
                    <FilterPanel onRefresh={()=>setRevision(value=>value+1)} refreshing={listLoading} onReset={()=>{setSearch('');setStatus('pending');setRole('');setPage(1)}}><TextField size="small" label="جست‌وجوی نام یا شماره همراه" value={search}
                        onChange={event => {setSearch(event.target.value); setPage(1)}}
                        InputProps={{endAdornment: <SearchOutlined color="action"/>}}/>
                    <Stack direction="row" gap={1}>
                        <TextField fullWidth select size="small" label="وضعیت" value={status}
                            onChange={event => {setStatus(event.target.value); setPage(1)}}>
                            {Object.entries(states).map(([key, label]) => <MenuItem value={key} key={key}>{label}</MenuItem>)}
                        </TextField>
                        <TextField fullWidth select size="small" label="نقش" value={role}
                            onChange={event => {setRole(event.target.value); setPage(1)}}>
                            <MenuItem value="">همه</MenuItem>{officeReviewer ? <MenuItem value="expert">کارشناس</MenuItem> : <MenuItem value="agency">املاکی</MenuItem>}
                        </TextField>
                    </Stack></FilterPanel>
                    <Divider/>
                    {listError && <Alert severity="error">{listError}</Alert>}
                    {listLoading ? <Stack alignItems="center" p={2}><CircularProgress size={24} aria-label="دریافت درخواست‌ها"/></Stack>
                        : queue?.results.length ? <List disablePadding>
                            {queue.results.map(row => <ListItemButton key={row.id} selected={activeId === row.id}
                                aria-label={`بررسی درخواست ${row.applicant || row.phone}`} onClick={() => {setSuccess(''); setParams({change: String(row.id)})}}
                                sx={{borderRadius: 2, mb: 0.5, alignItems: 'start', gap: 1}}>
                                <Box sx={{flex: 1, minWidth: 0}}>
                                    <Typography fontWeight={800} noWrap>{row.applicant || row.phone}</Typography>
                                    <Typography color="text.secondary" variant="caption">{roleLabel(row.role)} · {new Date(row.created_at).toLocaleDateString('fa-IR', {timeZone: 'Asia/Tehran'})}</Typography>
                                </Box>
                                <Chip size="small" label={states[row.status] || row.status} variant="outlined"/>
                            </ListItemButton>)}
                        </List> : !listError && <ListEmptyState title="درخواستی با این مشخصات پیدا نشد." compact/>}
                    {(page > 1 || queue?.has_next) && <PanelPagination page={page} hasNext={!!queue?.has_next}
                        summary="درخواست‌های بررسی پروفایل" disabled={listLoading} onChange={(_, value) => setPage(value)}/>}
                </Stack>
            </Paper>
            <Paper variant="outlined" sx={{p: {xs: 2, md: 3}, borderRadius: 3, minWidth: 0}}>
                {!activeId ? <Typography color="text.secondary">یک درخواست را برای بررسی انتخاب کنید.</Typography>
                    : detailLoading ? <CircularProgress size={26} aria-label="دریافت پرونده"/>
                    : detailError ? <Alert severity="error">{detailError}</Alert>
                    : detail && <Stack spacing={2}>
                        <Stack gap={1} direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap">
                            <Typography component="h2" variant="h6" fontWeight={850}>تغییرات پیشنهادی</Typography>
                            <Chip size="small" label={states[detail.status] || detail.status}/>
                        </Stack>
                        <Box component="dl" sx={{m: 0, display: 'grid', gridTemplateColumns: {xs: '1fr', sm: '1fr 1fr'}, gap: 1}}>
                            {Object.entries(detail.changes).map(([key, value]) => <Box key={key} sx={{px: 1.5, py: 1, border: '1px solid', borderColor: 'divider', borderRadius: 2}}>
                                <Typography component="dt" variant="caption" color="text.secondary">{fieldLabels[key] || key}</Typography>
                                <Typography component="dd" variant="body2" sx={{m: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap'}}>{displayProfileValue(value)}</Typography>
                            </Box>)}
                        </Box>
                        {Object.entries(detail.files).map(([kind, href]) => <Button key={kind} component="a" href={href} target="_blank" rel="noopener noreferrer"
                            size="small" variant="outlined" sx={{alignSelf: 'flex-start'}}>{kind === 'logo' ? 'مشاهدهٔ لوگوی پیشنهادی' : 'مشاهدهٔ مدرک پیشنهادی'}</Button>)}
                        {detail.reason && <Alert severity="warning">علت رد: {detail.reason}</Alert>}
                        {decisionError && !rejectOpen && <Alert severity="error">{decisionError}</Alert>}
                        {detail.status === 'pending' && <Stack direction="row" gap={1} flexWrap="wrap">
                            <Button variant="contained" disabled={saving} onClick={() => decide('approve')}>تأیید و اعمال ویرایش</Button>
                            <Button variant="outlined" color="error" disabled={saving} onClick={() => {setDecisionError(''); setRejectOpen(true)}}>رد درخواست</Button>
                        </Stack>}
                        <Divider/>
                        <ReviewApplicant applicant={detail.applicant_profile}/>
                        <Button component={Link} to={`/users/${detail.applicant_profile.role === 'agency' ? 'agencies' : 'expert'}/${detail.applicant_profile.id}`}
                            sx={{alignSelf: 'flex-start'}}>پروندهٔ کاربر</Button>
                    </Stack>}
            </Paper>
        </Box>
        <Dialog open={rejectOpen} onClose={() => !saving && setRejectOpen(false)} fullWidth maxWidth="xs">
            <DialogTitle>رد درخواست ویرایش</DialogTitle>
            <DialogContent>
                <Stack spacing={1.5} sx={{pt: 1}}>
                    {decisionError && <Alert severity="error">{decisionError}</Alert>}
                    <TextField autoFocus multiline minRows={3} label="علت رد" value={reason} onChange={event => setReason(event.target.value)}
                        inputProps={{maxLength: 1000}} helperText="این توضیح در اطلاعیهٔ متقاضی نمایش داده می‌شود."/>
                </Stack>
            </DialogContent>
            <DialogActions><Button disabled={saving} onClick={() => setRejectOpen(false)}>انصراف</Button><Button color="error" variant="contained"
                disabled={saving || !reason.trim()} onClick={() => decide('reject')}>ثبت رد و ارسال اعلان</Button></DialogActions>
        </Dialog>
    </Stack>
}
