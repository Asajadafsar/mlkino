import FileInput from '../Files/FileInput'
import {useState} from 'react'
import {Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import api from '../../Core/Request'
import {GatewayOptions, Result, gatewayResults} from '../Settings/GatewaySettings'

type Payment = {result: Result; reference: string | null}

export default function DemoCheckout({gateway, tier, label, amount, onResult}: {gateway: GatewayOptions; tier: string; label: string; amount: number; onResult?: (result: Result) => void}) {
    const [open, setOpen] = useState(false)
    const [result, setResult] = useState<Result>(gateway.default_result)
    const [payment, setPayment] = useState<Payment>()
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const pay = async () => {
        setBusy(true)
        setError('')
        try {
            const {data} = await api.post<Payment>(ACCOUNTS_URL + '/demo-checkout/', {tier, result})
            setPayment(data)
            onResult?.(data.result)
        } catch {
            setError('درگاه آزمایشی در دسترس نیست.')
        } finally {
            setBusy(false)
        }
    }
    return <>
        <Button variant="outlined" onClick={() => {setOpen(true);setPayment(undefined);setError('');setResult(gateway.default_result)}}>تست درگاه پرداخت</Button>
        <Dialog open={open} aria-labelledby="demo-checkout-title" onClose={() => !busy && setOpen(false)} fullWidth maxWidth="xs">
            <DialogTitle id="demo-checkout-title" sx={{px:{xs:2,sm:3},py:2}}>{gateway.title}</DialogTitle>
            <DialogContent dividers sx={{px:{xs:2,sm:3},py:2.5,'& .file-field>label':{color:'text.secondary'},'& .file-field .MuiInputBase-root':{bgcolor:'background.paper',color:'text.primary'}}}><Stack gap={2.5}>
                <Typography>{label} · {amount.toLocaleString('fa-IR')} تومان</Typography>
                <Alert severity="info">پرداخت آزمایشی روی اعتبار اشتراک اثر ندارد.</Alert>
                {error && <Alert severity="error">{error}</Alert>}
                {payment ? <Alert severity={payment.result === 'success' ? 'success' : 'warning'}>
                    {gatewayResults[payment.result]} {payment.reference && <bdi>{payment.reference}</bdi>}
                </Alert> : <FileInput select label="شبیه‌سازی نتیجه" value={result} onChange={event => setResult(event.target.value as Result)}>
                    {Object.entries(gatewayResults).map(([key, value]) => <MenuItem key={key} value={key}>{value}</MenuItem>)}
                </FileInput>}
            </Stack></DialogContent>
            <DialogActions disableSpacing sx={{px:{xs:2,sm:3},py:2,gap:1,flexWrap:"wrap"}}>
                <Button onClick={() => setOpen(false)} disabled={busy}>بستن</Button>
                {!payment && <Button onClick={pay} variant="contained" disabled={busy}>پرداخت آزمایشی</Button>}
            </DialogActions>
        </Dialog>
    </>
}
