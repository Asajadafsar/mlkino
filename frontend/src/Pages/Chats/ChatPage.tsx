import NewConversationDialog from './NewConversationDialog'
import ChatInbox from './ChatInbox'
import {useCallback, useContext, useEffect, useRef, useState} from 'react'
import {Alert, Avatar, Box, Button, Chip, CircularProgress, IconButton, ListItemIcon, Menu, MenuItem, Paper, Snackbar, Stack, TextField, Tooltip, Typography} from '@mui/material'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import './chatWorkspace.css'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded'
import CallOutlinedIcon from '@mui/icons-material/CallOutlined'
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined'
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import {apiErrorMessage} from '../../Core/ApiError'
import SendRoundedIcon from '@mui/icons-material/SendRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined';
import {usePanelSettings} from '../../Core/PanelSettingsContext';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import {useSearchParams,Link} from 'react-router-dom'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {useRealtime} from '../../Core/RealtimeContext'
import {ChatAttachment, PendingAttachment} from './ChatAttachment'
import {ChatMessage, Conversation, mergeMessages} from './types'

const roleNames: Record<string, string> = {superadmin: 'مدیریت', agency: 'املاکی', expert: 'کارشناس', user: 'کاربر'}
const time = (date: string) => new Date(date).toLocaleTimeString('fa-IR', {hour: '2-digit', minute: '2-digit'})

export default function ChatPage() {
    const {user} = useContext(CurrentUserContext)
    const {settings}=usePanelSettings()
    const [notice,setNotice]=useState('')
    const {connected, conversations, lastEvent, reload, send, startCall, error: inboxError} = useRealtime()
    const [params, setParams] = useSearchParams()
    const selectedId = Number(params.get('conversation')) || null
    const propertyIntent=params.get('property')
    useEffect(()=>{if(!propertyIntent||params.get('conversation'))return;let active=true;DataProvider.post<any>(`workflows/properties/${propertyIntent}/chat/`,{data:{}}).then(async response=>{await reload();if(active)setParams({conversation:String(response.data.chat_id),property:propertyIntent},{replace:true})}).catch(e=>{if(active)setError(e.message||'گفتگوی این ملک برقرار نشد.')});return()=>{active=false}},[propertyIntent,params.get('conversation')])
    const [selected, setSelected] = useState<Conversation | null>(null)
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [loading, setLoading] = useState(false)
    const [sending, setSending] = useState(false)
    const [body, setBody] = useState('')
    const [attachment, setAttachment] = useState<File | null>(null)
    const [uploadProgress, setUploadProgress] = useState<number>()
    const [error, setError] = useState('')
    const [messageMenu, setMessageMenu] = useState<{position: {top: number; left: number}; message: ChatMessage} | null>(null)
    const [deletingId, setDeletingId] = useState<number | null>(null)
    const deletePending = useRef(false)
    const [copyNotice, setCopyNotice] = useState(false)
    const releasedHold = useRef<{x: number; y: number; until: number} | null>(null)
    const hold = useRef<{timer: ReturnType<typeof setTimeout>; x: number; y: number; pointerId: number; ready: boolean; message: ChatMessage} | null>(null)
    const [showInfo,setShowInfo]=useState(false)
    const [newCall,setNewCall]=useState(false)
    const [newOpen, setNewOpen] = useState(false)
    const [hasMore, setHasMore] = useState(false)
    const [typing, setTyping] = useState(false)
    const bottom = useRef<HTMLDivElement>(null)
    const fileInput = useRef<HTMLInputElement>(null)
    const imageInput = useRef<HTMLInputElement>(null)
    const typingTimer = useRef<ReturnType<typeof setTimeout>>()
    const lastTyping = useRef(0)
    const selectedRef = useRef(selectedId)
    selectedRef.current = selectedId
    const cancelHold = useCallback(() => {if (hold.current) clearTimeout(hold.current.timer); hold.current = null}, [])
    const openMessageMenu = (message: ChatMessage, left: number, top: number) => {
        cancelHold()
        if (deletePending.current || message.sender !== user.id || message.deleted_at || selectedRef.current !== message.conversation) return
        setMessageMenu({message, position: {left: Math.max(8, left), top: Math.max(8, top)}})
    }
    useEffect(() => cancelHold, [cancelHold])
    const choose = (id: number) => setParams({conversation: String(id)})
    const markRead = useCallback(async (rows: ChatMessage[], id: number) => {
        const unread = rows.filter(message => message.sender !== user.id && !message.read_at)
        if (!unread.length) return
        try {await DataProvider.post(`chats/${id}/read/`, {data: {last_message_id: Math.max(...rows.map(message => message.id))}}); await reload()}
        catch { /* Messages stay available; the next connection retries read status. */ }
    }, [user.id, reload])
    useEffect(() => {setSelected(null); setMessages([]); setBody(''); setAttachment(null);setShowInfo(false);setMessageMenu(null);cancelHold()}, [selectedId, cancelHold])
    useEffect(() => {
        let active = true
        if (!selectedId) {setSelected(null); setMessages([]); return}
        setLoading(true); setError('')
        Promise.all([
            DataProvider.get<Conversation>(`chats/${selectedId}/`),
            DataProvider.get<{results: ChatMessage[]; has_more: boolean}>(`chats/${selectedId}/messages/`),
        ]).then(([chat, history]) => {
            if (!active) return
            setSelected(chat.data); setMessages(previous => mergeMessages(previous, history.data.results)); setHasMore(history.data.has_more)
            markRead(history.data.results, selectedId)
        }).catch(error => {if (active) setError(error.message || 'گفتگو دریافت نشد')}).finally(() => {if (active) setLoading(false)})
        return () => {active = false; clearTimeout(typingTimer.current); setTyping(false)}
    }, [selectedId, markRead, connected])
    useEffect(() => {
        if (!lastEvent || !selectedId) return
        const {event, data} = lastEvent
        if (Number(data.conversation) !== selectedId) return
        if (event === 'chat.message') {
            setMessages(previous => mergeMessages(previous, [data]))
            if (!document.hidden) markRead([data], selectedId)
        } else if (event === 'chat.message.deleted') {
            if (hold.current?.message.id === data.message_id) cancelHold()
            setMessageMenu(current => current?.message.id === data.message_id ? null : current)
            setMessages(previous => previous.map(message => message.id === data.message_id ? {...message, body: '', attachment: null, deleted_at: new Date().toISOString()} : message))
        } else if (event === 'chat.message.read') {
            setMessages(previous => previous.map(message => message.sender !== data.reader_id && message.id <= data.last_message_id ? {...message, read_at: new Date().toISOString()} : message))
        } else if (event === 'chat.typing' && data.sender?.id !== user.id) {
            setTyping(Boolean(data.is_typing)); clearTimeout(typingTimer.current); typingTimer.current = setTimeout(() => setTyping(false), 2500)
        }
    }, [lastEvent, selectedId, user.id, markRead, cancelHold])
    useEffect(() => {bottom.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'})}, [messages.length, typing])
    const conversationStarted = (conversation: Conversation) => {
        setError(''); setNewOpen(false); choose(conversation.id)
        if (newCall) {startCall(conversation); setNewCall(false)}
        void reload().catch(reason => setError(apiErrorMessage(reason, 'به‌روزرسانی فهرست گفتگوها انجام نشد.')))
    }
    const selectAttachment = (file?: File) => {
        if (!file) return
        if (!/\.(jpe?g|png|webp|avif|pdf|docx|xlsx|zip|mp3|ogg|wav|m4a|webm)$/i.test(file.name)) {
            setError('فرمت پیوست پشتیبانی نمی‌شود.')
        } else if (file.size > 10 * 1024 * 1024) {
            setError('حداکثر حجم پیوست ۱۰ مگابایت است.')
        } else {
            setError('')
            setAttachment(file)
        }
    }
    const submit = async () => {
        if (!selectedId || sending || (!body.trim() && !attachment)) return
        const id = selectedId
        setSending(true); setError('')
        try {
            let data: FormData | Record<string, unknown> = {body: body.trim()}
            if (attachment) {
                data = new FormData()
                data.append('body', body.trim())
                data.append('attachment', attachment)
                setUploadProgress(0)
            }
            const response = await DataProvider.post<ChatMessage>(`chats/${id}/messages/`, {
                data,
                ...(attachment ? {onUploadProgress: (event: ProgressEvent) => {
                    if (event.total > 0) setUploadProgress(Math.min(100, Math.round(event.loaded / event.total * 100)))
                }} : {}),
            })
            if (selectedRef.current === id) {setMessages(previous => mergeMessages(previous, [response.data])); setBody(''); setAttachment(null)}
            await reload()
        } catch (reason) {setError(apiErrorMessage(reason, 'ارسال انجام نشد. متن و پیوست پیام حفظ شده‌اند.'))}
        finally {setSending(false); setUploadProgress(undefined)}
    }
    const older = async () => {
        if (!selectedId || !messages.length) return
        try {const response = await DataProvider.get<{results: ChatMessage[]; has_more: boolean}>(`chats/${selectedId}/messages/?before=${messages[0].id}`); if(selectedRef.current===selectedId){setMessages(previous => mergeMessages(previous, response.data.results)); setHasMore(response.data.has_more)}}
        catch (error: any) {setError(error.message)}
    }
    const deleteMessage = async (message: ChatMessage) => {
        if (deletePending.current || message.sender !== user.id || message.deleted_at) return
        deletePending.current = true; setDeletingId(message.id); setError('')
        try {
            await DataProvider.delete(`chats/${message.conversation}/messages/${message.id}/`)
            if (selectedRef.current === message.conversation) setMessages(previous => previous.map(item => item.id === message.id ? {...item, deleted_at: new Date().toISOString(), body: '', attachment: null} : item))
        } catch (reason) {
            if (selectedRef.current === message.conversation) setError(apiErrorMessage(reason, 'حذف پیام انجام نشد؛ دوباره تلاش کنید.'))
        } finally {deletePending.current = false; setDeletingId(null)}
    }
    const copyMessage = async (message: ChatMessage) => {
        try {await navigator.clipboard.writeText(message.body); setCopyNotice(true)}
        catch {setError('کپی متن در این مرورگر انجام نشد؛ متن پیام را انتخاب و کپی کنید.')}
    }
    const archiveSelected=async()=>{if(!selectedId||sending)return;setSending(true);try{await DataProvider.post('workflows/archive/',{data:{entity_type:'conversation',id:selectedId,archived:true}});await reload();setParams({});setNotice('گفتگو بایگانی شد.')}catch(e:any){setError(e.message||'بایگانی گفتگو انجام نشد.')}finally{setSending(false)}}
    const unreadCount=conversations.reduce((sum,chat)=>sum+chat.unread_count,0)
    return <Stack spacing={2} className="chat-workspace">
        <header className="chat-hero" style={{'--chat-image':"url('/assets/estate-hero-v1.webp')"} as React.CSSProperties}><div className="chat-hero-title"><span><ChatBubbleOutlineRoundedIcon/></span><div><h1>چت و تماس</h1><p>گفتگوهای شما، ارتباط با مشتریان و پیگیری‌های مرتبط با املاک در یک مکان</p></div></div><div className="chat-hero-actions"><Button variant="contained" startIcon={<AddRoundedIcon/>} onClick={()=>{setNewCall(false);setNewOpen(true)}}>گفتگوی جدید</Button><Button variant="outlined" startIcon={<CallOutlinedIcon/>} disabled={!connected} onClick={()=>{setNewCall(true);setNewOpen(true)}}>تماس جدید</Button><div className="chat-unread-stat"><strong>{unreadCount.toLocaleString('fa-IR')}</strong><span>پیام خوانده‌نشده</span></div></div></header>
        {notice&&<Alert severity="success" onClose={()=>setNotice('')} action={<Button component={Link} to="/archives">مشاهده بایگانی</Button>}>{notice}</Alert>}
        {(error || inboxError) && <Alert severity="error" onClose={() => setError('')}>{error || inboxError}</Alert>}
        {!connected && <Alert severity="info">اتصال لحظه‌ای برقرار نیست. برای دریافت پیام‌های جدید، اتصال سرور را بررسی کنید. پیام‌های شما محفوظ‌اند.</Alert>}
        <Paper className="chat-columns" variant="outlined" sx={{borderRadius: '18px', overflow: 'hidden', height: {xs: 'calc(100dvh - 260px)', md: 'calc(100dvh - 225px)'}, minHeight: 470, display: 'flex'}}>
            <ChatInbox conversations={conversations} selectedId={selectedId} userId={user.id} onSelect={choose} onNew={() => {setNewCall(false); setNewOpen(true)}}/>
            <Stack className="chat-thread" sx={{flex: 1, minWidth: 0, display: {xs: selectedId ? 'flex' : 'none', md: 'flex'}}}>
                {loading ? <Stack alignItems="center" justifyContent="center" flex={1}><CircularProgress /></Stack> : !selected ? <Stack alignItems="center" justifyContent="center" flex={1} spacing={2} sx={{background: 'radial-gradient(ellipse at center,#edf4ff,transparent 70%)', p: 3}}><Box sx={{p: 3, bgcolor: '#eaf1ff', borderRadius: '28px'}}><ChatBubbleOutlineRoundedIcon sx={{fontSize: 52, color: 'primary.main'}} /></Box><Typography variant="h5">یک گفتگوی خوب از اینجا شروع می‌شود</Typography><Typography color="text.secondary">یک مخاطب انتخاب کنید؛ پیام بدهید یا تماس بگیرید.</Typography><Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => {setNewCall(false);setNewOpen(true)}}>گفتگوی جدید</Button></Stack> : <>
                    <Stack className="chat-thread-heading" direction="row" alignItems="center" gap={1.5} sx={{px: 2.5, py: 2, borderBottom: '1px solid', borderColor: 'divider'}}>
                        <IconButton aria-label="بازگشت به گفتگوها" sx={{display: {md: 'none'}}} onClick={() => setParams({})}><ArrowForwardRoundedIcon /></IconButton>
                        <Avatar src={selected.peer.avatar || undefined}>{selected.peer.full_name?.[0] || 'م'}</Avatar><Box sx={{flex: 1}}><Typography fontWeight={700}>{selected.peer.full_name || `کاربر #${selected.peer.id}`}</Typography><Typography variant="caption" color={typing ? 'primary' : 'text.secondary'}>{typing ? 'در حال نوشتن…' : roleNames[selected.peer.role] || 'مخاطب'}</Typography></Box>
                        <IconButton aria-label="اطلاعات مخاطب" onClick={()=>setShowInfo(x=>!x)}><InfoOutlinedIcon/></IconButton>{settings.features.archives!==false&&<Tooltip title="بایگانی گفتگو"><span><IconButton aria-label="بایگانی گفتگو" disabled={sending} onClick={archiveSelected}><ArchiveOutlinedIcon/></IconButton></span></Tooltip>}<Tooltip title="تماس صوتی"><span><IconButton aria-label="تماس صوتی" disabled={!connected} onClick={() => startCall(selected)}><CallOutlinedIcon /></IconButton></span></Tooltip><Tooltip title="تماس تصویری"><span><IconButton aria-label="تماس تصویری" disabled={!connected} onClick={() => startCall(selected, true)}><VideocamOutlinedIcon /></IconButton></span></Tooltip>
                    </Stack>
                    {!!selected.properties?.length&&<Stack direction="row" flexWrap="wrap" gap={1} sx={{px:2,py:1,bgcolor:'background.paper'}}><Typography variant="caption">گفتگو درباره:</Typography>{selected.properties.map(property=><Chip key={property.id} size="small" component={Link} clickable to={`/${property.kind==='request'?'requests':'files'}?demo=0&detail=${property.id}`} label={property.title}/>)}</Stack>}
                    <Stack className="chat-message-history" spacing={1.5} sx={{flex: 1, overflowY: 'auto', p: {xs: 2, md: 3}, bgcolor: 'background.default', backgroundImage: 'radial-gradient(#b9c8e326 .8px,transparent .8px)', backgroundSize: '18px 18px'}}>
                        {hasMore && <Button onClick={older}>نمایش پیام‌های قبلی</Button>}
                        {!messages.length && <Typography textAlign="center" color="text.secondary" sx={{my: 'auto'}}>اولین پیام را شما بنویسید.</Typography>}
                        {messages.map(message => {
                            const mine = message.sender === user.id
                            return <Stack className={mine?"chat-message mine":"chat-message theirs"} key={message.id} direction="row" alignSelf={mine ? 'flex-start' : 'flex-end'} sx={{maxWidth: '85%'}} alignItems="center">
                                <Box className="chat-bubble" role="group" aria-label={mine ? 'پیام شما' : 'پیام مخاطب'} tabIndex={mine && !message.deleted_at ? 0 : undefined}
                                    title={mine && !message.deleted_at ? 'گزینه‌های پیام: راست‌کلیک یا نگه‌داشتن؛ با صفحه‌کلید Enter' : undefined}
                                    aria-haspopup={mine && !message.deleted_at ? 'menu' : undefined} aria-expanded={messageMenu?.message.id === message.id ? true : undefined}
                                    aria-controls={messageMenu?.message.id === message.id ? 'chat-message-actions-menu' : undefined} aria-busy={deletingId === message.id || undefined}
                                    onContextMenu={mine && !message.deleted_at ? event => {event.preventDefault(); if (!hold.current) openMessageMenu(message, event.clientX, event.clientY)} : undefined}
                                    onKeyDown={mine && !message.deleted_at ? event => {
                                        if (event.target !== event.currentTarget || !(['Enter', ' ', 'ContextMenu'].includes(event.key) || (event.key === 'F10' && event.shiftKey))) return
                                        event.preventDefault(); const box = event.currentTarget.getBoundingClientRect(); openMessageMenu(message, box.left + box.width / 2, box.top + box.height / 2)
                                    } : undefined}
                                    onPointerDown={mine && !message.deleted_at ? event => {
                                        if (!['touch', 'pen'].includes(event.pointerType) || event.isPrimary === false || deletePending.current || (event.target as HTMLElement).closest('button,a,input,audio,video')) return
                                        cancelHold(); const pointerId = event.pointerId
                                        hold.current = {pointerId, message, x: event.clientX, y: event.clientY, ready: false,
                                            timer: setTimeout(() => {if (hold.current?.pointerId === pointerId) hold.current.ready = true}, 500)}
                                    } : undefined}
                                    onPointerMove={event => {if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > 10) cancelHold()}}
                                    onPointerUp={event => {const pressed = hold.current; cancelHold(); if (pressed?.ready) {event.preventDefault(); releasedHold.current = {x: pressed.x, y: pressed.y, until: Date.now() + 750}; openMessageMenu(pressed.message, pressed.x, pressed.y)}}}
                                    onPointerCancel={cancelHold} onPointerLeave={cancelHold}
                                    sx={{p: 1.5, px: 2, bgcolor: mine ? 'primary.main' : 'background.paper', color: mine ? '#fff' : 'text.primary', borderRadius: mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px', boxShadow: '0 2px 8px #203b6c05', minWidth: 90}}>
                                    <Typography fontSize={13} sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{message.deleted_at ? 'این پیام حذف شده است' : message.body}</Typography>
                                    {!message.deleted_at && message.attachment && <ChatAttachment key={message.attachment} message={message} />}
                                    <Stack direction="row" justifyContent="flex-end" gap={.5} alignItems="center" sx={{opacity: .75, mt: .5}}>
                                        {deletingId === message.id && <CircularProgress size={12} color="inherit"/>}
                                        <Typography fontSize={9}>{time(message.created_at)}</Typography>{mine && <DoneAllRoundedIcon sx={{fontSize: 14, opacity: message.read_at ? 1 : .45}} />}
                                    </Stack>
                                </Box>
                            </Stack>
                        })}
                        <div ref={bottom} />
                    </Stack>
                    {attachment && <PendingAttachment file={attachment} progress={uploadProgress} onRemove={() => setAttachment(null)}/>}
                    <div className="chat-quick-replies"><span>پیشنهاد پاسخ سریع:</span>{['موقعیت ملک را ارسال می‌کنم.','برای بازدید هماهنگ کنیم؟','مدارک را ارسال کردم.'].map(text=><button key={text} disabled={sending} onClick={()=>setBody(text)}>{text}</button>)}</div>
                    <Stack className="chat-compose" component="form" onSubmit={event => {event.preventDefault(); submit()}} direction="row" gap={1} alignItems="flex-end" sx={{p: 2, borderTop: '1px solid', borderColor: 'divider'}}>
                        <input hidden ref={fileInput} type="file" aria-label="انتخاب فایل گفتگو"
                            accept=".jpg,.jpeg,.png,.webp,.avif,.pdf,.docx,.xlsx,.zip,.mp3,.ogg,.wav,.m4a,.webm"
                            onChange={event => {selectAttachment(event.target.files?.[0]); event.target.value = ''}}/>
                        <input hidden ref={imageInput} type="file" aria-label="انتخاب تصویر گفتگو" accept="image/jpeg,image/png,image/webp,image/avif"
                            onChange={event => {selectAttachment(event.target.files?.[0]); event.target.value = ''}}/>
                        <IconButton aria-label="افزودن عکس" disabled={sending} onClick={() => imageInput.current?.click()}><ImageOutlinedIcon /></IconButton>
                        <IconButton aria-label="پیوست فایل" disabled={sending} onClick={() => fileInput.current?.click()}><AttachFileRoundedIcon /></IconButton>
                        <TextField fullWidth multiline maxRows={4} placeholder="پیام خود را بنویسید…" value={body}
                            onPaste={event => {
                                const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'))
                                if (image && !sending) {event.preventDefault(); selectAttachment(image)}
                            }} disabled={sending} inputProps={{maxLength: 10000, 'aria-label': 'متن پیام'}} onChange={event => {setBody(event.target.value); if (selectedId && Date.now() - lastTyping.current > 1200) {send('chat.typing', {conversation: selectedId, is_typing: true}); lastTyping.current = Date.now()}}} onKeyDown={event => {if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {event.preventDefault(); submit()}}} />
                        <Button type="submit" variant="contained" aria-label="ارسال پیام" disabled={sending || (!body.trim() && !attachment)} sx={{minWidth: 46, p: 1.3}}>{sending ? <CircularProgress size={20} color="inherit" /> : <SendRoundedIcon sx={{transform: 'rotate(180deg)'}} />}</Button>
                    </Stack>
                </>}
            </Stack>
            <aside className={'chat-contact-panel '+(showInfo?'is-open':'')}>
                <h2><InfoOutlinedIcon/>اطلاعات مخاطب<IconButton className="chat-info-close" aria-label="بستن اطلاعات مخاطب" onClick={()=>setShowInfo(false)}><CloseRoundedIcon/></IconButton></h2>
                {selected?<><div className="chat-contact-profile"><Avatar src={selected.peer.avatar||undefined}>{selected.peer.full_name?.[0]||'م'}</Avatar><strong>{selected.peer.full_name||'مخاطب'}</strong><span>{roleNames[selected.peer.role]||'کاربر'}</span></div><div className="chat-contact-actions"><Button disabled={!connected} onClick={()=>startCall(selected)}><CallOutlinedIcon/>تماس صوتی</Button><Button disabled={!connected} onClick={()=>startCall(selected,true)}><VideocamOutlinedIcon/>تماس تصویری</Button></div><section><h3>املاک و درخواست‌های مرتبط</h3>{selected.properties?.length?selected.properties.map(property=><Link className="chat-related-property" key={property.id} to={`/${property.kind==='request'?'requests':'files'}?demo=0&detail=${property.id}`}><ChatBubbleOutlineRoundedIcon/><div><strong>{property.title}</strong><small>{property.kind==='request'?'درخواست ملک':'فایل ملکی'} · مشاهده جزئیات</small></div></Link>):<p>ملک یا درخواستی به این گفتگو متصل نیست.</p>}</section><section><h3>پیوست‌های گفتگو</h3><p>{messages.filter(m=>!m.deleted_at&&m.attachment).length.toLocaleString('fa-IR')} پیوست در پیام‌های دریافت‌شده</p></section><section><h3>اقدامات سریع</h3><Button component={Link} to="/follow-ups">ثبت پیگیری</Button>{['superadmin','agency'].includes(user.role)&&<Button component={Link} to="/tasks/create">ایجاد وظیفه</Button>}</section><p className="chat-connection-note">{connected?'اتصال لحظه‌ای برقرار است':'در حال اتصال مجدد…'}</p></>:<div className="chat-contact-empty"><ChatBubbleOutlineRoundedIcon/><p>برای مشاهده اطلاعات مخاطب، یک گفتگو انتخاب کنید.</p></div>}
            </aside>
        </Paper>
        <Menu id="chat-message-actions-menu" anchorReference="anchorPosition" anchorPosition={messageMenu?.position} open={Boolean(messageMenu)} onClose={() => setMessageMenu(null)}
            onClickCapture={event => {
                // A touch release can dispatch a click after the menu has mounted under the finger.
                const released = releasedHold.current; releasedHold.current = null
                if (released && event.detail > 0 && Date.now() < released.until && Math.hypot(event.clientX - released.x, event.clientY - released.y) < 12) {event.preventDefault(); event.stopPropagation()}
            }}
            transformOrigin={{vertical: 'top', horizontal: 'left'}}
            MenuListProps={{'aria-label': 'گزینه‌های پیام'}} PaperProps={{sx: {minWidth: 160, borderRadius: 2.5, mt: -.5}}}>
            {messageMenu?.message.body && !messageMenu.message.deleted_at && <MenuItem sx={{fontSize: 13, gap: 1}}
                onClick={() => {const target = messageMenu.message; setMessageMenu(null); void copyMessage(target)}}>
                <ListItemIcon sx={{minWidth: '24px !important'}}><ContentCopyRoundedIcon fontSize="small"/></ListItemIcon>کپی متن
            </MenuItem>}
            <MenuItem disabled={deletingId !== null} sx={{color: 'error.main', fontSize: 13, gap: 1}}
                onClick={() => {const target = messageMenu?.message; setMessageMenu(null); if (target) void deleteMessage(target)}}>
                <ListItemIcon sx={{color: 'inherit', minWidth: '24px !important'}}><DeleteOutlineRoundedIcon fontSize="small"/></ListItemIcon>حذف پیام
            </MenuItem>
        </Menu>
        <Snackbar open={copyNotice} autoHideDuration={2500} onClose={() => setCopyNotice(false)} message="متن پیام کپی شد"/>
        <NewConversationDialog open={newOpen} call={newCall} onClose={() => setNewOpen(false)} onStarted={conversationStarted}/>

    </Stack>
}
