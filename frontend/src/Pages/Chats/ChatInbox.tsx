import {useId, useState} from 'react'
import {alpha} from '@mui/material/styles'
import {Avatar, Box, Button, Collapse, IconButton, InputAdornment, ListItemButton, Stack, Tab, Tabs, TextField, Typography} from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded'
import MarkChatReadOutlinedIcon from '@mui/icons-material/MarkChatReadOutlined'
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined'
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded'
import DoneRoundedIcon from '@mui/icons-material/DoneRounded'
import type {Conversation} from './types'
import styles from './chatInbox.module.css'

type Props = {
    conversations: Conversation[]
    selectedId: number | null
    userId: number
    onSelect: (id: number) => void
    onNew: () => void
}
const fa = (count: number) => count.toLocaleString('fa-IR')
const normalize = (value: string) => value.trim().toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک')
const peerName = (chat: Conversation) => chat.peer.full_name || 'مخاطب'
function preview(chat: Conversation) {
    const message = chat.last_message
    if (!message) return 'گفتگو را شروع کنید'
    if (message.deleted_at) return 'پیام حذف شده'
    if (message.body) return message.body
    if (message.attachment_kind === 'voice' || message.attachment_type === 'voice') return 'پیام صوتی'
    if (message.attachment_type === 'image') return 'تصویر'
    return message.attachment ? 'فایل پیوست' : 'شروع گفتگو'
}
function updatedLabel(value: string) {
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) return ''
    const zone = {timeZone: 'Asia/Tehran'}
    const day = (date: Date) => date.toLocaleDateString('en-CA', zone)
    if (day(date) === day(new Date())) return date.toLocaleTimeString('fa-IR', {...zone, hour: '2-digit', minute: '2-digit'})
    if (day(date) === day(new Date(Date.now() - 86400000))) return 'دیروز'
    return date.toLocaleDateString('fa-IR', {...zone, day: 'numeric', month: 'short'})
}

export default function ChatInbox({conversations, selectedId, userId, onSelect, onNew}: Props) {
    const [tab, setTab] = useState('all')
    const [search, setSearch] = useState('')
    const [searchOpen, setSearchOpen] = useState(false)
    const searchId = useId()
    const query = normalize(search)
    const counts = {
        all: conversations.length,
        unread: conversations.filter(chat => chat.unread_count > 0).length,
        property: conversations.filter(chat => !!chat.properties?.length).length,
    }
    const visible = conversations.filter(chat =>
        (tab !== 'unread' || chat.unread_count > 0) &&
        (tab !== 'property' || !!chat.properties?.length) &&
        (!query || normalize([peerName(chat), chat.last_message?.deleted_at ? '' : chat.last_message?.body, ...(chat.properties || []).map(property => property.title)].filter(Boolean).join(' ')).includes(query)),
    )
    const filtered = tab !== 'all' || !!query
    const reset = () => {setTab('all'); setSearch('')}
    const emptyTitle = !conversations.length ? 'اولین گفتگوی شما از اینجا شروع می‌شود' : query ? 'گفتگویی پیدا نشد' : tab === 'unread' ? 'پیام خوانده‌نشده‌ای ندارید' : 'گفتگوی مرتبط با ملکی ندارید'
    const emptyText = !conversations.length ? 'شماره موبایل مخاطب را وارد کنید و ارتباط را شروع کنید.' : query ? 'نام مخاطب یا متن آخرین پیام را دوباره بررسی کنید.' : tab === 'unread' ? 'گفتگوهای شما به‌روز هستند؛ برای ادامه، همه گفتگوها را ببینید.' : 'گفتگوهایی که درباره یک ملک شروع می‌کنید، اینجا قرار می‌گیرند.'

    return <Stack component="aside" aria-label="گفتگوهای شما" className={`chat-inbox ${styles.inbox}`} sx={theme => ({
        width: {xs: '100%', md: 300, lg: 330}, flexShrink: 0,
        display: {xs: selectedId ? 'none' : 'flex', md: 'flex'},
        '--inbox-paper': theme.palette.background.paper,
        '--inbox-text': theme.palette.text.primary,
        '--inbox-muted': theme.palette.text.secondary,
        '--inbox-line': theme.palette.divider,
        '--inbox-accent': theme.palette.primary.main,
        '--inbox-tint': alpha(theme.palette.primary.main, .06),
        '--inbox-selected': alpha(theme.palette.primary.main, .09),
        '--inbox-outline': alpha(theme.palette.primary.main, .3),
    })}>
        <div className={styles.controls}>
            <header className={styles.heading}>
                <div><Typography component="h2">گفتگوها</Typography><Typography component="p">{fa(counts.all)} گفتگو در فهرست شما</Typography></div>
                <Button variant="contained" size="small" startIcon={<AddRoundedIcon/>} onClick={onNew} aria-label="شروع گفتگوی جدید">جدید</Button>
            </header>
            <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="fullWidth" aria-label="دسته‌بندی گفتگوها" className={styles.tabs}>
                {([
                    ['all', 'همه', 'همه گفتگوها'],
                    ['unread', 'نخوانده', 'گفتگوهای خوانده‌نشده'],
                    ['property', 'ملکی', 'گفتگوهای مرتبط با ملک'],
                ] as const).map(([key, title, label]) => <Tab key={key} value={key} className={styles.tab} aria-label={`${label}، ${fa(counts[key])}`} label={<span>{title}<b>{fa(counts[key])}</b></span>}/>)}
            </Tabs>
            <Button className={styles.searchToggle} onClick={() => setSearchOpen(value => !value)} aria-expanded={searchOpen} aria-controls={searchId}
                startIcon={<SearchRoundedIcon/>} endIcon={<ExpandMoreRoundedIcon className={searchOpen ? styles.expanded : undefined}/>}>
                {query ? 'جستجو در گفتگوها · فعال' : 'جستجو در گفتگوها'}
            </Button>
            <Collapse in={searchOpen} id={searchId} aria-hidden={!searchOpen}>
                <TextField className={styles.searchField} size="small" fullWidth value={search} onChange={event => setSearch(event.target.value)}
                    placeholder="نام مخاطب یا متن آخرین پیام" inputProps={{'aria-label': 'جستجو در گفتگوها'}}
                    InputProps={{startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small"/></InputAdornment>,
                        endAdornment: search ? <InputAdornment position="end"><IconButton size="small" aria-label="پاک کردن جستجوی گفتگوها" onClick={() => setSearch('')}><CloseRoundedIcon fontSize="small"/></IconButton></InputAdornment> : undefined}}/>
            </Collapse>
            {filtered && <div className={styles.results} aria-live="polite"><span>{fa(visible.length)} گفتگو</span><Button size="small" onClick={reset}>نمایش همه</Button></div>}
        </div>
        <Box component="ul" className={styles.list} aria-label="فهرست گفتگوها">
            {visible.map(chat => {
                const unread = chat.unread_count > 0
                const own = chat.last_message?.sender === userId && !chat.last_message?.deleted_at
                const property = chat.properties?.[0]
                return <li key={chat.id}>
                    <ListItemButton component="button" type="button" className={`${styles.row} ${unread ? styles.unread : ''}`} selected={selectedId === chat.id}
                        aria-label={`گفتگو با ${peerName(chat)}`} aria-current={selectedId === chat.id ? 'true' : undefined} onClick={() => onSelect(chat.id)}>
                        <Avatar className={styles.avatar} src={chat.peer.avatar || undefined}>{peerName(chat)[0]}</Avatar>
                        <span className={styles.rowBody}>
                            <span className={styles.rowTitle}><strong title={peerName(chat)}>{peerName(chat)}</strong><time dateTime={chat.updated_at}>{updatedLabel(chat.updated_at)}</time></span>
                            <span className={styles.rowPreview}><span className={styles.preview}>
                                {own && (chat.last_message?.read_at ? <DoneAllRoundedIcon className={styles.read} aria-label="خوانده شده"/> : <DoneRoundedIcon aria-label="ارسال شده"/>)}
                                <span>{own && 'شما: '}{preview(chat)}</span>
                            </span>{unread && <b className={styles.badge} aria-label={`${fa(chat.unread_count)} پیام خوانده‌نشده`}>{chat.unread_count > 99 ? '۹۹+' : fa(chat.unread_count)}</b>}</span>
                            {property && <span className={styles.property} title={property.title}><HomeWorkOutlinedIcon/><span>{property.title || (property.kind === 'request' ? 'درخواست ملک' : 'فایل ملکی')}</span>{(chat.properties?.length || 0) > 1 && <small>+{fa(chat.properties!.length - 1)}</small>}</span>}
                        </span>
                    </ListItemButton>
                </li>
            })}
            {!visible.length && <li className={styles.empty}>
                <span className={styles.emptyIcon}>{tab === 'unread' && !query ? <MarkChatReadOutlinedIcon/> : query ? <SearchRoundedIcon/> : <ChatBubbleOutlineRoundedIcon/>}</span>
                <Typography component="h3">{emptyTitle}</Typography><Typography component="p">{emptyText}</Typography>
                <Button variant={!conversations.length ? 'contained' : 'outlined'} onClick={!conversations.length ? onNew : reset}>{!conversations.length ? 'شروع اولین گفتگو' : 'نمایش همه گفتگوها'}</Button>
            </li>}
        </Box>
    </Stack>
}
