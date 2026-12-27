import {useContext,useEffect,useState} from 'react'
import {useParams} from 'react-router-dom'
import {Alert,CircularProgress,Stack} from '@mui/material'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {EstateActivityList,ActivityRow} from './EstateActivityList'
import {activityPayload} from './activityPayload'
export function ActivityDetail({kind}:{kind:'contracts'|'follow-ups'}){const {user}=useContext(CurrentUserContext);const{id}=useParams(),[row,setRow]=useState<ActivityRow|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[loading,setLoading]=useState(true);useEffect(()=>{let active=true;setLoading(true);setError('');DataProvider.get<ActivityRow>(`${kind}/${id}/`).then(r=>{if(active)setRow(r.data)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[kind,id,revision]);if(error)return <Alert severity="error">{error}</Alert>;if(!row)return <Stack alignItems="center" p={5}><CircularProgress aria-label="دریافت پرونده"/></Stack>;return <EstateActivityList onRetry={()=>setRevision(value=>value+1)} loading={loading} kind={kind} rows={[row]} onSave={kind==='contracts'&&user.role==='superadmin'?undefined:async draft=>{const saved=await DataProvider.patch<ActivityRow>(`${kind}/${id}/`,{data:activityPayload(kind,draft,row)});setRow(saved.data);return saved.data}}/>}
