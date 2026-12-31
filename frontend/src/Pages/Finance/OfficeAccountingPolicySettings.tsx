import {useContext, useEffect, useState} from 'react'
import {Alert, Button, MenuItem, Paper, Stack, Typography} from '@mui/material'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import FileInput from '../Files/FileInput'
import {unpack, workflowError} from '../Workflows/workflowClient'
const endpoint='workflows/office-accounting/policy/'
type Policy={tax_mode:'included'|'added'}
export default function OfficeAccountingPolicySettings(){
    const {user}=useContext(CurrentUserContext)
    return user.role==='superadmin'?<PolicyEditor/>:null
}
function PolicyEditor(){
    const [value,setValue]=useState<Policy>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[attempt,setAttempt]=useState(0)
    useEffect(()=>{
        const controller=new AbortController()
        api.get(endpoint,{signal:controller.signal}).then(response=>{if(!controller.signal.aborted)setValue(unpack<Policy>(response))})
            .catch(reason=>{if(!controller.signal.aborted)setError(workflowError(reason))})
        return()=>controller.abort()
    },[attempt])
    return <Paper variant="outlined" sx={{p:{xs:2,sm:3},borderRadius:3,mb:2,minWidth:0}}><Stack component="form" spacing={2} onSubmit={async event=>{
        event.preventDefault();if(!value||busy)return
        setBusy(true);setError('');setMessage('')
        try{setValue(unpack<Policy>(await api.patch(endpoint,value)));setMessage('روش مالیات ذخیره شد؛ پرونده‌های قبلی با محاسبهٔ زمان ثبت خود باقی می‌مانند.')}
        catch(reason){setError(workflowError(reason))}finally{setBusy(false)}
    }}><Typography component="h2" variant="h6" fontWeight={800}>روش مالیات حسابداری دفتر</Typography><Typography variant="body2" color="text.secondary">این تنظیم فقط توسط سوپرادمین تغییر می‌کند و در پرونده‌های کمیسیون جدید اعمال می‌شود.</Typography>
        {error&&<Alert severity="error" action={!value&&<Button onClick={()=>{setError('');setAttempt(v=>v+1)}}>تلاش دوباره</Button>}>{error}</Alert>}
        {message&&<Alert severity="success">{message}</Alert>}
        {value&&<><FileInput select label="نحوهٔ محاسبهٔ مالیات دفتر" disabled={busy} value={value.tax_mode} onChange={event=>{setValue({tax_mode:event.target.value as Policy['tax_mode']});setMessage('')}}><MenuItem value="included">جزئی از مجموع کمیسیون</MenuItem><MenuItem value="added">جدا و افزوده به کمیسیون</MenuItem></FileInput>
            <Alert severity="info">{value.tax_mode==='added'?'مالیات متناسب با کمیسیون هر طرف به بدهی او اضافه می‌شود و پایهٔ سهم کارشناسان، کمیسیون بدون مالیات است.':'مالیات از مجموع کمیسیون طرفین کنار گذاشته می‌شود؛ باقیمانده بین سهم‌های ثبت‌شده تقسیم می‌شود.'}</Alert>
            <Button type="submit" variant="contained" disabled={busy} sx={{alignSelf:{sm:'flex-start'}}}>{busy?'در حال ذخیره…':'ذخیره روش مالیات'}</Button></>}
    </Stack></Paper>
}
