import {FilterPanel} from '../../Components/Filter/FilterPanel'
import SearchRounded from '@mui/icons-material/SearchRounded'
import DashboardExplorer from './DashboardExplorer'
import type {ReportOption} from './ReportFilters'
import DashboardReporting,{FilteredReportCard} from './DashboardReporting'
import {DashboardRecent,DashboardSnapshot} from './DashboardInsights'
import DashboardReferenceSearch from './DashboardReferenceSearch'
import DashboardFeatured from './DashboardFeatured'
import OfficeWelcomeImage from './OfficeWelcomeImage'
import {FileRecord} from '../Files/filePresentation'
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined'
import HomeOutlined from '@mui/icons-material/HomeOutlined'
import {useContext,useEffect,useState} from 'react'
import {Alert, Box, Button, Dialog, DialogContent, DialogActions, DialogTitle, useMediaQuery} from '@mui/material'
import {Link} from 'react-router-dom'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded'
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import type {SearchValues} from './DashboardSearch'
import {validatePropertySearch} from '../../Components/Estate/AdvancedPropertySearch'
import {OfficeCodeCard} from '../../Components/OfficeCodeCard'
import './dashboard.css'
export interface FilterState {year:number;month:string}
type Overview=DashboardSnapshot & {search_location?: SearchValues; featured_files?: FileRecord[]}
const metrics=[{key:'files',title:'ملک ثبت‌شده',link:'/files',icon:<HomeOutlined/>,color:'#0866ff'},{key:'requests',title:'درخواست جدید',link:'/requests',icon:<AssignmentOutlinedIcon/>,color:'#ef8a35'},{key:'customers',title:'مشتری',link:'/customers',icon:<PeopleOutlineRoundedIcon/>,color:'#25b883'},{key:'contracts',title:'قرارداد',link:'/contracts',icon:<DescriptionOutlinedIcon/>,color:'#6369e9'},{key:'experts',title:'مشاور',link:'/users/expert',icon:<PeopleOutlineRoundedIcon/>,color:'#28b662'},{key:'followups',title:'پیگیری',link:'/follow-ups',icon:<NotificationsNoneRoundedIcon/>,color:'#9857f7'}]
export default function DashboardLayout(){
 const {user,setUser}=useContext(CurrentUserContext),{settings}=usePanelSettings()
 const labels = settings.presentation?.labels || {}
 const defaultWelcomeImage = settings.presentation?.sectionImages.dashboard || settings.branding.dashboardImage || '/assets/estate-hero-v1.webp'
 const welcomeImage = user.dashboard_welcome_image || defaultWelcomeImage
 const welcomeLogo = user.dashboard_welcome_logo || '/assets/melkino-logo-hd.webp'
 const display = (value: string) => value.replaceAll('{نام}', user.first_name || 'دوست').replaceAll('{پلتفرم}', settings.general.shortName)
 const manager=user.role==='superadmin'||user.role==='agency',admin=user.role==='superadmin'
 const [offices,setOffices]=useState<ReportOption[]>([])
 const [overview,setOverview]=useState<Overview|null>(null),[busy,setBusy]=useState(true),[overviewError,setOverviewError]=useState(''),[retry,setRetry]=useState(0)
 const [filters,setFilters]=useState<SearchValues>({})
 const [draft,setDraft]=useState<SearchValues>({})
 const [searchOpen,setSearchOpen]=useState(false)
 const [searchError,setSearchError]=useState('')
 const [searchRequest,setSearchRequest]=useState<{layers:string[]}>()
 const mobile=useMediaQuery('(max-width: 700px)')
 const localArea=user.role==='agency'||user.role==='expert'
 const defaultArea=localArea?(overview?.search_location||{province:user.province||'',city:user.city||''}):{}
 const searchValues={...draft,...defaultArea}
 const [latestFiles,setLatestFiles]=useState<FileRecord[]>([]),[latestRequests,setLatestRequests]=useState<any[]>([])
 useEffect(()=>{
  if(admin)return
  let active=true
  DataProvider.get<{results:FileRecord[]}>('files/',{page_size:5,stats:'0'}).then(({data})=>{
   if(active && Array.isArray(data.results))setLatestFiles(data.results)
  }).catch(()=>{})
  DataProvider.get<{results:any[]}>('requests/',{page_size:5,stats:'0'}).then(({data})=>{
   if(active && Array.isArray(data.results))setLatestRequests(data.results)
  }).catch(()=>{})
  return()=>{active=false}
 },[admin,retry])
 useEffect(()=>{const timer=setInterval(()=>setRetry(x=>x+1),30000);return()=>clearInterval(timer)},[])
 const key=JSON.stringify({presence:'all',detail:'1',map_layers:'files',include_featured:'1'})
 useEffect(()=>{let active=true;setBusy(true);const timer=setTimeout(()=>{DataProvider.get<Overview>('dashboard/estate-overview/',JSON.parse(key)).then(r=>{if(active){setOverview(r.data);setOverviewError('')}}).catch(e=>{if(active)setOverviewError(e.response?.data?.message||'دریافت آمار انجام نشد.')}).finally(()=>{if(active)setBusy(false)})},250);return()=>{active=false;clearTimeout(timer)}},[key,retry])
 const changeSearch=(values:SearchValues)=>{
  if(localArea){
   const {province,county,city,neighborhood,office,...editable}=values
   values=editable
  }
  setDraft(values)
  setSearchError('')
 }
 const showResults=()=>{
  const validation=validatePropertySearch(searchValues)
  setSearchError(validation)
  if(validation)return
  const {resultKind,...searchFilters}=searchValues
  setFilters({...searchFilters, advanced:'1'})
  setSearchOpen(false)
  setSearchRequest({layers:resultKind?[resultKind]:['files','requests']})
 }
 return <Box className="dashboard-home">
 <section className="dashboard-welcome" style={{backgroundImage: `linear-gradient(to left,var(--mlkino-hero-bg,#102a57) 0%,#204a92e8 32%,#336bc550 62%,transparent 85%),url(${JSON.stringify(welcomeImage)})`}}><div className="dash-welcome-brand"><img width={44} height={44} alt="لوگوی پیشخوان" src={welcomeLogo}/><strong>{settings.general.shortName}</strong><small>{labels['panel.dashboard.subtitle'] || 'مدیریت هوشمند املاک'}</small></div><div className="dash-welcome-copy"><h1>{display(labels['panel.dashboard.title'] || labels['panel.heading.dashboard'] || '👋 سلام {نام} عزیز')}</h1><p>{display(labels['panel.dashboard.welcome'] || 'به داشبورد مدیریتی {پلتفرم} خوش آمدید')}</p><small>{labels['panel.dashboard.summary'] || labels['panel.description.dashboard'] || 'نمای کلی عملکرد امروز، وضعیت املاک، درخواست‌ها و تیم مشاوران شما'}</small><div className="dash-welcome-options"><span><CalendarMonthOutlined/>امروز: {new Date().toLocaleDateString('fa-IR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Tehran'})}</span><span>بازه عملکرد: ۳۰ روز گذشته</span></div></div><Link className="dash-welcome-total" to="/files"><HomeOutlined/><strong>{overview?.counts.files?.total.toLocaleString('fa-IR')||'—'}</strong><small>ملک در مدیریت</small></Link>{user.role === 'agency' && !user.managed_session && !user.office_paused &&
  <div className="dash-welcome-edit"><OfficeWelcomeImage current={user.dashboard_welcome_image} fallback={defaultWelcomeImage}
   onChange={image=>setUser({...user, dashboard_welcome_image:image})}/>
   <OfficeWelcomeImage asset="logo" current={user.dashboard_welcome_logo} fallback="/assets/melkino-logo-hd.webp"
   onChange={logo=>setUser({...user, dashboard_welcome_logo:logo})}/></div>}</section>
 {user.role==='agency'&&<OfficeCodeCard key={user.office_code}/>}
 <section className={`dashboard-stat-grid${manager?'':' is-personal'}`} aria-label="خلاصه آمار">{metrics.filter(x=>manager||!['customers','experts'].includes(x.key)).map(item=>{const actualKey=item.key;const title=item.title;const count=overview?.counts[actualKey]||overview?.counts[item.key];const growth=count&&count.previous?Math.round((count.recent-count.previous)/count.previous*100):null;return <Link className="dashboard-stat-card" key={item.key} to={item.key==='agencies'&&!admin?'/profile':item.link} style={{'--stat-color':item.color} as React.CSSProperties}><div className="dashboard-stat-copy"><strong>{count?count.total.toLocaleString('fa-IR'):'—'}</strong><span>{title}</span></div><div className="dashboard-stat-icon">{item.icon}</div><small className={growth!==null&&growth<0?'negative':''} title="ثبت جدید ۳۰ روز اخیر در مقایسه با دوره قبل">{growth!==null?<><ArrowUpwardRoundedIcon style={growth<0?{transform:'rotate(180deg)'}:undefined}/>{Math.abs(growth).toLocaleString('fa-IR')}٪ {growth<0?'کاهش':'رشد'}</>:count?`${count.recent.toLocaleString('fa-IR')} ثبت جدید`:'در حال دریافت'}</small></Link>})}</section>
 {overviewError&&<Alert severity="error" action={<Button onClick={()=>setRetry(x=>x+1)}>تلاش مجدد</Button>}>{overviewError}</Alert>}
 <section className="dashboard-card dash-search-action" aria-label="جستجوی سریع ملک">
  <Button variant="contained" startIcon={<SearchRounded/>} onClick={()=>setSearchOpen(true)}>جستجوی پیشرفته ملک</Button>
 </section>
 <Dialog open={searchOpen} onClose={()=>setSearchOpen(false)} fullWidth maxWidth="md" fullScreen={mobile}
    aria-labelledby="dashboard-property-search">
  <DialogTitle id="dashboard-property-search-title" sx={{display:'flex',justifyContent:'space-between',gap:1,alignItems:'center'}}>
   <span id="dashboard-property-search">جستجوی پیشرفته ملک</span><Button onClick={()=>setSearchOpen(false)}>بستن</Button>
  </DialogTitle>
  <DialogContent dividers>
   {searchError&&<Alert severity="error">{searchError}</Alert>}
   <FilterPanel onRefresh={()=>setRetry(value=>value+1)} refreshing={busy} embedded onReset={()=>changeSearch({})}><DashboardReferenceSearch hideActions formId="dashboard-property-search-form" localArea={localArea} allowOffice={admin} offices={offices}
    values={searchValues} onChange={changeSearch} onSearch={showResults}/></FilterPanel>
  </DialogContent>
  <DialogActions><Button variant="contained" type="submit" form="dashboard-property-search-form">جستجوی ملک</Button></DialogActions>
 </Dialog>
 <div className={overview?.featured_files ? "dash-property-map-row" : undefined}>{overview?.featured_files && <DashboardFeatured files={overview.featured_files}/>}
 <DashboardExplorer compact role={user.role} onOffices={setOffices} searchRequest={searchRequest} revision={retry}
    admin={admin} manager={manager} filters={filters} onChange={setFilters}/></div>
 <DashboardReporting admin={admin} office={user.role==='agency'}/>
 {!admin&&<DashboardRecent data={overview} files={latestFiles} requests={latestRequests} manager={manager} hideSummary/>}
 <FilteredReportCard title="شاخص فایل‌های ثبت‌شده" kind="market"/>
 </Box>
}
