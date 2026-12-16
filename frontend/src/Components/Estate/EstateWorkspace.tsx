import FileInput from '../../Pages/Files/FileInput'
import {FilterPanel} from '../Filter/FilterPanel'
import {useSectionAppearance} from '../../Core/useSectionAppearance'
import {Box, Button, InputAdornment, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded'
import LayersRoundedIcon from '@mui/icons-material/LayersRounded'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded'
import type {ViewMode} from '../../Core/useViewMode'
import './estate.css'
export function EstateHero({title,description,icon=<DescriptionRoundedIcon/>}:{title:string;description:string;icon?:React.ReactNode}) {
 const copy = useSectionAppearance(title, description, '/assets/estate-hero-v1.webp')
 return <Box className="estate-hero panel-section-hero"  style={{'--estate-hero-image':`url(${JSON.stringify(copy.image)})`} as React.CSSProperties}><Stack direction="row" gap={2.5} alignItems="center" sx={{position:'relative',zIndex:1}}><Box className="estate-hero-icon">{icon}</Box><Box><Typography component="h1" sx={{fontSize:{xs:22,md:28},fontWeight:900,lineHeight:1.3,color:'#101c40',mb:.8}}>{copy.title}</Typography><Typography sx={{fontSize:{xs:11,md:14},color:'#53618b',lineHeight:1.8}}>{copy.description}</Typography></Box></Stack></Box>
}
export function EstateStats({items,reverse=false}:{reverse?:boolean;items:{label:string;value:number;kind?:'blue'|'green'|'orange'|'purple'|'red';icon?:React.ReactNode}[]}) {
 return <Box className={`estate-stats ${reverse?'estate-stats-reversed':''}`}>{items.map((item,index)=><Paper key={item.label} className={`estate-stat estate-${item.kind||['blue','green','orange','purple'][index]}`} elevation={0}><Box className="estate-stat-icon">{item.icon||[<LayersRoundedIcon/>,<CheckRoundedIcon/>,<AccessTimeRoundedIcon/>,<LayersRoundedIcon/>][index%4]}</Box><Box><Typography className="estate-stat-value">{item.value.toLocaleString('fa-IR')}</Typography><Typography className="estate-stat-label">{item.label}</Typography></Box></Paper>)}</Box>
}
export type EstateFilter={field:string;label:string;options?:{value:string;label:string}[];type?:string;disabled?:boolean}
export function EstateToolbar({search,onSearch,view,onView,onCreate,createLabel='جدید',placeholder,filters=[],values={},onFilter,extra,onRefresh,refreshing,fixedLabels=false}:{search:string;onSearch:(value:string)=>void;view:ViewMode;onView:(view:ViewMode)=>void;onCreate?:()=>void;createLabel?:string;placeholder:string;filters?:EstateFilter[];values?:Record<string,any>;onFilter?:(field:string,value:string)=>void;extra?:React.ReactNode;quickFilterCount?:number;onRefresh:()=>void;refreshing?:boolean;fixedLabels?:boolean}) {
 const FilterInput=fixedLabels?FileInput:TextField
 return <>{(onCreate||extra)&&<Stack direction="row" justifyContent="flex-end" gap={1} mb={1}>{onCreate&&<Button className="estate-create" variant="contained" startIcon={<AddRoundedIcon/>} onClick={onCreate}>{createLabel}</Button>}{extra}</Stack>}<FilterPanel onRefresh={onRefresh} refreshing={refreshing} view={{value:view,onChange:value=>onView(value as ViewMode)}} onReset={()=>{onSearch('');filters.forEach(filter=>onFilter?.(filter.field,''))}}>
 <Box className="estate-expanded-filters">
 <FilterInput label={fixedLabels?placeholder:undefined} className="estate-search" size="small" placeholder={placeholder} value={search} onChange={e=>onSearch(e.target.value)} inputProps={{'aria-label':placeholder}} InputProps={{startAdornment:<InputAdornment position="start"><SearchRoundedIcon/></InputAdornment>}}/>
 {filters.map(filter=><FilterInput key={filter.field} disabled={filter.disabled} size="small" label={filter.label} select={!!filter.options} type={filter.type||'text'} value={values[filter.field]||''} onChange={e=>onFilter?.(filter.field,e.target.value)}>{filter.options&&[<MenuItem key="all" value="">همه</MenuItem>,...filter.options.map(option=><MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)]}</FilterInput>)}

 </Box></FilterPanel></>
}
