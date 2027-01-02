import {HeroActions} from '../../Components/Workspace/HeroActions'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import SearchRounded from '@mui/icons-material/SearchRounded'
import DashboardExplorer from './DashboardExplorer'
import type {ReportOption} from './ReportFilters'
import DashboardReporting,{FilteredReportCard} from './DashboardReporting'
import {DashboardRecent,DashboardSnapshot} from './DashboardInsights'
import DashboardReferenceSearch from './DashboardReferenceSearch'
import {LocationScopeChoice} from '../../Components/Location/LocationScopeChoice'
import {clearLocation,useProfileLocation} from '../../Components/Location/profileLocation'
import DashboardFeatured from './DashboardFeatured'
import OfficeWelcomeImage from './OfficeWelcomeImage'
import {FileRecord} from '../Files/filePresentation'
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined'
import HomeOutlined from '@mui/icons-material/HomeOutlined'
import {useContext,useEffect,useState} from 'react'
import {Alert, Box, Button, Dialog, DialogContent, DialogActions, DialogTitle, useMediaQuery, useTheme} from '@mui/material'
import {Link} from 'react-router-dom'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded'
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import RefreshRounded from '@mui/icons-material/RefreshRounded'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import BusinessOutlined from '@mui/icons-material/BusinessOutlined'
import TodayImportantTasks from './TodayImportantTasks'
import {PersonalReminders} from './PersonalReminders'
import {DashboardMetricCard, DashboardPanel, DashboardSection, useDashboardTheme} from './DashboardCards'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import type {SearchValues} from './DashboardSearch'
import {validatePropertySearch} from '../../Components/Estate/AdvancedPropertySearch'
import {OfficeCodeCard} from '../../Components/OfficeCodeCard'
import './dashboard.css'
export interface FilterState {year:number;month:string}
type Overview=DashboardSnapshot & {search_location?: SearchValues; featured_files?: FileRecord[]}
const metrics=[{key:'files',title:'ملک ثبت‌شده',link:'/files',icon:<HomeOutlined/>},{key:'requests',title:'درخواست ثبت‌شده',link:'/requests',icon:<AssignmentOutlinedIcon/>},{key:'customers',title:'مشتری',link:'/customers',icon:<PeopleOutlineRoundedIcon/>},{key:'contracts',title:'قرارداد',link:'/contracts',icon:<DescriptionOutlinedIcon/>},{key:'experts',title:'مشاور',link:'/users/expert',icon:<PeopleOutlineRoundedIcon/>},{key:'followups',title:'پیگیری',link:'/follow-ups',icon:<NotificationsNoneRoundedIcon/>}]
export default function DashboardLayout(){
 const {user,setUser}=useContext(CurrentUserContext),{settings}=usePanelSettings()
 const labels = settings.presentation?.labels || {}
 const defaultWelcomeImage = settings.presentation?.sectionImages.dashboard || settings.branding.dashboardImage || '/assets/estate-hero-v1.webp'
 const welcomeImage = user.dashboard_welcome_image || defaultWelcomeImage
 const welcomeLogo = user.dashboard_welcome_logo || '/assets/melkino-logo-hd.webp'
 const display = (value: string) => value.replaceAll('{نام}', user.first_name || 'دوست').replaceAll('{پلتفرم}', settings.general.shortName)
 const manager=user.role==='superadmin'||user.role==='agency',admin=user.role==='superadmin'
 const themeStyle=useDashboardTheme(),theme=useTheme()
 const [officeOpen,setOfficeOpen]=useState(false)
 const [offices,setOffices]=useState<ReportOption[]>([])
 const [overview,setOverview]=useState<Overview|null>(null),[busy,setBusy]=useState(true),[overviewError,setOverviewError]=useState(''),[retry,setRetry]=useState(0)
 const profileLocation=useProfileLocation()
 const localArea=user.role==='agency'||user.role==='expert'
 const [filters,setFilters]=useState<SearchValues>(()=>({...profileLocation}))
 const [draft,setDraft]=useState<SearchValues>(()=>localArea?{}:{...profileLocation})
 const [otherCity,setOtherCity]=useState(false)
 const [searchOpen,setSearchOpen]=useState(false)
 const [searchError,setSearchError]=useState('')
 const [searchRequest,setSearchRequest]=useState<{layers:string[]}>()
 const mobile=useMediaQuery('(max-width: 700px)')
 const defaultArea=localArea?(overview?.search_location||{province:user.province||'',city:user.city||''}):{}
 const officeSearch=localArea&&!otherCity
 const searchValues=officeSearch?{...draft,county:'',neighborhood:'',...defaultArea}:draft
 const [latestBusy,setLatestBusy]=useState(!admin),[latestErrors,setLatestErrors]=useState({files:'',requests:''})
 const [latestFiles,setLatestFiles]=useState<FileRecord[]>([]),[latestRequests,setLatestRequests]=useState<any[]>([])
 useEffect(()=>{
  if(admin)return
  let active=true
  setLatestBusy(true)
  const load=(resource:'files'|'requests')=>DataProvider.get<{results:any[]}>(resource+'/',{page_size:5,stats:'0'}).then(({data})=>{
   if(!active)return
   if(Array.isArray(data.results))(resource==='files'?setLatestFiles:setLatestRequests)(data.results)
   setLatestErrors(old=>({...old,[resource]:''}))
  }).catch(()=>{if(active)setLatestErrors(old=>({...old,[resource]:'دریافت اطلاعات انجام نشد.'}))})
  Promise.all([load('files'),load('requests')]).finally(()=>{if(active)setLatestBusy(false)})
  return()=>{active=false}
 },[admin,retry])
 useEffect(()=>{const timer=setInterval(()=>setRetry(x=>x+1),30000);return()=>clearInterval(timer)},[])
 const key=JSON.stringify({presence:'all',detail:'1',map_layers:'files',include_featured:'1'})
 useEffect(()=>{let active=true;setBusy(true);const timer=setTimeout(()=>{DataProvider.get<Overview>('dashboard/estate-overview/',JSON.parse(key)).then(r=>{if(active){setOverview(r.data);setOverviewError('')}}).catch(e=>{if(active)setOverviewError(e.response?.data?.message||'دریافت آمار انجام نشد.')}).finally(()=>{if(active)setBusy(false)})},250);return()=>{active=false;clearTimeout(timer)}},[key,retry])
 const changeSearch=(values:SearchValues)=>{
  if(officeSearch){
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
  setFilters({...searchFilters, advanced:'1', ...(localArea&&otherCity?{location_scope:'custom'}:{})})
  setSearchOpen(false)
  setSearchRequest({layers:resultKind?[resultKind]:['files','requests']})
 }
 return <Box className="dashboard-home" style={themeStyle}>
 <header className="dash-page-header">
  <div className="dash-page-intro"><span className="dash-eyebrow">پیشخوان {settings.general.shortName}</span><p><CalendarMonthOutlined/>{new Date().toLocaleDateString('fa-IR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Tehran'})}</p></div>
  <div className="dash-page-actions"><Button variant="outlined" startIcon={<RefreshRounded/>} disabled={busy||latestBusy} onClick={()=>setRetry(value=>value+1)}>بازخوانی</Button><Button variant="contained" startIcon={<SearchRounded/>} onClick={()=>setSearchOpen(true)}>جستجوی پیشرفته ملک</Button></div>
 </header>
 <section className="dashboard-welcome" aria-label="خوش‌آمدگویی پیشخوان" style={{'--dash-hero-bg':settings.theme.heroBackground||'#132e60','--dash-hero-text':settings.theme.heroText||(settings.theme.heroBackground?theme.palette.getContrastText(settings.theme.heroBackground):'#fff')} as React.CSSProperties}>
  <div className="dash-welcome-copy">
   <div className="dash-hero-brand"><img width={36} height={36} alt="لوگوی پیشخوان" src={welcomeLogo}/><span>{labels['panel.dashboard.subtitle'] || 'مدیریت هوشمند املاک'}<small>{settings.general.shortName}</small></span></div>
   <h1>{display(labels['panel.dashboard.title'] || labels['panel.heading.dashboard'] || 'سلام {نام} عزیز')}</h1>
   <p>{display(labels['panel.dashboard.welcome'] || 'امروز کسب‌وکارتان را یک قدم جلو ببرید.')}</p>
   <small>{labels['panel.dashboard.summary'] || labels['panel.description.dashboard'] || 'از وضعیت فایل‌ها و درخواست‌ها تا قراردادها و برنامه امروز؛ همه در یک نگاه.'}</small>
   <HeroActions className="dash-hero-links"><Link to="/files"><HomeOutlined/>فایل‌های ملکی<ArrowBackRounded/></Link><Link to="/requests"><AssignmentOutlinedIcon/>درخواست‌ها<ArrowBackRounded/></Link><Link to="/follow-ups"><NotificationsNoneRoundedIcon/>پیگیری‌ها<ArrowBackRounded/></Link></HeroActions>
  </div>
  <div className="dash-welcome-visual"><img className="dash-welcome-image" src={welcomeImage} alt=""/>
   {user.role==='agency'&&<Button className="dash-office-access" startIcon={<BusinessOutlined/>} onClick={()=>setOfficeOpen(true)}>کد و وضعیت دفتر<ArrowBackRounded fontSize="small"/></Button>}
   {user.role === 'agency' && !user.managed_session && !user.office_paused && <div className="dash-welcome-edit">
    <OfficeWelcomeImage compact current={user.dashboard_welcome_image} fallback={defaultWelcomeImage} onChange={image=>setUser({...user,dashboard_welcome_image:image})}/>
    <OfficeWelcomeImage compact asset="logo" current={user.dashboard_welcome_logo} fallback="/assets/melkino-logo-hd.webp" onChange={logo=>setUser({...user,dashboard_welcome_logo:logo})}/>
   </div>}
  </div>
 </section>
 <section className={`dashboard-stat-grid${manager?'':' is-personal'}`} aria-label="خلاصه آمار">
  {metrics.filter(item=>manager||!['customers','experts'].includes(item.key)).map(item=><DashboardMetricCard key={item.key} title={item.title} tone={item.key} to={item.link} icon={item.icon} count={overview?.counts[item.key]} loading={busy} unavailable={!!overviewError}/>)}</section>
 {overviewError&&<Alert severity="error" action={<Button onClick={()=>setRetry(x=>x+1)}>تلاش مجدد</Button>}>{overviewError}</Alert>}
 <Dialog open={officeOpen} onClose={()=>setOfficeOpen(false)} fullWidth maxWidth="md" aria-labelledby="dashboard-office-title" PaperProps={{className:'dash-dialog',style:themeStyle}}>
  <DialogTitle id="dashboard-office-title">کد همکاری و وضعیت دفتر</DialogTitle><DialogContent dividers>{user.role==='agency'&&<OfficeCodeCard key={user.office_code}/>}</DialogContent><DialogActions><Button onClick={()=>setOfficeOpen(false)}>بستن</Button></DialogActions>
 </Dialog>
 <Dialog open={searchOpen} onClose={()=>setSearchOpen(false)} fullWidth maxWidth="md" fullScreen={mobile}
    aria-labelledby="dashboard-property-search" PaperProps={{className:"dash-dialog",style:themeStyle}}>
  <DialogTitle id="dashboard-property-search-title" sx={{display:'flex',justifyContent:'space-between',gap:1,alignItems:'center'}}>
   <span id="dashboard-property-search">جستجوی پیشرفته ملک</span><Button onClick={()=>setSearchOpen(false)}>بستن</Button>
  </DialogTitle>
  <DialogContent dividers>
   {searchError&&<Alert severity="error">{searchError}</Alert>}
   <FilterPanel onRefresh={()=>setRetry(value=>value+1)} refreshing={busy} embedded onReset={()=>changeSearch({})}>
    {localArea ? <Button type="button" size="small" variant="outlined" onClick={()=>{
     setOtherCity(!otherCity)
     setDraft(values=>({...values,...clearLocation}))
     setSearchError('')
    }}>{otherCity?'بازگشت به شهر دفتر':'شهرهای دیگر'}</Button>
     : <LocationScopeChoice values={searchValues} onChange={location=>changeSearch({...draft,...location})}/>}
    <DashboardReferenceSearch hideActions formId="dashboard-property-search-form" localArea={officeSearch} allowOffice={admin} offices={offices}
    values={searchValues} onChange={changeSearch} onSearch={showResults}/></FilterPanel>
  </DialogContent>
  <DialogActions><Button variant="contained" type="submit" form="dashboard-property-search-form">جستجوی ملک</Button></DialogActions>
 </Dialog>
 <DashboardSection number="۰۱" title="نبض کسب‌وکار" description="روند ثبت، ترکیب فایل‌ها و مقایسه عملکرد در محدوده دسترسی شما">
  <DashboardReporting admin={admin} office={user.role==='agency'}/>
  <FilteredReportCard title="شاخص فایل‌های ثبت‌شده" kind="market"/>
 </DashboardSection>
 <DashboardSection number="۰۲" title="ملک‌ها و موقعیت‌ها" description="فایل‌های منتخب را مرور کنید و موقعیت هر پرونده را روی نقشه ببینید.">
  <div className={overview?.featured_files!==undefined ? 'dash-property-map-row' : undefined}>
   {overview?.featured_files!==undefined&&<DashboardFeatured files={overview.featured_files}/>}
   <DashboardExplorer compact role={user.role} onOffices={setOffices} searchRequest={searchRequest} revision={retry} admin={admin} manager={manager} filters={filters} onChange={setFilters}/>
  </div>
 </DashboardSection>
 <DashboardSection number="۰۳" title="برنامه و فعالیت‌ها" description="کارهای امروز، یادآوری‌های نزدیک و آخرین تغییرات پرونده‌ها">
  <div className={'dash-activity-workspace'+(admin?' is-admin':'')}>
   <div className={'dash-agenda-grid'+(user.role==='user'?' is-personal':'')}>
    {user.role!=='user'&&settings.features.tasks!==false&&<DashboardPanel title="وظایف امروز" description="کارهای ثبت‌شده برای امروز" icon={<AssignmentOutlinedIcon/>} action={<Button component={Link} to="/tasks" size="small">همه وظایف</Button>} className="dash-agenda-card"><TodayImportantTasks compact onUpdated={()=>setRetry(value=>value+1)}/></DashboardPanel>}
    <PersonalReminders compact/>
   </div>
   {!admin&&<DashboardRecent data={overview} files={latestFiles} requests={latestRequests} manager={manager} hideSummary loading={latestBusy} overviewLoading={busy} errors={latestErrors} overviewError={overviewError} onRetry={()=>setRetry(value=>value+1)}/>}
  </div>
 </DashboardSection>
 </Box>
}
