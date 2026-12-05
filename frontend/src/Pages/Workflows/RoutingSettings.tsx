import {FormEvent, useEffect, useState} from 'react'
import {Link} from 'react-router-dom'
import {Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, IconButton, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded'
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded'
import api from '../../Core/Request'
import {EstateHero} from '../../Components/Estate/EstateWorkspace'
import {unpack, workflowError} from './workflowClient'
import './workflows.css'

type Routing = {
    enabled: boolean
    mode: 'round_robin' | 'market'
    response_minutes: number
    max_attempts: number
    geographic_priority: string[]
    notifications: boolean
    market_office_id: number | null
    request_preferred_office_id: number | null
    office_options: {id: number; name: string}[]
}
const names: Record<string, string> = {neighborhood: 'محله', district: 'منطقه', city: 'شهر', province: 'استان', other: 'سایر ارجاع‌های دستی'}
const endpoint = 'workflows/settings/'

export function RoutingSettings() {
    const [value, setValue] = useState<Routing>()
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [busy, setBusy] = useState(false)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        setError('')
        api.get(endpoint, {signal: controller.signal}).then(response => {
            if (!controller.signal.aborted) setValue(unpack<Routing>(response))
        }).catch(reason => {
            if (!controller.signal.aborted) setError(workflowError(reason))
        })
        return () => controller.abort()
    }, [attempt])

    const update = (patch: Partial<Routing>) => setValue(old => old && ({...old, ...patch}))
    const shift = (index: number, delta: number) => {
        if (!value) return
        const rows = [...value.geographic_priority]
        const destination = index + delta
        const original = rows[index]
        rows[index] = rows[destination]
        rows[destination] = original
        update({geographic_priority: rows})
    }
    const save = async (event: FormEvent) => {
        event.preventDefault()
        if (!value || busy) return
        setError('')
        setNotice('')
        if (value.enabled && value.mode === 'market' && !value.market_office_id) {
            setError('برای ارجاع مستقیم، دفتر بازار املاک ملکینو را انتخاب کنید.')
            return
        }
        setBusy(true)
        try {
            const {office_options, ...routing} = value
            setValue(unpack<Routing>(await api.put(endpoint, routing)))
            setNotice('تنظیمات سیستم ارجاع ذخیره شد.')
        } catch (reason) {
            setError(workflowError(reason))
        } finally {
            setBusy(false)
        }
    }

    return <Box className="estate-page workflow-page">
        <EstateHero title="تنظیمات سیستم ارجاع" description="مسیر ثبت ملک و درخواست کاربران، مهلت کارشناس و دفتر بازار املاک ملکینو"/>
        {error && <Alert severity="error" sx={{mb: 2}} action={!value && <Button onClick={()=>setAttempt(old=>old+1)}>تلاش مجدد</Button>}>{error}</Alert>}
        {notice && <Alert severity="success" sx={{mb: 2}}>{notice}</Alert>}
        {!value ? !error && <CircularProgress aria-label="دریافت تنظیمات سیستم ارجاع"/> :
            <Paper component="form" onSubmit={save} className="workflow-panel" sx={{maxWidth: 800}}>
                <Stack gap={2.5}>
                    <FormControlLabel control={<Checkbox checked={value.enabled} onChange={event=>update({enabled: event.target.checked})}/>} label="ارجاع خودکار فایل‌ها و درخواست‌ها فعال باشد"/>
                    <TextField select label="دفتر بازار املاک ملکینو" value={value.market_office_id ?? ''}
                        onChange={event=>update({market_office_id: event.target.value ? Number(event.target.value) : null})}>
                        <MenuItem value="">انتخاب دفتر</MenuItem>
                        {value.office_options.map(office=><MenuItem key={office.id} value={office.id}>{office.name}</MenuItem>)}
                    </TextField>
                    <Button component={Link} to="/users/agencies/create" sx={{alignSelf:'flex-start'}}>ساخت حساب دفتر املاک</Button>
                    <FormControlLabel control={<Checkbox checked={value.mode === 'market'}
                        onChange={event=>update({mode: event.target.checked ? 'market' : 'round_robin'})}/>}
                        label="همهٔ پرونده‌ها مستقیماً به بازار املاک ملکینو بروند"/>
                    {value.mode === 'round_robin' && <>
                        <TextField select label="دفتر اولویت‌دار برای نوبت اول" value={value.request_preferred_office_id ?? ''}
                            onChange={event=>update({request_preferred_office_id: event.target.value ? Number(event.target.value) : null})}>
                            <MenuItem value="">شروع از کارشناسان محدودهٔ پرونده</MenuItem>
                            {value.office_options.map(office=><MenuItem key={office.id} value={office.id}>{office.name}</MenuItem>)}
                        </TextField>
                        <Alert severity="info">با رد یا پایان مهلت، نوبت به کارشناس بعدی می‌رسد. پس از پایان نوبت‌های محلی، پرونده به بازار املاک ملکینو می‌رود.</Alert>
                    </>}
                    <Stack direction={{xs:'column',sm:'row'}} gap={2}>
                        <TextField fullWidth type="number" required label="مهلت پاسخ هر کارشناس (دقیقه)" value={value.response_minutes}
                            onChange={event=>update({response_minutes:Number(event.target.value)})} inputProps={{min:1,max:1440}}/>
                        <TextField fullWidth type="number" required label="حداکثر نوبت سایر ارجاع‌ها" value={value.max_attempts}
                            onChange={event=>update({max_attempts:Number(event.target.value)})} inputProps={{min:1,max:1000}}/>
                    </Stack>
                    {value.mode === 'round_robin' && <Box>
                        <Typography fontWeight={800} mb={1}>اولویت جغرافیایی کارشناسان واجد شرایط</Typography>
                        {value.geographic_priority.map((item,index)=><div className="workflow-routing-priority" key={item}>
                            <Typography>{names[item] || item}</Typography>
                            <div>
                                <IconButton aria-label={'افزایش اولویت '+names[item]} disabled={index===0} onClick={()=>shift(index,-1)}><ArrowUpwardRounded/></IconButton>
                                <IconButton aria-label={'کاهش اولویت '+names[item]} disabled={index===value.geographic_priority.length-1} onClick={()=>shift(index,1)}><ArrowDownwardRounded/></IconButton>
                            </div>
                        </div>)}
                    </Box>}
                    <FormControlLabel control={<Checkbox checked={value.notifications} onChange={event=>update({notifications:event.target.checked})}/>} label="اعلان ارجاع برای دریافت‌کننده ارسال شود"/>
                    <Button variant="contained" disabled={busy} type="submit">{busy?'در حال ذخیره…':'ذخیره تنظیمات'}</Button>
                </Stack>
            </Paper>}
    </Box>
}
