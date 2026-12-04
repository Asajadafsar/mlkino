import {useEffect, useState} from 'react'
import {Alert, Button, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'
import {date} from './workflowTypes'

type Handover = {id: number; former_expert: string; successor: string | null; created_at: string; assigned_at: string | null}
type HandoverState = {handovers: Handover[]; experts: {id: number; name: string}[]}

const url = ACCOUNTS_URL + '/office-handovers/'

export default function OfficeHandovers({refresh}: {refresh?: number}) {
    const [state, setState] = useState<HandoverState>()
    const [selected, setSelected] = useState<Record<number, string>>({})
    const [busy, setBusy] = useState<number>()
    const [error, setError] = useState('')

    useEffect(() => {
        const controller = new AbortController()
        api.get<HandoverState>(url, {signal: controller.signal})
            .then(({data}) => setState(data))
            .catch(error => {
                if (!controller.signal.aborted) setError(apiErrorMessage(error, 'دریافت پرونده‌های قابل واگذاری انجام نشد.'))
            })
        return () => controller.abort()
    }, [refresh])

    if (!error && !state?.handovers.length) return null

    return <Paper variant="outlined" sx={{p: 2}}>
        <Stack spacing={2}>
            <Typography variant="h6">واگذاری پرونده‌های کارشناسان</Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {state?.handovers.map(row => <Stack key={row.id} spacing={1.5} sx={{p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2}}>
                <Typography fontWeight={700}>{row.former_expert}</Typography>
                <Typography variant="body2" color="text.secondary">تاریخ انتقال به دفتر {date(row.created_at)}</Typography>
                {row.successor ? <Alert severity="success">پرونده‌ها در {date(row.assigned_at || undefined)} به {row.successor} واگذار شد.</Alert>
                    : state.experts.length ? <Stack direction={{xs: 'column', sm: 'row'}} spacing={1}>
                        <TextField select size="small" label="کارشناس جایگزین" value={selected[row.id] || ''} fullWidth
                            onChange={event => setSelected(values => ({...values, [row.id]: event.target.value}))}>
                            {state.experts.map(expert => <MenuItem value={String(expert.id)} key={expert.id}>{expert.name}</MenuItem>)}
                        </TextField>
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
        </Stack>
    </Paper>
}
