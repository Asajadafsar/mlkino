import {useEffect, useState} from 'react'
import {Button, Chip} from '@mui/material'
import EditOutlined from '@mui/icons-material/EditOutlined'
import {useRecordFields} from './RecordFormScope'
import {propertyTechnicalFields} from './steps/FileTechnicalFields'
import type {FormField} from '../../Core/RecordFormTypes'
import type {PropertyType} from './types'
import type {RecordStepId} from './recordSteps'

const hasValue=(value:unknown)=>value!==undefined&&value!==null&&value!==''&&(!Array.isArray(value)||value.length>0)
const essential=new Set(['propertyType','contractType','city','address','area','totalPrice','mortgagePrice','monthlyRent','ownerName','ownerPhone','customerName','customerPhone'])
const display = (value: unknown): string => {
    if (value === undefined || value === null || value === '') return 'ثبت نشده'
    if (typeof value === 'boolean') return value ? 'بله' : 'خیر'
    if (typeof value === 'number') return value.toLocaleString('fa-IR')
    if (Array.isArray(value)) return value.map(display).join('، ') || 'ثبت نشده'
    if (typeof value === 'object') {
        const bounds = value as {min?: string | number; max?: string | number}
        return bounds.min !== undefined || bounds.max !== undefined ? `${display(bounds.min)} تا ${display(bounds.max)}` : 'ثبت شده'
    }
    return String(value)
}
const rangeText = (min: unknown, max: unknown) => {
    const present=(value:unknown)=>value!==undefined&&value!==null&&value!==''
    const number=(value:unknown)=>Number(value).toLocaleString('fa-IR')
    return present(min)&&present(max)?`${number(min)} تا ${number(max)}`:present(min)?`از ${number(min)}`:present(max)?`تا ${number(max)}`:'بدون محدودیت'
}
export function RecordReview({property, mode, onEdit, customFields}: {
    property: PropertyType; mode: 'file' | 'request'; onEdit: (id: RecordStepId) => void; customFields: FormField[];
}) {
    const fields = useRecordFields(), request = mode === 'request', rent = property.contractType === 'رهن و اجاره'
    const [images, setImages] = useState<string[]>([])
    const prices: unknown[] | undefined=Array.isArray(property.technical?.floorPrices)?property.technical?.floorPrices:undefined
    const floorTotal=!request&&property.propertyType==='ساختمان یکجا'&&property.technical?.priceMode==='floor'&&fields.visible('priceMode')&&fields.visible('floorPrices')&&prices&&prices.length===Number(property.totalFloor)&&prices.length>0&&prices.every(value=>typeof value==='number'&&value>0)?(prices as number[]).reduce((sum,value)=>sum+value,0):undefined
    useEffect(() => {
        const urls = (property.images || []).map(image => typeof image === 'string' ? image : URL.createObjectURL(image))
        setImages(urls)
        return () => urls.filter(url => url.startsWith('blob:')).forEach(url => URL.revokeObjectURL(url))
    }, [property.images])
    const groups: {id: RecordStepId; title: string; rows: [string, string, unknown][]}[] = [
        {id: 'base', title: 'مشخصات و موقعیت', rows: [
            ['propertyType', 'نوع ملک', property.propertyType], ['contractType', 'نوع معامله', request && property.contractType === 'فروش' ? 'خرید' : property.contractType],
            ['province', 'استان', property.province], ['county', 'شهرستان', property.county], ['city', 'شهر', property.city],
            ['district', 'منطقه', property.district], ['neighborhood', 'محله', property.neighborhood],
            ['landUse','کاربری زمین',property.landUse], ['priority','سطح درخواست',property.priority], ['status','وضعیت ملک',property.status],
            ['occupancyDate','زمان تصرف',property.occupancyDate], ['vacateDate','تاریخ تخلیه',property.vacateDate], ['mortgageTerms','شرایط رهن و اجاره',property.mortgageTerms],
            ...(!request ? [['address', 'نشانی', property.address] as [string, string, unknown]] : []),
        ]},
        {id: 'financial', title: request ? 'متراژ و بودجه' : 'اطلاعات مالی', rows: request ? [
            ['area', 'متراژ (متر مربع)', rangeText(property.areaFrom, property.areaTo)],
            ...(rent ? [
                ['mortgagePrice', 'بازه رهن (تومان)', rangeText(property.mortgagePriceFrom, property.mortgagePriceTo)],
                ['monthlyRent', 'بازه اجاره (تومان)', rangeText(property.monthlyRentFrom, property.monthlyRentTo)],
            ] as [string, string, unknown][] : [['totalPrice', 'بازه بودجه (تومان)', rangeText(property.totalPriceFrom, property.totalPriceTo)] as [string, string, unknown]])
        ] : [
            ['area', 'متراژ (متر مربع)', property.area],
            ...(rent ? [['mortgagePrice', 'رهن (تومان)', property.mortgagePrice], ['monthlyRent', 'اجاره (تومان)', property.monthlyRent]] as [string, string, unknown][]
                : [['totalPrice', 'قیمت کل (تومان)', floorTotal??property.totalPrice], ['pricePerMeter', 'قیمت هر متر (تومان)', floorTotal!==undefined&&Number(property.area)>0?Math.round(floorTotal/Number(property.area)):property.pricePerMeter]] as [string, string, unknown][]),
        ]},
        {id: request ? 'applicant' : 'owner', title: request ? 'اطلاعات متقاضی' : rent ? 'اطلاعات موجر' : 'اطلاعات مالک', rows: request ? [
            ['customerName', 'نام و نام خانوادگی', property.customerName], ['customerPhone', 'شماره موبایل', property.customerPhone],
            ['customerPhone2', 'تلفن دوم', property.customerPhone2], ['customerJob', 'شغل', property.customerJob],
        ] : [
            ['ownerName', 'نام و نام خانوادگی', property.ownerName], ['ownerPhone', 'شماره موبایل', property.ownerPhone],
            ['ownerPhone2', 'تلفن دوم', property.ownerPhone2], ['ownerJob', 'شغل', property.ownerJob],
        ]},
        {id: 'technical', title: 'مشخصات فنی و امکانات', rows: [
            ['documentType', 'نوع سند', property.documentType], ['roomCount', 'تعداد خواب', property.roomCount],
            ['buildYear', 'سال ساخت', property.buildYear], ['floor', 'طبقه', property.floor], ['totalFloor', 'تعداد طبقات', property.totalFloor],
            ['amenities', 'امکانات', property.amenities], ['floorPreferences','ترجیح طبقه',property.floorPreferences],
            ['heating','گرمایش',property.heating], ['cooling','سرمایش',property.cooling], ['flooring','کف‌پوش',property.flooring],
            ['facade','نما',property.facade], ['direction','جهت',property.direction], ['occupancyStatus','وضعیت اشغال',property.occupancyStatus], ['bathroom','حمام',property.bathroom],
            ['documentTypeOther','توضیح نوع سند',property.documentTypeOther],
            ...propertyTechnicalFields(property.propertyType).filter(([key])=>!['roomCount','totalFloor','direction','facade','heating','cooling'].includes(key)).map(([key, label]) => [key, label, (property as any)[key] ?? property.technical?.[key]] as [string, string, unknown]),
        ]},
    ]
    if(!request){
        const links:[string,string,unknown][]=[['allowOnlineChat','گفتگوی آنلاین',property.allowOnlineChat!==false],['virtualTourUrl','لینک تور مجازی',property.virtualTourUrl],['otherLink','لینک تکمیلی',property.otherLink],['eitaa','لینک ایتا',property.virtualTourLink?.eitaa],['telegram','لینک تلگرام',property.virtualTourLink?.telegram],['instagram','لینک اینستاگرام',property.virtualTourLink?.instagram],['publicationStatus','وضعیت انتشار',({draft:'پیش‌نویس',published:'منتشرشده',pending:'در انتظار بررسی'} as Record<string,string>)[property.publicationStatus]||property.publicationStatus]]
        if(links.some(([key,,value])=>fields.visible(key)&&hasValue(value)))groups.push({id:'base',title:'لینک‌ها و تنظیمات نمایش',rows:links})
    }
    return <div className="record-review">
        <p className="record-review-intro">اطلاعات را پیش از ثبت مرور کنید. برای اصلاح هر بخش، روی «ویرایش» همان بخش بزنید.</p>
        <div className="record-review-grid">{groups.map(group => <section key={group.title} className="record-review-section">
            <header><h3>{group.title}</h3><Button type="button" size="small" startIcon={<EditOutlined/>} onClick={() => onEdit(group.id)} aria-label={'ویرایش ' + group.title}>ویرایش</Button></header>
            <dl>{group.rows.filter(([key,,value]) => fields.visible(key)&&(essential.has(key)||hasValue(value))).map(([key, label, value]) => <div key={key}><dt>{fields.label(key, label)}</dt><dd>{display(group.id==='financial'&&typeof value==='string'&&value.trim()&&Number.isFinite(Number(value))?Number(value):value)}</dd></div>)}</dl>
        </section>)}</div>
        {!!customFields.length && <section className="record-review-section"><header><h3>اطلاعات اختصاصی</h3></header><dl>{customFields.map(field => {
            const saved=property.technicalCustom?.[field.id]
            const value=property.technicalCustomInput?.[property.propertyType]?.[field.id] ?? (saved?.type===field.type&&(saved.propertyType===property.propertyType||saved.propertyType==='*')?saved.value:undefined)
            return <div key={field.id}><dt>{field.label}{field.unit ? ` (${field.unit})` : ''}</dt><dd>{display(value)}</dd></div>
        })}</dl></section>}
        <section className="record-review-section"><header><h3>توضیحات{request ? '' : ' و تصاویر'}</h3><Button type="button" size="small" startIcon={<EditOutlined/>} onClick={() => onEdit('description')}>ویرایش</Button></header>
            {fields.visible('description') && <div className="record-review-text"><small>{fields.label('description', 'توضیحات')}</small><p>{display(property.description)}</p></div>}
            {fields.visible('internalNote') && <div className="record-review-text"><small>{fields.label('internalNote', 'یادداشت داخلی')}</small><p>{display(property.internalNote)}</p></div>}
            {!request && fields.visible('images') && <><Chip size="small" label={images.length.toLocaleString('fa-IR') + ' تصویر'}/><div className="record-review-images">{images.map((url, index) => <img key={url} src={url} alt={'تصویر ملک ' + (index + 1)} loading="lazy"/>)}</div></>}
        </section>
    </div>
}
