import {DashboardPanel, DashboardEmpty, DashboardReportSummary, useDashboardTheme} from './DashboardCards'
import {useViewPreference} from '../../Core/useViewPreference'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {useEffect,useState} from 'react'
import {Autocomplete, Badge, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField} from '@mui/material'
import FilterAltOutlined from '@mui/icons-material/FilterAltOutlined'
import LayersOutlined from '@mui/icons-material/LayersOutlined'
import EmojiEventsOutlined from '@mui/icons-material/EmojiEventsOutlined'
import TrendingUp from '@mui/icons-material/TrendingUp'
import {Avatar} from '@mui/material'
import {CompactTrend, CompactDonut, ComparisonChart, PeriodComparison} from './DashboardCharts'
import {DataProvider} from '../../Core/DataProvider'
import {useProfileLocation} from '../../Components/Location/profileLocation'
import ReportFilters,{ReportFilterValues,ReportOption,reportFilterError} from './ReportFilters'
type Totals=Record<string,number>
type Group={key:string;label:string;context:string;totals:Totals;recent:Totals;previous:Totals;timeline:Record<string,Totals>}
export type FilteredReport={counts:Record<string,{total:number;recent:number;previous:number}>;groups:Group[];timeline:{date:string;[key:string]:any}[];distribution:{label:string;count:number}[];offices:ReportOption[];experts:ReportOption[];notes:string[];request_status_timeline?:{label:string;days:Totals}[];market_index:{scope:string;sample_size:number;price_per_meter:number|null;mean_listing_age_days:number|null;change_percent:number|null}}
const groupOptions={province:'استان',county:'شهرستان',city:'شهر',district:'منطقه',neighborhood:'محله',office:'دفتر املاک',expert:'کارشناس',propertyType:'نوع ملک',creatorRole:'نوع ثبت‌کننده'}
const metricLabels={files:'فایل ملکی',requests:'درخواست',contracts:'قرارداد',followups:'پیگیری',agencies:'دفتر املاک',experts:'کارشناس',customers:'کاربر عادی'}
const n=(v:number)=>v.toLocaleString('fa-IR')
export function FilteredReportCard({title,kind,initialMetric='files'}:{title:string;kind:'compare'|'trend'|'distribution'|'market'|'period'|'advisors'|'status';initialMetric?:string}){
 const profileLocation=useProfileLocation()
 const [filters,setFilters]=useState<ReportFilterValues>(()=>({...profileLocation})),[group,setGroup]=useState(kind==='advisors'?'expert':'city'),[metric,setMetric]=useState(initialMetric),[days,setDays]=useState(30),[selected,setSelected]=useState<string[]>([]),[report,setReport]=useState<FilteredReport>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0),[savedChart,setSavedChart]=useViewPreference<string>('dashboard:report:'+kind+(kind==='compare'?':'+initialMetric:''),'chart',['chart','list']),[filterOpen,setFilterOpen]=useState(false)
 const themeStyle=useDashboardTheme()
 const chart=savedChart==='chart',setChart=(value:boolean)=>setSavedChart(value?'chart':'list')
 const key=JSON.stringify({...filters,report:'1',...(kind==='distribution'?{period_only:'1'}:{}),group_by:group,days:String(days)})
 const validation=reportFilterError(filters)
 useEffect(()=>{let active=true;if(validation){setError(validation);setBusy(false);return}setBusy(true);const timer=setTimeout(()=>{DataProvider.get<FilteredReport>('dashboard/estate-overview/?'+new URLSearchParams(JSON.parse(key))).then(response=>{if(active){setReport(response.data);setError('')}}).catch(e=>{if(active){setError(e.response?.data?.message||'دریافت گزارش انجام نشد.');setReport(undefined)}}).finally(()=>{if(active)setBusy(false)})},250);return()=>{active=false;clearTimeout(timer)}},[key,retry,validation])
 const rows=report?.groups.filter(row=>!selected.length||selected.includes(row.key))||[]
 const series=rows.slice(0,6)
 const trendGroups=selected.length?series:[{key:'total',label:'مجموع محدوده‌های انتخاب‌شده',context:'',totals:{},recent:{},previous:{},timeline:Object.fromEntries((report?.timeline||[]).map(day=>[day.date,Object.fromEntries(Object.keys(metricLabels).map(key=>[key,Number(day[key])||0]))]))}]
 const statusGroups:Group[]=(report?.request_status_timeline||[]).map(row=>({
  key:row.label, label:row.label, context:'', totals:{}, recent:{}, previous:{},
  timeline:Object.fromEntries(Object.entries(row.days).map(([date,count])=>[date,{requests:count}]))
 }))
 const changeFilters=(next:ReportFilterValues)=>{setFilters(next);setSelected([])}
 const reportRows=report?.distribution || []
 const advisorRows=(report?.groups||[]).filter(row=>row.key!=='unknown'&&row.label!=='ثبت‌کننده غیرکارشناس').sort((a,b)=>(b.recent.contracts||0)-(a.recent.contracts||0)).slice(0,5)
 const filterLabels:Record<string,string>={...groupOptions,priceFrom:'حداقل قیمت',priceTo:'حداکثر قیمت',areaFrom:'حداقل متراژ',areaTo:'حداکثر متراژ',creatorRoles:'نوع ثبت‌کننده',contractType:'نوع معامله'}
 const filterCount=Object.values(filters).filter(Boolean).length
 const selection = report&&['compare','trend'].includes(kind)&&<Autocomplete multiple size="small" options={report.groups} value={report.groups.filter(row=>selected.includes(row.key))} getOptionLabel={row=>[row.label,row.context].filter(Boolean).join(' / ')} isOptionEqualToValue={(a,b)=>a.key===b.key} onChange={(_,value)=>setSelected(value.map(row=>row.key))} renderInput={params=><TextField {...params} placeholder="انتخاب محدوده‌ها برای مقایسه" inputProps={{...params.inputProps,'aria-label':'انتخاب محدوده‌ها برای مقایسه'}} helperText="چند محدوده را انتخاب کنید؛ نمودار حداکثر شش محدوده را نشان می‌دهد."/>}/>
 return <DashboardPanel title={title} label={title} className={'dash-filtered-report kind-'+kind}
  description={kind==='market'?'بر اساس فایل‌های معتبر در محدوده مجاز':n(days)+' روز گذشته'+(kind==='trend'&&['files','requests'].includes(metric)?' · بدون بایگانی':'')}
  icon={kind==='advisors'?<EmojiEventsOutlined/>:kind==='distribution'?<LayersOutlined/>:<TrendingUp/>}
  loading={busy} error={error} onRetry={()=>setRetry(value=>value+1)}
  action={<Button color="primary" className="dash-report-filter-button" aria-label={'فیلتر '+title} onClick={()=>setFilterOpen(true)} startIcon={<Badge badgeContent={filterCount} color="primary"><FilterAltOutlined fontSize="small"/></Badge>}>فیلتر</Button>}>
 <Dialog open={filterOpen} onClose={()=>setFilterOpen(false)} fullWidth maxWidth="md" PaperProps={{className:'dash-dialog dash-report-filter-dialog',style:themeStyle}}><DialogTitle>فیلتر {title}</DialogTitle><DialogContent><FilterPanel view={['compare','trend','distribution'].includes(kind)?{value:chart?'chart':'list',onChange:value=>setChart(value==='chart'),options:[{value:'chart',label:'نمای نمودار'},{value:'list',label:'نمای جدولی'}]}:undefined} onRefresh={()=>setRetry(value=>value+1)} refreshing={busy} embedded onReset={()=>{setFilters({});setSelected([]);setGroup(kind==='advisors'?'expert':'city');setMetric(initialMetric);setDays(30)}}><ReportFilters values={filters} onChange={changeFilters} offices={report?.offices} experts={report?.experts}/>
 <div className="dash-report-controls">{['compare','trend'].includes(kind)&&<label>مقایسه بر اساس<select aria-label="مقایسه بر اساس" value={group} onChange={e=>{setGroup(e.target.value);setSelected([])}}>{Object.entries(groupOptions).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}{kind!=='market'&&<label>دوره<select aria-label="دوره گزارش" value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,14,30,90,180,365].map(value=><option key={value} value={value}>{n(value)} روز</option>)}</select></label>}{['compare','trend'].includes(kind)&&<label>شاخص<select aria-label="شاخص گزارش" value={metric} onChange={e=>setMetric(e.target.value)}>{Object.entries(metricLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}</div>
 {selection}<details className="dash-report-notes"><summary>مبنای محاسبه و فیلترهای فعال</summary><p>{Object.entries(filters).filter(([,value])=>value).map(([key,value])=>(filterLabels[key]||'فیلتر')+': '+(key==='office'?report?.offices.find(row=>String(row.id)===value)?.name||value:key==='expert'?report?.experts.find(row=>String(row.id)===value)?.name||value:value)).join(' · ')||'تمام محدوده‌های مجاز حساب شما'}</p>{report?.notes.map(note=><p key={note}>{note}</p>)}</details>
 </FilterPanel></DialogContent><DialogActions><Button variant="contained" onClick={()=>setFilterOpen(false)}>اعمال و بستن</Button></DialogActions></Dialog>

 {report&&!error&&<div className="dash-report-content" aria-busy={busy} style={{opacity:busy ? .5 : 1}}>
 {(['trend','status'].includes(kind))&&<DashboardReportSummary count={report.counts[kind==='status'?'requests':metric]} label={metricLabels[(kind==='status'?'requests':metric) as keyof typeof metricLabels]+' ثبت‌شده در '+n(days)+' روز'}/>}
 {kind==='market'?<><strong className="dash-report-scope">{report.market_index.scope}</strong><div className="dash-market-grid">{[['تعداد فایل قابل محاسبه',n(report.market_index.sample_size)],['قیمت هر متر (تومان)',report.market_index.price_per_meter===null?'—':n(report.market_index.price_per_meter)],['میانگین عمر فایل',report.market_index.mean_listing_age_days===null?'—':n(report.market_index.mean_listing_age_days)+' روز'],['تغییر قیمت نسبت به دوره قبل',report.market_index.change_percent===null?'—':n(report.market_index.change_percent)+'٪']].map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div><p>بر اساس فایل‌های فروش دارای متراژ و قیمت معتبر در محدوده انتخاب‌شده؛ این شاخص آمار رسمی بازار نیست.</p></>:kind==='period'?<PeriodComparison counts={report.counts}/>:kind==='advisors'?<div className="dashboard-table-scroll"><table><thead><tr><th>#</th><th>مشاور</th><th>قرارداد</th><th>فایل ثبت‌شده</th></tr></thead><tbody>{advisorRows.map((row,i)=><tr key={row.key}><td>{n(i+1)}</td><td><div className="dash-expert-name"><Avatar>{row.label[0]}</Avatar>{row.label}</div></td><td>{n(row.recent.contracts||0)}</td><td>{n(row.recent.files||0)}</td></tr>)}</tbody></table>{!advisorRows.length&&<DashboardEmpty>هنوز عملکردی ثبت نشده است.</DashboardEmpty>}</div>:!chart&&(kind==='distribution'?!report.distribution.length:!rows.length)?<DashboardEmpty>هنوز داده‌ای برای این بازه ثبت نشده است.</DashboardEmpty>:!chart?<div className="dashboard-table-scroll"><table><thead><tr><th>{kind==='distribution'?'نوع ملک':'محدوده / گروه'}</th><th>تعداد</th>{kind!=='distribution'&&<><th>دوره جاری</th><th>دوره قبل</th></>}</tr></thead><tbody>{kind==='distribution'?report.distribution.map(row=><tr key={row.label}><td>{row.label}</td><td>{n(row.count)}</td></tr>):rows.map(row=><tr key={row.key}><td>{row.label}<small>{row.context}</small></td><td>{n(row.totals[metric]||0)}</td><td>{n(row.recent[metric]||0)}</td><td>{n(row.previous[metric]||0)}</td></tr>)}</tbody></table></div>:kind==='status'&&!statusGroups.length?<DashboardEmpty>هنوز درخواستی برای این بازه ثبت نشده است.</DashboardEmpty>:kind==='status'?<CompactTrend timeline={report.timeline} groups={statusGroups} metric="requests"/>:kind==='trend'&&!report.timeline.length?<DashboardEmpty>هنوز داده‌ای برای این بازه ثبت نشده است.</DashboardEmpty>:kind==='trend'?<CompactTrend timeline={report.timeline} groups={trendGroups} metric={metric}/>:(kind==='distribution')?(!reportRows.some(row=>row.count>0)?<DashboardEmpty>هنوز ملکی برای این بازه ثبت نشده است.</DashboardEmpty>:<CompactDonut rows={reportRows} total={report.distribution.reduce((sum,row)=>sum+row.count,0)} label="ملک ثبت‌شده"/>):!series.length?<DashboardEmpty>هنوز داده‌ای برای مقایسه ثبت نشده است.</DashboardEmpty>:<ComparisonChart label="مقایسه عملکرد محدوده‌ها" categories={series.map(row=>({id:row.key,label:[row.label,row.context].filter(Boolean).join(' / ')}))} series={[{id:'current',label:'دوره جاری',values:series.map(row=>row.recent[metric]||0)},{id:'previous',label:'دوره قبل',values:series.map(row=>row.previous[metric]||0)}]}/>
 }
 {filterCount>0&&<small className="dash-active-filter-note">{n(filterCount)} فیلتر فعال · {n(days)} روز</small>}
 </div>}
 </DashboardPanel>
}
export {CompactTrend, CompactDonut} from './DashboardCharts'
export default function DashboardReporting({admin,office=false}:{admin:boolean;office?:boolean}){return <>
<section className={"dash-reference-report-grid"+(office?" has-advisors":"")} aria-label="گزارش‌های فیلترپذیر پیشخوان">
<FilteredReportCard title="روند ثبت فایل‌های جدید" kind="trend"/>
<FilteredReportCard title="توزیع املاک بر اساس نوع ملک" kind="distribution"/>
<FilteredReportCard title="مقایسه عملکرد با دوره قبل" kind="period"/>
<FilteredReportCard title="وضعیت درخواست‌ها" kind="status"/>
{office&&<FilteredReportCard title="عملکرد مشاوران برتر" kind="advisors"/>}
</section>
{admin&&<section className="dash-reference-report-grid dash-admin-geography"><FilteredReportCard title="مقایسه تعداد درخواست‌ها در مناطق" kind="compare" initialMetric="requests"/><FilteredReportCard title="مقایسه تعداد قراردادها در مناطق" kind="compare" initialMetric="contracts"/><FilteredReportCard title="آمار و مقایسه مناطق" kind="compare"/></section>}
</>}
