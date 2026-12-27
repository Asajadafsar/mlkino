import FileInput from '../../Files/FileInput'
import {useEffect,useState} from 'react'
import {useLocation,useNavigate} from 'react-router-dom'
import {Alert,Button,Dialog,DialogActions,DialogContent,DialogTitle,MenuItem,Stack} from '@mui/material'
import {EstateActivityList,ActivityRow} from '../../../Components/Estate/EstateActivityList'
import {useEstateActivities} from '../../../Components/Estate/useEstateActivities'
export function FollowUpsList(){const {rows,loading,error,reload,save,canWrite}=useEstateActivities('follow-ups'),navigate=useNavigate(),location=useLocation();
const navigationState=location.state as {followUp?:Partial<ActivityRow>}|null;
const [initialDraft]=useState<Partial<ActivityRow>|undefined>(()=>{
 const source=navigationState?.followUp
 if(!canWrite||!source||typeof source.property_id!=='number'||!Number.isSafeInteger(source.property_id)||source.property_id<1)return undefined
 return {property_id:source.property_id,file_name:String(source.file_name||''),full_name:String(source.full_name||''),phone_number:String(source.phone_number||'')}
});
useEffect(()=>{
 if(!navigationState?.followUp)return
 const {followUp,...state}=navigationState
 navigate(location.pathname+location.search,{replace:true,state:Object.keys(state).length?state:null})
},[navigationState,location.pathname,location.search,navigate]);
const[selected,setSelected]=useState<ActivityRow|null>(null),[status,setStatus]=useState(''),[note,setNote]=useState(''),[actionError,setActionError]=useState(''),[busy,setBusy]=useState(false);const update=async()=>{if(!selected||busy)return;setBusy(true);try{await save({...selected,status,statusDescription:note});setSelected(null);setActionError('')}catch(e:any){setActionError(e.message||'ثبت وضعیت انجام نشد.')}finally{setBusy(false)}};return <>{actionError&&<Alert severity="error" sx={{mb:2}}>{actionError}</Alert>}<EstateActivityList initialDraft={initialDraft} kind="follow-ups" rows={rows} loading={loading} error={error} onRetry={reload} onSave={canWrite?save:undefined} onStatus={canWrite?row=>{setSelected(row);setStatus(row.status||'در حال پیگیری');setNote(row.statusDescription||'')}:undefined} onVisit={canWrite?row=>{if(row.property_id)navigate('/visits?property='+row.property_id);else setActionError('ابتدا ملک مرتبط را در پیگیری مشخص کنید تا بتوان بازدید واقعی رزرو کرد.')}:undefined}/><Dialog PaperProps={{className:'followups-dialog',sx:{'& .file-field>label':{color:'text.secondary'},'& .file-field .MuiInputBase-root':{bgcolor:'background.paper',color:'text.primary'}}}} open={Boolean(selected)} onClose={()=>!busy&&setSelected(null)} fullWidth maxWidth="sm"><DialogTitle>ثبت نتیجه پیگیری</DialogTitle><DialogContent><Stack className="followups-form-fields" gap={2.5} sx={{pt:1}}><FileInput select label="وضعیت پیگیری" value={status} onChange={e=>setStatus(e.target.value)}>{['در حال پیگیری','انجام شده','نیازمند اقدام'].map(text=><MenuItem value={text} key={text}>{text}</MenuItem>)}</FileInput><FileInput label="نتیجه و یادداشت" value={note} onChange={e=>setNote(e.target.value)} multiline minRows={4}/></Stack></DialogContent><DialogActions><Button disabled={busy} onClick={()=>setSelected(null)}>انصراف</Button><Button disabled={busy} variant="contained" onClick={update}>ثبت نتیجه</Button></DialogActions></Dialog></>}
