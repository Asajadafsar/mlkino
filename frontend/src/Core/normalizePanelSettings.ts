import {SETTINGS_DEFAULTS} from '../Pages/Settings/defaults'
import type {PanelSettingsState} from '../Pages/Settings/types'
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value)
/** Appearance responses may be partial. Never replace a complete group with null. */
export function normalizePanelSettings(value:unknown):PanelSettingsState {
 const incoming=object(value)?value:{}
 const merged:any={}
 for(const [group,defaults] of Object.entries(SETTINGS_DEFAULTS)){
  const source=object(incoming[group])?incoming[group] as Record<string,unknown>:{}
  merged[group]={...defaults}
  for(const [key,fallback] of Object.entries(defaults))if(typeof source[key]===typeof fallback)merged[group][key]=source[key]
  if(group==='features'||group==='fields')for(const [key,entry] of Object.entries(source))if(typeof entry==='boolean')merged[group][key]=entry
 }
 if(!object(merged.recordForms.config))merged.recordForms.config={}
 if(!object(merged.technicalFields.config))merged.technicalFields.config={}
 merged.general.language='fa-IR';merged.general.dateFormat='YYYY/MM/DD'
 try{new Intl.DateTimeFormat('fa-IR',{timeZone:merged.general.timezone}).format()}catch{merged.general.timezone='Asia/Tehran'}
 for (const group of ['theme', 'landingTheme'] as const) {
  if(!['light','dark','system'].includes(merged[group].mode)) merged[group].mode='light'
  for (const [key, fallback] of Object.entries(SETTINGS_DEFAULTS[group])) {
   if (key !== 'mode' && !/^#[0-9a-f]{6}$/i.test(merged[group][key])) merged[group][key] = fallback
  }
 }
 if (!['default', 'samim', 'vazirmatn', 'system', 'custom'].includes(merged.typography.family)) merged.typography.family = 'default'
 for (const key of ['body', 'heading', 'menu']) {
  const size=merged.typography[key]
  if (!Number.isInteger(size) || size<80 || size>140) merged.typography[key]=100
 }
 for (const key of ['labels','sectionImages']) if (!object(merged.presentation[key])) merged.presentation[key]={}
 return merged
}
