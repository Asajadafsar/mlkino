import {useRef, useState} from 'react'
import {Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle} from '@mui/material'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import {DataProvider} from '../../Core/DataProvider'
import {apiErrorMessage} from '../../Core/ApiError'
import type {TasksType} from './Tasks'

export function DeleteTaskButton({task, onDeleted, disabled = false}: {
    task: TasksType; onDeleted: () => void; disabled?: boolean;
}) {
    const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
    const pending = useRef(false)
    if (!task.can_delete) return null
    const remove = async () => {
        if (pending.current) return
        pending.current = true
        setBusy(true); setError('')
        try {
            await DataProvider.delete(`tasks/${task.id}/`)
            setOpen(false)
            onDeleted()
        } catch (reason) {
            setError(apiErrorMessage(reason, 'حذف وظیفه انجام نشد. دوباره تلاش کنید.'))
        } finally {pending.current = false; setBusy(false)}
    }
    return <><Button color="error" variant="outlined" startIcon={<DeleteOutlineRounded/>} disabled={disabled || busy}
        onClick={() => {setError(''); setOpen(true)}}>حذف وظیفه</Button>
        <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="xs" aria-labelledby={'delete-task-' + task.id}>
            <DialogTitle id={'delete-task-' + task.id}>حذف وظیفه؟</DialogTitle>
            <DialogContent><DialogContentText>وظیفهٔ «{task.title}» و وضعیت دریافت‌کنندگان آن حذف می‌شوند. این کار قابل بازگشت نیست.</DialogContentText>
                {error && <Alert severity="error" sx={{mt: 2}}>{error}</Alert>}</DialogContent>
            <DialogActions><Button disabled={busy} onClick={() => setOpen(false)}>انصراف</Button>
                <Button color="error" variant="contained" disabled={busy} onClick={remove}>{busy ? 'در حال حذف…' : 'تأیید حذف'}</Button></DialogActions>
        </Dialog></>
}
