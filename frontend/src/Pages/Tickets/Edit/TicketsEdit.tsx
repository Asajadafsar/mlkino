import {ListEmptyState} from '../../../Components/EmptyState/ListEmptyState'
import {useCallback, useContext, useEffect, useRef, useState} from 'react'
import {alpha} from '@mui/material/styles'
import {Accordion, AccordionDetails, AccordionSummary, Alert, Avatar, Box, Button, Chip, IconButton, LinearProgress, MenuItem, Paper, Skeleton, Stack, Typography, useMediaQuery, useTheme} from '@mui/material'
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import ForumOutlined from '@mui/icons-material/ForumOutlined'
import InfoOutlined from '@mui/icons-material/InfoOutlined'
import LockOutlined from '@mui/icons-material/LockOutlined'
import LockOpenOutlined from '@mui/icons-material/LockOpenOutlined'
import RefreshRounded from '@mui/icons-material/RefreshRounded'
import {useSelector} from 'react-redux'
import {Link, useParams} from 'react-router-dom'
import {DataProvider} from '../../../Core/DataProvider'
import {apiErrorMessage} from '../../../Core/ApiError'
import {selectIsSuperAdmin} from '../../../redux/RoleSlice'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {formatDate} from '../../../Core/FormatDate'
import FileInput from '../../Files/FileInput'
import {TicketsType, TicketStatus, TICKET_STATUSES, TICKET_CATEGORIES} from '../Tickets'
import {TicketReply} from '../TicketReply'
import {TicketAttachment} from '../TicketAttachment'
import styles from '../ticketDetail.module.css'

type Assignee = {id: number; first_name: string; last_name: string}
const number = (value: number) => value.toLocaleString('fa-IR')

export function TicketConversation({ticketId, onChanged, assignees = [], embedded = false}: {
    ticketId: number | string; onChanged?: () => void; assignees?: Assignee[]; embedded?: boolean
}) {
    const isAdmin = useSelector(selectIsSuperAdmin), {user} = useContext(CurrentUserContext), theme = useTheme()
    const compact = useMediaQuery(theme.breakpoints.down('lg')) || embedded
    const [ticket, setTicket] = useState<TicketsType | null>(null), [loading, setLoading] = useState(true)
    const [error, setError] = useState(''), [saving, setSaving] = useState(false), [attempt, setAttempt] = useState(0)
    const [directory, setDirectory] = useState<Assignee[]>([]), [directoryError, setDirectoryError] = useState(''), [directoryLoading, setDirectoryLoading] = useState(false)
    const revision = useRef(0), activeId = useRef(ticketId)
    activeId.current = ticketId
    const load = useCallback(async () => (await DataProvider.get<TicketsType>(`tickets/${ticketId}/`)).data, [ticketId])
    useEffect(() => {
        let active = true
        const version = ++revision.current
        setLoading(true); setError('')
        load().then(data => {if (active && version === revision.current) setTicket(data)})
            .catch(reason => {if (active && version === revision.current) setError(apiErrorMessage(reason, 'دریافت گفتگو انجام نشد. دوباره تلاش کنید.'))})
            .finally(() => {if (active) setLoading(false)})
        return () => {active = false}
    }, [load, attempt])
    useEffect(() => {
        if (!isAdmin || assignees.length) return
        let active = true
        setDirectoryLoading(true); setDirectoryError('')
        DataProvider.get<{assignees?: Assignee[]}>('tickets/?page_size=1')
            .then(response => {if (active) setDirectory(response.data.assignees || [])})
            .catch(reason => {if (active) setDirectoryError(apiErrorMessage(reason, 'دریافت مسئولان رسیدگی انجام نشد.'))})
            .finally(() => {if (active) setDirectoryLoading(false)})
        return () => {active = false}
    }, [isAdmin, assignees.length, attempt])
    const current = ticket?.id === Number(ticketId) ? ticket : null
    const updated = (data: TicketsType) => {if (data.id !== Number(activeId.current)) return; revision.current++; setTicket(data); onChanged?.()}
    const mutate = async (path: string, data: object) => {
        if (saving) return
        setSaving(true); setError('')
        try {updated((await DataProvider.patch<TicketsType>(`tickets/${ticketId}/${path}/`, {data})).data)}
        catch (reason) {setError(apiErrorMessage(reason, 'تغییر وضعیت تیکت انجام نشد. دوباره تلاش کنید.'))}
        finally {setSaving(false)}
    }
    if (!current) return error ? <Alert severity="error" action={<Button onClick={() => setAttempt(value => value + 1)}>تلاش مجدد</Button>}>{error}</Alert>
        : <Stack spacing={2} aria-label="دریافت تیکت"><Skeleton variant="rounded" height={110}/><Skeleton variant="rounded" height={300}/></Stack>
    const status = TICKET_STATUSES.find(option => option.value === current.status)
    const messages = (current.messages || []).filter(message => isAdmin || !message.is_internal)
    const choices = [...(assignees.length ? assignees : directory)]
    if (current.assigned_to && !choices.some(person => person.id === current.assigned_to)) choices.push({id: current.assigned_to, first_name: current.assigned_to_name || `کاربر ${number(current.assigned_to)}`, last_name: ''})
    const information = <Stack spacing={2.5}>
        <dl className={styles.information}>
            {[['ثبت‌کننده', current.creator_name || 'کاربر'], ['دسته‌بندی', current.category_display || TICKET_CATEGORIES.find(item => item.value === current.category)?.label || 'متفرقه'], ['تاریخ ثبت', formatDate(current.created_at)], ['آخرین بروزرسانی', formatDate(current.updated_at)], ...(!isAdmin ? [['مسئول رسیدگی', current.assigned_to_name || 'تعیین نشده']] : []), ...(current.closed_at ? [['تاریخ بسته‌شدن', formatDate(current.closed_at)]] : [])].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {isAdmin ? <Stack spacing={2}>
            <FileInput select label="وضعیت رسیدگی" value={current.status} disabled={saving} onChange={event => mutate('status', {status: event.target.value as TicketStatus})}>{TICKET_STATUSES.map(option => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}</FileInput>
            <FileInput select label="مسئول رسیدگی" value={current.assigned_to || ''} disabled={saving || directoryLoading} onChange={event => mutate('assign', {assigned_to: event.target.value ? Number(event.target.value) : null})}><MenuItem value="">بدون مسئول</MenuItem>{choices.map(person => <MenuItem key={person.id} value={person.id}>{person.first_name} {person.last_name}</MenuItem>)}</FileInput>
            {directoryError && <Alert severity="error" action={<Button onClick={() => setAttempt(value => value + 1)}>تلاش مجدد</Button>}>{directoryError}</Alert>}
        </Stack> : current.status !== 'closed' && <Button variant="outlined" color="inherit" startIcon={<LockOutlined/>} disabled={saving} onClick={() => mutate('status', {status: 'closed'})}>بستن تیکت</Button>}
    </Stack>

    return <Box className={styles.detail} dir="rtl" sx={{'--ticket-detail-divider': theme.palette.divider, '& .file-field > label': {color: 'text.secondary'}, '& .file-field .MuiInputBase-root': {bgcolor: 'background.paper'}, '& .file-field .MuiOutlinedInput-notchedOutline': {borderColor: theme.palette.divider + ' !important'}, '& .file-field .Mui-focused .MuiOutlinedInput-notchedOutline': {borderColor: theme.palette.primary.main + ' !important'}}}>
        <Paper component="header" variant="outlined" className={styles.header}>
            <Box className={styles.headerIcon} sx={{bgcolor: 'action.selected', color: 'primary.main'}}><ForumOutlined/></Box>
            <div className={styles.headingCopy}><Typography color="text.secondary" fontSize={12}>تیکت #{number(current.id)}</Typography><Typography component={embedded ? 'h3' : 'h1'} fontSize={{xs: 19, sm: 23}} fontWeight={900} lineHeight={1.8}>{current.subject}</Typography></div>
            <Chip size="small" variant="outlined" color={status?.color} label={status?.label || current.status_display} sx={theme => theme.palette.mode === 'dark' ? {color: 'text.primary'} : {}}/>
        </Paper>
        {error && <Alert severity="error">{error}</Alert>}
        <Box className={`${styles.layout} ${compact ? styles.compact : ''}`}>
            <Box component="aside" className={styles.sidebar}>
                {compact ? <Accordion disableGutters elevation={0} className={styles.infoAccordion}>
                    <AccordionSummary expandIcon={<ExpandMoreRounded/>} aria-controls="ticket-information-content" id="ticket-information-heading"><Stack direction="row" alignItems="center" gap={1}><InfoOutlined color="primary" fontSize="small"/><Typography fontSize={13} fontWeight={700}>اطلاعات و رسیدگی به تیکت</Typography></Stack></AccordionSummary>
                    <AccordionDetails id="ticket-information-content">{information}</AccordionDetails>
                </Accordion> : <Paper variant="outlined" className={styles.infoPanel}><Typography component="h2" fontSize={14} fontWeight={800} sx={{mb: 2.5}}>اطلاعات تیکت</Typography>{information}</Paper>}
            </Box>
            <Stack spacing={2.5} className={styles.main}>
                <Paper component="section" variant="outlined" className={styles.thread} aria-label="تاریخچه گفتگو" aria-busy={loading}>
                    <div className={styles.threadHeading}><div><Typography component={embedded ? 'h4' : 'h2'} fontSize={15} fontWeight={800}>گفتگو و پاسخ‌ها</Typography><Typography color="text.secondary" fontSize={11}>{number(messages.length)} پیام · به ترتیب زمان ارسال</Typography></div><IconButton color="primary" aria-label="بازخوانی گفتگو" disabled={loading || saving} onClick={() => setAttempt(value => value + 1)}><RefreshRounded/></IconButton></div>
                    {loading && <LinearProgress aria-label="بازخوانی گفتگو"/>}
                    {messages.length ? messages.map((message, index) => <Box component="article" aria-label={`پیام ${number(index + 1)}`} key={message.id} className={styles.message} sx={{borderColor: 'divider', ...(message.is_internal ? {bgcolor: theme => alpha(theme.palette.warning.main, .06)} : {})}}>
                        <div className={styles.messageHeading}>
                            <Avatar sx={{width: 34, height: 34, bgcolor: theme => alpha(message.is_internal ? theme.palette.warning.main : theme.palette.primary.main, .1), color: message.is_internal ? 'warning.main' : 'primary.main', fontSize: 13}}>{(message.author_name || 'ک')[0]}</Avatar>
                            <div className={styles.author}><Typography fontSize={13} fontWeight={800}>{message.author_name || `کاربر ${number(message.author)}`}{message.author === user.id && <Typography component="span" color="text.secondary" fontSize={11}> (شما)</Typography>}</Typography><Typography fontSize={11} color="text.secondary">{index === 0 ? 'درخواست اولیه' : message.author === current.creator ? 'ثبت‌کنندهٔ تیکت' : 'پشتیبانی'}</Typography></div>
                            <Typography component="time" dateTime={message.created_at} fontSize={10} color="text.secondary">{formatDate(message.created_at)}</Typography>
                        </div>
                        <div className={styles.messageContent}>
                            {message.is_internal && <Chip size="small" variant="outlined" color="warning" icon={<LockOutlined/>} label="یادداشت داخلی پشتیبانی" sx={{mb: 1.5}}/>}
                            {message.body && <Typography fontSize={14} lineHeight={2.1} sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{message.body}</Typography>}
                            {message.attachment && <Box sx={{mt: message.body ? 2 : 0}}><TicketAttachment attachment={message.attachment}/></Box>}
                        </div>
                    </Box>) : <ListEmptyState title="هنوز پیامی در این گفتگو ثبت نشده است." compact/>}
                </Paper>
                {current.status === 'closed' ? <Paper variant="outlined" className={styles.closed}>
                    <Box sx={{color: 'text.secondary'}}><LockOutlined/></Box><Typography fontWeight={800}>این تیکت بسته شده است</Typography><Typography fontSize={12} color="text.secondary">{isAdmin ? 'برای ادامهٔ گفتگو، وضعیت تیکت را از بخش اطلاعات تغییر دهید.' : 'برای ارسال پیام جدید، ابتدا تیکت را بازگشایی کنید.'}</Typography>
                    {!isAdmin && <Button variant="outlined" disabled={saving} startIcon={<LockOpenOutlined/>} onClick={() => mutate('status', {status: 'open'})}>بازگشایی تیکت</Button>}
                </Paper> : <TicketReply key={current.id} ticketId={current.id} onUpdated={updated} disabled={saving}/>}
            </Stack>
        </Box>
    </Box>
}

export function TicketsEdit() {
    const {id} = useParams()
    return <Stack spacing={2.5} sx={{minWidth: 0}}><Button component={Link} to="/tickets" startIcon={<ArrowForwardRounded/>} sx={{alignSelf: 'flex-start', fontSize: 12}}>بازگشت به تیکت‌ها</Button><TicketConversation ticketId={id!}/></Stack>
}
