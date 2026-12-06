import type {PropertyType} from '../../Components/PropertyRecordForm'
export type FileRecord=Partial<PropertyType>&{id:number;demo?:boolean;creatorRole?:string;created_at?:string;updated_at?:string;archived?:boolean;publication_state?:string;external_links?:Record<string,string>;image_variants?:Record<string,{url:string;width:number;mime:string}[]>;created_by_name?:string;created_by_avatar?:string}
export const fileTitle=(file:Partial<FileRecord>)=>file.title||[file.propertyType||'ملک',file.area?Number(file.area).toLocaleString('fa-IR')+' متری':'',file.city].filter(Boolean).join(' ')
export const fileCode=(file:Partial<FileRecord>)=>'MLK-'+String(file.id||'').padStart(5,'0')
export const fileStatus=(file:FileRecord)=>file.archived?'آرشیو شده':file.status||'ثبت شده'
export const fileTone=(file:FileRecord)=>file.archived?'muted':(file.status||'').includes('انتظار')||(file.status||'').includes('بررسی')?'amber':file.status==='فعال'?'green':file.status==='فروخته شده'?'purple':'blue'
export function safeFileUrl(value?:string){if(!value?.trim())return null;try{const url=new URL(value||'',window.location.origin);return ['http:','https:'].includes(url.protocol)?url.href:null}catch{return null}}
export const fileShareUrl=(file:FileRecord)=>new URL('/files?demo='+(file.demo?'1':'0')+'&detail='+file.id,window.location.origin).href
export const errorText=(error:any)=>error.response?.data?.message||error.message||'عملیات انجام نشد.'
export async function exportFiles(rows:FileRecord[]){const {Workbook}=await import('exceljs'),{saveAs}=await import('file-saver');const book=new Workbook(),sheet=book.addWorksheet('فایل‌های ملکی');sheet.views=[{rightToLeft:true}];sheet.columns=[{header:'کد فایل',key:'id',width:18},{header:'عنوان',key:'title',width:38},{header:'نوع ملک',key:'type',width:18},{header:'نوع معامله',key:'contract',width:20},{header:'شهر',key:'city',width:20},{header:'متراژ',key:'area',width:14},{header:'تعداد اتاق',key:'rooms',width:14},{header:'قیمت فروش / رهن (تومان)',key:'price',width:28},{header:'اجاره ماهانه (تومان)',key:'rent',width:26},{header:'وضعیت',key:'status',width:18}];rows.forEach(file=>sheet.addRow({id:fileCode(file),title:fileTitle(file),type:file.propertyType,contract:file.contractType,city:file.city,area:file.area,rooms:file.roomCount,price:file.contractType==='رهن و اجاره'?file.mortgagePrice:file.totalPrice,rent:file.contractType==='رهن و اجاره'?file.monthlyRent:undefined,status:fileStatus(file)}));sheet.getRow(1).font={bold:true};saveAs(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'فایل‌های-ملکی.xlsx')}

export function fileThumbnail(file: FileRecord, width: number) {
    const original = file.images?.[0]
    if (typeof original !== 'string') return null
    const variants = file.image_variants?.[original]
    if (!Array.isArray(variants)) return original
    const webp = variants.filter(item => item?.mime === 'image/webp' && item.width > 0 && safeFileUrl(item.url))
        .sort((a, b) => a.width - b.width)
    return webp.find(item => item.width >= width)?.url || webp.at(-1)?.url || original
}
