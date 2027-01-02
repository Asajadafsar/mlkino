import {geographyEnabled, geographyLabels, geographyLevels, geographyPatch, useGeographyFilters} from '../../Components/Location/useGeographyFilters'
import {LocationScopeChoice} from '../../Components/Location/LocationScopeChoice'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import type {ViewSelection} from '../../Components/Filter/ViewSelector'
import {Alert, MenuItem} from '@mui/material'
import {GATE_CONTRACT_TYPE_OPTIONS, LAND_USE_OPTIONS, PROPERTY_TYPE_OPTIONS, STATUS_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import FileInput from './FileInput'
export default function FileFilters({ values, onChange, onReset, view, onRefresh, refreshing }: {
    values: Record<string, string>;
    onChange: (patch: Record<string, string>) => void;
    onReset: () => void;
    view?: ViewSelection;
    onRefresh: () => void;
    refreshing?: boolean;
}) {
    const { options, error } = useGeographyFilters(values);
    const select = (field: string, label: string, options: string[], disabled = false, change = (value: string) => onChange({ [field]: value, ...(field === 'propertyType' ? { landUse: '' } : {}) })) => <FileInput select key={field} label={label} value={values[field] || ''} disabled={disabled} SelectProps={{ native: true }} onChange={e => change(e.target.value)}><option value="">همه</option>{Array.from(new Set([...(values[field] ? [values[field]] : []), ...options])).map(o => <option key={o} value={o}>{/^\d+$/.test(o) ? Number(o).toLocaleString('fa-IR') : o}</option>)}</FileInput>;
    const digits = (s: string) => s.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 1776 : 1632))).replace(/[^0-9]/g, '');
    const integer = (field: string, label: string, signed = false) => <FileInput label={label} value={values[field] || ''} onChange={e => { const input = e.target.value; onChange({ [field]: (signed && /^[-−]/.test(input) ? '-' : '') + digits(input) }); }} inputProps={{ inputMode: signed ? 'text' : 'numeric', maxLength: 8 }}/>;
    const range = (prefix: string, label: string) => <div className="file-filter-range"><span className="file-range-label">{label}</span><div className="file-range-inputs">{['From', 'To'].map((suffix, i) => <FileInput key={suffix} placeholder={i ? 'تا' : 'از'} value={values[prefix + suffix] || ''} onChange={e => onChange({ [prefix + suffix]: digits(e.target.value) })} inputProps={{ 'aria-label': `${i ? 'حداکثر' : 'حداقل'} ${prefix === 'price' ? 'قیمت / رهن (تومان)' : 'متراژ'}`, inputMode: 'numeric', maxLength: 17 }}/>)}</div></div>;
    return <FilterPanel onRefresh={onRefresh} refreshing={refreshing} view={view} onReset={onReset}><div className="file-filter-grid"><LocationScopeChoice values={values} onChange={onChange}/><FileInput label="جستجو در فایل‌ها" placeholder="عنوان، محله یا توضیحات…" value={values.search || ''} onChange={e => onChange({ search: e.target.value })}/><FileInput label="کد فایل" placeholder="مثلاً MLK-900001" value={values.recordId || ''} onChange={e => onChange({ recordId: digits(e.target.value) })} inputProps={{ inputMode: 'numeric' }}/>{geographyLevels.map(level => select(level, geographyLabels[level], (options[level]) || [], !geographyEnabled(level, values), value => onChange(geographyPatch(level, value))))}{select('propertyType', 'نوع ملک', PROPERTY_TYPE_OPTIONS)}{select('contractType', 'نوع فایل', [...GATE_CONTRACT_TYPE_OPTIONS])}{values.propertyType === 'زمین' && select('landUse', 'کاربری زمین', LAND_USE_OPTIONS)}{range('price', 'بازهٔ قیمت / رهن (تومان)')}{range('area', 'بازهٔ متراژ (متر مربع)')}{integer('roomCount', 'تعداد خواب')}{integer('buildYear', 'سال ساخت')}{integer('totalFloor', 'تعداد کل طبقات')}{integer('floor', 'شماره طبقه', true)}{select('status', 'وضعیت فایل', ['در انتظار بررسی', ...STATUS_OPTIONS])}<FileInput select label="نوع ثبت‌کننده" value={values.creatorRoles || ''} onChange={e => onChange({ creatorRoles: e.target.value })}><MenuItem value="">همه ثبت‌کننده‌ها</MenuItem><MenuItem value="agency">املاکی</MenuItem><MenuItem value="expert">کارشناس</MenuItem><MenuItem value="user">کاربر عادی</MenuItem></FileInput></div>{error && <Alert severity="info" sx={{ mx: 2, mb: 2 }}>{error}</Alert>}</FilterPanel>;
}
