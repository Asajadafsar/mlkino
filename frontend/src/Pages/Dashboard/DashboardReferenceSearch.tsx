import {propertySortOptions} from './propertyBrowse'
import {propertyTechnicalFields} from '../../Components/PropertyRecordForm/steps/FileTechnicalFields'
import {geographyEnabled,geographyLabels,geographyLevels,geographyPatch,useGeographyFilters} from '../../Components/Location/useGeographyFilters'
import {Autocomplete,Button,TextField} from '@mui/material'
import SearchRounded from '@mui/icons-material/SearchRounded'
import RestartAlt from '@mui/icons-material/RestartAlt'
import {BUILD_YEAR_OPTIONS,AD_AMENITIES_OPTIONS,PROPERTY_TYPE_OPTIONS,STATUS_OPTIONS,LAND_USE_OPTIONS,DOCUMENT_TYPE_OPTIONS,HEATING_OPTIONS,COOLING_OPTIONS,FLOORING_OPTIONS,FACADE_OPTIONS,DIRECTION_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import type {SearchValues} from './DashboardSearch'
import type {ReportOption} from './ReportFilters'
export default function DashboardReferenceSearch({values,onChange,onSearch,offices=[],localArea=false,allowOffice=false}:{
 offices?:ReportOption[];values:SearchValues;onChange:(value:SearchValues)=>void;onSearch:()=>void;localArea?:boolean;allowOffice?:boolean
}){
 const {options,error}=useGeographyFilters(values)
 const set=(key:string,value:string)=>{
  const next={...values,[key]:value}
  if(key==='propertyType'){
   next.landUse=''
   for(const name of Object.keys(next))if(name.startsWith('technical.'))delete next[name]
  }
  onChange(next)
 }
 const digits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>='۰'?1776:1632))).replace(/[^0-9]/g,'')
 const select=(key:string,label:string,options:string[])=><TextField select size="small" value={values[key]||''} onChange={e=>set(key,e.target.value)} SelectProps={{native:true}} inputProps={{'aria-label':label}}><option value="">همه</option>{options.map(value=><option key={value}>{value}</option>)}</TextField>
 const range=(prefix:string,label:string)=><div className="dash-range">{['From','To'].map((suffix,index)=><TextField key={suffix} placeholder={index?'تا':'از'} size="small" value={values[prefix+suffix]||''} onChange={e=>set(prefix+suffix,digits(e.target.value))} inputProps={{inputMode:'numeric','aria-label':label+' '+(index?'تا':'از')+(prefix==='price'?' (تومان)':'')}}/>)}</div>
 const toggle=(value:string,checked:boolean)=>{const selected=(values.amenities||'').split('|').filter(Boolean);set('amenities',(checked?Array.from(new Set([...selected,value])):selected.filter(item=>item!==value)).join('|'))}
 return <form className="dash-reference-search" onSubmit={event=>{event.preventDefault();onSearch()}}>
 <header><fieldset className="dash-contract-tabs"><legend>نوع معامله:</legend>{[['فروش','خرید و فروش'],['رهن و اجاره','رهن و اجاره'],['پیش‌فروش','پیش‌فروش']].map(([value,label])=><button type="button" key={value} aria-pressed={values.contractType===value} onClick={()=>set('contractType',values.contractType===value?'':value)}>{label}</button>)}</fieldset></header>
 <div className="dash-reference-search-grid">
 <label><span>کد ملک</span><TextField size="small" placeholder="کد ملک را وارد کنید" value={values.recordId||''} onChange={e=>set('recordId',digits(e.target.value))} inputProps={{'aria-label':'کد ملک'}} InputProps={{startAdornment:<SearchRounded/>}}/></label>
 <label><span>نوع ملک</span>{select('propertyType','نوع ملک',PROPERTY_TYPE_OPTIONS)}</label>
 {geographyLevels.filter(level=>!localArea||level==='district').map(level=><label key={level}><span>{geographyLabels[level]}</span><Autocomplete options={options[level]||[]} disabled={!geographyEnabled(level,values)} value={values[level]||null} onChange={(_,value)=>onChange({...values,...geographyPatch(level,value||''),office:''})} renderInput={params=><TextField {...params} size="small" placeholder={geographyLabels[level]} inputProps={{...params.inputProps,'aria-label':geographyLabels[level]}}/>}/></label>)}
 {error&&<p role="alert">{error}</p>}
 {localArea&&!values.city&&<p>برای انتخاب منطقه، شهر دفتر یا پروفایل باید ثبت شده باشد.</p>}
 <label><span>نوع نتیجه</span><TextField select size="small" value={values.resultKind||''}
    onChange={event=>set('resultKind',event.target.value)} SelectProps={{native:true}} inputProps={{'aria-label':'نوع نتیجه'}}>
    <option value="">فایل و درخواست</option><option value="files">فقط فایل</option><option value="requests">فقط درخواست</option>
 </TextField></label>
 <label><span>مرتب‌سازی</span><TextField select size="small" value={values.sort||'newest'}
    onChange={event=>set('sort',event.target.value)} SelectProps={{native:true}} inputProps={{'aria-label':'مرتب‌سازی نتایج'}}>
    {propertySortOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}
 </TextField></label>
 {values.propertyType==='زمین'&&<label><span>کاربری زمین</span>{select('landUse','کاربری زمین',LAND_USE_OPTIONS)}</label>}
 {allowOffice&&<label><span>دفتر املاک</span><TextField select size="small" value={values.office||''} onChange={e=>set('office',e.target.value)} SelectProps={{native:true}} inputProps={{'aria-label':'دفتر املاک'}}><option value="">همه</option>{offices.map(office=><option key={office.id} value={office.id}>{office.name}</option>)}</TextField></label>}
 {([['totalFloor','تعداد کل طبقات'],['floor','شماره طبقه']] as const).map(([key,label])=><label key={key}><span>{label}</span><TextField size="small" value={values[key]||''} onChange={e=>set(key,(key==='floor'&&/^[-−]/.test(e.target.value)?'-':'')+digits(e.target.value))} inputProps={{inputMode:key==='floor'?'text':'numeric','aria-label':label}}/></label>)}
 <label><span>متراژ (متر مربع)</span>{range('area','متراژ')}</label>
 <label><span>قیمت (تومان)</span>{range('price','قیمت')}</label>
 <label><span>تعداد اتاق</span>{select('roomCount','تعداد اتاق',['0','1','2','3','4','5','6'])}</label>
 <label><span>سال ساخت</span>{select('buildYear','سال ساخت',BUILD_YEAR_OPTIONS)}</label>
 <label><span>وضعیت ملک</span>{select('status','وضعیت ملک',STATUS_OPTIONS)}</label>
 <details><summary>مشخصات فنی بیشتر</summary>{([
 ['documentType','نوع سند',DOCUMENT_TYPE_OPTIONS],['heating','گرمایش',HEATING_OPTIONS],
 ['cooling','سرمایش',COOLING_OPTIONS],['flooring','کف‌پوش',FLOORING_OPTIONS],
 ['facade','نما',FACADE_OPTIONS],['direction','جهت',DIRECTION_OPTIONS],
 ] as const).map(([key,label,choices])=><label key={key}><span>{label}</span>{select(key,label,choices)}</label>)}</details>
 {propertyTechnicalFields(values.propertyType||'').length>0&&<details><summary>فیلترهای نوع ملک انتخاب‌شده</summary>
 {propertyTechnicalFields(values.propertyType).filter(([key])=>!['direction','totalFloor','roomCount','facade'].includes(key)).map(([key,label,kind,options])=>{
  const name='technical.'+key
  return <label key={key}><span>{label}</span>{kind==='boolean'
   ? <TextField select size="small" value={values[name]||''} onChange={e=>set(name,e.target.value)} SelectProps={{native:true}} inputProps={{'aria-label':label}}><option value="">همه</option><option value="true">دارد / بله</option><option value="false">ندارد / خیر</option></TextField>
   : options ? select(name,label,options)
   : <TextField size="small" value={values[name]||''} onChange={e=>set(name,digits(e.target.value))} inputProps={{inputMode:'numeric','aria-label':label}}/>}</label>
 })}
 <label><span>انشعابات</span><Autocomplete multiple options={['آب','برق','گاز',...(values.propertyType==='باغ ویلا'?[]:['تلفن','فاضلاب'])]} value={(values['technical.utilities']||'').split('|').filter(Boolean)} onChange={(_,items)=>set('technical.utilities',items.join('|'))} renderInput={params=><TextField {...params} size="small" inputProps={{...params.inputProps,'aria-label':'انشعابات'}}/>}/></label>
 </details>}
 <label><span>امکانات</span><Autocomplete multiple options={AD_AMENITIES_OPTIONS.filter(value=>!['آسانسور','انباری','بالکن'].includes(value))} value={(values.amenities||'').split('|').filter(value=>value&&!['آسانسور','انباری','بالکن'].includes(value))} onChange={(_,value)=>set('amenities',[...(values.amenities||'').split('|').filter(item=>['آسانسور','انباری','بالکن'].includes(item)),...value].join('|'))} renderInput={params=><TextField {...params} size="small" placeholder="انتخاب امکانات"/>}/></label>
 <fieldset className="dash-amenities"><legend>امکانات پرکاربرد:</legend>{['آسانسور','انباری','بالکن'].map(value=><label key={value}><input type="checkbox" checked={(values.amenities||'').split('|').includes(value)} onChange={e=>toggle(value,e.target.checked)}/>{value}</label>)}</fieldset>
 </div>
 <footer>
  <Button variant="outlined" startIcon={<RestartAlt/>} onClick={()=>onChange({})}>پاک‌سازی فیلترها</Button>
  <Button variant="contained" type="submit" startIcon={<SearchRounded/>}>جستجوی ملک</Button>
 </footer>
 </form>
}
