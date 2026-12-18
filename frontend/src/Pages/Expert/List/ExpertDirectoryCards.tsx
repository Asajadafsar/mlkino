import {useId, useState} from 'react'
import {Link} from 'react-router-dom'
import {Avatar, Button, Chip, Collapse, IconButton, Paper, Tooltip, Typography, useTheme} from '@mui/material'
import BadgeOutlined from '@mui/icons-material/BadgeOutlined'
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined'
import PhoneOutlined from '@mui/icons-material/PhoneOutlined'
import PlaceOutlined from '@mui/icons-material/PlaceOutlined'
import WorkOutlineRounded from '@mui/icons-material/WorkOutlineRounded'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded'
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded'
import {ImpersonateButton} from '../../../Components/Impersonation/ImpersonateButton'
import {formatDate} from '../../../Core/FormatDate'
import APP_URL, {ACCOUNTS_URL} from '../../../Core/APP_URL'
import styles from './expertDirectoryCards.module.css'

type Props = {rows: any[]; cards: boolean; viewerRole: string; onProfile: (id: number) => void; onDismiss: (id: number) => void}
function avatarUrl(value?: string) {
    if (!value) return undefined
    if (value.startsWith('/accounts/')) return ACCOUNTS_URL + value.slice('/accounts'.length)
    try {const url = new URL(value, APP_URL + '/'); return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined} catch {return undefined}
}

function ExpertCard({row, viewerRole, onProfile, onDismiss}: Omit<Props, 'rows' | 'cards'> & {row: any}) {
    const theme = useTheme(), titleId = useId(), actionsId = useId()
    const [more, setMore] = useState(false)
    const name = row.full_name || [row.first_name, row.last_name].filter(Boolean).join(' ') || `حساب #${row.id}`
    const profile = row.expert_profile || {}
    const job = profile.job_title || row.job_title || 'کارشناس املاک'
    const specialties: string[] = Array.isArray(profile.specialties || row.specialties) ? profile.specialties || row.specialties : []
    const experience = profile.experience_years ?? row.experience_years
    const location = [row.province, row.city].filter(Boolean).filter((value, index, all) => all.indexOf(value) === index).join('، ')
    const code = profile.expert_code || row.expert_code
    const showEntry = ['superadmin', 'agency'].includes(viewerRole) && row.is_active
    const showDismiss = viewerRole === 'agency'
    const state = row.account_status || (row.is_active ? 'active' : 'inactive')
    const stateLabel = row.account_status_display || ({active: 'فعال', inactive: 'غیرفعال', suspended: 'مسدود'}[state] || 'وضعیت ثبت نشده')
    const shade = theme.palette.mode === 'dark' ? 'light' : 'main'
    const tone = state === 'active' ? theme.palette.success[shade] : state === 'suspended' ? theme.palette.error[shade] : theme.palette.text.secondary
    const style = {'--expert-surface': theme.palette.background.paper, '--expert-background': theme.palette.background.default, '--expert-text': theme.palette.text.primary, '--expert-muted': theme.palette.text.secondary, '--expert-divider': theme.palette.divider, '--expert-primary': theme.palette.primary[shade], '--expert-status': tone} as React.CSSProperties
    return <Paper component="article" variant="outlined" aria-labelledby={titleId} className={styles.card} style={style}>
        <div className={styles.cover}><span><BadgeOutlined/>کارشناس دفتر</span><Chip size="small" label={stateLabel} className={styles.status}/><WorkOutlineRounded className={styles.artwork} aria-hidden="true"/></div>
        <div className={styles.body}>
            <div className={styles.identity}>
                <IconButton aria-label={`مشاهده پروفایل ${name}`} onClick={() => onProfile(row.id)} className={styles.avatarButton}>
                    <Avatar src={avatarUrl(row.avatar)} alt={name} className={styles.avatar}>{name[0]}</Avatar>
                </IconButton>
                <div><Typography component="h2" id={titleId} fontSize={18} fontWeight={900}>{name}</Typography><Typography fontSize={12} color="text.secondary">{job}</Typography></div>
            </div>
            <div className={styles.specialties}>
                {specialties.slice(0, 2).map((value, index) => <Chip key={value + index} size="small" variant="outlined" label={value}/>)}
                {specialties.length > 2 && <Tooltip title={specialties.slice(2).join('، ')}><Button size="small" onClick={() => onProfile(row.id)} aria-label={`مشاهدهٔ همهٔ تخصص‌های ${name}`}>+{(specialties.length - 2).toLocaleString('fa-IR')}</Button></Tooltip>}
                {typeof experience === 'number' && experience >= 0 && <span className={styles.experience}><WorkOutlineRounded/>{experience.toLocaleString('fa-IR')} سال سابقه</span>}
            </div>
            <div className={styles.contact}>
                <div className={styles.phone}><span className={styles.infoIcon}><PhoneOutlined/></span><div><small>شماره تماس</small>{row.phone ? <a href={`tel:${row.phone}`} dir="ltr">{row.phone}</a> : <span>ثبت نشده</span>}</div>{row.phone && <IconButton component="a" href={`tel:${row.phone}`} aria-label={`تماس با ${name}`} size="small"><PhoneOutlined fontSize="small"/></IconButton>}</div>
                <div className={styles.location}><PlaceOutlined/><span>{location || 'موقعیت ثبت نشده'}</span></div>
            </div>
            <div className={styles.facts}>
                <div><BadgeOutlined/><span><small>{code ? 'کد کارشناسی' : 'شناسه پرونده'}</small><strong>{code || '#' + Number(row.id).toLocaleString('fa-IR')}</strong></span></div>
                <div><CalendarMonthOutlined/><span><small>تاریخ عضویت</small><strong>{row.date_joined ? formatDate(row.date_joined) : 'ثبت نشده'}</strong></span></div>
            </div>
        </div>
        <div className={styles.actions}>
            <Button component={Link} to={`/users/expert/${row.id}`} variant="contained" disableElevation endIcon={<ArrowBackRounded/>}>مشاهده و ویرایش پرونده</Button>
            <Button onClick={() => onProfile(row.id)} variant="outlined" startIcon={<PersonOutlineRounded/>}>پروفایل</Button>
            {(showEntry || showDismiss) && <IconButton aria-label={`اقدامات بیشتر ${name}`} aria-expanded={more} aria-controls={actionsId} onClick={() => setMore(value => !value)}><MoreHorizRounded/></IconButton>}
        </div>
        <Collapse in={more} id={actionsId}>
            <div className={styles.management}>
                <Typography fontSize={11} color="text.secondary">مدیریت همکاری با {name}</Typography>
                <div>{showEntry && <ImpersonateButton target={row}/>} {showDismiss && <Button color="error" variant="outlined" size="small" onClick={() => onDismiss(row.id)}>پایان همکاری</Button>}</div>
            </div>
        </Collapse>
    </Paper>
}

export function ExpertDirectoryCards({rows, cards, ...props}: Props) {
    return <div className={`${styles.grid} ${cards ? '' : styles.list}`}>{rows.map(row => <ExpertCard key={row.id} row={row} {...props}/>)}</div>
}
