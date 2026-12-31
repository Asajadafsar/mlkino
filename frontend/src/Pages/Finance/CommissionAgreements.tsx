import {useCallback,useContext,useEffect,useState} from 'react'
import {Alert,Box,Button,Dialog,DialogActions,DialogContent,DialogTitle,MenuItem,Paper,Stack,Typography} from '@mui/material'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import FileInput from '../Files/FileInput'
import {dateTime,unpack,workflowError} from '../Workflows/workflowClient'
import {latinDigits} from '../../Core/PersianDate'
import {PanelPagination} from '../../Components/Pagination/PanelPagination'
import {PageHero} from '../../Components/Workspace/PageHero'
const endpoint='workflows/commission-agreements/'
export type CommissionOffer={percent:string|null;version:string;source:string;base:string}
type Expert={id:number;name:string}&CommissionOffer
type History={id:number;expert_id:number;percent:string;valid_from:string;created_at:string;source:string;details:{reason?:string;accepted_at?:string;accepted_by?:number;application_id?:number;previous_percent?:string}}
type Result={history_page?:number;history_total?:number;history_page_size?:number;workspace_id:number;can_manage:boolean;default:CommissionOffer;experts:Expert[];history:History[];default_history:{id:number;percent:string;reason:string;created_at:string}[]}
export function CommissionOfferCard({offer}:{offer:CommissionOffer}){return <Alert severity={offer.percent===null?'warning':'info'}><Typography fontWeight={800}>کمیسیون شما در این دفتر: {offer.percent===null?'هنوز تعیین نشده':`${Number(offer.percent).toLocaleString('fa-IR')}٪`}</Typography><Typography variant="body2">{offer.base}</Typography>{offer.percent===null&&<Typography variant="body2">پیش از شروع فعالیت، درصد را با مدیر دفتر مشخص کنید.</Typography>}</Alert>}
export function CommissionAgreements({expertId,compact=false,readOnly=false}:{expertId?:number;compact?:boolean;readOnly?:boolean}){
    const {user}=useContext(CurrentUserContext)
    const [office,setOffice]=useState(user.role==='agency'?String(user.id):''),[offices,setOffices]=useState<{id:number;name:string}[]>([])
    const [page,setPage]=useState(1)
    const [result,setResult]=useState<Result>(),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0)
    const [draft,setDraft]=useState<{kind:'default'|'expert';expert_id?:number;percent:string;expected_version:string;reason:string}>()
    const load=useCallback(async(signal?:AbortSignal)=>{
        if(!office){setBusy(false);return}
        setBusy(true);setError('')
        try{const data=unpack<Result>(await api.get(endpoint,{params:{workspace_id:office,expert_id:expertId,page,page_size:compact?10:24},signal}));if(!signal?.aborted){if(!Array.isArray(data.experts)||!Array.isArray(data.history)||!data.default)throw Error('پاسخ توافق کمیسیون معتبر نیست.');setResult(data)}}
        catch(reason){if(!signal?.aborted)setError(workflowError(reason))}finally{if(!signal?.aborted)setBusy(false)}
    },[office,expertId,page,compact])
    useEffect(()=>{const c=new AbortController();api.get(endpoint,{params:{options:'true'},signal:c.signal}).then(response=>{
        if(c.signal.aborted)return;const data=unpack<{offices?:{id:number;name:string}[]}>(response);const options=Array.isArray(data.offices)?data.offices:[];setOffices(options);setOffice(previous=>previous||(options.length===1?String(options[0].id):''))
    }).catch(reason=>{if(!c.signal.aborted)setError(workflowError(reason))});return()=>c.abort()},[user.id])
    useEffect(()=>{setResult(undefined);setDraft(undefined);const c=new AbortController();void load(c.signal);return()=>c.abort()},[load,revision])
    const edit=(expert?:Expert)=>{if(!result)return;const offer=expert||result.default;setDraft({kind:expert?'expert':'default',expert_id:expert?.id,percent:offer.percent||'',expected_version:offer.version,reason:''})}
    const valid=draft&&/^\d+(\.\d{1,4})?$/.test(draft.percent)&&Number(draft.percent)<=100&&draft.reason.trim()
    return <Paper component="section" variant="outlined" sx={{p:{xs:2,sm:3},borderRadius:3,minWidth:0,my:2}}><Stack spacing={2}>
        <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={1}><Box><Typography component="h2" variant="h6" fontWeight={800}>توافق و تاریخچهٔ کمیسیون</Typography><Typography variant="body2" color="text.secondary">درصد هر نسخه ثبت می‌شود؛ تغییر جدید، اسناد و پذیرش‌های قبلی را عوض نمی‌کند.</Typography></Box><Button disabled={busy} onClick={()=>setRevision(v=>v+1)}>بازخوانی توافق‌ها</Button></Stack>
        {error&&<Alert severity="error">{error}</Alert>}{notice&&<Alert severity="success">{notice}</Alert>}
        {offices.length>1&&<FileInput select label="دفتر توافق کمیسیون" value={office} onChange={e=>{setResult(undefined);setPage(1);setOffice(e.target.value)}}><MenuItem value="">انتخاب دفتر</MenuItem>{offices.map(o=><MenuItem key={o.id} value={o.id}>{o.name}</MenuItem>)}</FileInput>}
        {busy&&<Typography color="text.secondary">در حال دریافت توافق‌ها…</Typography>}
        {result&&!busy&&<><Alert severity="info">درصد پیش‌فرض استخدام: {result.default.percent===null?'تعیین نشده':Number(result.default.percent).toLocaleString('fa-IR')+'٪'}. تغییر این مقدار، توافق کارشناسان فعلی را بازنویسی نمی‌کند.</Alert>
            {result.can_manage&&!readOnly&&!expertId&&<Button variant="outlined" onClick={()=>edit()} sx={{alignSelf:'flex-start'}}>تعیین درصد پیش‌فرض دفتر</Button>}
            {result.experts.map(e=><Paper key={e.id} variant="outlined" sx={{p:2,borderRadius:3}}><Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={2}><Box><Typography fontWeight={800}>{e.name}</Typography><Typography variant="body2">درصد جاری: {e.percent===null?'تعیین نشده':Number(e.percent).toLocaleString('fa-IR')+'٪'} {e.source==='default'?'(پیشنهاد دفتر؛ هنوز توافق شخصی ثبت نشده)':''}</Typography></Box>{result.can_manage&&!readOnly&&<Button onClick={()=>edit(e)}>ثبت نسخهٔ جدید برای این کارشناس</Button>}</Stack></Paper>)}
            {!result.experts.length&&<Typography color="text.secondary">کارشناسی در این محدوده وجود ندارد.</Typography>}
            <Typography fontWeight={800}>سوابق توافق کارشناسان</Typography>
            {!result.history.length&&<Typography color="text.secondary">نسخه‌ای ثبت نشده است؛ درصد پیش‌فرض به‌تنهایی سند پذیرش کارشناس نیست.</Typography>}
            {result.history.map(h=><Box key={h.id} sx={{borderBottom:'1px solid',borderColor:'divider',pb:1.5}}><Typography fontWeight={700}>{result.experts.find(e=>e.id===h.expert_id)?.name} · {Number(h.percent).toLocaleString('fa-IR')}٪</Typography><Typography variant="caption" color="text.secondary">نسخه {h.id.toLocaleString('fa-IR')} · {dateTime(h.created_at)}</Typography>
                {h.details.accepted_at?<Typography variant="body2" color="success.main">پذیرفته‌شده هنگام درخواست همکاری در {dateTime(h.details.accepted_at)}</Typography>:<Typography variant="body2" color="text.secondary">{h.source==='legacy'?'سابقهٔ قدیمی؛ پذیرش الکترونیکی ثبت نشده است.':'تعیین‌شده توسط دفتر؛ پذیرش الکترونیکی جدیدی از کارشناس ثبت نشده است.'}</Typography>}
                {h.details.previous_percent!==undefined&&h.details.previous_percent!==null&&<Typography variant="body2">درصد قبلی: {Number(h.details.previous_percent).toLocaleString('fa-IR')}٪</Typography>}{h.details.reason&&<Typography variant="body2" sx={{overflowWrap:'anywhere'}}>علت: {h.details.reason}</Typography>}
            </Box>)}
            {(result.history_total||0)>(result.history_page_size||24)&&<PanelPagination page={page} count={Math.ceil((result.history_total||0)/(result.history_page_size||24))} total={result.history_total} pageSize={result.history_page_size||24} onChange={(_,next)=>setPage(next)}/>}
            {result.can_manage&&!readOnly&&!expertId&&result.default_history?.length>0&&<details><summary>تاریخچهٔ درصد پیش‌فرض استخدام</summary>{result.default_history.map(h=><Typography key={h.id} variant="body2">{Number(h.percent).toLocaleString('fa-IR')}٪ · {dateTime(h.created_at)} · {h.reason}</Typography>)}</details>}
        </>}
        {!office&&!busy&&<Typography color="text.secondary">دفتر را برای بررسی توافق‌ها انتخاب کنید.</Typography>}
    </Stack>
    <Dialog open={!!draft} onClose={()=>!busy&&setDraft(undefined)} fullWidth maxWidth="sm"><Box component="form" onSubmit={async event=>{
        event.preventDefault();if(!draft||!valid||busy)return;setBusy(true);setError('')
        try{await api.post(endpoint,{...draft,workspace_id:Number(office)});setDraft(undefined);setNotice('نسخهٔ توافق ثبت شد؛ تاریخچهٔ قبلی محفوظ است.');setRevision(v=>v+1)}catch(reason){setError(workflowError(reason));setBusy(false)}
    }}><DialogTitle>{draft?.kind==='default'?'درصد پیش‌فرض استخدام دفتر':'درصد کمیسیون کارشناس'}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
        {error&&<Alert severity="error">{error}</Alert>}<FileInput required label="درصد کمیسیون" value={draft?.percent||''} disabled={busy} onChange={e=>setDraft(old=>old&&({...old,percent:latinDigits(e.target.value).replace(/٫/g,'.')}))} inputProps={{inputMode:'decimal'}} helperText="از صفر تا صد با حداکثر چهار رقم اعشار؛ مبنای درصد، مجموع کمیسیون بدون مالیات افزوده است."/>
        <FileInput required label="علت ثبت یا تغییر درصد" value={draft?.reason||''} disabled={busy} onChange={e=>setDraft(old=>old&&({...old,reason:e.target.value}))} multiline minRows={2} inputProps={{maxLength:500}}/>
        <Alert severity="warning">ثبت جدید به کارشناس اطلاع داده می‌شود. این ثبت به معنی پذیرش جدید از طرف کارشناس نیست و پذیرش استخدامی قبلی حفظ می‌شود.</Alert>
    </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={()=>setDraft(undefined)}>انصراف</Button><Button type="submit" variant="contained" disabled={!valid||busy}>ثبت نسخهٔ توافق</Button></DialogActions></Box></Dialog>
    </Paper>
}
export default function CommissionAgreementsPage(){return <Box className="estate-page" dir="rtl"><PageHero title="توافق‌های کمیسیون" description="درصد دفتر، توافق کارشناسان و سوابق تغییرات"/><CommissionAgreements/></Box>}
