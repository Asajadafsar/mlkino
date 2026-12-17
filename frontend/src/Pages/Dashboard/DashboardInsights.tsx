import {DashboardTableCard} from './DashboardCards'
import {useEffect,useState,ReactNode} from 'react'
import {Link} from 'react-router-dom'
import {Avatar} from '@mui/material'
import TrendingUp from '@mui/icons-material/TrendingUp'
import LayersOutlined from '@mui/icons-material/LayersOutlined'
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined'
import HomeOutlined from '@mui/icons-material/HomeOutlined'
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined'
import EmojiEventsOutlined from '@mui/icons-material/EmojiEventsOutlined'
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined'
import PaidOutlined from '@mui/icons-material/PaidOutlined'
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined'
import SentimentSatisfiedAlt from '@mui/icons-material/SentimentSatisfiedAlt'
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined'
import {DataProvider} from '../../Core/DataProvider'
import {estateDate} from '../../Components/Estate/estateFormat'
import {FileRecord,fileTitle} from '../Files/filePresentation'
import type {CityPoint} from './DashboardMap'
export type Count={total:number;recent:number;previous:number}
type Recent={id:number;propertyType?:string;contractType?:string;created_at?:string;requesterName?:string;requestStatus?:string;file_name?:string;status?:string;agreed_price?:number;image?:string}
export type DashboardSnapshot={counts:Record<string,Count>;points:CityPoint[];rows?:CityPoint[];offices?:{id:string;name:string}[];matching_files:number;mapped_files:number;matching_items?:number;mapped_items?:number;trend?:{date:string;count:number}[];distribution?:{label:string;count:number}[];comparison?:{label:string;count:number}[];recent_requests?:Recent[];recent_contracts?:Recent[];market_index?:{city:string;sample_size:number;price_per_meter:number|null;mean_listing_age_days:number|null;change_percent:number|null}}
const n=(value:number)=>value.toLocaleString('fa-IR')
const palette=['#0874ff','#39c69a','#ffd247','#b865ee','#ccd5e7']
const percentage=(a:number,b:number)=>b?Math.round(a/b*100):0
export function DashTitle({icon,children,action}:{icon:ReactNode;children:ReactNode;action?:ReactNode}){return <h2 className="dashboard-panel-title">{icon}{children}{action&&<span className="dash-title-action">{action}</span>}</h2>}
function Growth({count}:{count?:Count}){const growth=count?.previous?Math.round((count.recent-count.previous)/count.previous*100):null;return <small className={'dash-growth '+(growth!==null&&growth<0?'is-down':'')}>{growth===null?'—':<>{growth<0?'↓':'↑'} {n(Math.abs(growth))}٪</>}</small>}
function Donut({rows,total,label}:{rows:{label:string;count:number}[];total:number;label:string}){const sum=rows.reduce((a,r)=>a+r.count,0);let start=0;const stops=rows.map((r,i)=>{const end=start+r.count/Math.max(sum,1)*100;const stop=palette[i%palette.length]+' '+start+'% '+end+'%';start=end;return stop});return <div className="dash-donut-layout"><ul>{rows.map((row,i)=><li key={row.label}><i style={{background:palette[i%palette.length]}}/><span>{row.label}</span><b>{n(percentage(row.count,sum))}٪ <small>({n(row.count)})</small></b></li>)}</ul><div className="dash-donut" style={{background:sum?'conic-gradient('+stops.join(',')+')':'#e4ebf7'}} role="img" aria-label={rows.map(row=>row.label+' '+n(row.count)).join('، ')}><div><strong>{n(total)}</strong><small>{label}</small></div></div></div>}
function Trend({rows}:{rows:{date:string;count:number}[]}){const max=Math.max(...rows.map(r=>r.count),1),points=rows.map((r,i)=>[35+i/Math.max(rows.length-1,1)*460,135-r.count/max*110]);const line=points.map(p=>p.join(',')).join(' ');return <div className="dash-trend"><svg viewBox="0 0 520 165" role="img" aria-label="روند درخواست‌ها در دوره انتخاب‌شده"><defs><linearGradient id="dashboard-trend-fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#3e93ff" stopOpacity=".35"/><stop offset="1" stopColor="#3e93ff" stopOpacity=".03"/></linearGradient></defs>{[0,1,2,3,4].map(i=><g key={i}><line x1="35" x2="505" y1={25+i*27.5} y2={25+i*27.5} stroke="#e7edf8"/><text x="23" y={29+i*27.5} textAnchor="middle">{n(Math.round(max*(1-i/4)))}</text></g>)}{points.length>0&&<><polygon points={'35,135 '+line+' 495,135'} fill="url(#dashboard-trend-fill)"/><polyline points={line} fill="none" stroke="#0874ff" strokeWidth="2.5"/>{points.filter((_,i)=>i%Math.max(1,Math.floor(rows.length/8))===0||i===rows.length-1).map((p,i)=><circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill="#0874ff"/>)}</>}{rows.filter((_,i)=>i%Math.max(1,Math.ceil(rows.length/5))===0).map((row,i)=><text key={row.date} x={45+i*100} y="158" textAnchor="middle">{new Date(row.date+'T12:00:00').toLocaleDateString('fa-IR',{month:'short',day:'numeric'})}</text>)}</svg></div>}
export function DashboardCharts({data,requests=[],manager=true}:{data:DashboardSnapshot|null;requests?:Recent[];manager?:boolean}){
 const [period,setPeriod]=useState(30)
 const requestTrend=Array.from({length:period},(_,i)=>{const d=new Date();d.setDate(d.getDate()-period+1+i);const date=d.toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'});return {date,count:requests.filter(row=>row.created_at&&new Date(row.created_at).toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'})===date).length}})
 const distribution=data?.distribution||[],status=Array.from(new Set(requests.map(row=>row.requestStatus||'جدید'))).map(label=>({label,count:requests.filter(row=>(row.requestStatus||'جدید')===label).length}))
 return <><section className="dash-analytics-row" aria-label="نمودارهای پیشخوان">
 <article className="dashboard-card dash-period-performance"><DashTitle icon={<TrendingUp/>}>خلاصه عملکرد دوره</DashTitle><div className="dash-period-rows">{[['requests','درخواست‌های ثبت‌شده'],['contracts','قراردادهای منعقدشده'],['files','ملک‌های جدید']].map(([key,label],i)=><div key={key}><span className={'dash-period-icon tone-'+i}>{i===0?<CalendarMonthOutlined/>:i===1?<DescriptionOutlined/>:<HomeOutlined/>}</span><span>{label}</span><strong>{data?.counts[key]?n(data.counts[key].recent):'—'}</strong><Growth count={data?.counts[key]}/></div>)}</div></article>
 <article className="dashboard-card"><DashTitle icon={<TrendingUp/>} action={<select aria-label="بازه نمودار درخواست‌ها" value={period} onChange={e=>setPeriod(Number(e.target.value))}>{[7,14,30].map(value=><option key={value} value={value}>{n(value)} روز گذشته</option>)}</select>}>روند درخواست‌ها</DashTitle><Trend rows={requestTrend}/><small className="dash-data-caption">بر اساس حداکثر ۱۰۰ درخواست اخیر قابل دسترس</small></article>
 <article className="dashboard-card"><DashTitle icon={<LayersOutlined/>}>توزیع املاک بر اساس نوع ملک</DashTitle><Donut rows={distribution} total={data?.counts.files?.total||0} label="ملک ثبت‌شده"/></article>
 </section><section className="dash-analytics-row dash-second-analytics">
 <article className="dashboard-card"><DashTitle icon={<LayersOutlined/>}>وضعیت درخواست‌ها</DashTitle><Donut rows={status} total={requests.length} label="درخواست"/></article>
 <ExpertPerformance enabled={manager}/>
 <article className="dashboard-card"><DashTitle icon={<TrendingUp/>}>مقایسه عملکرد با دوره قبل</DashTitle><div className="dash-compare-periods">{[['files','ملک‌های جدید'],['requests','درخواست‌ها'],['contracts','قراردادها']].map(([key,label])=>{const count=data?.counts[key];const max=Math.max(count?.recent||0,count?.previous||0,1);return <div key={key}><b>{label}</b><span className="dash-compare-bars"><i style={{width:(count?.recent||0)/max*100+'%'}}/><i style={{width:(count?.previous||0)/max*100+'%'}}/></span><span className="dash-compare-numbers">{count?n(count.recent):'—'}<small>{count?n(count.previous):'—'}</small></span><Growth count={count}/></div>})}</div><div className="dash-comparison-key"><span>● دوره جاری (۳۰ روز اخیر)</span><span>● دوره قبل (۳۰ روز قبل)</span></div></article>
 </section></>
}
function ExpertPerformance({enabled}:{enabled:boolean}){const [rows,setRows]=useState<{key:string;label:string;totals:Record<string,number>}[]>([]),[error,setError]=useState('');useEffect(()=>{if(!enabled)return;let active=true;DataProvider.get<{groups:typeof rows}>('dashboard/estate-analytics/?group_by=expert&days=30').then(r=>{if(active&&Array.isArray(r.data.groups))setRows(r.data.groups.filter(row=>row.label!=='ثبت‌نشده').sort((a,b)=>(b.totals.contracts||0)-(a.totals.contracts||0)).slice(0,5))}).catch(()=>{if(active)setError('اطلاعات عملکرد مشاوران در دسترس نیست.')});return()=>{active=false}},[enabled]);return <article className="dashboard-card"><DashTitle icon={<EmojiEventsOutlined/>}>عملکرد مشاوران برتر</DashTitle><div className="dashboard-table-scroll"><table><thead><tr><th>#</th><th>مشاور</th><th>تعداد قرارداد</th><th>فایل ثبت‌شده</th></tr></thead><tbody>{rows.map((row,i)=><tr key={row.key}><td>{n(i+1)}</td><td><div className="dash-expert-name"><Avatar>{row.label[0]}</Avatar>{row.label}</div></td><td>{n(row.totals.contracts||0)}</td><td>{n(row.totals.files||0)}</td></tr>)}</tbody></table>{!rows.length&&<div className="dashboard-empty-chart">{error||(enabled?'هنوز عملکردی ثبت نشده است.':'این بخش برای مدیر دفتر در دسترس است.')}</div>}</div></article>}
export function DashboardRecent({data,files=[],requests=[],hideSummary=false,loading=false,overviewLoading=false,errors,overviewError,onRetry}:{hideSummary?:boolean;data:DashboardSnapshot|null;files?:FileRecord[];requests?:Recent[];manager?:boolean;loading?:boolean;overviewLoading?:boolean;errors?:{files:string;requests:string};overviewError?:string;onRetry?:()=>void}){
 const contracts=data?.recent_contracts||[],totalValue=contracts.reduce((sum,row)=>sum+Number(row.agreed_price||0),0)
 return <><section className="dashboard-recent-grid">
 <DashboardTableCard title="جدیدترین درخواست‌ها" icon={<AssignmentOutlined/>} to="/requests" rows={requests} loading={loading} error={errors?.requests} onRetry={onRetry} columns={[
  {key:'property',title:'درخواست',render:row=><Link to={'/requests?demo=0&detail='+row.id}>{row.propertyType||'ملک'}</Link>},
  {key:'transaction',title:'معامله',render:row=>row.contractType||'—'},
  {key:'requester',title:'متقاضی',render:row=>row.requesterName||'—'},
  {key:'date',title:'تاریخ',render:row=>estateDate(row.created_at)},
 ]}/>
 <DashboardTableCard title="آخرین قراردادهای منعقد شده" icon={<DescriptionOutlined/>} to="/contracts" rows={contracts} loading={overviewLoading} error={overviewError} onRetry={onRetry} columns={[
  {key:'property',title:'ملک',render:row=><Link to={'/contracts/'+row.id}>{row.file_name||'قرارداد'}</Link>},
  {key:'transaction',title:'معامله',render:row=>row.contractType||'—'},
  {key:'amount',title:'مبلغ (تومان)',render:row=>row.agreed_price!=null?n(row.agreed_price):'—'},
  {key:'date',title:'تاریخ',render:row=>estateDate(row.created_at)},
 ]}/>
 <DashboardTableCard title="جدیدترین املاک ثبت‌شده" icon={<HomeOutlined/>} to="/files" rows={files} loading={loading} error={errors?.files} onRetry={onRetry} columns={[
  {key:'property',title:'ملک',render:row=><Link to={'/files?demo=0&detail='+row.id} title={fileTitle(row)}>{fileTitle(row)}</Link>},
  {key:'location',title:'محله',render:row=>row.neighborhood||row.city||'—'},
  {key:'price',title:'قیمت / رهن (تومان)',render:row=>row.totalPrice?n(Number(row.totalPrice)):row.mortgagePrice?n(Number(row.mortgagePrice)):'توافقی'},
  {key:'date',title:'تاریخ ثبت',render:row=>estateDate(row.created_at)},
 ]}/>
 </section>{!hideSummary&&<section className="dashboard-card dash-summary"><div className="dash-summary-title"><AutoAwesomeOutlined/><div><h2>جمع‌بندی عملکرد</h2><p>مهم‌ترین شاخص‌های کسب‌وکار شما<br/>در بازه انتخاب‌شده</p></div></div><div><TrendingUp/><strong>{data?.counts.contracts?.previous?n(Math.round((data.counts.contracts.recent-data.counts.contracts.previous)/data.counts.contracts.previous*100))+'٪':'—'}</strong><small>رشد تعداد قرارداد نسبت به دوره قبل</small></div><div><PaidOutlined/><strong>{totalValue?n(totalValue)+' تومان':'—'}</strong><small>ارزش قراردادهای اخیر نمایش‌داده‌شده</small></div><div><ScheduleOutlined/><strong>{data?.market_index?.mean_listing_age_days!=null?n(data.market_index.mean_listing_age_days)+' روز':'—'}</strong><small>میانگین عمر فایل‌های فروش</small></div><div><SentimentSatisfiedAlt/><strong>—</strong><small>نرخ رضایت مشتریان</small></div><img src="/assets/users-3d.webp" alt=""/></section>}</>
}
