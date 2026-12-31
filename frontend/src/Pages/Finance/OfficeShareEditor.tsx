import {Alert, Box, Button, Checkbox, FormControlLabel, Grid, IconButton, MenuItem, Paper, Stack, Typography} from '@mui/material'
import {AddRounded, DeleteOutlineRounded} from '@mui/icons-material'
import FileInput from '../Files/FileInput'
import {requestKey} from '../Workflows/workflowClient'
import {distributionPreview, exactCurrency, type AllocationDraft} from './officeDistribution'
import MoneyInput from './MoneyInput'

type Option={id:number;name:string;commission_offer?:{percent:string|null;version:string}}
const labels:Record<string,string>={expert:'کارشناس',office:'دفتر اصلی',tax:'مالیات',partner_office:'دفتر همکار',unallocated:'تخصیص‌نیافته'}
export function prepareShares(draft:Record<string,any>){
    const rows:AllocationDraft[]=[]
    const add=(kind:AllocationDraft['kind'],id:unknown,mode:'amount'|'percent'|'agreement',value:string,version?:string)=>{
        rows.push({kind,mode,value,...(mode==='agreement'?{agreement_version:version}:{}),...(kind==='expert'||kind==='partner_office'?{beneficiary_id:Number(id)}:{})})
    }
    if(draft.expert_id||draft.share_value){
        if(!draft.expert_id||!draft.share_value)return {rows,error:'کارشناس و مقدار سهم او را کامل کنید یا هر دو را خالی بگذارید.'}
        add('expert',draft.expert_id,draft.share_mode,draft.share_value,draft.expert_offer?.version)
    }
    for(const row of draft.extra_shares||[]){
        if(!row.beneficiary_id&&!row.value)continue
        if(!row.beneficiary_id||!row.value)return {rows,error:'دریافت‌کننده و مقدار هر ردیف سهم را کامل کنید.'}
        add(row.kind,row.beneficiary_id,row.mode,row.value,row.offer?.version)
    }
    if(draft.tax_value)add('tax',undefined,draft.tax_mode_input,draft.tax_value)
    if(draft.office_auto===false){
        if(!draft.office_value)return {rows,error:'مقدار سهم دفتر را وارد کنید یا محاسبهٔ خودکار را فعال کنید.'}
        add('office',undefined,draft.office_mode,draft.office_value)
    }
    return {rows,error:''}
}
export default function OfficeShareEditor({draft,change,experts,partners,taxMode,shareError}:{
    draft:Record<string,any>;change:(key:string,value:any)=>void;experts:Option[];partners:Option[];taxMode:'included'|'added';shareError:string
}){
    const prepared=prepareShares(draft)
    const preview=distributionPreview(draft.owner.commission,draft.customer.commission,prepared.rows,taxMode)
    const update=(key:string,field:string,value:unknown)=>change('extra_shares',(draft.extra_shares||[]).map((row:any)=>{
        if(row.key!==key)return row
        const offer=field==='beneficiary_id'&&row.kind==='expert'?experts.find(e=>String(e.id)===String(value))?.commission_offer:row.offer
        if(field==='beneficiary_id')return {...row,[field]:value,offer,mode:offer?.percent!=null?'agreement':'percent',value:offer?.percent??''}
        if(field==='mode'&&value==='agreement')return {...row,mode:value,value:offer?.percent||''}
        return {...row,[field]:value}
    }))
    return <Stack spacing={2}>
        <Box><Typography fontWeight={800}>تقسیم کمیسیون</Typography><Typography variant="body2" color="text.secondary">فقط سهم‌های موردنیاز را وارد کنید. کارشناس و دفتر همکار اختیاری‌اند؛ باقیمانده به دفتر اصلی می‌رسد.</Typography></Box>
        <Grid container spacing={2}>
            <Grid item xs={12} sm={4}><FileInput select label="کارشناس پرونده" value={draft.expert_id} onChange={event=>{const offer=experts.find(e=>String(e.id)===String(event.target.value))?.commission_offer;change('expert_id',event.target.value);change('expert_offer',offer);change('share_mode',offer?.percent!=null?'agreement':'percent');change('share_value',offer?.percent??'')}}><MenuItem value="">بدون سهم کارشناس</MenuItem>{experts.map(row=><MenuItem key={row.id} value={row.id}>{row.name}</MenuItem>)}</FileInput></Grid>
            <Grid item xs={12} sm={4}><FileInput select label="نوع سهم کارشناس" value={draft.share_mode} onChange={event=>{change('share_mode',event.target.value);if(event.target.value==='agreement')change('share_value',draft.expert_offer?.percent||'')}}>{draft.expert_offer?.percent!=null&&<MenuItem value="agreement">طبق توافق ثبت‌شدهٔ دفتر</MenuItem>}<MenuItem value="percent">درصدی از کل کمیسیون</MenuItem><MenuItem value="amount">مبلغ ثابت</MenuItem></FileInput></Grid>
            <Grid item xs={12} sm={4}>{draft.share_mode==='agreement'?<FileInput label="سهم طبق توافق دفتر (درصد)" value={draft.share_value} InputProps={{readOnly:true}} helperText="درصد از سرور دریافت و همراه نسخهٔ توافق در سند ذخیره می‌شود."/>:<MoneyInput label={draft.share_mode==='percent'?'سهم کارشناس (درصد)':'سهم کارشناس (تومان)'} value={draft.share_value} onChange={value=>change('share_value',value)} allowNegative error={!!shareError} helperText={shareError||(draft.share_mode==='percent'?'مقدار مجاز: ۰ تا ۱۰۰ درصد، با حداکثر دو رقم اعشار.':'حداکثر برابر با جمع کمیسیون.')}/>}</Grid>
        </Grid>
        {(draft.extra_shares||[]).map((row:any,index:number)=><Paper key={row.key} variant="outlined" sx={{p:2,borderRadius:3,minWidth:0}}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}><Typography fontWeight={700}>سهم {labels[row.kind]} {index+2}</Typography><IconButton aria-label={`حذف ردیف سهم ${index+2}`} onClick={()=>change('extra_shares',draft.extra_shares.filter((item:any)=>item.key!==row.key))}><DeleteOutlineRounded/></IconButton></Stack>
            <Grid container spacing={2}><Grid item xs={12} sm={4}><FileInput select label={`${labels[row.kind]} ردیف ${index+2}`} value={row.beneficiary_id} onChange={event=>update(row.key,'beneficiary_id',event.target.value)}><MenuItem value="">انتخاب کنید</MenuItem>{(row.kind==='expert'?experts:partners).map(option=><MenuItem key={option.id} value={option.id}>{option.name}</MenuItem>)}</FileInput></Grid>
                <Grid item xs={12} sm={4}><FileInput select label={`روش سهم ردیف ${index+2}`} value={row.mode} onChange={event=>update(row.key,'mode',event.target.value)}>{row.kind==='expert'&&row.offer?.percent!=null&&<MenuItem value="agreement">طبق توافق ثبت‌شدهٔ دفتر</MenuItem>}<MenuItem value="percent">درصدی از کمیسیون</MenuItem><MenuItem value="amount">مبلغ ثابت</MenuItem></FileInput></Grid>
                <Grid item xs={12} sm={4}>{row.mode==='agreement'?<FileInput label={`درصد توافق ردیف ${index+2}`} value={row.value} InputProps={{readOnly:true}}/>:<MoneyInput label={`مقدار سهم ردیف ${index+2} (${row.mode==='percent'?'درصد':'تومان'})`} value={row.value} onChange={value=>update(row.key,'value',value)} allowNegative/>}</Grid>
            </Grid>
        </Paper>)}
        <Stack direction="row" gap={1} flexWrap="wrap">{(['expert','partner_office'] as const).map(kind=><Button key={kind} startIcon={<AddRounded/>} disabled={(draft.extra_shares?.length||0)>=45} onClick={()=>change('extra_shares',[...(draft.extra_shares||[]),{key:requestKey(),kind,beneficiary_id:'',mode:'percent',value:''}])}>افزودن {labels[kind]}</Button>)}</Stack>
        <Grid container spacing={2}><Grid item xs={12} sm={6}><FileInput select label="روش تعیین مبلغ مالیات" value={draft.tax_mode_input} onChange={event=>change('tax_mode_input',event.target.value)}><MenuItem value="percent">درصدی از کمیسیون</MenuItem><MenuItem value="amount">مبلغ ثابت</MenuItem></FileInput></Grid><Grid item xs={12} sm={6}><MoneyInput label={`مالیات (${draft.tax_mode_input==='percent'?'درصد':'تومان'})`} value={draft.tax_value} onChange={value=>change('tax_value',value)} allowNegative helperText="خالی: مالیاتی در این پرونده ثبت نمی‌شود. نرخ پیش‌فرض قانونی اعمال نمی‌شود."/></Grid></Grid>
        <Alert severity="info">{taxMode==='added'?'طبق تنظیمات سوپرادمین، مالیات جدا از کمیسیون و متناسب با کمیسیون هر طرف به مبلغ قابل‌دریافت او اضافه می‌شود.':'طبق تنظیمات سوپرادمین، مالیات جزئی از مجموع کمیسیون است و از سهم قابل‌تقسیم کسر می‌شود.'}</Alert>
        <FormControlLabel label="محاسبهٔ خودکار باقیمانده به‌عنوان سهم دفتر" control={<Checkbox checked={draft.office_auto!==false} onChange={(_,checked)=>change('office_auto',checked)}/>}/>
        {draft.office_auto===false&&<Grid container spacing={2}><Grid item xs={12} sm={6}><FileInput select label="روش سهم دفتر" value={draft.office_mode} onChange={event=>change('office_mode',event.target.value)}><MenuItem value="percent">درصدی از کمیسیون</MenuItem><MenuItem value="amount">مبلغ ثابت</MenuItem></FileInput></Grid><Grid item xs={12} sm={6}><MoneyInput label={`سهم دفتر (${draft.office_mode==='percent'?'درصد':'تومان'})`} value={draft.office_value} onChange={value=>change('office_value',value)} allowNegative/></Grid></Grid>}
        {(prepared.error||preview.error)?<Alert severity="warning">{prepared.error||preview.error}</Alert>:<Paper variant="outlined" sx={{p:2,borderRadius:3}}><Stack spacing={1}><Typography fontWeight={800}>پیش‌نمایش تقسیم</Typography>{preview.entries?.map((entry,index)=><Stack key={index} direction="row" justifyContent="space-between" gap={1}><Typography variant="body2">{labels[entry.kind]}</Typography><Typography variant="body2" fontWeight={700}>{exactCurrency(entry.amount)}</Typography></Stack>)}<Typography fontWeight={800}>جمع قابل‌دریافت از طرفین: {exactCurrency(preview.payable)}</Typography><Typography variant="caption" color="text.secondary">این مبالغ تعهد هستند؛ سهم قابل‌پرداخت پس از ثبت وصول واقعی محاسبه می‌شود.</Typography></Stack></Paper>}
    </Stack>
}
