import FileInput from '../Files/FileInput'
import {useEffect, useState} from 'react'
import {Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'
import {date, type OfficeReopening} from './workflowTypes'

export default function OfficeReopenings({rows, onReview}: {rows: OfficeReopening[]; onReview: () => Promise<void>}) {
    const [selected, setSelected] = useState<{row: OfficeReopening; decision: 'approve' | 'reject'}>()
    const [note, setNote] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    useEffect(() => {
        if (rows.length && window.location.hash === '#office-reopenings') {
            document.getElementById('office-reopenings')?.scrollIntoView?.({block:'start'})
        }
    }, [rows.length])
    if (!rows.length && !selected && !error) return null

    function start(row: OfficeReopening, decision: 'approve' | 'reject') {
        setNote('')
        setError('')
        setSelected({row, decision})
    }

    async function submit() {
        if (!selected || busy) return
        setBusy(true)
        setError('')
        try {
            await api.patch(`${ACCOUNTS_URL}/office-reopenings/${selected.row.id}/`, {decision:selected.decision, note:note.trim(), requested_at:selected.row.requested_at})
            setSelected(undefined)
            await onReview()
        } catch (reason) {
            setError(apiErrorMessage(reason, 'ثبت نتیجه یا بازخوانی درخواست‌ها انجام نشد.'))
        } finally {
            setBusy(false)
        }
    }

    return <Paper variant="outlined" id="office-reopenings" className="collaboration-panel">
        <Stack gap={1.5}>
            <Stack direction="row" gap={1.2} alignItems="center">
                <Typography component="h2" fontWeight={850}>درخواست‌های بازگشایی دفتر</Typography>
                <Chip size="small" label={rows.length.toLocaleString('fa-IR')} color="primary"/>
            </Stack>
            {error && !selected && <Alert severity="error">{error}</Alert>}
            {rows.map(row => <Stack key={row.id} direction={{xs:'column',sm:'row'}} gap={1} alignItems={{sm:'center'}} justifyContent="space-between"
                sx={{borderWidth:1,borderStyle:'solid',borderColor:'divider',borderRadius:3,p:2}}>
                <Stack><Typography fontWeight={750}>{row.name}</Typography>
                    <Typography color="text.secondary" variant="caption">کد دفتر <bdi>{row.code}</bdi> · {date(row.requested_at)}</Typography>
                </Stack>
                <Stack direction="row" gap={1}>
                    <Button disabled={busy} color="error" onClick={() => start(row, 'reject')}>رد درخواست</Button>
                    <Button disabled={busy} variant="contained" onClick={() => start(row, 'approve')}>تأیید بازگشایی</Button>
                </Stack>
            </Stack>)}
        </Stack>
        <Dialog open={Boolean(selected)} onClose={() => !busy && setSelected(undefined)} fullWidth maxWidth="xs">
            <DialogTitle>{selected?.decision === 'approve' ? 'تأیید بازگشایی' : 'رد بازگشایی'} {selected?.row.name}</DialogTitle>
            <DialogContent sx={{'& .file-field>label':{color:'text.secondary'},'& .file-field .MuiInputBase-root':{bgcolor:'background.paper',color:'text.primary'}}}>
                <Stack gap={1.5} sx={{mt:1}}>
                    {error && <Alert severity="error">{error}</Alert>}
                    <FileInput autoFocus fullWidth multiline label={selected?.decision === 'approve' ? 'توضیح اختیاری' : 'علت رد درخواست'}
                        value={note} onChange={event => setNote(event.target.value)} inputProps={{maxLength:500}}/>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button disabled={busy} onClick={() => setSelected(undefined)}>انصراف</Button>
                <Button disabled={busy || (selected?.decision === 'reject' && !note.trim())} variant="contained" onClick={submit}>ثبت نتیجه</Button>
            </DialogActions>
        </Dialog>
    </Paper>
}
