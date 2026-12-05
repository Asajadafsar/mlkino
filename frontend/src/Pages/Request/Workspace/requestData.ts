import {fileDemoStore} from '../../Files/fileDemoStore'
import type {FileRecord} from '../../Files/filePresentation'
import type {PropertyType} from '../../../Components/PropertyRecordForm'
import {DataProvider} from '../../../Core/DataProvider'
import {demoImages} from '../../Files/fileDemoData'
import {formatRange,toText} from '../../Files/PropertyCard/propertyCardUtils'
export type RequestNote={id:number;text:string;date:string}
export type RequestRecord=Partial<PropertyType>&{id:number;demo?:boolean;requestKind?:string;priority?:string;expertId?:string;matchedIds?:number[];notes?:RequestNote[];followups?:RequestNote[];offers?:{id:number;propertyId:number;title:string;date:string;status:string}[];appointments?:RequestNote[];preferences?:string;requesterEmail?:string;created_at?:string;updated_at?:string;starred?:boolean;pinned?:boolean;attachments?:{title:string;url:string}[]}
export const requestKinds=['خرید','رهن و اجاره','مشارکت','پیش‌خرید','فروش','سرمایه‌گذاری']
export const requestStates=['باز','در حال بررسی','در حال پیگیری','پیشنهاد ارسال شده','مذاکره','توافق اولیه','وصل به نتیجه','بسته شده']
export const requestCode=(r:RequestRecord)=>'REQ-'+String(r.id).padStart(5,'0')
export const requestKind=(r:RequestRecord)=>r.requestKind||(r.contractType==='رهن و اجاره'?'رهن و اجاره':'خرید')
export const requestTitle=(r:RequestRecord)=>r.title||`درخواست ${requestKind(r)} ${r.propertyType||'ملک'}${r.city?' در '+r.city:''}`
export const requestLocation=(r:RequestRecord)=>[r.city,toText(r.district),toText(r.neighborhood)].filter(Boolean).join('، ')
export const requestBudget=(r:RequestRecord)=>{const rent=r.contractType==='رهن و اجاره';const main=formatRange(rent?r.mortgagePriceFrom:r.totalPriceFrom,rent?r.mortgagePriceTo:r.totalPriceTo);return main?main+' تومان':'توافقی'}
export const requestArea=(r:RequestRecord)=>{const value=formatRange(r.areaFrom,r.areaTo);return value?value+' متر':'ثبت نشده'}
export const requestState=(r:RequestRecord)=>r.requestStatus||'باز'
export const requestTone=(r:RequestRecord)=>requestState(r).includes('بسته')?'muted':requestState(r).includes('نتیجه')?'green':requestState(r).includes('بررسی')?'amber':requestState(r).includes('پیشنهاد')?'purple':'blue'
const storageKey='mlkino:request-design:v1'
export const REQUEST_DEMO_CHANGED='mlkino:request-demo-changed'
let memory:RequestRecord[]|undefined
function seed():RequestRecord[]{const rows= ['خرید آپارتمان نوساز در ولنجک','اجاره ویلای لواسان','مشارکت در ساخت زمین مسکونی','پیش‌خرید واحد مسکونی','خرید واحد اداری سعادت‌آباد','اجاره آپارتمان الهیه','خرید آپارتمان سه‌خوابه در قم','سرمایه‌گذاری در ملک تجاری'].map((title,i)=>({id:910001+i,demo:true,title,requestKind:['خرید','رهن و اجاره','مشارکت','پیش‌خرید','خرید','رهن و اجاره','خرید','سرمایه‌گذاری'][i],contractType:[1,5].includes(i)?'رهن و اجاره':'فروش',propertyType:i===2?'زمین':i===4?'اداری':i===7?'تجاری':'آپارتمان',province:i===6?'قم':'تهران',city:i===6?'قم':'تهران',district:i===0?['منطقه ۴']:['منطقه ۲'],neighborhood:i===0?['ولنجک','سعادت‌آباد']:[['ولنجک','لواسان','میران','چیتگر','سعادت‌آباد','الهیه','سالاریه','مرکز شهر'][i]],areaFrom:i===2?300:90+i*5,areaTo:i===2?1000:140+i*5,roomCount:i===2?undefined:2+i%2,totalPriceFrom:[1,5].includes(i)?undefined:7000000000+i*1000000000,totalPriceTo:[1,5].includes(i)?undefined:15000000000+i*1000000000,mortgagePriceFrom:[1,5].includes(i)?500000000:undefined,mortgagePriceTo:[1,5].includes(i)?1200000000:undefined,monthlyRentFrom:[1,5].includes(i)?15000000:undefined,monthlyRentTo:[1,5].includes(i)?30000000:undefined,requesterName:['متقاضی نمونه الف','متقاضی نمونه ب','متقاضی نمونه ج'][i%3],expertName:['کارشناس نمونه رضایی','کارشناس نمونه محمدی','کارشناس نمونه کریمی'][i%3],expertId:String(i%3+1),requestStatus:requestStates[i%requestStates.length],priority:['فوری','بالا','متوسط'][i%3],images:[demoImages[i%demoImages.length],demoImages[(i+1)%demoImages.length],demoImages[(i+2)%demoImages.length]],amenities:['پارکینگ','آسانسور','انباری','بالکن'],floorPreferences:['طبقه اول','سایر طبقات'],buildYear:'1400',direction:'جنوبی',documentType:'تک برگ',description:'واحد خوش‌نقشه، نورگیر و دارای دسترسی مناسب به خدمات محله. تمام اطلاعات این درخواست و اشخاص، صرفاً دادهٔ نمایشی هستند.',preferences:'نمای مدرن، کوچهٔ آرام، دسترسی به حمل‌ونقل عمومی و فضای سبز.',created_at:`2026-11-${String(i+1).padStart(2,'0')}T08:00:00Z`,updated_at:`2026-11-${String(i+10).padStart(2,'0')}T12:30:00Z`,matchedIds:[900001,900003,900007],notes:[{id:1,text:'داشتن پارکینگ و نورگیری مناسب برای متقاضی مهم است.',date:'2026-11-15T10:00:00Z'}],followups:[{id:1,text:'تماس اولیه با متقاضی انجام شد؛ ارسال گزینه‌های مناسب در برنامه است.',date:'2026-11-14T08:00:00Z'}],offers:[],appointments:[{id:1,text:'تماس برای بررسی فایل‌های پیشنهادی',date:'2026-12-01T09:00:00Z'}],attachments:[{title:'فرم درخواست نمونه (PDF)',url:'/assets/file-demo/sample-document.pdf'}],starred:i===0,pinned:i===0,requesterType:'customer'} as RequestRecord));const files=fileDemoStore.list({}).results;return rows.map(row=>({...row,matchedIds:files.filter(file=>matchesRequest(row,file)).map(file=>file.id)}))}
export function requestSamples(){try{const stored=JSON.parse(localStorage.getItem(storageKey)||'null');if(Array.isArray(stored))return stored as RequestRecord[]}catch{}return memory||seed()}
function save(rows:RequestRecord[]){memory=rows;try{localStorage.setItem(storageKey,JSON.stringify(rows))}catch{}window.dispatchEvent(new Event(REQUEST_DEMO_CHANGED))}
export async function loadRequests(demo: boolean, active = () => true, onPage?: (rows: RequestRecord[]) => void) {
    if (demo) return requestSamples()
    let page = 1
    let rows: RequestRecord[] = []
    while (active()) {
        const {data} = await DataProvider.get<{results: RequestRecord[]; total_results: number}>(
            `requests/?page=${page}&page_size=100&stats=0`,
        )
        if (!active()) return rows
        rows = rows.concat(data.results)
        onPage?.(rows)
        if (!data.results.length || rows.length >= data.total_results) break
        page++
    }
    return rows
}
export async function saveRequest(record:RequestRecord,patch:Partial<RequestRecord>){if(record.demo){const rows=requestSamples(),index=rows.findIndex(r=>r.id===record.id);if(index<0)throw Error('درخواست نمونه پیدا نشد.');const value={...rows[index],...patch,id:record.id,demo:true,updated_at:new Date().toISOString()};rows[index]=value;save(rows);return value}return (await DataProvider.patch<RequestRecord>(`requests/${record.id}/`,{data:patch})).data}
export function createSampleRequest(patch:Partial<RequestRecord>){const rows=requestSamples(),value={...seed()[0],...patch,id:Math.max(910000,...rows.map(r=>r.id))+1,demo:true,notes:[],followups:[],offers:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()};save([value,...rows]);return value}
export function deleteSampleRequests(ids:number[]){save(requestSamples().filter(r=>!ids.includes(r.id)))}
export function resetRequestSamples(){memory=undefined;try{localStorage.removeItem(storageKey)}catch{}window.dispatchEvent(new Event(REQUEST_DEMO_CHANGED))}
export const numeric=(s:string)=>s.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>='۰'?1776:1632))).replace(/[^0-9]/g,'')
export function filterRequests(rows:RequestRecord[],values:Record<string,string>){const norm=(v:unknown)=>String(v??'').replace(/\u200c/g,' ').trim().toLowerCase();return rows.filter(r=>{if(values.search&&!norm([requestTitle(r),r.requesterName,r.city,toText(r.neighborhood),requestCode(r)].join(' ')).includes(norm(values.search)))return false;if(values.code&&r.id!==Number(numeric(values.code)))return false;for(const key of ['propertyType','city','province','county','priority','expertName','requesterName'])if(values[key]&&norm(r[key])!==norm(values[key]))return false;if(values.kind&&requestKind(r)!==values.kind)return false;if(values.state&&requestState(r)!==values.state)return false;for(const key of ['district','neighborhood'])if(values[key]&&!(Array.isArray(r[key])?r[key]:[r[key]]).some(v=>norm(v)===norm(values[key])))return false;if(values.roomCount&&Number(r.roomCount)!==Number(values.roomCount))return false;if(values.matched==='yes'&&!r.matchedIds?.length)return false;if(values.matched==='no'&&r.matchedIds?.length)return false;const rental=r.contractType==='رهن و اجاره';for(const [prefix,low,high] of [['budget',rental?r.mortgagePriceFrom:r.totalPriceFrom,rental?r.mortgagePriceTo:r.totalPriceTo],['area',r.areaFrom,r.areaTo]] as const){if(values[prefix+'From']&&(high===undefined||high<Number(values[prefix+'From'])))return false;if(values[prefix+'To']&&(low===undefined||low>Number(values[prefix+'To'])))return false}return true}).sort((a,b)=>(new Date(a.created_at||0).getTime()-new Date(b.created_at||0).getTime())*(values.ordering==='oldest'?1:-1))}

export function matchesRequest(request:RequestRecord,file:FileRecord){
 if(file.archived||file.propertyType!==request.propertyType||file.contractType!==request.contractType||request.city&&file.city!==request.city)return false
 for(const key of ['district','neighborhood']){const wanted=(Array.isArray(request[key])?request[key]:[request[key]]).filter(Boolean);if(wanted.length&&!wanted.includes(file[key]))return false}
 for(const [value,minimum,maximum] of [[file.area,request.areaFrom,request.areaTo],[request.contractType==='رهن و اجاره'?file.mortgagePrice:file.totalPrice,request.contractType==='رهن و اجاره'?request.mortgagePriceFrom:request.totalPriceFrom,request.contractType==='رهن و اجاره'?request.mortgagePriceTo:request.totalPriceTo]] as const){if((minimum!=null||maximum!=null)&&value==null)return false;if(minimum!=null&&Number(value)<minimum||maximum!=null&&Number(value)>maximum)return false}
 if(request.roomCount!=null&&Number(file.roomCount)!==Number(request.roomCount))return false
 return (request.amenities||[]).every(a=>file.amenities?.includes(a))
}
export async function matchingRequestFiles(row:RequestRecord,active=()=>true){if(row.demo)return fileDemoStore.list({}).results.filter(f=>matchesRequest(row,f));let page=1,files:FileRecord[]=[];while(active()){const query=new URLSearchParams({city:row.city||'',propertyType:row.propertyType||'',page_size:'100',page:String(page)});const response=await DataProvider.get<{results:FileRecord[];total_results:number}>('files/?'+query);files=files.concat(response.data.results);if(!response.data.results.length||files.length>=response.data.total_results)break;page++}return files.filter(file=>matchesRequest(row,file))}
