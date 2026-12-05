import {useContext,useEffect,useState} from 'react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {Alert,Box,Button,CircularProgress,Paper,Stack,Typography} from '@mui/material'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {PropertyDetailDialog} from './PropertyCard/PropertyDetailDialog'
import {DataProvider} from '../../Core/DataProvider'
import {EditPage} from '../../Components/Table/EditPage'
import {PropertyRecordForm,PropertyType} from '../../Components/PropertyRecordForm'
import {recordPayload} from '../../Components/PropertyRecordForm/payload'
import api from '../../Core/Request'
import {workflowError} from '../Workflows/workflowClient'
import {PropertyActions} from '../Workflows/PropertyActions'
import {persianNumber} from '../Workflows/workflowClient'
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded'
import HomeWorkRoundedIcon from '@mui/icons-material/HomeWorkRounded'
import './recordEdit.css'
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
  <Alert severity="info" action={<Button component={Link} to="/assignments">پیگیری ارجاع</Button>}>مسئول پرونده آن را پذیرفته است. وضعیت و تاریخچه را از سیستم ارجاع ببینید.</Alert>
  <PropertyDetailDialog open onClose={()=>navigate('/'+resource)} item={value} mode={mode}/>
 </Stack>
 if(readOnly)return <Stack gap={2}>{mode==='file'?<PropertyActions property={value}/>:<Button component={Link} to={'/offers?request='+id} variant="contained">پیشنهاد ملک برای این درخواست</Button>}<Paper sx={{p:{xs:2,md:4},borderRadius:3}}><Typography component="h1" variant="h4" fontWeight={900}>{(value as any).title||[value.propertyType,value.contractType,value.city].filter(Boolean).join(' · ')}</Typography><Typography color="text.secondary" sx={{my:2}}>{[value.province,value.city,value.district,Array.isArray(value.neighborhood)?value.neighborhood.join('، '):value.neighborhood].filter(Boolean).join('، ')}</Typography><Typography fontWeight={800}>متراژ: {persianNumber(value.area)} مترمربع · قیمت: {persianNumber(value.totalPrice||value.mortgagePrice)} تومان</Typography><Stack direction="row" gap={1.5} flexWrap="wrap" sx={{my:3}}>{(value.images||[]).filter(x=>typeof x==='string').map((image,index)=><Box key={index} component="img" src={image as string} alt="تصویر ملک" loading="lazy" sx={{width:{xs:'100%',sm:240},aspectRatio:'4/3',objectFit:'cover',borderRadius:2}}/>)}</Stack><Typography sx={{whiteSpace:'pre-wrap'}}>{value.description}</Typography></Paper></Stack>
 const title=(value as any).title||[value.propertyType,value.contractType,value.city].filter(Boolean).join(' · ')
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
 const cover=(value.images||[]).find(image=>typeof image==='string') as string|undefined
 return <Box className="record-detail-page"><section className="record-detail-hero"><div><span className="record-detail-code">کد {mode==='file'?'فایل':'درخواست'}: MLK-{persianNumber(id)}</span><Typography component="h1">{title}</Typography><Typography><LocationOnRoundedIcon/>{[value.province,value.city,value.district,Array.isArray(value.neighborhood)?value.neighborhood.join('، '):value.neighborhood].filter(Boolean).join('، ')}</Typography></div><ChipLabel active={(value as any).publicationStatus==='published'||value.publication_state==='published'}/></section><div className="record-detail-summary">{cover?<Box component="img" src={cover} alt={title}/>:<div className="record-detail-placeholder"><HomeWorkRoundedIcon/></div>}<div className="record-detail-facts">{[['نوع ملک',value.propertyType],['نوع معامله',value.contractType],['قیمت',persianNumber(value.totalPrice||value.mortgagePrice)+' تومان'],['متراژ',persianNumber(value.area)+' متر'],['تعداد خواب',persianNumber(value.roomCount)]].map(([label,text])=><div key={label}><small>{label}</small><strong>{text}</strong></div>)}</div></div><nav className="record-detail-tabs"><a href="#record-form">اطلاعات اصلی</a><a href="#record-form">مدیریت انتشار</a><a href="/visits">بازدیدها و درخواست‌ها</a><a href="/contracts">اسناد و قراردادها</a></nav>{mode==='file'&&<PropertyActions property={value} hideFavorite canManage={(value as any).can_manage!==false}/>}{requestPublication&&<Paper variant="outlined" sx={{p:2.5,mb:2,borderRadius:3}}>
  <Stack direction={{xs:'column',sm:'row'}} gap={1.5} alignItems={{sm:'center'}} justifyContent="space-between">
   <Typography fontWeight={800}>{published?'درخواست در لندینگ منتشر شده است.':'درخواست در انتظار انتشار عمومی است.'}</Typography>
   <Button variant={published?'outlined':'contained'} disabled={publishBusy} onClick={publishRequest}>{published?'انتقال به پیش‌نویس':'انتشار درخواست'}</Button>
  </Stack>
  {publishError&&<Alert severity="error" sx={{mt:1.5}}>{publishError}</Alert>}
 </Paper>}{settings.features.advertisements && <Button component={Link} to={`/advertisements?record=${id}`} variant="outlined" sx={{mb:2}}>آماده‌سازی آگهی در دیوارکوب</Button>}<div id="record-form"><EditPage resource={resource} title={mode==='file'?'جزئیات و ویرایش فایل':'جزئیات و ویرایش درخواست'} formDetails={value} initialData={initial} hasChange={false} buildRequestData={recordPayload}><PropertyRecordForm editMode mode={mode} property={value} setProperty={setValue as any} resource={resource}/></EditPage></div></Box>
}

function ChipLabel({active}:{active:boolean}){return <span className={active?'record-detail-status active':'record-detail-status'}>{active?'فعال':'پیش‌نویس'}</span>}
