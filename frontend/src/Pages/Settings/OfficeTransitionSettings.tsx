import {useEffect, useState} from 'react'
import {Alert, Button, Stack, TextField, Typography} from '@mui/material'
import {ACCOUNTS_URL} from '../../Core/APP_URL'
import {apiErrorMessage} from '../../Core/ApiError'
import api from '../../Core/Request'

const url = ACCOUNTS_URL + '/office-transition-rules/'

export default function OfficeTransitionSettings() {
    const [rules, setRules] = useState<string>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [saved, setSaved] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        api.get<{rules: string[]}>(url, {signal: controller.signal})
            .then(({data}) => setRules(data.rules.join('\n')))
            .catch(error => {
                if (!controller.signal.aborted) setError(apiErrorMessage(error, 'قوانین دریافت نشد.'))
            })
        return () => controller.abort()
    }, [])

    return <Stack spacing={2} component="form" onSubmit={async event => {
        event.preventDefault()
        if (rules === undefined || busy) return
        const lines = rules.split('\n').map(line => line.trim()).filter(Boolean)
        setSaved(false)
        if (!lines.length || lines.length > 20 || lines.some(line => line.length > 500)) {
            setError('۱ تا ۲۰ بند، هر کدام حداکثر ۵۰۰ نویسه، وارد کنید.')
            return
        }
        setBusy(true)
        setError('')
        try {
            const {data} = await api.put<{rules: string[]}>(url, {rules: lines})
            setRules(data.rules.join('\n'))
            setSaved(true)
        } catch (error) {
            setError(apiErrorMessage(error, 'ذخیرهٔ قوانین انجام نشد.'))
        } finally {
            setBusy(false)
        }
    }}>
        <Typography variant="h6">قوانین تبدیل کارشناس به املاکی</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        {saved && <Alert severity="success">قوانین جدید ذخیره شد.</Alert>}
        {rules !== undefined && <>
            <TextField label="بندهای قوانین" helperText="هر بند را در یک خط بنویسید." value={rules} onChange={event => {
                setRules(event.target.value)
                setSaved(false)
            }} multiline minRows={5} required disabled={busy}/>
            <Button type="submit" variant="contained" disabled={busy}>ذخیرهٔ قوانین</Button>
        </>}
    </Stack>
}
