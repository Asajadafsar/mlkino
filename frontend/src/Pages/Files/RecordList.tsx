import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {PanelPagination as Pagination} from '../../Components/Pagination/PanelPagination'
import {geographyEnabled,geographyLabels,geographyLevels,geographyPatch,useGeographyFilters} from '../../Components/Location/useGeographyFilters'
import {LocationScopeChoice} from '../../Components/Location/LocationScopeChoice'
import {useProfileLocation} from '../../Components/Location/profileLocation'
import {useNavigate} from 'react-router-dom'
import {Alert, Box, Button, CircularProgress, Stack, Tab, Tabs} from '@mui/material'
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import {useCallback,useContext,useEffect,useRef,useState} from 'react'
import {useQueryParams} from 'use-query-params'
import {EstateHero,EstateStats,EstateToolbar,EstateFilter} from '../../Components/Estate/EstateWorkspace'
import {EstateProperty} from '../../Components/Estate/EstateProperty'
import {DataProvider} from '../../Core/DataProvider'
import {createQueryParam} from '../../Core/QueryParams'
import {PropertyType} from '../../Components/PropertyRecordForm'
import {PROPERTY_TYPE_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {useViewMode} from '../../Core/useViewMode'
const choices=(items:string[])=>items.map(value=>({label:value,value}))
const filters:EstateFilter[]=[{field:'propertyType',label:'نوع ملک',options:choices(PROPERTY_TYPE_OPTIONS)},...geographyLevels.map(field=>({field,label:geographyLabels[field],options:[]})),{field:'areaFrom',label:'حداقل متراژ',type:'number'},{field:'areaTo',label:'حداکثر متراژ',type:'number'},{field:'priceFrom',label:'حداقل قیمت',type:'number'},{field:'priceTo',label:'حداکثر قیمت',type:'number'},{field:'contractType',label:'نوع معامله',options:choices(['فروش','رهن و اجاره'])},{field:'province',label:'استان'},{field:'district',label:'منطقه'},{field:'neighborhood',label:'محله'}]
export function RecordList({mode,requesterType}:{mode:'file'|'request';requesterType?:'owner'|'customer'}) {
 const navigate=useNavigate(),{user}=useContext(CurrentUserContext),resource=mode==='file'?'files':'requests'
 const [query,setParams]=useQueryParams(createQueryParam([...filters,{field:'requesterType'},{field:'allCities'}]) as any)
 const location=useProfileLocation()
 const params=query.allCities||geographyLevels.some(level=>query[level])?query:{...query,...location}
 useEffect(()=>{if(!params.contractType)setParams(current=>({...current,contractType:'فروش',page:1}),'replaceIn')},[])
 const {options}=useGeographyFilters(params)
 const visibleFilters=filters.map(filter=>{
  const level=geographyLevels.find(value=>value===filter.field)
  return level?{...filter,disabled:!geographyEnabled(level,params),options:choices(Array.from(new Set([...(params[level]?[params[level]]:[]),...(options[level]||[])])))}:filter
 })
 const [view,setView]=useViewMode(resource+(requesterType?':'+requesterType:''),mode==='file'?'card':'list')
 const [loading,setLoading]=useState(true),[error,setError]=useState('')
 const [result,setResult]=useState<{results:PropertyType[];total_results:number;stats?:{total:number;active:number;customer:number;owner:number}}>({results:[],total_results:0})
 const {allCities:_allCities,...apiParams}=params
 const requestVersion=useRef(0),key=JSON.stringify({...apiParams,...(requesterType?{requesterType}:{})})
 const load=useCallback(async()=>{const version=++requestVersion.current;setLoading(true);setError('');try{const response=await DataProvider.get<typeof result>(`${resource}/`,JSON.parse(key));if(version===requestVersion.current)setResult(response.data)}catch(e:any){if(version===requestVersion.current)setError(e.message||'دریافت فهرست انجام نشد.')}finally{if(version===requestVersion.current)setLoading(false)}},[resource,key])
 useEffect(()=>{requestVersion.current++;const timer=setTimeout(load,300);return()=>clearTimeout(timer)},[load])
 const changeLocation=(patch:Record<string,string>)=>{
  const next={...params,...patch}
  setParams({...next,...Object.fromEntries(Object.entries(patch).map(([key,item])=>[key,item||undefined])),
   allCities:geographyLevels.some(level=>next[level])?undefined:'1',page:1})
 }
 const change=(field:string,value:string)=>{
  const level=geographyLevels.find(item=>item===field)
  if(level)changeLocation(geographyPatch(level,value))
  else setParams(current=>({...current,[field]:value||undefined,page:1}))
 }
 const stats=result.stats||{total:result.total_results,active:result.results.filter(r=>r.status==='فعال').length,customer:result.total_results,owner:0}
 const toolbar=<EstateToolbar onRefresh={load} refreshing={loading} search={params.search||''} onSearch={value=>change('search',value)} view={view} onView={setView} onCreate={user.role==='superadmin'?undefined:()=>navigate(`/${resource}/create`)} createLabel={mode==='request'?'ثبت درخواست':'جدید'} placeholder={mode==='file'?'جستجو در فایل‌ها…':'جستجو در درخواست‌ها…'} quickFilterCount={mode==='request'?0:3} filters={visibleFilters} values={params} onFilter={change}/>
 return <Box className="estate-page"><EstateHero title={mode==='file'?'مدیریت فایل‌های ملکی':'درخواست فایل'} description={mode==='file'?'ایجاد، مشاهده و مدیریت فایل‌های ملک':'مدیریت و پیگیری درخواست فایل خریداران و مستأجران'}/>
 {mode==='request'&&<EstateStats reverse items={[{label:'کل درخواست‌ها',value:stats.total},{label:'درخواست فعال',value:stats.active},{label:'درخواست فروشندگان',value:stats.owner},{label:'درخواست مشتریان',value:stats.customer,icon:<PeopleOutlineRoundedIcon/>}]}/>}
 <LocationScopeChoice values={params} onChange={changeLocation}/>
 <Box className={mode==='request'?'estate-request-panel':''}><Tabs className="estate-tabs" value={params.contractType||'فروش'} onChange={(_,next)=>change('contractType',next)} variant="fullWidth"><Tab icon={<HomeOutlinedIcon/>} iconPosition="start" label={mode==='file'?'فایل فروش':'درخواست فروش'} value="فروش"/><Tab icon={<LayersOutlinedIcon/>} iconPosition="start" label={mode==='file'?'فایل اجاره':'درخواست اجاره'} value="رهن و اجاره"/></Tabs>{toolbar}
 {error?<Alert severity="error" action={<Button onClick={load}>تلاش مجدد</Button>}>{error}</Alert>:loading?<Stack alignItems="center" p={5}><CircularProgress/></Stack>:!result.results.length?<ListEmptyState title="موردی با این جستجو و فیلترها پیدا نشد."/>:<><Box className={view==='card'?'estate-grid':''} sx={view==='list'?{display:'grid',gap:1.5}:undefined}>{result.results.map(item=><EstateProperty key={item.id} item={item} mode={mode} layout={view}/>)}</Box><Pagination total={result.total_results} pageSize={24} sx={{mt:3}} page={Number(params.page)||1} count={Math.ceil(result.total_results/24)} onChange={(_,page)=>setParams(current=>({...current,page}))}/></>}
 </Box></Box>
}
