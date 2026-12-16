import {useEffect, useState} from 'react'
import {Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, Paper, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography, useMediaQuery, useTheme} from '@mui/material'
import AddRounded from '@mui/icons-material/AddRounded'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import ForumOutlined from '@mui/icons-material/ForumOutlined'
import SearchOffRounded from '@mui/icons-material/SearchOffRounded'
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded'
import ScheduleRounded from '@mui/icons-material/ScheduleRounded'
import ChatBubbleOutlineRounded from '@mui/icons-material/ChatBubbleOutlineRounded'
import {useSelector} from 'react-redux'
import {Link} from 'react-router-dom'
import {selectIsSuperAdmin} from '../../../redux/RoleSlice'
import {DataProvider} from '../../../Core/DataProvider'
import {apiErrorMessage} from '../../../Core/ApiError'
import {formatDate} from '../../../Core/FormatDate'
import {ManagementHero} from '../../../Components/ManagementWorkspace/ManagementHero'
import {PanelPagination} from '../../../Components/Pagination/PanelPagination'
import {FilterPanel} from '../../../Components/Filter/FilterPanel'
import DatePickerFilter from '../../../Components/Filter/DatePicker'
import FileInput from '../../Files/FileInput'
import {TicketsCreate} from '../Create/TicketsCreate'
import {TicketConversation} from '../Edit/TicketsEdit'
import {TicketsType, TICKET_STATUSES, TICKET_CATEGORIES, ticketCreateDefaults, TicketCreateInput} from '../Tickets'
import styles from './ticketsWorkspace.module.css'

const number = (value: number) => value.toLocaleString('fa-IR')
const categoryLabel = (ticket: TicketsType) => ticket.category_display || TICKET_CATEGORIES.find(item => item.value === ticket.category)?.label || 'متفرقه'
function TicketStatus({ticket}: {ticket: TicketsType}) {
    const option = TICKET_STATUSES.find(item => item.value === ticket.status)
    return <Chip size="small" variant="outlined" color={option?.color} label={option?.label || ticket.status_display || ticket.status} sx={theme => theme.palette.mode === 'dark' ? {color: 'text.primary'} : {}}/>
}

export function TicketsList() {
    const admin = useSelector(selectIsSuperAdmin), theme = useTheme()
    const desktop = useMediaQuery(theme.breakpoints.up('lg')), mobile = useMediaQuery(theme.breakpoints.down('sm'))
    const [search, setSearch] = useState(''), [status, setStatus] = useState(''), [category, setCategory] = useState('')
    const [start, setStart] = useState(''), [end, setEnd] = useState(''), [page, setPage] = useState(1), [attempt, setAttempt] = useState(0)
    const [rows, setRows] = useState<TicketsType[]>([]), [count, setCount] = useState(0), [stats, setStats] = useState<Record<string, number>>({})
    const [assignees, setAssignees] = useState<{id: number; first_name: string; last_name: string}[]>([])
    const [loading, setLoading] = useState(true), [error, setError] = useState(''), [open, setOpen] = useState(false)
    const [creating, setCreating] = useState(false), [selected, setSelected] = useState<number | null>(null)
    const [form, setForm] = useState<TicketCreateInput>(ticketCreateDefaults)
    const invalid = !!(start && end && start > end)
    const filtered = !!(search || status || category || start || end)
    const params = new URLSearchParams({search, status, category, start_date: start, end_date: end, page: String(page), page_size: '12'}).toString()
    useEffect(() => {
        let active = true
        setLoading(true); setError('')
        if (invalid) {setRows([]); setCount(0); setStats({}); setLoading(false); return}
        const timer = setTimeout(() => {
            DataProvider.get<{results: TicketsType[]; total_results: number; stats?: Record<string, number>; assignees?: typeof assignees}>('tickets/?' + params)
                .then(response => {
                    if (!active) return
                    setRows(response.data.results); setCount(response.data.total_results)
                    setStats(response.data.stats || {}); setAssignees(response.data.assignees || [])
                    const last = Math.max(1, Math.ceil(response.data.total_results / 12))
                    if (page > last) setPage(last)
                })
                .catch(reason => {if (active) {setError(apiErrorMessage(reason, 'دریافت تیکت‌ها انجام نشد.')); setRows([]); setCount(0); setStats({})}})
                .finally(() => {if (active) setLoading(false)})
        }, 200)
        return () => {active = false; clearTimeout(timer)}
    }, [params, attempt, invalid, page])
    const refresh = () => setAttempt(value => value + 1)
    const reset = () => {setSearch(''); setStatus(''); setCategory(''); setStart(''); setEnd(''); setPage(1)}
    const created = () => {setOpen(false); setForm(ticketCreateDefaults); reset(); refresh()}
    const action = (ticket: TicketsType) => admin
        ? <Button onClick={() => setSelected(ticket.id)} endIcon={<ArrowBackRounded/>}>مشاهده و پاسخ</Button>
        : <Button component={Link} to={`/tickets/${ticket.id}`} endIcon={<ArrowBackRounded/>}>مشاهده گفتگو و پیگیری</Button>

    return <Box className={styles.workspace} dir="rtl">
        <ManagementHero tickets admin={admin} action={!admin ? <Button variant="contained" startIcon={<AddRounded/>} onClick={() => setOpen(true)}>ثبت تیکت جدید</Button> : undefined}/>
        <Paper variant="outlined" className={styles.summary} component="section" aria-label={filtered ? 'خلاصه نتایج فیلترشده' : 'خلاصه وضعیت تیکت‌ها'}>
            {TICKET_STATUSES.map(option => <div className={styles.summaryItem} key={option.value}>
                <Box component="span" className={styles.statusDot} sx={{bgcolor: option.color === 'default' ? 'text.disabled' : `${option.color}.main`}}/>
                <span>{option.label}</span><strong>{loading || invalid || error ? '—' : number(stats[option.value] || 0)}</strong>
            </div>)}
        </Paper>
        <FilterPanel onRefresh={refresh} refreshing={loading} onReset={reset}>
            <div className={styles.filters}>
                <FileInput label="جستجوی تیکت" placeholder="موضوع یا متن درخواست…" value={search} onChange={event => {setSearch(event.target.value); setPage(1)}}/>
                <FileInput select label="دسته‌بندی تیکت" value={category} onChange={event => {setCategory(event.target.value); setPage(1)}}>
                    <MenuItem value="">همه دسته‌ها</MenuItem>{TICKET_CATEGORIES.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
                </FileInput>
                <FileInput select label="وضعیت" value={status} onChange={event => {setStatus(event.target.value); setPage(1)}}>
                    <MenuItem value="">همه وضعیت‌ها</MenuItem>{TICKET_STATUSES.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
                </FileInput>
                <DatePickerFilter fixedLabel mode="controlled" item={{label: 'از تاریخ'}} value={start} onChange={value => {setStart(value || ''); setPage(1)}}/>
                <DatePickerFilter fixedLabel mode="controlled" item={{label: 'تا تاریخ'}} value={end} onChange={value => {setEnd(value || ''); setPage(1)}}/>
            </div>
        </FilterPanel>
        <Paper component="section" aria-label="فهرست تیکت‌ها" aria-busy={loading} variant="outlined" className={styles.inbox}>
            <div className={styles.inboxHeading}>
                <div><Typography component="h2" fontSize={16} fontWeight={800}>{admin ? 'درخواست‌های کاربران' : 'تیکت‌های من'}</Typography><Typography fontSize={12} color="text.secondary">{admin ? 'انتخاب درخواست، بررسی گفتگو و رسیدگی' : 'گفتگوها و آخرین وضعیت درخواست‌های پشتیبانی شما'}</Typography></div>
                <Chip size="small" variant="outlined" label={loading || invalid || error ? '—' : `${number(count)} تیکت`}/>
            </div>
            {loading && <LinearProgress aria-label="دریافت فهرست تیکت‌ها"/>}
            {invalid ? <Alert severity="warning" sx={{m: 2}}>تاریخ پایان باید پس از شروع باشد.</Alert>
                : error ? <Alert severity="error" sx={{m: 2}} action={<Button onClick={refresh}>تلاش مجدد</Button>}>{error}</Alert>
                : loading ? <Stack spacing={2} className={styles.loading} aria-label="در حال دریافت تیکت‌ها">{[1, 2, 3].map(id => <Skeleton variant="rounded" key={id} height={90}/>)}</Stack>
                : !rows.length ? <div className={styles.empty}>
                    <Box className={styles.emptyIcon} sx={{bgcolor: 'action.hover', color: 'primary.main'}}>{filtered ? <SearchOffRounded/> : <ForumOutlined/>}</Box>
                    <Typography component="h3" fontSize={18} fontWeight={800}>{filtered ? 'تیکتی با این فیلترها پیدا نشد' : admin ? 'صندوق تیکت‌ها خالی است' : 'هنوز تیکتی ثبت نکرده‌اید'}</Typography>
                    <Typography color="text.secondary" fontSize={13}>{filtered ? 'عبارت جستجو یا فیلترها را تغییر دهید تا درخواست موردنظر را پیدا کنید.' : admin ? 'درخواست‌های جدید کاربران برای بررسی و پاسخ‌گویی در این بخش نمایش داده می‌شوند.' : 'از دکمهٔ «ثبت تیکت جدید» بالای صفحه استفاده کنید؛ پاسخ‌ها و روند رسیدگی را همین‌جا دنبال کنید.'}</Typography>
                    {filtered && <Button variant="outlined" onClick={reset}>نمایش همه تیکت‌ها</Button>}
                </div>
                : admin && desktop ? <TableContainer sx={{border: 0, borderTop: '1px solid', borderColor: 'divider', borderRadius: 0}}><Table aria-label="درخواست‌های پشتیبانی" className={styles.table} sx={{'& .MuiTableCell-root': {borderColor: 'divider'}, '& .MuiTableCell-head': {bgcolor: 'action.hover', color: 'text.secondary'}}}>
                    <TableHead><TableRow>{['موضوع درخواست', 'ثبت‌کننده', 'وضعیت رسیدگی', 'آخرین تغییر', ''].map((label, index) => <TableCell key={index} aria-label={label || 'عملیات'}>{label}</TableCell>)}</TableRow></TableHead>
                    <TableBody>{rows.map(ticket => <TableRow hover key={ticket.id}>
                        <TableCell><Typography fontWeight={700} fontSize={13}>{ticket.subject}</Typography><Typography fontSize={11} color="text.secondary" sx={{mt: .5}}>#{number(ticket.id)} · {categoryLabel(ticket)}</Typography></TableCell>
                        <TableCell><Typography fontSize={12}>{ticket.creator_name || 'کاربر'}</Typography></TableCell>
                        <TableCell><TicketStatus ticket={ticket}/></TableCell>
                        <TableCell><Typography fontSize={11} color="text.secondary">{formatDate(ticket.updated_at)}</Typography></TableCell>
                        <TableCell>{action(ticket)}</TableCell>
                    </TableRow>)}</TableBody>
                </Table></TableContainer>
                : <div className={styles.cards}>{rows.map(ticket => <Paper component="article" aria-label={ticket.subject} key={ticket.id} variant="outlined" className={styles.card}>
                    <div className={styles.cardTop}><TicketStatus ticket={ticket}/><Typography fontSize={11} color="text.secondary">#{number(ticket.id)}</Typography></div>
                    <Typography component="h3" fontSize={15} fontWeight={800} className={styles.subject}>{ticket.subject}</Typography>
                    <Typography fontSize={11} color="text.secondary">{categoryLabel(ticket)}</Typography>
                    <div className={styles.cardMeta}>
                        {admin && <span><PersonOutlineRounded/>{ticket.creator_name || 'کاربر'}</span>}
                        <span><ChatBubbleOutlineRounded/>{number(ticket.messages_count || 0)} پیام</span>
                        <span><ScheduleRounded/>{formatDate(ticket.updated_at)}</span>
                    </div>
                    <div className={styles.cardAction}>{action(ticket)}</div>
                </Paper>)}</div>}
            {!invalid && !error && !loading && count > 12 && <Box sx={{px: {xs: 1.5, sm: 2.5}, pb: 2}}><PanelPagination total={count} pageSize={12} itemLabel="تیکت" disabled={loading} page={page} count={Math.ceil(count / 12)} onChange={(_, value) => setPage(value)}/></Box>}
        </Paper>
        <Dialog open={open} onClose={() => !creating && setOpen(false)} fullWidth maxWidth="sm" fullScreen={mobile} aria-labelledby="ticket-create-title" PaperProps={{sx: {borderRadius: {xs: 0, sm: 4}}}}>
            <DialogTitle id="ticket-create-header" component="div" className={styles.dialogHeading}><div><Typography component="h2" id="ticket-create-title" fontSize={18} fontWeight={800}>ثبت تیکت جدید</Typography><Typography fontSize={12} color="text.secondary">موضوع و جزئیات درخواست را برای پشتیبانی بنویسید.</Typography></div><IconButton aria-label="بستن فرم تیکت" disabled={creating} onClick={() => setOpen(false)}><CloseRounded/></IconButton></DialogTitle>
            <DialogContent dividers><TicketsCreate embedded data={form} setData={setForm} onSuccess={created} onPendingChange={setCreating}/></DialogContent>
        </Dialog>
        <Dialog open={selected !== null} onClose={() => setSelected(null)} fullWidth maxWidth="md" fullScreen={mobile} aria-labelledby="ticket-conversation-title" PaperProps={{sx: {borderRadius: {xs: 0, sm: 4}}}}>
            <DialogTitle id="ticket-conversation-header" component="div" className={styles.dialogHeading}><Typography id="ticket-conversation-title" component="h2" fontSize={18} fontWeight={800}>گفتگو و رسیدگی به تیکت</Typography><IconButton aria-label="بستن جزئیات تیکت" onClick={() => setSelected(null)}><CloseRounded/></IconButton></DialogTitle>
            <DialogContent dividers>{selected !== null && <TicketConversation embedded key={selected} ticketId={selected} onChanged={refresh} assignees={assignees}/>}</DialogContent>
        </Dialog>
    </Box>
}
