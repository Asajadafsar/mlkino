import {Checkbox, FormControlLabel, FormGroup, FormLabel, MenuItem, Stack, TextField, Typography} from '@mui/material'
import type {TechnicalFieldDefinition, TechnicalFieldValue} from '../../../Core/TechnicalFieldTypes'
import {latinDigits} from '../../../Core/PersianDate'
import DatePickerFilter from '../../Filter/DatePicker'
import type {ModeStepProps} from '../types'

function TechnicalInput({field, value, onChange}: {
    field: TechnicalFieldDefinition
    value: TechnicalFieldValue
    onChange: (value: TechnicalFieldValue) => void
}) {
    const text = typeof value === 'string' || typeof value === 'number' ? String(value) : ''
    const choices = field.options.map(item => item.trim())
    const unit = field.unit?.trim() || (field.type === 'currency' ? 'تومان' : '')
    const label = unit ? `${field.label} (${unit})` : field.label
    if (field.type === 'multiselect') {
        const selected = Array.isArray(value) ? value.filter(item => choices.includes(item)) : []
        return <FormGroup row role="group" aria-label={label}>
            <FormLabel sx={{width: '100%'}}>{label}</FormLabel>
            {choices.map(option => <FormControlLabel key={option} label={option}
                control={<Checkbox checked={selected.includes(option)} onChange={(_, checked) =>
                    onChange(checked ? [...selected, option] : selected.filter(item => item !== option))}/>}/>)}
            {field.hint && <Typography variant="caption" sx={{width: '100%'}}>{field.hint}</Typography>}
        </FormGroup>
    }
    if (field.type === 'boolean' || field.type === 'select') {
        const boolean = field.type === 'boolean'
        const options = boolean ? ['true', 'false'] : choices
        const selected = typeof value === 'boolean' ? String(value) : text
        return <TextField fullWidth select label={label} helperText={field.hint} value={options.includes(selected) ? selected : ''}
            onChange={event => {
                const choice = event.target.value
                onChange(boolean && choice ? choice === 'true' : choice)
            }}>
            <MenuItem value="">انتخاب نشده</MenuItem>
            {options.map(option => <MenuItem key={option} value={option}>
                {boolean ? (option === 'true' ? 'بله' : 'خیر') : option}
            </MenuItem>)}
        </TextField>
    }
    if (field.type === 'date') {
        return <Stack gap={0.5}>
            <DatePickerFilter mode="controlled" item={{label}} value={text || null} onChange={date => onChange(date || '')}/>
            {field.hint && <Typography variant="caption" color="text.secondary">{field.hint}</Typography>}
        </Stack>
    }
    if (field.type === 'range') {
        const bounds = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
        return <Stack gap={1} role="group" aria-label={label}>
            <Stack direction={{xs: 'column', sm: 'row'}} gap={1}>
            <TextField fullWidth label={`حداقل ${label}`} value={bounds.min ?? ''} inputProps={{inputMode: 'decimal'}}
                onChange={event => onChange({...bounds, min: latinDigits(event.target.value)})}/>
            <TextField fullWidth label={`حداکثر ${label}`} value={bounds.max ?? ''} inputProps={{inputMode: 'decimal'}}
                onChange={event => onChange({...bounds, max: latinDigits(event.target.value)})}/>
            </Stack>
            {field.hint && <Typography variant="caption" color="text.secondary">{field.hint}</Typography>}
        </Stack>
    }
    const numeric = ['integer', 'decimal', 'currency', 'nationalCode'].includes(field.type)
    const nationalCode = field.type === 'nationalCode'
    return <TextField fullWidth label={label} helperText={field.hint} value={text} multiline={field.type === 'textarea'}
        minRows={field.type === 'textarea' ? 3 : undefined}
        inputProps={numeric ? {inputMode: field.type === 'decimal' ? 'decimal' : 'numeric', maxLength: nationalCode ? 10 : 24}
            : {maxLength: field.type === 'textarea' ? 2000 : 250}}
        onChange={event => {
            const value = numeric ? latinDigits(event.target.value) : event.target.value
            onChange(nationalCode ? value.replace(/[^0-9]/g, '').slice(0, 10) : value)
        }}/>
}

export default function CustomTechnicalFields({fields, property, setProperty}: Pick<ModeStepProps, 'property' | 'setProperty'> & {
    fields: TechnicalFieldDefinition[]
}) {
    if (!fields.length) return null
    const propertyType = property.propertyType
    const drafts = property.technicalCustomInput?.[propertyType] || {}
    return <Stack gap={2} component="section" aria-label="فیلدهای اختصاصی فرم">
        {fields.map(field => {
            const saved = property.technicalCustom?.[field.id]
            const value = drafts[field.id] ?? (saved?.type === field.type && (saved.propertyType === propertyType || saved.propertyType === '*') ? saved.value : '')
            return <TechnicalInput key={field.id} field={field} value={value} onChange={next => setProperty(previous => ({
                ...previous,
                technicalCustomInput: {
                    ...previous.technicalCustomInput,
                    [propertyType]: {...previous.technicalCustomInput?.[propertyType], [field.id]: next},
                },
            }))}/>
        })}
    </Stack>
}
