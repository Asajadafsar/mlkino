import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {Autocomplete, Button, TextField, MenuItem} from '@mui/material'
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined'
import LandscapeOutlinedIcon from '@mui/icons-material/LandscapeOutlined'
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import {geographyEnabled, geographyLabels, geographyLevels, geographyPatch, useGeographyFilters} from '../../Components/Location/useGeographyFilters'
import AdvancedPropertySearch from '../../Components/Estate/AdvancedPropertySearch'
export type SearchValues=Record<string,string>
const types=[{name:'آپارتمان',icon:<ApartmentRoundedIcon/>},{name:'ویلایی',icon:<HomeOutlinedIcon/>},{name:'تجاری',icon:<BusinessOutlinedIcon/>},{name:'اداری',icon:<BusinessOutlinedIcon/>},{name:'زمین',icon:<LandscapeOutlinedIcon/>}]
function DashboardSearchToolbar({values,onChange,onSearch,toolbar=false,onApply,demo=false,hideActions=false}:{values:SearchValues;onChange:(x:SearchValues)=>void;onSearch:()=>void;toolbar?:boolean;onApply?:()=>void;demo?:boolean;hideActions?:boolean}){
 const {options, error} = useGeographyFilters(values, demo)
 const digits=(s:string)=>s.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>='۰'?1776:1632))).replace(/[^0-9]/g,'')
 return <form className={toolbar?'dashboard-filter-form':'dashboard-search-form'} onSubmit={e=>{e.preventDefault();onSearch()}}>
 {!toolbar&&<div className="dashboard-search-mode"><span className="active"><SearchRoundedIcon/>جستجوی فرم / لیستی</span><a href="#dashboard-map">مشاهده روی نقشه <LandscapeOutlinedIcon/></a></div>}
 <div className="dashboard-search-grid">
 {!toolbar&&<TextField select size="small" label="نوع ملک" value={values.propertyType||''} onChange={e=>onChange({...values,propertyType:e.target.value})} SelectProps={{native:true}} InputLabelProps={{shrink:true}}><option value="">همه انواع</option>{types.map(t=><option key={t.name} value={t.name}>{t.name}</option>)}</TextField>}
 {geographyLevels.map(level => <Autocomplete key={level} options={options[level] || []}
    value={values[level] || null} disabled={!geographyEnabled(level, values)}
    onChange={(_, value) => onChange({...values, ...geographyPatch(level, value || ''), office: ''})}
    renderInput={params => <TextField {...params} size="small" InputLabelProps={{shrink: true}}
      label={toolbar ? `فیلتر ${geographyLabels[level]}` : geographyLabels[level]} placeholder="همه"/>}/>)}
 {toolbar?<TextField select size="small" InputLabelProps={{shrink:true}} label="فیلتر نوع ملک" value={values.propertyType||''} onChange={e=>onChange({...values,propertyType:e.target.value})}><MenuItem value="">همه انواع</MenuItem>{types.map(t=><MenuItem key={t.name} value={t.name}>{t.name}</MenuItem>)}</TextField>:<><TextField select size="small" label="نوع معامله" value={values.contractType||''} onChange={e=>onChange({...values,contractType:e.target.value})} SelectProps={{native:true}} InputLabelProps={{shrink:true}}><option value="">همه معاملات</option><option value="فروش">فروش</option><option value="رهن و اجاره">رهن و اجاره</option></TextField><TextField size="small" InputLabelProps={{shrink:true}} label="قیمت از (تومان)" value={values.priceFrom||''} onChange={e=>onChange({...values,priceFrom:digits(e.target.value)})} inputProps={{inputMode:'numeric',maxLength:17}}/><TextField size="small" InputLabelProps={{shrink:true}} label="قیمت تا (تومان)" value={values.priceTo||''} onChange={e=>onChange({...values,priceTo:digits(e.target.value)})} inputProps={{inputMode:'numeric',maxLength:17}}/></>}
 </div>{error&&<span className="dashboard-inline-error">{error}</span>}
 {!hideActions&&(toolbar?<><Button className="dashboard-filter-apply" type="button" variant="contained" endIcon={<FilterAltOutlinedIcon/>} onClick={onApply}>اعمال فیلتر</Button><Button type="button" variant="outlined" aria-label="پاک کردن فیلترهای پیشخوان" onClick={()=>onChange({})}>×</Button></>:<Button type="submit" variant="contained" fullWidth endIcon={<SearchRoundedIcon/>}>جستجوی ملک</Button>)}
 </form>
}

export default function DashboardSearch(props:Parameters<typeof DashboardSearchToolbar>[0]&{onRefresh:()=>void;refreshing?:boolean;count?:number;onMap?:()=>void;demo?:boolean;officeOptions?:{id:string;name:string}[]}){
 return <><FilterPanel onRefresh={props.onRefresh} refreshing={props.refreshing} onReset={()=>props.onChange({})}>{props.toolbar?<DashboardSearchToolbar {...props} hideActions/>:<AdvancedPropertySearch hideActions values={props.values} onChange={props.onChange} onSearch={props.onSearch} onMap={props.onMap} demo={props.demo} officeOptions={props.officeOptions}/>}</FilterPanel><Button variant="contained" onClick={props.toolbar?props.onApply:props.onSearch}>جستجوی ملک</Button></>
}
