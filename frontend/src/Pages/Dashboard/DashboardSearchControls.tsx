import {ReactNode} from 'react'
import {Autocomplete, Checkbox, Paper, TextField, TextFieldProps} from '@mui/material'
import {createFilterOptions} from '@mui/material/Autocomplete'
import {latinDigits} from '../../Core/PersianDate'
import CheckRounded from '@mui/icons-material/CheckRounded'
import {useDashboardTheme} from './DashboardCards'
import './dashboardSearchControls.css'

export type SearchOption = {value: string; label: string}
const filterSearchOptions = createFilterOptions<SearchOption>({stringify: option => latinDigits(option.label + ' ' + option.value)})

/** Keep labels above the control, including in RTL and multi-select fields. */
export function SearchTextField({className = '', InputLabelProps, ...props}: TextFieldProps) {
    return <TextField {...props} className={'dash-search-input ' + className} fullWidth size="small"
        variant="outlined" InputLabelProps={{...InputLabelProps, shrink: true}}/>
}

function SearchOptionsPaper(props: React.HTMLAttributes<HTMLElement>) {
    const style = useDashboardTheme()
    return <Paper {...props} className={'dash-search-options ' + (props.className || '')} style={{...style, ...props.style}} elevation={0}/>
}

export function SearchSelect({label, value, options, onChange, placeholder = 'همه', disabled = false}: {
    label: string; value: string; options: SearchOption[]; onChange: (value: string) => void; placeholder?: string; disabled?: boolean;
}) {
    return <Autocomplete className="dash-search-choice" size="small" disabled={disabled}
        filterOptions={(options, state) => filterSearchOptions(options, {...state, inputValue: latinDigits(state.inputValue)})}
        options={options} value={options.find(option => option.value === value) || null}
        getOptionLabel={option => option.label} isOptionEqualToValue={(option, selected) => option.value === selected.value}
        onChange={(_, option) => onChange(option?.value || '')} PaperComponent={SearchOptionsPaper}
        clearText="پاک‌کردن انتخاب" openText="بازکردن گزینه‌ها" closeText="بستن گزینه‌ها" noOptionsText="گزینه‌ای پیدا نشد"
        renderOption={(props, option, {selected}) => <li {...props}><span>{option.label}</span>{selected && <CheckRounded fontSize="small" color="primary"/>}</li>}
        renderInput={params => <SearchTextField {...params} label={label} placeholder={placeholder}
            inputProps={{...params.inputProps, 'aria-label': label}}/>}/>
}

export function SearchMultiSelect({label, value, options, onChange, placeholder = 'انتخاب کنید'}: {
    label: string; value: string[]; options: string[]; onChange: (value: string[]) => void; placeholder?: string;
}) {
    return <Autocomplete className="dash-search-choice" multiple disableCloseOnSelect size="small"
        options={options} value={value} onChange={(_, selected) => onChange(selected)} PaperComponent={SearchOptionsPaper}
        clearText="پاک‌کردن انتخاب‌ها" openText="بازکردن گزینه‌ها" closeText="بستن گزینه‌ها" noOptionsText="گزینه‌ای پیدا نشد"
        renderOption={(props, option, {selected}) => <li {...props}><Checkbox checked={selected} size="small" tabIndex={-1} disableRipple inputProps={{'aria-hidden': true}}/><span>{option}</span></li>}
        renderInput={params => <SearchTextField {...params} label={label} placeholder={value.length ? undefined : placeholder}
            inputProps={{...params.inputProps, 'aria-label': label}}/>}/>
}

export function SearchFieldGroup({title, icon, children, className = ''}: {
    title: string; icon: ReactNode; children: ReactNode; className?: string;
}) {
    return <section className={'dash-search-group ' + className} aria-label={title}>
        <header><span>{icon}</span><h3>{title}</h3></header><div className="dash-search-fields">{children}</div>
    </section>
}

export {SearchOptionsPaper}
