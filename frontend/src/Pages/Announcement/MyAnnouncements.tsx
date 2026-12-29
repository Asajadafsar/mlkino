import {useContext, useEffect, useState} from 'react'
import {Link} from 'react-router-dom'
import {Alert, Box, Button, Chip, IconButton, Paper, Skeleton, Stack, Tooltip, Typography} from '@mui/material'
import NotificationsOutlined from '@mui/icons-material/NotificationsOutlined'
import RefreshRounded from '@mui/icons-material/RefreshRounded'
import DoneAllRounded from '@mui/icons-material/DoneAllRounded'
import {EstateHero} from '../../Components/Estate/EstateWorkspace'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import {formatDate} from '../../Core/FormatDate'
import {isRemovedPanelSectionLink} from '../../Core/RemovedPanelSections'
import {useRealtime} from '../../Core/RealtimeContext'
import api from '../../Core/Request'

type Notice = {id: number; title: string; body: string; link: string; created_at: string; read_at: string | null}
type Notices = {results: Notice[]; unread_count: number}

function noticeLink(value: string) {
    if (!value.startsWith('/') || value.startsWith('//') || Array.from(value).some(char => char === '\\' || char.charCodeAt(0) <= 32)) return null
    const path = value.replace(/^\/panel(?=\/|[?#]|$)/, '') || '/'
    return path.startsWith('//') ? null : path.startsWith('/') ? path : '/' + path
}

export default function MyAnnouncements() {
    const {user} = useContext(CurrentUserContext)
    const {lastEvent} = useRealtime()
    const [notices, setNotices] = useState<Notice[]>([])
    const [unread, setUnread] = useState(0)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const refresh = () => setAttempt(value => value + 1)

    useEffect(() => {
        const controller = new AbortController()
        setLoading(true)
        setError('')
        api.get(`${ACCOUNTS_URL}/notifications/`, {signal: controller.signal}).then(response => {
            if (controller.signal.aborted) return
            const data: Notices = response.data.data
            setNotices(data.results.filter(notice => !isRemovedPanelSectionLink(notice.link || '')))
            setUnread(data.unread_count)
        }).catch(reason => {
            if (!controller.signal.aborted) setError(apiErrorMessage(reason, 'دریافت اطلاعیه‌ها انجام نشد. دوباره تلاش کنید.'))
        }).finally(() => {if (!controller.signal.aborted) setLoading(false)})
        return () => controller.abort()
    }, [user.id, attempt])

    useEffect(() => {
        if (lastEvent?.event === 'account.notification') setAttempt(value => value + 1)
    }, [lastEvent])

    const markRead = async () => {
        if (saving || loading || !unread || user.managed_session) return
        setSaving(true)
        setError('')
        try {
            await api.patch(`${ACCOUNTS_URL}/notifications/`, {})
            refresh()
        } catch (reason) {
            setError(apiErrorMessage(reason, 'ثبت وضعیت خواندن اطلاعیه‌ها انجام نشد. دوباره تلاش کنید.'))
        } finally {
            setSaving(false)
        }
    }

    return <Stack spacing={2.5} sx={{minWidth: 0}}>
        <EstateHero title="اطلاعیه‌های من" description="پیام‌های حساب و نتیجهٔ درخواست‌های خود را اینجا دنبال کنید." icon={<NotificationsOutlined/>}/>
        <Paper variant="outlined" sx={{p: {xs: 1.5, sm: 2.5}, borderRadius: 4, minWidth: 0}}>
            <Stack direction={{xs: 'column', sm: 'row'}} alignItems={{xs: 'stretch', sm: 'center'}} justifyContent="space-between" gap={1.5} sx={{mb: 2.5}}>
                <Typography component="h2" variant="subtitle1" fontWeight={800}>آخرین اطلاعیه‌ها</Typography>
                <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                    {!loading && <Chip size="small" color={unread ? 'primary' : 'default'} variant="outlined" label={`${unread.toLocaleString('fa-IR')} خوانده‌نشده`}/>}
                    <Button color="primary" startIcon={<DoneAllRounded/>} onClick={markRead} disabled={loading || saving || !unread || Boolean(user.managed_session)}>
                        {saving ? 'در حال ثبت…' : 'خواندن همه'}
                    </Button>
                    <Tooltip title="بازخوانی"><span><IconButton color="primary" aria-label="بازخوانی اطلاعیه‌ها" onClick={refresh} disabled={loading || saving}><RefreshRounded/></IconButton></span></Tooltip>
                </Stack>
            </Stack>
            {error && <Alert severity="error" sx={{mb: 2}} action={<Button color="inherit" onClick={refresh}>تلاش مجدد</Button>}>{error}</Alert>}
            {loading ? <Stack spacing={1.5} aria-label="در حال دریافت اطلاعیه‌ها">{[0, 1, 2].map(key => <Skeleton key={key} variant="rounded" height={120}/>)}</Stack>
                : !notices.length ? !error && <ListEmptyState title="اطلاعیه‌ای ندارید." description="پیام‌های جدید حساب و نتیجهٔ درخواست‌ها پس از دریافت در این صفحه نمایش داده می‌شوند."/>
                    : <Stack spacing={1.5}>{notices.map(notice => {
                        const link = noticeLink(notice.link || '')
                        return <Paper component="article" key={notice.id} variant="outlined" sx={{p: {xs: 1.5, sm: 2.5}, borderRadius: 3, minWidth: 0, bgcolor: notice.read_at ? 'background.paper' : 'action.hover'}}>
                            <Stack direction="row" alignItems="flex-start" gap={1.5}>
                                <NotificationsOutlined color="primary" sx={{mt: .5, flexShrink: 0}}/>
                                <Box sx={{minWidth: 0, flex: 1, overflowWrap: 'anywhere'}}>
                                    <Stack direction="row" alignItems="flex-start" gap={1} flexWrap="wrap"><Typography component="h3" variant="subtitle1" fontWeight={800} sx={{flex: '1 1 180px'}}>{notice.title}</Typography>{!notice.read_at && <Chip size="small" color="primary" label="جدید"/>}</Stack>
                                    {notice.body && <Typography variant="body2" color="text.secondary" sx={{mt: 1, whiteSpace: 'pre-wrap', lineHeight: 2}}>{notice.body}</Typography>}
                                    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} flexWrap="wrap" sx={{mt: 1.5}}>
                                        <Typography component="time" dateTime={notice.created_at} variant="caption" color="text.secondary">{formatDate(notice.created_at)}</Typography>
                                        {link && <Button component={Link} to={link} size="small">مشاهدهٔ جزئیات</Button>}
                                    </Stack>
                                </Box>
                            </Stack>
                        </Paper>
                    })}</Stack>}
        </Paper>
    </Stack>
}
