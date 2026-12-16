import {useViewMode} from '../../Core/useViewMode'
import {PanelPagination as Pagination} from '../../Components/Pagination/PanelPagination'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {useContext, useEffect, useState} from 'react'
import {Alert, Avatar, Box, Button, Chip, Dialog, DialogContent, DialogTitle, Grid, IconButton, InputAdornment, MenuItem, Paper, Skeleton, Stack, TextField, Typography} from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import {Link} from 'react-router-dom'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {ImpersonateButton} from '../../Components/Impersonation/ImpersonateButton'
import {OfficeHero} from '../../Components/OfficeWorkspace/OfficeHero'
import {PageHero} from '../../Components/Workspace/PageHero'
import api from '../../Core/Request'
import {ReviewApplicant, type Applicant} from '../Profile/ReviewApplicant'
import {formatDate} from '../../Core/FormatDate'
import {ExpertDirectoryCards} from '../Expert/List/ExpertDirectoryCards'
import FileInput from '../Files/FileInput'

export type DirectoryRole = 'user' | 'agency' | 'expert' | 'superadmin'
const groups = {
    user: {title: 'کاربران عادی', single: 'کاربر', path: 'user', color: '#19b876'},
    agency: {title: 'املاکی‌ها', single: 'املاکی', path: 'agencies', color: '#e39a22'},
    expert: {title: 'کارشناسان', single: 'کارشناس', path: 'expert', color: '#246bfd'},
    superadmin: {title: 'سوپرادمین‌ها', single: 'سوپرادمین', path: 'super-users', color: '#9265ef'},
}
export function UserDirectory({role}: {role: DirectoryRole}) {
    const {user} = useContext(CurrentUserContext)
    const group = groups[role]
    const [rows, setRows] = useState<any[]>([])
    const [count, setCount] = useState(0)
    const [query, setQuery] = useState('')
    const [status, setStatus] = useState('')
    const [page, setPage] = useState(1)
    const [savedView, saveView] = useViewMode('users:'+role, 'card')
    const cards = savedView === 'card', setCards = (value: boolean) => saveView(value ? 'card' : 'list')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [profileId, setProfileId] = useState<number>()
    const [profile, setProfile] = useState<Applicant>()
    const [profileError, setProfileError] = useState('')
    useEffect(() => {
        if (!profileId) return
        const controller = new AbortController()
        setProfile(undefined)
        setProfileError('')
        api.get(`users/${profileId}/`, {signal: controller.signal}).then(({data: envelope}) => {
            if (controller.signal.aborted) return
            const row = envelope.data
            setProfile({...row, name: row.full_name, role_label: row.role_display, status_label: row.account_status_display,
                verification_label: row.verification_status_display, national_card: row.national_code_image})
        }).catch(() => {if (!controller.signal.aborted) setProfileError('پروفایل کاربر دریافت نشد.')})
        return () => controller.abort()
    }, [profileId])
    useEffect(() => {
        let active = true
        setLoading(true); setError('')
        const timer = setTimeout(() => {
            DataProvider.get<{results: any[]; total_results: number}>(`users/?group=${role}&search=${encodeURIComponent(query)}&account_status=${status}&page=${page}&page_size=12`).then(response => {
                if (active) {setRows(response.data.results); setCount(response.data.total_results)}
            }).catch(error => {if (active) setError(error.message || 'فهرست دریافت نشد')}).finally(() => {if (active) setLoading(false)})
        }, 200)
        return () => {active = false; clearTimeout(timer)}
    }, [role, query, status, page, attempt])
    const dismissExpert = async (id: number) => {
        if (!window.confirm('عضویت کارشناس پایان یابد؟ پرونده و سوابق او حفظ می‌شوند.')) return
        try {
            await api.delete(`users/${id}/`)
            setAttempt(previous => previous + 1)
        } catch {
            setError('پایان همکاری ثبت نشد. دوباره تلاش کنید.')
        }
    }
    return <Stack spacing={role==='expert'?0:2.5} className={role==='expert'?'office-workspace experts-workspace':undefined}>
        <Dialog open={Boolean(profileId)} onClose={()=>setProfileId(undefined)} fullWidth maxWidth="md" aria-labelledby="directory-profile-title">
            <DialogTitle id="directory-profile-title" sx={{display:'flex', alignItems:'center', justifyContent:'space-between'}}>
                پروفایل کاربر<Button onClick={()=>setProfileId(undefined)}>بستن</Button>
            </DialogTitle>
            <DialogContent dividers>
                {profileError ? <Alert severity="error">{profileError}</Alert> :
                    profile ? <ReviewApplicant applicant={profile}/> : <Skeleton height={180} aria-label="دریافت پروفایل کاربر"/>}
            </DialogContent>
        </Dialog>
        {role==='expert'?<OfficeHero kind="experts" title={user.role==='agency'?'کارشناسان دفتر شما':'مدیریت کارشناسان دفتر'} action={user.role==='agency'
            ? <Button component={Link} to="/role-applications" variant="contained">درخواست‌های همکاری</Button>
            : <Button component={Link} to="/users/expert/create" variant="contained" startIcon={<AddRoundedIcon/>}>افزودن کارشناس جدید</Button>}/>:<PageHero title={user.role === 'agency' ? 'کارشناسان دفتر شما' : `مدیریت ${group.title}`} description={user.role === 'agency' ? 'فقط کارشناسان مرتبط با دفتر خودتان را مشاهده، اضافه و ویرایش کنید.' : `پرونده ${group.title} را مشاهده کنید و اطلاعات آن‌ها را به‌روز نگه دارید.`} action={<Button component={Link} to={`/users/${group.path}/create`} variant="contained" startIcon={<AddRoundedIcon />}>افزودن {group.single} جدید</Button>} />}
        <FilterPanel onRefresh={()=>setAttempt(value=>value+1)} refreshing={loading} view={{value:cards?'card':'list',onChange:value=>setCards(value==='card')}} onReset={()=>{setQuery('');setStatus('');setPage(1)}}>{role === 'expert' ? <Box component="section" aria-label="فیلتر کارشناسان" sx={{
            display: 'grid', gridTemplateColumns: {xs: 'minmax(0,1fr)', sm: 'minmax(0,2fr) minmax(180px,1fr)'}, gap: 2,
            '& .file-field': {display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0},
            '& .file-field > label': {fontSize: 12, fontWeight: 600, color: 'text.secondary'},
            '&& .file-field .MuiOutlinedInput-root': {height: 44, borderRadius: '11px', bgcolor: 'background.default', fontSize: 13},
            '&& .MuiInputBase-input': {boxSizing: 'border-box', height: 44, padding: '10px 12px', minWidth: 0},
            '&& .MuiOutlinedInput-inputAdornedStart': {paddingInlineStart: 0},
            '&& .MuiOutlinedInput-notchedOutline': {borderColor: 'divider'},
            '&& .file-field .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': {borderColor: 'primary.light'},
            '&& .file-field .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': {borderColor: 'primary.main', borderWidth: 2},
        }}>
            <FileInput label="جستجوی کارشناس" placeholder="نام، شماره همراه یا ایمیل" value={query}
                onChange={event => {setQuery(event.target.value); setPage(1)}}
                InputProps={{startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{color: 'text.secondary'}}/></InputAdornment>}}/>
            <FileInput select label="وضعیت حساب" value={status} onChange={event => {setStatus(event.target.value); setPage(1)}}>
                <MenuItem value="">همه وضعیت‌ها</MenuItem><MenuItem value="active">فعال</MenuItem>
                <MenuItem value="inactive">غیرفعال</MenuItem><MenuItem value="suspended">مسدود</MenuItem>
            </FileInput>
        </Box> : <Stack direction={{xs: 'column', sm: 'row'}} gap={1.5} alignItems="center" justifyContent="space-between">
            <TextField placeholder="جستجو بر اساس نام، شماره یا ایمیل…" value={query} onChange={event => {setQuery(event.target.value); setPage(1)}} inputProps={{'aria-label': 'جستجوی کاربران'}} sx={{width: {xs: '100%', sm: 360}, bgcolor: 'background.paper'}} InputProps={{startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" /></InputAdornment>}} />
            <Stack direction="row" gap={1} sx={{width: {xs: '100%', sm: 'auto'}}}><TextField select SelectProps={{displayEmpty: true}} size="small" value={status} onChange={event => {setStatus(event.target.value); setPage(1)}} sx={{minWidth: 175, bgcolor: 'background.paper'}} inputProps={{'aria-label': 'وضعیت کاربران'}}><MenuItem value="">همه وضعیت‌ها</MenuItem><MenuItem value="active">فعال</MenuItem><MenuItem value="inactive">غیرفعال</MenuItem><MenuItem value="suspended">مسدود</MenuItem></TextField></Stack>
        </Stack>}</FilterPanel>
        <Stack direction="row" justifyContent="space-between"><Typography color="text.secondary" fontSize={12}>{count.toLocaleString('fa-IR')} {group.single}</Typography></Stack>
        {error && <Alert severity="error" action={<Button onClick={() => setAttempt(value => value + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
        {loading ? <Grid container spacing={2}>{[1,2,3].map(id => <Grid key={id} item xs={12} md={cards ? 6 : 12} xl={cards ? 4 : 12}><Skeleton variant="rounded" height={250} /></Grid>)}</Grid> : rows.length ? role === 'expert' ? <ExpertDirectoryCards rows={rows} cards={cards} viewerRole={user.role} onProfile={setProfileId} onDismiss={id=>{void dismissExpert(id)}}/> : <Grid container spacing={2}>{rows.map(row => <Grid key={row.id} item xs={12} md={cards ? 6 : 12} xl={cards ? 4 : 12}>
            <Paper variant="outlined" sx={{p: 2.5, borderRadius: '18px', height: '100%', position: 'relative', overflow: 'hidden', '&:hover': {borderColor: `${group.color}55`, boxShadow: '0 8px 24px #1a448409'}}}>
                <Box sx={{position: 'absolute', top: 0, right: 0, left: 0, height: 65, background: `linear-gradient(120deg,${group.color}12,transparent)`}} />
                <Stack direction="row" gap={1.5} alignItems="center" sx={{position: 'relative'}}><IconButton onClick={()=>setProfileId(row.id)}
                    aria-label={'مشاهده پروفایل '+(row.full_name || row.first_name || group.single)} sx={{p:0}}>
                    <Avatar src={row.avatar || undefined} sx={{width: 58, height: 58, bgcolor: `${group.color}15`, color: group.color, border: '3px solid white', fontWeight: 700}}>{(row.full_name || row.first_name || group.single)[0]}</Avatar></IconButton><Box sx={{flex: 1, minWidth: 0}}><Typography fontWeight={700} noWrap>{row.full_name || [row.first_name,row.last_name].filter(Boolean).join(' ') || `حساب #${row.id}`}</Typography><Typography variant="caption" color="text.secondary">{row.agency_profile?.agency_name || row.expert_profile?.job_title || row.agency_name || row.job_title || group.single}</Typography></Box><Chip size="small" label={row.account_status_display || (row.is_active ? 'فعال' : 'غیرفعال')} color={row.account_status === 'active' ? 'success' : 'default'} variant="outlined" /></Stack>
                <Stack spacing={1.3} sx={{py: 2.5}}><Stack direction="row" justifyContent="space-between" gap={1}><Typography variant="caption" color="text.secondary"><PhoneOutlinedIcon sx={{fontSize: 14, verticalAlign: 'middle', mr: .5}} />شماره تماس</Typography><Typography fontSize={12} dir="ltr" sx={{direction: 'ltr'}}>{row.phone || '—'}</Typography></Stack><Stack direction="row" justifyContent="space-between"><Typography variant="caption" color="text.secondary"><BadgeOutlinedIcon sx={{fontSize: 14, verticalAlign: 'middle', mr: .5}} />شناسه پرونده</Typography><Typography fontSize={12}>#{row.id}</Typography></Stack>{row.date_joined && <Stack direction="row" justifyContent="space-between"><Typography variant="caption" color="text.secondary"><CalendarMonthOutlinedIcon sx={{fontSize: 14, verticalAlign: 'middle', mr: .5}} />تاریخ عضویت</Typography><Typography fontSize={10}>{formatDate(row.date_joined)}</Typography></Stack>}</Stack>
                <Stack direction="row" gap={1} alignItems="center" sx={{pt: 1.5, borderTop: '1px solid', borderColor: 'divider'}}><Button fullWidth component={Link} to={`/users/${group.path}/${row.id}`} startIcon={<EditOutlinedIcon fontSize="small" />} sx={{bgcolor: `${group.color}0d`, color: group.color}}>مشاهده و ویرایش پرونده</Button><Button onClick={()=>setProfileId(row.id)}>پروفایل</Button>{(user.role === 'superadmin' || user.role === 'agency') && row.is_active && <ImpersonateButton target={row} />}{user.role === 'agency' && <Button size="small" color="error" onClick={() => dismissExpert(row.id)}>پایان همکاری</Button>}</Stack>
            </Paper>
        </Grid>)}</Grid> : !error && <Paper className={role==='expert'?'office-experts-empty':undefined} variant="outlined" sx={{p: 4, py: 5, textAlign: 'center', borderRadius: '20px', background: 'linear-gradient(#ffffff,#f9fbff)'}}><Box component="img" src="/assets/users-3d.webp" alt="" sx={{width: 220, height: 160, objectFit: 'contain', mb: 1}} /><Typography variant="h5" fontWeight={700}>{query || status ? 'کاربری با این مشخصات پیدا نشد.' : `هنوز ${group.single}ی ثبت نشده است.`}</Typography><Typography color="text.secondary" sx={{mt: 1, mb: 2}}>{role==='expert'?'همکاری کارشناسان را در بخش درخواست‌های همکاری بررسی کنید.':'برای ساخت پرونده جدید از دکمهٔ بالای صفحه استفاده کنید یا فیلتر جستجو را تغییر دهید.'}</Typography>{role==='expert'&&user.role!=='agency'&&<><Button component={Link} to="/users/expert/create" variant="contained" startIcon={<AddRoundedIcon/>}>افزودن اولین کارشناس</Button><div className="office-onboarding"><div><strong>۱. افزودن کارشناس</strong><span>مشخصات اعضای تیم را ثبت کنید.</span></div><div><strong>۲. تعیین دسترسی</strong><span>نقش‌ها و سطح دسترسی را مشخص کنید.</span></div><div><strong>۳. شروع همکاری</strong><span>با تیم خود در مدیریت دفتر همکاری کنید.</span></div></div></>}</Paper>}
        {count > 12 && <Stack alignItems="center" sx={{py: 2}}><Pagination total={count} pageSize={12} itemLabel={group.single} disabled={loading} count={Math.ceil(count / 12)} page={page} onChange={(_, value) => setPage(value)} color="primary" shape="rounded" /></Stack>}
    </Stack>
}
