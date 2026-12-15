import {useId, useState} from 'react'
import {Link} from 'react-router-dom'
import {Avatar, Box, Button, Chip, Collapse, IconButton, Menu, MenuItem, Paper, Typography, useTheme} from '@mui/material'
import ApartmentOutlined from '@mui/icons-material/ApartmentOutlined'
import EventAvailableOutlined from '@mui/icons-material/EventAvailableOutlined'
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined'
import PhoneOutlined from '@mui/icons-material/PhoneOutlined'
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import NotesOutlined from '@mui/icons-material/NotesOutlined'
import CheckRounded from '@mui/icons-material/CheckRounded'
import APP_URL, {ACCOUNTS_URL} from '../../Core/APP_URL'
import {dateTime, label, persianNumber, WorkflowRow} from './workflowClient'
import styles from './visitCards.module.css'

type Props = {
    rows: WorkflowRow[]; professional: boolean; saving: boolean
    onDecision: (row: WorkflowRow, decision: 'accept' | 'reject') => void
    onCancel: (row: WorkflowRow) => void
    onResult: (row: WorkflowRow) => void
}
const zone = 'Asia/Tehran'
function parsed(value: unknown) {
    if (typeof value !== 'string' || !value) return null
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}
function part(date: Date, options: Intl.DateTimeFormatOptions) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {timeZone: zone, ...options}).format(date)
}
function avatarUrl(value?: string) {
    if (!value) return undefined
    if (value.startsWith('/accounts/')) return ACCOUNTS_URL + value.slice('/accounts'.length)
    try {const url = new URL(value, APP_URL + '/'); return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined} catch {return undefined}
}
function preferredDay(value: string) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parsed(value + 'T12:00:00+03:30') : null
    return date ? part(date, {day: 'numeric', month: 'long', year: 'numeric'}) : value
}

function VisitCard({row, professional, saving, onDecision, onCancel, onResult}: Omit<Props, 'rows'> & {row: WorkflowRow}) {
    const theme = useTheme(), titleId = useId(), detailsId = useId()
    const [expanded, setExpanded] = useState(false), [menu, setMenu] = useState<HTMLElement | null>(null)
    const start = parsed(row.starts_at || row.slot?.starts_at), end = parsed(row.ends_at || row.slot?.ends_at)
    const clock = (date: Date) => part(date, {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
    const overnight = start && end && part(start, {dateStyle: 'short'}) !== part(end, {dateStyle: 'short'})
    const active = ['pending', 'confirmed'].includes(row.status)
    const shade = theme.palette.mode === 'dark' ? 'light' : 'main'
    const tone = row.status === 'confirmed' ? theme.palette.success[shade] : row.status === 'pending' ? theme.palette.warning[shade] : row.status === 'rejected' ? theme.palette.error[shade] : row.status === 'completed' ? theme.palette.primary[shade] : theme.palette.text.secondary
    const visitor = row.visitor_name || row.user_name || 'بازدیدکننده'
    const property = row.property_title || `بازدید ملک ${persianNumber(row.property_id)}`
    const stylesForTheme = {'--visit-surface': theme.palette.background.paper, '--visit-background': theme.palette.background.default, '--visit-text': theme.palette.text.primary, '--visit-muted': theme.palette.text.secondary, '--visit-divider': theme.palette.divider, '--visit-primary': theme.palette.primary[shade], '--visit-tone': tone} as React.CSSProperties
    const extraFields = [
        ['شروع بازدید', start ? dateTime(start.toISOString()) : 'ثبت نشده'],
        ['پایان بازدید', end ? dateTime(end.toISOString()) : 'ثبت نشده'],
        ['روزهای ثبت‌شده', row.preferred_days?.map(preferredDay).join('، ')],
        ['بازهٔ ثبت‌شده', row.preferred_time], ['نشانی دفتر', row.office_address],
    ].filter(([, value]) => value)
    return <Paper component="article" variant="outlined" className={styles.card} style={stylesForTheme} aria-labelledby={titleId}>
        <div className={styles.topline}><span className={styles.reference}><EventAvailableOutlined/>بازدید {persianNumber(row.id)}</span><Chip size="small" label={label(row.status)} className={styles.status}/></div>
        <div className={styles.body}>
            <div className={styles.property}>
                <span className={styles.propertyIcon}><ApartmentOutlined/></span>
                <div><Typography component="h2" id={titleId} fontSize={17} fontWeight={900}>{property}</Typography>
                    {row.property_id && <Button component={Link} to={`/files?demo=0&detail=${row.property_id}`} size="small" endIcon={<ArrowBackRounded/>} className={styles.propertyLink}>مشاهدهٔ ملک · MLK-{String(row.property_id).padStart(5, '0')}</Button>}
                </div>
            </div>
            <div className={styles.schedule}>
                <div className={styles.calendar}><strong>{start ? part(start, {day: 'numeric'}) : '—'}</strong><span>{start ? part(start, {month: 'long', year: 'numeric'}) : 'زمان ثبت نشده'}</span></div>
                <div className={styles.scheduleText}><span>{start ? part(start, {weekday: 'long'}) : 'زمان بازدید'}</span><strong>{start ? `${clock(start)}${end ? ' تا ' + clock(end) : ''}` : 'زمان ثبت نشده'}</strong><small><ScheduleOutlined/>{overnight ? 'پایان: ' + dateTime(row.ends_at || row.slot?.ends_at) : 'به وقت تهران'}</small></div>
            </div>
            <div className={styles.visitor}>
                <Avatar className={styles.visitorAvatar}>{visitor[0]}</Avatar>
                <div><span className={styles.caption}>بازدیدکننده</span><Typography fontSize={14} fontWeight={800}>{visitor}</Typography>{row.visitor_phone && <a className={styles.phone} dir="ltr" href={`tel:${row.visitor_phone}`}>{row.visitor_phone}</a>}</div>
                {row.visitor_phone && <IconButton component="a" href={`tel:${row.visitor_phone}`} aria-label={`تماس با ${visitor}`} className={styles.call}><PhoneOutlined fontSize="small"/></IconButton>}
            </div>
            {(row.expert_name || row.office_name) && <div className={styles.expert}>
                <Avatar alt={row.expert_name || 'مسئول بازدید'} src={avatarUrl(row.expert_avatar)} className={styles.expertAvatar}>{row.expert_name?.[0] || <ApartmentOutlined fontSize="small"/>}</Avatar>
                <div><span className={styles.caption}>مسئول بازدید</span><Typography fontSize={12} fontWeight={700}>{[row.expert_name, row.office_name].filter(Boolean).join(' · ')}</Typography></div>
            </div>}
            {row.notes && <div className={styles.notes}><NotesOutlined/><Typography fontSize={12} className={styles.notePreview}>{row.notes}</Typography></div>}
            {row.status === 'pending' && <div className={styles.pendingNote}><Typography fontSize={11}>پیش از تأیید، برای هماهنگی با بازدیدکننده تماس بگیرید.</Typography>{row.expires_at && <Typography fontSize={11}>مهلت پاسخ: {dateTime(row.expires_at)}</Typography>}</div>}
            {row.result && <div className={styles.result}><span>نتیجهٔ بازدید</span><strong>{label(row.result)}</strong>{row.next_follow_up_at && <small>پیگیری بعدی: {dateTime(row.next_follow_up_at)}</small>}</div>}
        </div>
        <div className={styles.actions}>
            {professional && row.status === 'pending' && <Button variant="contained" disableElevation startIcon={<CheckRounded/>} disabled={saving} onClick={() => onDecision(row, 'accept')}>تأیید بازدید</Button>}
            {professional && row.status === 'confirmed' && <Button variant="contained" disableElevation disabled={saving} onClick={() => onResult(row)}>ثبت نتیجهٔ بازدید</Button>}
            <Button className={styles.detailsButton} aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded(value => !value)} endIcon={<ExpandMoreRounded sx={{transform: expanded ? 'rotate(180deg)' : undefined}}/>}>جزئیات بازدید</Button>
            {active && <IconButton aria-label={`گزینه‌های بازدید ${persianNumber(row.id)}`} aria-haspopup="menu" aria-expanded={Boolean(menu)} disabled={saving} onClick={event => setMenu(event.currentTarget)}><MoreHorizRounded/></IconButton>}
        </div>
        <Collapse in={expanded} id={detailsId}>
            <div className={styles.details}>
                <Typography component="h3" fontSize={13} fontWeight={800}>اطلاعات تکمیلی</Typography>
                <dl className={styles.detailFields}>{extraFields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
                {row.notes && <Box sx={{mt: 2}}><Typography fontSize={11} color="text.secondary">یادداشت بازدید</Typography><Typography fontSize={12} sx={{mt: .5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{row.notes}</Typography></Box>}
                {row.status_description && <Box sx={{mt: 2}}><Typography fontSize={11} color="text.secondary">شرح نتیجه</Typography><Typography fontSize={12} sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{row.status_description}</Typography></Box>}
                {row.result === 'liked' && <Box sx={{mt: 2}}><Typography fontSize={13} fontWeight={800}>کمیسیون و سهم‌ها</Typography><dl className={styles.detailFields}>{[['owner_commission', 'کمیسیون مالک'], ['buyer_commission', 'کمیسیون خریدار'], ['commission_total', 'جمع کمیسیون'], ['expert_share', 'سهم کارشناس'], ['office_share', 'سهم دفتر']].map(([key, name]) => <div key={key}><dt>{name}</dt><dd>{persianNumber(row[key])} تومان</dd></div>)}</dl></Box>}
                {!!row.timeline?.length && <Box sx={{mt: 2}}><Typography fontSize={13} fontWeight={800}>روند پیگیری بازدید</Typography><ol className={styles.timeline}>{row.timeline.map((event: any) => <li key={event.attempt}><span>{persianNumber(event.attempt)}</span><div><strong>{event.expert_name}</strong><small>{label(event.status)}{event.created_at ? ' · ' + dateTime(event.created_at) : ''}</small></div></li>)}</ol></Box>}
            </div>
        </Collapse>
        <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)} MenuListProps={{'aria-label': 'اقدامات بازدید'}} PaperProps={{sx: {borderRadius: 2.5}}}>
            {professional && row.status === 'pending' && <MenuItem disabled={saving} onClick={() => {setMenu(null); onDecision(row, 'reject')}}>رد و ارجاع بعدی</MenuItem>}
            {active && <MenuItem disabled={saving} sx={{color: 'error.main'}} onClick={() => {setMenu(null); onCancel(row)}}>لغو بازدید</MenuItem>}
        </Menu>
    </Paper>
}

export function VisitCards({rows, ...props}: Props) {
    return <div className={styles.grid}>{rows.map(row => <VisitCard key={row.id} row={row} {...props}/>)}</div>
}
