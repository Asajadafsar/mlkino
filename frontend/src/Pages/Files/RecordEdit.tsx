import {useContext,useEffect,useState} from 'react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {Accordion,AccordionSummary,AccordionDetails,Alert,Box,Button,CircularProgress,Paper,Stack,Typography} from '@mui/material'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {PropertyDetailDialog} from './PropertyCard/PropertyDetailDialog'
import {DataProvider} from '../../Core/DataProvider'
import {RecordFormPage} from '../../Components/PropertyRecordForm/RecordFormPage'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import {PropertyType} from '../../Components/PropertyRecordForm'
import api from '../../Core/Request'
import {workflowError} from '../Workflows/workflowClient'
import {PropertyActions} from '../Workflows/PropertyActions'
import {persianNumber} from '../Workflows/workflowClient'
export function RecordEdit({mode}:{mode:'file'|'request'}) {
 const {settings}=usePanelSettings()
 const {id}=useParams(), {user}=useContext(CurrentUserContext), navigate=useNavigate();const resource=mode==='file'?'files':'requests'
 const [publishBusy,setPublishBusy]=useState(false),[publishError,setPublishError]=useState('')
 const [initial,setInitial]=useState<PropertyType|null>(null),[value,setValue]=useState<PropertyType|null>(null),[error,setError]=useState(''),[readOnly,setReadOnly]=useState(false)
 useEffect(()=>{let active=true;setError('');setInitial(null);setValue(null);setReadOnly(false);const load=async()=>{try{let response;try{response=await DataProvider.get<PropertyType>(`${resource}/${id}/`)}catch(e:any){if(e.response?.status!==404)throw e;response=await DataProvider.get<PropertyType>(`public/catalog/${id}/`);if(active)setReadOnly(true)}if(active){setInitial(response.data);setValue(response.data)}}catch(e:any){if(active)setError(e.message||'دریافت پرونده انجام نشد.')}};void load();return()=>{active=false}},[resource,id])
 if(error)return <Alert severity="error" action={<Button component={Link} to={'/'+resource}>بازگشت به فهرست</Button>}>{error}</Alert>
 if(!value||!initial)return <Stack alignItems="center" p={6}><CircularProgress aria-label="دریافت جزئیات پرونده"/></Stack>
 if(user.role==='superadmin')return <PropertyDetailDialog open onClose={()=>navigate('/'+resource)} item={value} mode={mode}/>
 if(value.can_edit===false) return <Stack spacing={2}>
  <Alert severity="info" action={settings.features.assignments !== false && <Button component={Link} to="/assignments">پیگیری ارجاع</Button>}>این پرونده در حالت مشاهده است؛ وضعیت و مسئول رسیدگی را می‌توانید از سیستم ارجاع دنبال کنید.</Alert>
  <PropertyDetailDialog open onClose={()=>navigate('/'+resource)} item={value} mode={mode}/>
 </Stack>
 if(readOnly)return <Stack gap={2}>{mode==='file'?<PropertyActions property={value}/>:<Button component={Link} to={'/offers?request='+id} variant="contained">پیشنهاد ملک برای این درخواست</Button>}<Paper sx={{p:{xs:2,md:4},borderRadius:3}}><Typography component="h1" variant="h4" fontWeight={900}>{(value as any).title||[value.propertyType,value.contractType,value.city].filter(Boolean).join(' · ')}</Typography><Typography color="text.secondary" sx={{my:2}}>{[value.province,value.city,value.district,Array.isArray(value.neighborhood)?value.neighborhood.join('، '):value.neighborhood].filter(Boolean).join('، ')}</Typography><Typography fontWeight={800}>متراژ: {persianNumber(value.area)} مترمربع · قیمت: {persianNumber(value.totalPrice||value.mortgagePrice)} تومان</Typography><Stack direction="row" gap={1.5} flexWrap="wrap" sx={{my:3}}>{(value.images||[]).filter(x=>typeof x==='string').map((image,index)=><Box key={index} component="img" src={image as string} alt="تصویر ملک" loading="lazy" sx={{width:{xs:'100%',sm:240},aspectRatio:'4/3',objectFit:'cover',borderRadius:2}}/>)}</Stack><Typography sx={{whiteSpace:'pre-wrap'}}>{value.description}</Typography></Paper></Stack>
 const published=value.publication_state==='published'
 const publishRequest=async()=>{
  setPublishBusy(true);setPublishError('')
  try{
   const response=await api.post(`workflows/properties/${id}/publish/`,{publish:!published})
   const next=response.data.data as PropertyType
   setValue(next);setInitial(next)
  }catch(error){setPublishError(workflowError(error))}
  finally{setPublishBusy(false)}
 }
 const requestPublication=mode==='request' && ['agency','expert'].includes(user.role) && user.permissions?.can_publish!==false
 const tools=(mode==='file'||requestPublication||settings.features.advertisements)&&<Accordion disableGutters elevation={0}>
 <AccordionSummary expandIcon={<ExpandMoreRounded/>}>عملیات و وضعیت پرونده</AccordionSummary><AccordionDetails><Stack gap={2}>{mode==='file'&&<PropertyActions property={value} hideFavorite canManage={(value as any).can_manage!==false}/>}{requestPublication&&<Paper variant="outlined" sx={{p:2.5,mb:2,borderRadius:3}}>
  <Stack direction={{xs:'column',sm:'row'}} gap={1.5} alignItems={{sm:'center'}} justifyContent="space-between">
   <Typography fontWeight={800}>{published?'درخواست در لندینگ منتشر شده است.':'درخواست در انتظار انتشار عمومی است.'}</Typography>
   <Button variant={published?'outlined':'contained'} disabled={publishBusy} onClick={publishRequest}>{published?'انتقال به پیش‌نویس':'انتشار درخواست'}</Button>
  </Stack>
  {publishError&&<Alert severity="error" sx={{mt:1.5}}>{publishError}</Alert>}
 </Paper>}{settings.features.advertisements && <Button component={Link} to={`/advertisements?record=${id}`} variant="outlined" sx={{mb:2}}>دیوارکوب · به‌زودی</Button>}</Stack></AccordionDetails></Accordion>
 return <RecordFormPage mode={mode} property={value} setProperty={setValue as any} initialData={initial} tools={tools}/>
}
