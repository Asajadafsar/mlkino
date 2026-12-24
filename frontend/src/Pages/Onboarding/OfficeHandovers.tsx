import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import FileInput from '../Files/FileInput'
import {useEffect, useState} from 'react'
import {Alert, Avatar, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Skeleton, Stack, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'
import {date} from './workflowTypes'

type Handover = {id: number; title?: string; record_count?: number | null; former_expert: string; successor: string | null; created_at: string; assigned_at: string | null}
type HandoverState = {handovers: Handover[]; experts: {id: number; name: string}[]}

const url = ACCOUNTS_URL + '/office-handovers/'

export default function OfficeHandovers({refresh}: {refresh?: string}) {
    const [state, setState] = useState<HandoverState>()
    const [selected, setSelected] = useState<Record<number, string>>({})
    const [busy, setBusy] = useState<number>()
    const [error, setError] = useState('')
    const [target, setTarget] = useState<{id: number; name: string}>()
    const [mode, setMode] = useState('retain')
    const [title, setTitle] = useState('')
    const [notice, setNotice] = useState('')
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        setError('')
        api.get<HandoverState>(url, {signal: controller.signal})
            .then(({data}) => {if (!controller.signal.aborted) setState(data)})
            .catch(error => {
                if (!controller.signal.aborted) setError(apiErrorMessage(error, 'دریافت پرونده‌های قابل واگذاری انجام نشد.'))
            })
        return () => controller.abort()
    }, [refresh, attempt])


    return <Paper variant="outlined" className="collaboration-panel">
        <Stack spacing={2}>
            <Typography component="h2" fontSize={17} fontWeight={800}>کارشناسان و پرونده‌های دفتر</Typography>
            <Typography fontSize={13} color="text.secondary">دسترسی کارشناسان را مدیریت کنید و پرونده‌های بایگانی‌شده را به کارشناس جایگزین بسپارید.</Typography>
            {!state && !error && <Skeleton variant="rounded" height={160} aria-label="دریافت کارشناسان و پرونده‌ها"/>}
            {state && !state.experts.length && !state.handovers.length && <ListEmptyState title="هنوز کارشناس یا پرونده‌ای برای مدیریت وجود ندارد. درخواست‌های همکاری را از بخش درخواست‌ها بررسی کنید." compact/>}
            {notice && <Alert severity="success">{notice}</Alert>}
            {!!state?.experts.length && <Stack spacing={1}>
                <Typography fontWeight={700}>کارشناسان فعال دفتر</Typography>
                {state.experts.map(expert => <Stack key={expert.id} direction="row" gap={1} justifyContent="space-between" alignItems="center" sx={{p:1.5,borderWidth:1,borderStyle:"solid",borderColor:"divider",borderRadius:3}}>
                    <Stack direction="row" alignItems="center" gap={1.5}><Avatar sx={{width:36,height:36,fontSize:14}}>{expert.name[0]}</Avatar><Typography fontSize={14} fontWeight={700}>{expert.name}</Typography></Stack>
                    <Button color="error" onClick={() => {setTarget(expert);setMode('retain');setTitle('');setError('');setNotice('')}}>قطع دسترسی</Button>
                </Stack>)}
            </Stack>}
            {!!state?.handovers.length && <Typography fontWeight={700}>واگذاری پرونده‌های کارشناسان</Typography>}
            {error && <Alert severity="error" action={!target&&!state?<Button onClick={()=>setAttempt(value=>value+1)}>تلاش دوباره</Button>:undefined}>{error}</Alert>}
            {state?.handovers.map(row => <Stack key={row.id} spacing={1.5} sx={{p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2}}>
                <Typography fontWeight={700}>{row.title || row.former_expert}</Typography>
                {row.record_count != null && <Typography variant="body2">{row.record_count.toLocaleString('fa-IR')} پرونده ثبت شده برای {row.former_expert}</Typography>}
                <Typography variant="body2" color="text.secondary">تاریخ انتقال به دفتر {date(row.created_at)}</Typography>
                {row.successor ? <Alert severity="success">پرونده‌ها در {date(row.assigned_at || undefined)} به {row.successor} واگذار شد.</Alert>
                    : state.experts.length ? <Stack direction={{xs: 'column', sm: 'row'}} spacing={1}>
                        <FileInput select size="small" label="کارشناس جایگزین" value={selected[row.id] || ''} fullWidth
                            onChange={event => setSelected(values => ({...values, [row.id]: event.target.value}))}>
                            {state.experts.map(expert => <MenuItem value={String(expert.id)} key={expert.id}>{expert.name}</MenuItem>)}
                        </FileInput>
                        <Button variant="contained" disabled={!selected[row.id] || busy !== undefined} sx={{flexShrink: 0}} onClick={async () => {
                            setBusy(row.id)
                            setError('')
                            try {
                                const {data} = await api.post<Handover>(url + row.id + '/', {expert_id: selected[row.id]})
                                setState(value => value && {...value, handovers: value.handovers.map(old => old.id === row.id ? data : old)})
                            } catch (error) {
                                setError(apiErrorMessage(error, 'واگذاری پرونده انجام نشد.'))
                            } finally {
                                setBusy(undefined)
                            }
                        }}>واگذاری پرونده‌ها</Button>
                    </Stack> : <Alert severity="info">ابتدا درخواست همکاری یک کارشناس را در همین دفتر تأیید کنید.</Alert>}
            </Stack>)}
            <Dialog open={Boolean(target)} aria-labelledby="collaboration-access-title" onClose={() => busy === undefined && setTarget(undefined)} fullWidth maxWidth="sm">
                <DialogTitle id="collaboration-access-title">قطع دسترسی {target?.name}</DialogTitle>
                <DialogContent sx={{'& .file-field>label':{color:'text.secondary'},'& .file-field .MuiInputBase-root':{bgcolor:'background.paper',color:'text.primary'}}}>
                    <Stack spacing={2} sx={{pt: 1}}>
                        <Alert severity="warning">حساب کارشناس به نقش کاربر عادی برمی‌گردد.</Alert>
                        {error && <Alert severity="error">{error}</Alert>}
                        <FileInput select label="پرونده‌های کارشناس" value={mode} onChange={event => setMode(event.target.value)} fullWidth>
                            <MenuItem value="retain">بایگانی در دفتر برای واگذاری بعدی</MenuItem>
                            <MenuItem value="portable">همراه کارشناس، پس از تأیید دفتر مقصد</MenuItem>
                        </FileInput>
                        {mode === 'retain' && <FileInput label="نام بایگانی" value={title} inputProps={{maxLength: 120}}
                            onChange={event => setTitle(event.target.value)} helperText="در صورت خالی بودن، نام کارشناس استفاده می‌شود."/>}
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button disabled={busy !== undefined} onClick={() => setTarget(undefined)}>انصراف</Button>
                    <Button color="error" variant="contained" disabled={busy !== undefined || !target} onClick={async () => {
                        if (!target) return
                        setBusy(target.id)
                        setError('')
                        try {
                            await api.post(ACCOUNTS_URL + '/office-experts/' + target.id + '/access/', {mode, title})
                            setTarget(undefined)
                            setNotice('دسترسی کارشناس قطع شد.')
                            setState((await api.get<HandoverState>(url)).data)
                        } catch (error) {
                            setError(apiErrorMessage(error, 'قطع دسترسی انجام نشد.'))
                        } finally {
                            setBusy(undefined)
                        }
                    }}>تأیید قطع دسترسی</Button>
                </DialogActions>
            </Dialog>
        </Stack>
    </Paper>
}
