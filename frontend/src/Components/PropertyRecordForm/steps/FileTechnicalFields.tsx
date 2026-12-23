import {latinDigits} from '../../../Core/PersianDate'
import {numberToPersianWords} from '../../../Core/numberToPersianWords'
import {formatDate} from '../../../Core/FormatDate'
import type {TechnicalFieldValue, SavedTechnicalField} from '../../../Core/TechnicalFieldTypes'
import {Button, Checkbox, FormControlLabel, FormGroup, FormLabel, MenuItem, Stack, TextField, Typography} from '@mui/material'
import DatePickerFilter from '../../Filter/DatePicker'
import {useRecordFields} from '../RecordFormScope'
import {BASE_DOCUMENT_TYPES, COOLING_OPTIONS, DIRECTION_OPTIONS, HEATING_OPTIONS} from '../constants'
import type {ModeStepProps, PropertyType} from '../types'

type Field = [key: string, label: string, kind: 'number' | 'integer' | 'boolean' | 'select', options?: string[]]
type Technical = NonNullable<PropertyType['technical']>
const utilityOptions = ['آب', 'برق', 'گاز', 'تلفن', 'فاضلاب']
const structures = ['فلزی', 'تیر آهن', 'بتن', 'سوله', 'بنایی', 'چوبی', 'سایر']
const commercialDocuments = ['تجاری', 'اداری', 'ساختمان یکجا', 'صنعتی', 'زمین', 'پیش فروش']

export function DocumentFields({property, setProperty}: Pick<ModeStepProps, 'property' | 'setProperty'>) {
    const fields = useRecordFields()
    if (!fields.visible('documentType')) return null
    const options = [...BASE_DOCUMENT_TYPES]
    if (commercialDocuments.includes(property.propertyType)) options.push('سر قفلی')
    if (property.propertyType === 'پیش فروش') options.push('تعاونی')
    const current = property.documentType
    if (current && current !== 'سایر' && !options.includes(current)) options.push(current)
    return <>
        <TextField select fullWidth label={fields.label('documentType', 'نوع سند')}
            helperText={fields.hint('documentType')} value={current || ''} onChange={event => setProperty(previous => ({
            ...previous, documentType: event.target.value,
            documentTypeOther: event.target.value === 'سایر' ? previous.documentTypeOther : '',
        }))}>
            <MenuItem value="">انتخاب نشده</MenuItem>
            {(fields.visible('documentTypeOther') || current === 'سایر' ? [...options, 'سایر'] : options).map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
        </TextField>
        {current === 'سایر' && fields.visible('documentTypeOther') && <TextField fullWidth
            label={fields.label('documentTypeOther', 'نوع سند دیگر')} helperText={fields.hint('documentTypeOther')}
            multiline={fields.field('documentTypeOther')?.input === 'textarea'} value={property.documentTypeOther || ''}
            inputProps={{maxLength: 120}} onChange={event => setProperty(previous => ({...previous, documentTypeOther: event.target.value}))}/>}
    </>
}

const house: Field[] = [
    ['buildingAge', 'قدمت بنا (سال)', 'integer'], ['landArea', 'متراژ زمین', 'number'],
    ['direction', 'جهت', 'select', DIRECTION_OPTIONS], ['totalFloor', 'تعداد طبقات', 'integer'],
    ['renovated', 'بازسازی شده', 'boolean'], ['hasPermit', 'مجوز ساخت', 'boolean'],
    ['density', 'میزان تراکم', 'number'], ['parking', 'پارکینگ', 'boolean'],
    ['storage', 'انباری', 'boolean'], ['terrace', 'بهارخواب یا تراس', 'boolean'],
    ['frontage', 'بر ملک (متر)', 'number'],
]
const commercial: Field[] = [
    ['frontage', 'بر ملک (متر)', 'number'], ['totalFloor', 'تعداد طبقات', 'integer'],
    ['balcony', 'بالکن', 'boolean'], ['commercialUse', 'کاربری تجاری', 'boolean'],
    ['passageWidth', 'عرض گذر (متر)', 'number'],
]
const specs: Record<string, Field[]> = {
    'باغ ویلا': [
        ['landArea', 'متراژ کل زمین', 'number'], ['buildingArea', 'متراژ سازه مسکونی', 'number'],
        ['waterHours', 'سهم آب کشاورزی (ساعت)', 'integer'], ['waterMinutes', 'سهم آب کشاورزی (دقیقه)', 'integer'],
        ['hasPermit', 'مجوز', 'boolean'], ['pool', 'استخر', 'boolean'],
        ['totalFloor', 'تعداد طبقات', 'integer'], ['structureType', 'نوع سازه', 'select', structures],
        ['roomCount', 'تعداد اتاق خواب', 'integer'],
    ],
    'ساختمان کلنگی': house,
    'ساختمان ویلایی': [
        ...house, ['completionCertificate', 'پایان کار', 'boolean'],
        ['facade', 'نما', 'select', ['آجر نما', 'آجر', 'سنگ', 'سرامیک', 'سنگ رومی', 'مدرن']],
        ['passageWidth', 'عرض گذر (متر)', 'number'],
    ],
    'تجاری': commercial,
    'اداری': commercial,
    'ساختمان یکجا': [
        ['totalFloor', 'تعداد طبقات', 'integer'], ['unitCount', 'تعداد واحدها', 'integer'],
        ['unitsPerFloor', 'تعداد واحد در طبقه', 'integer'],
        ['utilityType', 'نوع انشعابات', 'select', ['اشتراکی', 'اختصاصی']],
        ['completionCertificate', 'پایان کار', 'boolean'], ['violationsPaid', 'عدم خلاف پرداخت شده', 'boolean'],
    ],
    'صنعتی': [
        ['structureType', 'نوع سازه', 'select', structures.slice(0, 4)],
        ['ceilingHeight', 'ارتفاع سقف (متر)', 'number'],
        ['electricityType', 'نوع برق', 'select', ['تک فاز', 'سه فاز']],
    ],
    'زمین': [
        ['passageWidth', 'عرض گذر (متر)', 'number'], ['frontage', 'بر ملک (متر)', 'number'],
        ['hasPermit', 'پروانه ساخت', 'boolean'], ['density', 'میزان تراکم', 'number'],
        ['permitType', 'نوع مجوز', 'select', ['کشاورزی', 'تولیدی', 'دامداری', 'صنعتی']],
    ],
    'پیش فروش': [
        ['builderType', 'نوع سازنده', 'select', ['شخصی', 'شرکتی']],
        ['totalFloor', 'تعداد طبقات', 'integer'],
    ],
}
export const propertyTechnicalFields = (type: string) => specs[type] || []
const rootFields = ['direction', 'totalFloor', 'roomCount', 'facade', 'heating', 'cooling']
const climate = ['باغ ویلا', 'ساختمان کلنگی', 'ساختمان ویلایی', 'تجاری', 'اداری']

export function fileTechnicalBuiltins(type: string): Array<[string, string]> {
    if (type === 'آپارتمان') return [
        ['documentType', 'نوع سند'], ['roomCount', 'تعداد خواب'], ['occupancyStatus', 'وضعیت اشغال'],
        ['bathroom', 'حمام'], ['buildYear', 'سال ساخت'], ['heating', 'گرمایش'], ['cooling', 'سرمایش'],
        ['flooring', 'کف‌پوش'], ['facade', 'نما'], ['direction', 'جهت'], ['totalFloor', 'تعداد کل طبقات'],
        ['floor', 'شماره طبقه'], ['amenities', 'امکانات'],
    ]
    const fields: Array<[string, string]> = [['documentType', 'نوع سند'], ...(specs[type] || []).map(([key, label]): [string, string] => [key, label])]
    if (climate.includes(type)) fields.push(['heating', 'گرمایش'], ['cooling', 'سرمایش'])
    if (specs[type]) fields.push(['utilities', 'انشعابات'])
    if (type === 'پیش فروش') fields.push(['deliveryDate', 'زمان تحویل'])
    if (type === 'ساختمان یکجا') fields.push(['unitAreas', 'متراژ واحدها'])
    return fields
}

function savedTechnicalValue(field: SavedTechnicalField) {
    const value: TechnicalFieldValue = field.value
    const display = (number: string | number) => typeof number === 'number' ? number.toLocaleString('fa-IR') : number
    if (typeof value === 'boolean') return value ? 'بله' : 'خیر'
    if (Array.isArray(value)) return value.join('، ')
    if (typeof value === 'object') {
        return [value.min != null ? `از ${display(value.min)}` : '', value.max != null ? `تا ${display(value.max)}` : ''].filter(Boolean).join(' ')
    }
    return field.type === 'date' ? formatDate(String(value)) : display(value)
}

export function recordedTechnicalFields(property: Partial<PropertyType>) {
    const details = property.technical || {}
    const number = (value: number) => value.toLocaleString('fa-IR')
    const fields = (specs[property.propertyType || ''] || [])
        .filter(([key]) => !rootFields.includes(key))
        .flatMap(([key, label]) => {
            const value = details[key]
            if (typeof value === 'boolean') return [{label, value: value ? 'بله' : 'خیر'}]
            if (typeof value === 'number') return [{label, value: number(value)}]
            return typeof value === 'string' && value.trim() ? [{label, value}] : []
        })
    if (Array.isArray(details.utilities) && details.utilities.length) {
        fields.push({label: 'انشعابات', value: details.utilities.join('، ')})
    }
    if (typeof details.deliveryDate === 'string' && details.deliveryDate) {
        fields.push({label: 'زمان تحویل', value: details.deliveryDate})
    }
    for (const group of (Array.isArray(details.unitAreas) ? details.unitAreas : []) as {area: number; count: number}[]) {
        if (group?.area && group.count) fields.push({label: `واحدهای ${number(group.area)} متری`, value: number(group.count)})
    }
    const prices = Array.isArray(details.floorPrices) ? details.floorPrices as (number | null)[] : []
    prices.forEach((price, index) => {
        if (price) fields.push({label: `قیمت طبقهٔ ${number(index + 1)}`, value: `${number(price)} تومان`})
    })
    for (const entry of Object.values(property.technicalCustom || {})) {
        if (entry.propertyType === property.propertyType || entry.propertyType === '*') {
            const unit = entry.unit || (entry.type === 'currency' ? 'تومان' : '')
            const value = savedTechnicalValue(entry)
            fields.push({label: entry.label, value: unit ? `${value} ${unit}` : value})
        }
    }
    return fields
}

export function FileTechnicalFields({property, setProperty, request = false, hidden = new Set<string>()}:
    Pick<ModeStepProps, 'property' | 'setProperty'> & {request?: boolean; hidden?: Set<string>}) {
    const presentation = useRecordFields()
    const visible = (key: string) => !hidden.has(key) && presentation.visible(key)
    const persian = (value: unknown) => String(value).replace(/[0-9]/g, digit => String.fromCharCode(1776 + Number(digit)))
    const integer = (value: string) => latinDigits(value)
    const type = property.propertyType
    const details = property.technical || {}
    const fields: Field[] = [...(specs[type] || [])]
    if (climate.includes(type)) fields.push(['heating', 'گرمایش', 'select', HEATING_OPTIONS], ['cooling', 'سرمایش', 'select', COOLING_OPTIONS])
    const update = (key: string, value: Technical[string]) => setProperty(previous => ({
        ...previous, technical: {...previous.technical, [key]: value},
    }))
    const utilities = Array.isArray(details.utilities) ? details.utilities as string[] : []
    const villa = type === 'باغ ویلا'
    const wholeBuilding = type === 'ساختمان یکجا'
    const unitAreas = (details.unitAreas || []) as {area: number; count: number}[]
    const prices = (details.floorPrices || []) as (number | null)[]
    const floorCount = Math.min(100, Math.max(0, Math.floor(Number(property.totalFloor) || 0)))
    return <Stack gap={2}>
        {visible('documentType') && <DocumentFields property={property} setProperty={setProperty}/>}
        {fields.filter(([key]) => visible(key)).map(([key, label, kind, options]) => {
            const root = rootFields.includes(key)
            const value = (root ? property[key as keyof PropertyType] : details[key]) ?? ''
            const choices = kind === 'boolean' ? ['true', 'false'] : options
            const put = (raw: string) => {
                if (root) setProperty(previous => ({...previous, [key]: raw}))
                else update(key, kind === 'boolean' && raw !== '' ? raw === 'true' : raw)
            }
            const configured = presentation.field(key)
            const unit = configured?.unit?.trim() || (configured?.input === 'currency' ? 'تومان' : '')
            const title = presentation.label(key, label)
            return <TextField key={key} data-record-field={key} label={unit ? `${title} (${unit})` : title} fullWidth
                required={presentation.required(key)} error={Boolean(presentation.error(key))}
                value={choices ? String(value) : persian(value)}
                select={Boolean(choices)}
                inputProps={choices ? undefined : {inputMode: kind === 'number' ? 'decimal' : 'numeric'}}
                helperText={presentation.error(key) || presentation.hint(key, !choices && value !== '' ? numberToPersianWords(String(value)) : undefined)}
                onChange={event => {
                    const input = choices ? event.target.value : integer(event.target.value)
                    const valid = kind === 'number' ? /^[0-9]{0,15}(?:[.٫][0-9]{0,4})?$/ : /^[0-9]{0,15}$/
                    if (choices || valid.test(input)) put(input.replace('٫', '.'))
                }}>
                {choices && <MenuItem value="">انتخاب نشده</MenuItem>}
                {choices?.map(option => <MenuItem key={option} value={option}>
                    {kind === 'boolean' ? (option === 'true' ? 'بله' : 'خیر') : option}
                </MenuItem>)}
            </TextField>
        })}
        {specs[type] && visible('utilities') && <FormGroup row>
            <FormLabel component="legend" sx={{width: '100%'}}>{presentation.label('utilities', 'انشعابات')}</FormLabel>
            {(villa ? utilityOptions.slice(0, 3) : utilityOptions).map(option =>
                <FormControlLabel key={option} label={option} control={<Checkbox checked={utilities.includes(option)}
                    onChange={(_, checked) => update('utilities', checked ? [...utilities, option] : utilities.filter(value => value !== option))}/>}/>)}
            {presentation.hint('utilities') && <Typography variant="caption" sx={{width: '100%'}}>
                {presentation.hint('utilities')}
            </Typography>}
        </FormGroup>}
        {type === 'پیش فروش' && visible('deliveryDate') && <>
            <DatePickerFilter mode="controlled" item={{label: presentation.label('deliveryDate', 'زمان تحویل')}}
                value={typeof details.deliveryDate === 'string' ? details.deliveryDate : null}
                onChange={value => update('deliveryDate', value || '')}/>
            {presentation.hint('deliveryDate') && <Typography variant="caption">{presentation.hint('deliveryDate')}</Typography>}
        </>}
        {wholeBuilding && <>
            {!request && property.contractType === 'فروش' && visible('priceMode') && visible('floorPrices') && (visible('totalFloor') || floorCount > 0) &&
                <TextField fullWidth select label={presentation.label('priceMode', 'روش ثبت قیمت ساختمان')}
                helperText={presentation.hint('priceMode')} value={details.priceMode || 'total'} onChange={event => update('priceMode', event.target.value)}>
                <MenuItem value="total">قیمت کل (در اطلاعات مالی)</MenuItem>
                <MenuItem value="floor">قیمت هر طبقه</MenuItem>
            </TextField>}
            {visible('unitAreas') && unitAreas.map((row, index) => <Stack key={index} direction={{xs: 'column', sm: 'row'}} gap={1}>
                <TextField fullWidth label={`${presentation.label('unitAreas', 'متراژ گروه')} ${index + 1}`} type="number" value={row.area || ''}
                    onChange={event => update('unitAreas', unitAreas.map((item, i) => i === index ? {...item, area: Number(event.target.value)} : item))}/>
                <TextField fullWidth label={`تعداد واحد این متراژ ${index + 1}`} type="number" value={row.count || ''}
                    onChange={event => update('unitAreas', unitAreas.map((item, i) => i === index ? {...item, count: Number(event.target.value)} : item))}/>
                <Button onClick={() => update('unitAreas', unitAreas.filter((_, i) => i !== index))}>حذف</Button>
            </Stack>)}
            {visible('unitAreas') && <Button disabled={unitAreas.length >= 100} onClick={() => update('unitAreas', [...unitAreas, {area: 0, count: 1}])}>افزودن گروه متراژ واحدها</Button>}
            {visible('unitAreas') && presentation.hint('unitAreas') &&
                <Typography variant="caption">{presentation.hint('unitAreas')}</Typography>}
            <Stack gap={2} data-record-field="floorPrices">{!request && visible('floorPrices') && (property.contractType !== 'فروش' ||
                (visible('priceMode') && details.priceMode === 'floor')) && Array.from({length: floorCount}, (_, index) => <TextField key={index}
                required={presentation.required('floorPrices')}
                error={Boolean(presentation.error('floorPrices')) && !(Number(prices[index]) > 0)}
                fullWidth label={`${presentation.label('floorPrices', 'قیمت طبقهٔ')} ${(index + 1).toLocaleString('fa-IR')} (${presentation.field('floorPrices')?.unit || 'تومان'})`}
                helperText={presentation.hint('floorPrices')}
                type="number" value={prices[index] ?? ''} inputProps={{min: 1, step: 1}}
                onChange={event => update('floorPrices', Array.from({length: floorCount}, (_, floor) =>
                    floor === index ? (event.target.value === '' ? null : Number(event.target.value)) : prices[floor] ?? null))}/>)}
                {presentation.error('floorPrices') && <Typography color="error" variant="caption">{presentation.error('floorPrices')}</Typography>}
            </Stack>
        </>}
    </Stack>
}
