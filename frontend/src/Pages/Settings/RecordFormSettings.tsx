import {useState} from 'react'
import {
    Accordion, AccordionDetails, AccordionSummary, Button, Checkbox, FormControlLabel,
    MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import {TECHNICAL_FIELD_TYPES, type TechnicalFieldKind} from '../../Core/TechnicalFieldTypes'
import {
    editableInputs, inheritedRecordRules, DEFAULT_REQUIRED_FIELDS, resolveRecordRules,
    type BuiltinInput, type BuiltinOverride, type FormField, type FormKind, type FormRules, type FormSection,
} from '../../Core/RecordFormTypes'
import {PROPERTY_TYPE_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import {fileTechnicalBuiltins} from '../../Components/PropertyRecordForm/steps/FileTechnicalFields'
import type {PanelSettingsState, SettingsSetter} from './types'

const sectionLabels: Record<FormKind, Partial<Record<FormSection, string>>> = {
    file: {base: 'پایه', financial: 'اطلاعات مالی و مالک', technical: 'اطلاعات فنی', description: 'تصاویر و توضیحات'},
    request: {base: 'پایه', financial: 'اطلاعات مالی', technical: 'اطلاعات فنی', applicant: 'اطلاعات متقاضی', description: 'توضیحات'},
}
const inputLabels: Record<BuiltinInput, string> = {
    default: 'پیش‌فرض', text: 'متن کوتاه', textarea: 'متن چندخطی', number: 'عدد', currency: 'مبلغ به تومان',
}

type Builtin = [key: string, label: string]
const owner: Builtin[] = [
    ['ownerName', 'نام مالک'], ['ownerPhone', 'موبایل مالک'], ['ownerPhone2', 'تلفن دوم مالک'], ['ownerJob', 'شغل مالک'],
]
const applicant: Builtin[] = [
    ['customerName', 'نام متقاضی'], ['customerPhone', 'موبایل متقاضی'],
    ['customerPhone2', 'تلفن دوم متقاضی'], ['customerJob', 'شغل متقاضی'],
]
function builtinFields(kind: FormKind, section: FormSection, propertyType: string): Builtin[] {
    const all = propertyType === '*'
    switch (section) {
        case 'base':
            return [
                ['contractType', 'نوع معامله'], ['propertyType', 'نوع ملک'],
                ...(all || propertyType === 'زمین' ? [['landUse', 'کاربری زمین'] as Builtin] : []),
                ['province', 'استان'], ['county', 'شهرستان'], ['city', 'شهر'], ['district', 'منطقه'], ['neighborhood', 'محله'],
                ...(all || propertyType === 'آپارتمان' ? [['monthlyCharge', 'شارژ ماهانه'] as Builtin] : []),
                ['mortgageTerms', 'شرایط پیش‌فرض رهن و اجاره'],
                ...(kind === 'file' ? [
                    ['address', 'آدرس'], ['propertyMap', 'نقشهٔ ملک'], ['status', 'وضعیت پرونده'],
                    ['publicationStatus', 'وضعیت انتشار'], ['occupancyStatus', 'وضعیت اشغال'],
                    ['vacateDate', 'تاریخ تخلیه'], ['allowOnlineChat', 'گفتگوی آنلاین'],
                    ['virtualTourUrl', 'لینک تور مجازی'], ['otherLink', 'لینک تکمیلی'],
                    ['eitaa', 'لینک ایتا'], ['telegram', 'لینک تلگرام'], ['instagram', 'لینک اینستاگرام'],
                ] as Builtin[] : [['priority', 'سطح درخواست'], ['occupancyDate', 'زمان تصرف']] as Builtin[]),
            ]
        case 'financial':
            return [
                ['area', 'متراژ'], ['totalPrice', 'قیمت کل'], ['mortgagePrice', 'مبلغ رهن'], ['monthlyRent', 'اجارهٔ ماهانه'],
                ...(kind === 'file' ? [['pricePerMeter', 'قیمت متری'] as Builtin, ...owner]
                    : [['budgetType', 'نوع بودجه']] as Builtin[]),
            ]
        case 'technical': {
            const types = all ? PROPERTY_TYPE_OPTIONS : [propertyType]
            const supported = types.flatMap(type => fileTechnicalBuiltins(type).filter(([key]) =>
                kind === 'file' || (type !== 'آپارتمان' || ['documentType', 'roomCount', 'direction', 'amenities'].includes(key))))
            const fields: Builtin[] = [
                ...supported, ['documentTypeOther', 'نوع سند دیگر'],
                ...(kind === 'file' && (all || propertyType === 'ساختمان یکجا')
                    ? [['priceMode', 'روش ثبت قیمت ساختمان'], ['floorPrices', 'قیمت هر طبقه']] as Builtin[] : []),
                ...(kind === 'request' ? [
                    ['direction', 'جهت'], ['amenities', 'امکانات'],
                    ...(propertyType !== 'زمین' ? [['roomCount', 'تعداد خواب'], ['floorPreferences', 'طبقات موردنظر']] : []),
                ] as Builtin[] : []),
            ]
            return Array.from(new Map(fields).entries())
        }
        case 'applicant':
            return applicant
        case 'description':
            return [...(kind === 'file' ? [['images', 'تصاویر']] as Builtin[] : []),
                ['description', 'توضیحات'], ['internalNote', 'یادداشت داخلی']]
    }
}

function createField(section: FormSection): FormField {
    const bytes = crypto.getRandomValues(new Uint8Array(8))
    const id = 'field_' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    return {id, label: '', type: 'text', options: [], hint: '', unit: '', section}
}

function BuiltinEditor({kind, id, label, value, local, shared, onChange, onReset}: {
    kind: FormKind; id: string; label: string; value: BuiltinOverride; local?: BuiltinOverride; shared: boolean
    onChange: (override: BuiltinOverride) => void; onReset: () => void
}) {
    const required = value.required ?? DEFAULT_REQUIRED_FIELDS[kind].includes(id)
    const typeChoices = id === 'propertyType' ? PROPERTY_TYPE_OPTIONS : id === 'contractType' ? ['فروش', 'رهن و اجاره'] : []
    const locationDefault = ['province', 'county', 'city'].includes(id)
    const cannotScopeType = (id === 'propertyType' || id === 'contractType') && !shared
    const inputs = editableInputs(id)
    return <Accordion disableGutters variant="outlined" sx={{'&:before': {display: 'none'}}}>
        <AccordionSummary expandIcon={<ExpandMoreRoundedIcon/>}>
            <Stack direction="row" spacing={1} alignItems="center">
                <Typography fontWeight={600}>{value.label || label}</Typography>
                {value.hidden && <Typography variant="caption" color="text.secondary">پنهان</Typography>}
                {required && <Typography variant="caption" color="text.secondary">ضروری</Typography>}
            </Stack>
        </AccordionSummary>
        <AccordionDetails>
            <Stack gap={2}>
                <TextField label="عنوان پیش‌فرض" value={value.label ?? ''} placeholder={label} inputProps={{maxLength: 80}}
                    onChange={event => onChange({label: event.target.value})}/>
                <TextField label="راهنمای ورودی" value={value.hint ?? ''} inputProps={{maxLength: 200}}
                    onChange={event => onChange({hint: event.target.value})}/>
                {!!inputs.length && <TextField select label="قالب ورودی" value={value.input || 'default'}
                    onChange={event => onChange({input: event.target.value as BuiltinInput})}>
                    {(['default', ...inputs] as BuiltinInput[]).map(input =>
                        <MenuItem key={input} value={input}>{inputLabels[input]}</MenuItem>)}
                </TextField>}
                {(inputs.includes('number') || id === 'floorPrices') && <TextField label="واحد نمایشی"
                    value={value.unit ?? ''} inputProps={{maxLength: 24}} onChange={event => onChange({unit: event.target.value})}/>}
                <FormControlLabel label="نمایش در فرم"
                    control={<Checkbox checked={!value.hidden} disabled={cannotScopeType}
                        onChange={(_, checked) => onChange({hidden: !checked})}/>}/>
                {(DEFAULT_REQUIRED_FIELDS[kind].includes(id) || id === 'province' || id === 'county') && <FormControlLabel label="مقدار الزامی است" control={<Checkbox checked={required && !value.hidden}
                    disabled={value.hidden || cannotScopeType} onChange={(_, checked) => onChange({required: checked})}/>}/>}
                {value.hidden && !cannotScopeType && (typeChoices.length > 0 || locationDefault) &&
                    <TextField label="مقدار پیش‌فرض هنگام پنهان بودن" select={typeChoices.length > 0}
                        value={value.defaultValue || ''} inputProps={{maxLength: 120}}
                        onChange={event => onChange({defaultValue: event.target.value})}>
                        {typeChoices.length > 0 && <MenuItem value="">پیش‌فرض سامانه</MenuItem>}
                        {typeChoices.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                    </TextField>}
                {cannotScopeType && <Typography variant="caption">نمایش این فیلد را در «همهٔ انواع ملک» تنظیم کنید.</Typography>}
                {local && <Button sx={{alignSelf: 'flex-start'}} onClick={onReset}>بازگردانی این فیلد</Button>}
            </Stack>
        </AccordionDetails>
    </Accordion>
}

export default function RecordFormSettings({settings, setSettings}: {settings: PanelSettingsState; setSettings: SettingsSetter}) {
    const [kind, setKind] = useState<FormKind>('file')
    const [propertyType, setPropertyType] = useState('*')
    const [section, setSection] = useState<FormSection>('base')
    const legacy = settings.technicalFields.config
    const config = settings.recordForms.config
    const scope = config[kind]?.[propertyType] || {}
    const fields = scope.fields ?? inheritedRecordRules(legacy, kind, propertyType).fields ?? []
    const effective = resolveRecordRules(config, legacy, kind, propertyType).builtins
    const details = sectionLabels[kind]

    const update = (changes: Partial<FormRules>) => setSettings(previous => {
        const previousConfig = previous.recordForms.config
        const current = previousConfig[kind] || {}
        return {...previous, recordForms: {config: {...previousConfig, [kind]: {
            ...current, [propertyType]: {...current[propertyType], ...changes},
        }}}}
    })
    const editField = (id: string, change: Partial<FormField>) =>
        update({fields: fields.map(field => field.id === id ? {...field, ...change} : field)})

    return <Paper variant="outlined" sx={{p: {xs: 2, sm: 3}, borderRadius: 3}}>
        <Stack gap={2.5}>
            <Typography component="h2" variant="h6" fontWeight={800}>تنظیم فرم ثبت فایل و درخواست</Typography>
            <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
                <TextField select label="فرم" fullWidth value={kind} onChange={event => {
                    setKind(event.target.value as FormKind)
                    setSection('base')
                }}>
                    <MenuItem value="file">ثبت فایل</MenuItem>
                    <MenuItem value="request">ثبت درخواست</MenuItem>
                </TextField>
                <TextField select label="نوع ملک" fullWidth value={propertyType} onChange={event => setPropertyType(event.target.value)}>
                    <MenuItem value="*">همهٔ انواع ملک</MenuItem>
                    {PROPERTY_TYPE_OPTIONS.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                </TextField>
                <TextField select label="مرحله" fullWidth value={section} onChange={event => setSection(event.target.value as FormSection)}>
                    {Object.entries(details).map(([id, title]) => <MenuItem key={id} value={id}>{title}</MenuItem>)}
                </TextField>
            </Stack>
            <Typography variant="body2" color="text.secondary">تنظیمات یک نوع ملک بر تنظیمات مشترک مقدم است. فیلد پنهان در فرم الزامی نیست. می‌توانید برای نوع ملک، معامله و موقعیت پنهان مقدار پیش‌فرض تعیین کنید.</Typography>
            <Stack gap={1} component="section" aria-label="فیلدهای پیش‌فرض">
                <Typography fontWeight={700}>فیلدهای پیش‌فرض</Typography>
                {builtinFields(kind, section, propertyType).map(([id, title]) =>
                    <BuiltinEditor key={`${kind}:${propertyType}:${id}`} kind={kind} id={id} label={title} shared={propertyType === '*'}
                        value={effective[id] || {}} local={scope.builtins?.[id]}
                        onChange={change => update({builtins: {...scope.builtins, [id]: {...scope.builtins?.[id], ...change}}})}
                        onReset={() => update({builtins: Object.fromEntries(
                            Object.entries(scope.builtins || {}).filter(([key]) => key !== id))})}/>)}
            </Stack>
            <Stack gap={2} component="section" aria-label="فیلدهای اختصاصی">
                <Typography fontWeight={700}>فیلدهای اختصاصی</Typography>
                {propertyType !== '*' && (config[kind]?.['*']?.fields || []).some(field => field.section === section) &&
                    <Typography variant="body2" color="text.secondary">فیلدهای مشترک این مرحله را در «همهٔ انواع ملک» ویرایش کنید.</Typography>}
                {fields.filter(field => field.section === section).map(field => {
                    const options = ['select', 'multiselect'].includes(field.type)
                    return <Paper variant="outlined" sx={{p: 2}} key={field.id}><Stack gap={2}>
                        <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
                            <TextField label="عنوان فیلد" fullWidth value={field.label} inputProps={{maxLength: 80}}
                                onChange={event => editField(field.id, {label: event.target.value})}/>
                            <TextField select label="نوع ورودی" fullWidth value={field.type} onChange={event => {
                                const type = event.target.value as TechnicalFieldKind
                                editField(field.id, {type, options: ['select', 'multiselect'].includes(type) ? field.options : []})
                            }}>
                                {Object.entries(TECHNICAL_FIELD_TYPES).map(([type, label]) =>
                                    <MenuItem key={type} value={type}>{label}</MenuItem>)}
                            </TextField>
                        </Stack>
                        {options && <TextField label="گزینه‌ها" value={field.options.join('\n')} multiline minRows={2}
                            helperText="هر گزینه را در یک خط بنویسید." onChange={event =>
                                editField(field.id, {options: event.target.value.split('\n')})}/>}
                        <TextField label="راهنمای ورودی" value={field.hint} inputProps={{maxLength: 200}}
                            onChange={event => editField(field.id, {hint: event.target.value})}/>
                        {['integer', 'decimal', 'range', 'currency'].includes(field.type) &&
                            <TextField label="واحد نمایشی" value={field.unit} inputProps={{maxLength: 24}}
                                placeholder={field.type === 'currency' ? 'تومان' : undefined}
                                onChange={event => editField(field.id, {unit: event.target.value})}/>}
                        <TextField select label="مرحلهٔ نمایش" value={field.section}
                            onChange={event => editField(field.id, {section: event.target.value as FormSection})}>
                            {Object.entries(details).map(([id, title]) => <MenuItem key={id} value={id}>{title}</MenuItem>)}
                        </TextField>
                        <Button sx={{alignSelf: 'flex-start'}} color="error"
                            onClick={() => update({fields: fields.filter(item => item.id !== field.id)})}>حذف فیلد</Button>
                    </Stack></Paper>
                })}
                <Button variant="outlined" startIcon={<AddRoundedIcon/>} sx={{alignSelf: 'flex-start'}}
                    disabled={fields.length >= 30} onClick={() => update({fields: [...fields, createField(section)]})}>افزودن فیلد</Button>
            </Stack>
        </Stack>
    </Paper>
}
