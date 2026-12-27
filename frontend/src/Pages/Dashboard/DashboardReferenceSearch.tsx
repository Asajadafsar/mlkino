import {useId} from 'react'
import {latinDigits} from '../../Core/PersianDate'
import {propertySortOptions} from './propertyBrowse'
import {propertyTechnicalFields} from '../../Components/PropertyRecordForm/steps/FileTechnicalFields'
import {geographyEnabled, geographyLabels, geographyLevels, geographyPatch, useGeographyFilters} from '../../Components/Location/useGeographyFilters'
import {Accordion, AccordionDetails, AccordionSummary, Alert, Autocomplete, Button, Checkbox, FormControl, FormControlLabel, FormGroup, FormLabel, InputAdornment, ToggleButton, ToggleButtonGroup, Typography} from '@mui/material'
import SearchRounded from '@mui/icons-material/SearchRounded'
import HomeOutlined from '@mui/icons-material/HomeOutlined'
import PlaceOutlined from '@mui/icons-material/PlaceOutlined'
import SquareFoot from '@mui/icons-material/SquareFoot'
import LayersOutlined from '@mui/icons-material/LayersOutlined'
import StarOutline from '@mui/icons-material/StarOutline'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import {BUILD_YEAR_OPTIONS, AD_AMENITIES_OPTIONS, PROPERTY_TYPE_OPTIONS, STATUS_OPTIONS, LAND_USE_OPTIONS, DOCUMENT_TYPE_OPTIONS, HEATING_OPTIONS, COOLING_OPTIONS, FLOORING_OPTIONS, FACADE_OPTIONS, DIRECTION_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import {SearchFieldGroup, SearchMultiSelect, SearchOptionsPaper, SearchSelect, SearchTextField, SearchOption} from './DashboardSearchControls'
import type {SearchValues} from './DashboardSearch'
import type {ReportOption} from './ReportFilters'

const displayNumber = (value: string) => /^\d+$/.test(value) ? Number(value).toLocaleString('fa-IR', {useGrouping: false}) : value
const choices = (values: readonly string[]): SearchOption[] => values.map(value => ({value, label: displayNumber(value)}))
const digits = (value: string) => latinDigits(value).replace(/[^0-9]/g, '')

export default function DashboardReferenceSearch({values, onChange, onSearch, offices = [], localArea = false, allowOffice = false, formId, hideActions = false}: {
    offices?: ReportOption[]; values: SearchValues; onChange: (value: SearchValues) => void; onSearch: () => void;
    localArea?: boolean; allowOffice?: boolean; formId?: string; hideActions?: boolean;
}) {
    const fieldId = useId()
    const {options, error} = useGeographyFilters(values)
    const set = (key: string, value: string) => {
        const next = {...values, [key]: value}
        if (key === 'propertyType') {
            next.landUse = ''
            for (const name of Object.keys(next)) if (name.startsWith('technical.')) delete next[name]
        }
        onChange(next)
    }
    const select = (key: string, label: string, options: readonly string[]) => <SearchSelect label={label}
        value={values[key] || ''} options={choices(options)} onChange={value => set(key, value)}/>
    const range = (prefix: string, label: string) => <FormControl component="fieldset" className="dash-search-range">
        <FormLabel component="legend">{label}{prefix === 'price' ? ' (تومان)' : ' (متر مربع)'}</FormLabel>
        <div>{['From', 'To'].map((suffix, index) => <SearchTextField key={suffix} label={index ? 'حداکثر' : 'حداقل'} placeholder={index ? 'بدون محدودیت' : 'از صفر'}
            value={values[prefix + suffix] || ''} onChange={event => set(prefix + suffix, digits(event.target.value))}
            inputProps={{inputMode: 'numeric', 'aria-label': label + ' ' + (index ? 'تا' : 'از') + (prefix === 'price' ? ' (تومان)' : '')}}/>)}</div>
    </FormControl>
    const toggle = (value: string, checked: boolean) => {
        const selected = (values.amenities || '').split('|').filter(Boolean)
        set('amenities', (checked ? Array.from(new Set([...selected, value])) : selected.filter(item => item !== value)).join('|'))
    }
    const technical = propertyTechnicalFields(values.propertyType || '')
    const commonAmenities = ['آسانسور', 'انباری', 'بالکن']

    return <form id={formId} className="dash-reference-search" onSubmit={event => {event.preventDefault(); onSearch()}}>
        <FormControl component="fieldset" className="dash-search-contract">
            <FormLabel component="legend">نوع معامله</FormLabel>
            <ToggleButtonGroup exclusive size="small" value={values.contractType || null} aria-label="نوع معامله"
                onChange={(_, value) => set('contractType', value || '')}>
                {[['فروش', 'خرید و فروش'], ['رهن و اجاره', 'رهن و اجاره'], ['پیش‌فروش', 'پیش‌فروش']].map(([value, label]) =>
                    <ToggleButton key={value} value={value} type="button">{label}</ToggleButton>)}
            </ToggleButtonGroup>
        </FormControl>
        <SearchFieldGroup title="ملک و محدوده جستجو" icon={<PlaceOutlined/>}>
            <SearchTextField label="کد ملک" placeholder="مثلاً MLK-00002 یا ۰۰۰۰۲" value={values.recordId || ''}
                onChange={event => set('recordId', latinDigits(event.target.value))} inputProps={{inputMode: 'text', dir: 'ltr'}}
                InputProps={{startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small"/></InputAdornment>}}/>
            {select('propertyType', 'نوع ملک', PROPERTY_TYPE_OPTIONS)}
            <SearchSelect label="نوع نتیجه" placeholder="فایل و درخواست" value={values.resultKind || ''} onChange={value => set('resultKind', value)}
                options={[{value: '', label: 'فایل و درخواست'}, {value: 'files', label: 'فقط فایل'}, {value: 'requests', label: 'فقط درخواست'}]}/>
            {geographyLevels.filter(level => !localArea || level === 'district').map(level => <Autocomplete key={level} className="dash-search-choice"
                options={options[level] || []} disabled={!geographyEnabled(level, values)} value={values[level] || null}
                PaperComponent={SearchOptionsPaper} clearText="پاک‌کردن انتخاب" openText="بازکردن گزینه‌ها" closeText="بستن گزینه‌ها" noOptionsText="موردی پیدا نشد"
                onChange={(_, value) => onChange({...values, ...geographyPatch(level, value || ''), office: ''})}
                renderInput={params => <SearchTextField {...params} label={geographyLabels[level]} placeholder={'انتخاب ' + geographyLabels[level]}
                    inputProps={{...params.inputProps, 'aria-label': geographyLabels[level]}}/>}/>)}
            {values.propertyType === 'زمین' && select('landUse', 'کاربری زمین', LAND_USE_OPTIONS)}
            {allowOffice && <SearchSelect label="دفتر املاک" value={values.office || ''} onChange={value => set('office', value)}
                options={offices.map(office => ({value: String(office.id), label: office.name}))}/>}
            <SearchSelect label="مرتب‌سازی نتایج" value={values.sort || 'newest'} onChange={value => set('sort', value || 'newest')}
                options={propertySortOptions.map(([value, label]) => ({value, label}))}/>
        </SearchFieldGroup>
        {error && <Alert severity="warning">{error}</Alert>}
        {localArea && !values.city && <Alert severity="info">برای انتخاب منطقه، شهر دفتر یا پروفایل باید ثبت شده باشد.</Alert>}
        <SearchFieldGroup title="متراژ و قیمت" icon={<SquareFoot/>} className="dash-search-ranges">
            {range('area', 'متراژ')}{range('price', 'قیمت')}
        </SearchFieldGroup>
        <SearchFieldGroup title="جزئیات ساختمان" icon={<HomeOutlined/>}>
            {([['totalFloor', 'تعداد کل طبقات'], ['floor', 'شماره طبقه']] as const).map(([key, label]) => <SearchTextField key={key} label={label}
                placeholder={key === 'floor' ? 'مثلاً ۲ یا ۱-' : 'مثلاً ۵'} value={values[key] || ''}
                onChange={event => set(key, (key === 'floor' && /^[-−]/.test(event.target.value) ? '-' : '') + digits(event.target.value))}
                inputProps={{inputMode: key === 'floor' ? 'text' : 'numeric'}}/>)}
            {select('roomCount', 'تعداد اتاق', ['0', '1', '2', '3', '4', '5', '6'])}
            {select('buildYear', 'سال ساخت', BUILD_YEAR_OPTIONS)}
            {select('status', 'وضعیت ملک', STATUS_OPTIONS)}
        </SearchFieldGroup>
        <Accordion className="dash-search-accordion" disableGutters elevation={0}>
            <AccordionSummary id={fieldId+'-extra-title'} aria-controls={fieldId+'-extra-content'} expandIcon={<ExpandMoreRounded/>}><LayersOutlined/><Typography component="h3">مشخصات فنی بیشتر</Typography></AccordionSummary>
            <AccordionDetails><div className="dash-search-fields">{([
                ['documentType', 'نوع سند', DOCUMENT_TYPE_OPTIONS], ['heating', 'گرمایش', HEATING_OPTIONS],
                ['cooling', 'سرمایش', COOLING_OPTIONS], ['flooring', 'کف‌پوش', FLOORING_OPTIONS],
                ['facade', 'نما', FACADE_OPTIONS], ['direction', 'جهت', DIRECTION_OPTIONS],
            ] as const).map(([key, label, options]) => <div key={key}>{select(key, label, options)}</div>)}</div></AccordionDetails>
        </Accordion>
        {technical.length > 0 && <Accordion className="dash-search-accordion" disableGutters elevation={0}>
            <AccordionSummary id={fieldId+'-technical-title'} aria-controls={fieldId+'-technical-content'} expandIcon={<ExpandMoreRounded/>}><HomeOutlined/><Typography component="h3">فیلترهای نوع ملک انتخاب‌شده</Typography></AccordionSummary>
            <AccordionDetails><div className="dash-search-fields">{technical.filter(([key]) => !['direction', 'totalFloor', 'roomCount', 'facade'].includes(key)).map(([key, label, kind, options]) => {
                const name = 'technical.' + key
                return kind === 'boolean' ? <SearchSelect key={key} label={label} value={values[name] || ''} onChange={value => set(name, value)}
                    options={[{value: 'true', label: 'دارد / بله'}, {value: 'false', label: 'ندارد / خیر'}]}/>
                    : options ? <div key={key}>{select(name, label, options)}</div>
                        : <SearchTextField key={key} label={label} placeholder="مقدار را وارد کنید" value={values[name] || ''}
                            onChange={event => set(name, digits(event.target.value))} inputProps={{inputMode: 'numeric'}}/>
            })}
                <SearchMultiSelect label="انشعابات" options={['آب', 'برق', 'گاز', ...(values.propertyType === 'باغ ویلا' ? [] : ['تلفن', 'فاضلاب'])]}
                    value={(values['technical.utilities'] || '').split('|').filter(Boolean)} onChange={items => set('technical.utilities', items.join('|'))}/>
            </div></AccordionDetails>
        </Accordion>}
        <SearchFieldGroup title="امکانات ملک" icon={<StarOutline/>} className="dash-search-amenities">
            <SearchMultiSelect label="امکانات" placeholder="انتخاب امکانات بیشتر" options={AD_AMENITIES_OPTIONS.filter(value => !commonAmenities.includes(value))}
                value={(values.amenities || '').split('|').filter(value => value && !commonAmenities.includes(value))}
                onChange={selected => set('amenities', [...(values.amenities || '').split('|').filter(item => commonAmenities.includes(item)), ...selected].join('|'))}/>
            <FormControl component="fieldset"><FormLabel component="legend">امکانات پرکاربرد</FormLabel><FormGroup row>
                {commonAmenities.map(value => <FormControlLabel key={value} label={value}
                    control={<Checkbox size="small" checked={(values.amenities || '').split('|').includes(value)} onChange={(_, checked) => toggle(value, checked)}/>}/>)}
            </FormGroup></FormControl>
        </SearchFieldGroup>
        {!hideActions && <footer><Button variant="contained" type="submit" startIcon={<SearchRounded/>}>جستجوی ملک</Button></footer>}
    </form>
}
