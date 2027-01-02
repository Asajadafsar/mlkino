import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {useViewPreference} from '../../Core/useViewPreference'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {useEffect,useState} from 'react'
import {Alert, Autocomplete, Box, Button, LinearProgress, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography} from '@mui/material'
import {BarChart} from '@mui/x-charts/BarChart'
import {LineChart} from '@mui/x-charts/LineChart'
import {DataProvider} from '../../Core/DataProvider'
import {LocationScopeChoice} from '../../Components/Location/LocationScopeChoice'
import {useProfileLocation} from '../../Components/Location/profileLocation'
import {geographyEnabled,geographyLabels,geographyLevels,geographyPatch,useGeographyFilters} from '../../Components/Location/useGeographyFilters'
type Counts=Record<string,number>
type Row={key:string;label:string;context:string;totals:Counts;recent:Counts;previous:Counts}
type Report={totals:Counts;recent:Counts;previous:Counts;groups:Row[];timeline:any[];notes:string[];agencies:{id:number;name:string}[];start:string;end:string}
const labels:Record<string,string>={agencies:'املاکی‌ها',experts:'کارشناسان',files:'فایل‌ها',requests:'درخواست‌ها',followups:'پیگیری‌ها',contracts:'قراردادها'}
const levels:Record<string,string>={province:'استان',county:'شهرستان',city:'شهر',district:'منطقه',neighborhood:'محله',expert:'کارشناس'}
const colors=['#4263eb','#7c4dff','#13a884','#eaa037','#ee6688','#3288bd']
const number=(n:number)=>n.toLocaleString('fa-IR')
const date=(s:string)=>new Date(s+'T12:00:00').toLocaleDateString('fa-IR',{month:'short',day:'numeric'})
export default function EstateAnalytics({admin,embedded=false}:{admin:boolean;embedded?:boolean}){
 const profileLocation=useProfileLocation()
 const [filters,setFilters]=useState<Record<string,string>>(()=>({...profileLocation})),[group,setGroup]=useState(admin?'city':'expert'),[days,setDays]=useState(30),[view,setView]=useViewPreference<string>('dashboard:analytics:'+(admin?'admin':'office'),'cards',['cards','chart']),[metric,setMetric]=useState('files'),[selected,setSelected]=useState<string[]>([]),[report,setReport]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0)
 const key=JSON.stringify(filters)
 useEffect(()=>{let active=true;setBusy(true);setError('');DataProvider.get<Report>('dashboard/estate-analytics/',{...JSON.parse(key),group_by:group,days}).then(r=>{if(active){setReport(r.data)}}).catch(e=>{if(active){setReport(null);setError(e.response?.data?.message||e.message)}}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[key,group,days,retry])
 useEffect(()=>setSelected([]),[key,group,days])
 const {options,error:geographyError}=useGeographyFilters(filters)
 const rows=report?.groups.filter(x=>!selected.length||selected.includes(x.key))||[]
 const comparisons=rows.slice(0,12)
 const growth=(current:number,previous:number)=>previous?`${number(Math.round((current-previous)/previous*100))}٪ ${current>=previous?'رشد':'کاهش'}`:current?'بدون مبنای قبلی':'بدون ثبت جدید'
 return <Paper className="dashboard-analytics-panel" variant="outlined" sx={{p:{xs:2,md:3},borderRadius:4,background:'linear-gradient(135deg,#f8faff,#fff 55%)',minWidth:0}}><Stack gap={2.5}>
 <Stack direction={{xs:'column',md:'row'}} gap={2} justifyContent="space-between"><Box><Typography variant="h2" fontSize={22} fontWeight={900}>{admin?'آمار و مقایسه مناطق':'عملکرد دفتر و کارشناسان من'}</Typography><Typography color="text.secondary" fontSize={12} mt={1}>موجودی واقعی و روند ثبت جدید در دوره انتخاب‌شده</Typography></Box></Stack>
<FilterPanel onRefresh={()=>setRetry(value=>value+1)} refreshing={busy} view={{value:view,onChange:setView,options:[{value:'cards',label:'نمای آماری و جدولی'},{value:'chart',label:'نمای نمودار'}]}} onReset={()=>{setFilters({});setSelected([]);setGroup(admin?'city':'expert');setDays(30)}}> <Stack direction="row" flexWrap="wrap" gap={1.5}>
 {admin&&<TextField size="small" select label="دفتر املاک" value={filters.agency||''} onChange={e=>setFilters(p=>({...p,agency:e.target.value}))} sx={{minWidth:160}}><MenuItem value="">همه دفترها</MenuItem>{report?.agencies.map(a=><MenuItem key={a.id} value={String(a.id)}>{a.name}</MenuItem>)}</TextField>}
 <TextField size="small" select label="مقایسه بر اساس" value={group} onChange={e=>setGroup(e.target.value)} sx={{minWidth:160}}>{Object.entries(levels).map(([key,title])=><MenuItem key={key} value={key}>{title}</MenuItem>)}</TextField>
 <TextField size="small" select label="دوره ثبت جدید" value={days} onChange={e=>setDays(Number(e.target.value))} sx={{minWidth:160}}>{[30,90,180,365].map(d=><MenuItem key={d} value={d}>{number(d)} روز اخیر</MenuItem>)}</TextField>
 </Stack>
 <LocationScopeChoice values={filters} onChange={location=>setFilters(values=>({...values,...location}))}/>
 <Stack direction={{xs:'column',lg:'row'}} gap={1.5}>{geographyLevels.map(level=><Autocomplete key={level} sx={{minWidth:150,flex:1}} options={options[level]||[]} disabled={!geographyEnabled(level,filters)} value={filters[level]||null} onChange={(_,value)=>setFilters(previous=>({...previous,...geographyPatch(level,value||'')}))} renderInput={params=><TextField {...params} size="small" label={geographyLabels[level]}/>}/>)}</Stack>
 {geographyError&&<Alert severity="warning">{geographyError}</Alert>}
</FilterPanel> {busy&&<LinearProgress/>}{error&&<Alert severity="error" action={<Button onClick={()=>setRetry(x=>x+1)}>تلاش مجدد</Button>}>{error}</Alert>}
 {report&&<Box sx={{opacity:busy ? .45 : 1,pointerEvents:busy?'none':'auto'}}>
 {!embedded&&<Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr 1fr',lg:'repeat(6,1fr)'},gap:1.5,mb:3}}>{Object.entries(labels).map(([key,title],i)=><Box key={key} sx={{p:2,borderRadius:3,border:`1px solid ${colors[i]}30`,bgcolor:`${colors[i]}08`}}><Typography color="text.secondary" fontSize={12}>{title}</Typography><Typography fontSize={28} fontWeight={900} color={colors[i]}>{number(report.totals[key])}</Typography><Typography fontSize={11}>{number(report.recent[key])} ثبت جدید</Typography><Typography fontSize={10} color="text.secondary">{growth(report.recent[key],report.previous[key])}</Typography></Box>)}</Box>}
 <FilterPanel onRefresh={()=>setRetry(value=>value+1)} refreshing={busy} onReset={()=>setSelected([])}><Autocomplete multiple options={report.groups} value={report.groups.filter(x=>selected.includes(x.key))} getOptionLabel={r=>`${r.label}${r.context?' — '+r.context:''}`} isOptionEqualToValue={(a,b)=>a.key===b.key} onChange={(_,list)=>setSelected(list.map(x=>x.key))} renderInput={p=><TextField {...p} label={`انتخاب ${levels[group]}ها برای مقایسه`} helperText="مثلاً بنیاد و انصار را انتخاب کنید؛ بدون انتخاب، همه ردیف‌ها نمایش داده می‌شوند."/>}/></FilterPanel>
 {!rows.length?<ListEmptyState title="داده‌ای برای این محدوده ثبت نشده است." compact/>:view==='cards'?<TableContainer sx={{mt:2,maxHeight:550}}><Table size="small" stickyHeader aria-label="مقایسه عملکرد"><TableHead><TableRow><TableCell>{levels[group]}</TableCell>{Object.values(labels).map(label=><TableCell key={label}>{label}</TableCell>)}<TableCell>فایل و درخواست جدید / دوره قبل</TableCell></TableRow></TableHead><TableBody>{rows.map(r=><TableRow key={r.key}><TableCell><Typography fontSize={13} fontWeight={700}>{r.label}</Typography><Typography fontSize={10} color="text.secondary">{r.context}</Typography></TableCell>{Object.keys(labels).map(key=><TableCell key={key}>{number(r.totals[key])}</TableCell>)}<TableCell>{number(r.recent.files+r.recent.requests)} / {number(r.previous.files+r.previous.requests)}<Typography fontSize={10}>{growth(r.recent.files+r.recent.requests,r.previous.files+r.previous.requests)}</Typography></TableCell></TableRow>)}</TableBody></Table></TableContainer>:<Box sx={{mt:2,minWidth:0}}><TextField select size="small" label="شاخص نمودار" value={metric} onChange={e=>setMetric(e.target.value)}>{Object.entries(labels).map(([k,label])=><MenuItem key={k} value={k}>{label}</MenuItem>)}</TextField><BarChart height={320} margin={{left:55,right:15,bottom:70}} xAxis={[{scaleType:'band',data:comparisons.map(r=>r.label)}]} series={[{data:comparisons.map(r=>r.totals[metric]),label:`کل ${labels[metric]}`,color:'#4263eb'}]}/>{rows.length>12&&<Typography variant="caption">نمودار ۱۲ ردیف اول را نشان می‌دهد؛ برای مقایسه دقیق، ردیف‌ها را بالا انتخاب کنید.</Typography>}<Typography fontWeight={700} mt={3}>روند ثبت جدید {labels[metric]}</Typography><LineChart height={280} xAxis={[{scaleType:'point',data:report.timeline.map(r=>r.date),valueFormatter:date,tickInterval:(_,i)=>i%Math.max(1,Math.floor(days/6))===0}]} series={[{data:report.timeline.map(r=>r[metric]),label:labels[metric],color:'#13a884',showMark:false}]}/></Box>}
 <Stack gap={.5} mt={2}>{report.notes.map(note=><Typography key={note} fontSize={10} color="text.secondary">{note}</Typography>)}</Stack>
 </Box>}
 </Stack></Paper>
}
