import type {FileRecord} from '../../Files/filePresentation'
import type {PropertyType} from '../../../Components/PropertyRecordForm'
import {DataProvider} from '../../../Core/DataProvider'
import {formatRange,toText} from '../../Files/PropertyCard/propertyCardUtils'
export type RequestNote={id:number;text:string;date:string}
export type RequestRecord=Partial<PropertyType>&{id:number;requestKind?:string;priority?:string;expertId?:string;matchedIds?:number[];notes?:RequestNote[];followups?:RequestNote[];offers?:{id:number;propertyId:number;title:string;date:string;status:string}[];appointments?:RequestNote[];preferences?:string;requesterEmail?:string;created_at?:string;updated_at?:string;starred?:boolean;pinned?:boolean;attachments?:{title:string;url:string}[]}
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
export async function loadRequests(active = () => true, onPage?: (rows: RequestRecord[]) => void) {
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
export async function saveRequest(record:RequestRecord,patch:Partial<RequestRecord>){return (await DataProvider.patch<RequestRecord>(`requests/${record.id}/`,{data:patch})).data}
export const numeric=(s:string)=>s.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>='۰'?1776:1632))).replace(/[^0-9]/g,'')
export function filterRequests(rows:RequestRecord[],values:Record<string,string>){const norm=(v:unknown)=>String(v??'').replace(/\u200c/g,' ').trim().toLowerCase();return rows.filter(r=>{if(values.search&&!norm([requestTitle(r),r.requesterName,r.city,toText(r.neighborhood),requestCode(r)].join(' ')).includes(norm(values.search)))return false;if(values.code&&r.id!==Number(numeric(values.code)))return false;for(const key of ['propertyType','city','province','county','priority','expertName','requesterName'])if(values[key]&&norm(r[key])!==norm(values[key]))return false;if(values.kind&&requestKind(r)!==values.kind)return false;if(values.state&&requestState(r)!==values.state)return false;for(const key of ['district','neighborhood'])if(values[key]&&!(Array.isArray(r[key])?r[key]:[r[key]]).some(v=>norm(v)===norm(values[key])))return false;if(values.roomCount&&Number(r.roomCount)!==Number(values.roomCount))return false;if(values.matched==='yes'&&!r.matchedIds?.length)return false;if(values.matched==='no'&&r.matchedIds?.length)return false;const rental=r.contractType==='رهن و اجاره';for(const [prefix,low,high] of [['budget',rental?r.mortgagePriceFrom:r.totalPriceFrom,rental?r.mortgagePriceTo:r.totalPriceTo],['area',r.areaFrom,r.areaTo]] as const){if(values[prefix+'From']&&(high===undefined||high<Number(values[prefix+'From'])))return false;if(values[prefix+'To']&&(low===undefined||low>Number(values[prefix+'To'])))return false}return true}).sort((a,b)=>(new Date(a.created_at||0).getTime()-new Date(b.created_at||0).getTime())*(values.ordering==='oldest'?1:-1))}

export function matchesRequest(request:RequestRecord,file:FileRecord){
 if(file.archived||file.propertyType!==request.propertyType||file.contractType!==request.contractType||request.city&&file.city!==request.city)return false
 for(const key of ['district','neighborhood']){const wanted=(Array.isArray(request[key])?request[key]:[request[key]]).filter(Boolean);if(wanted.length&&!wanted.includes(file[key]))return false}
 for(const [value,minimum,maximum] of [[file.area,request.areaFrom,request.areaTo],[request.contractType==='رهن و اجاره'?file.mortgagePrice:file.totalPrice,request.contractType==='رهن و اجاره'?request.mortgagePriceFrom:request.totalPriceFrom,request.contractType==='رهن و اجاره'?request.mortgagePriceTo:request.totalPriceTo]] as const){if((minimum!=null||maximum!=null)&&value==null)return false;if(minimum!=null&&Number(value)<minimum||maximum!=null&&Number(value)>maximum)return false}
 if(request.roomCount!=null&&Number(file.roomCount)!==Number(request.roomCount))return false
 return (request.amenities||[]).every(a=>file.amenities?.includes(a))
}
export async function matchingRequestFiles(row:RequestRecord,active=()=>true){let page=1,files:FileRecord[]=[];while(active()){const query=new URLSearchParams({city:row.city||'',propertyType:row.propertyType||'',page_size:'100',page:String(page)});const response=await DataProvider.get<{results:FileRecord[];total_results:number}>('files/?'+query);files=files.concat(response.data.results);if(!response.data.results.length||files.length>=response.data.total_results)break;page++}return files.filter(file=>matchesRequest(row,file))}
