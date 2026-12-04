import {useState} from 'react'
import {Button, Checkbox, FormControlLabel, FormGroup, MenuItem, Paper, Stack, TextField, Typography} from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import {TECHNICAL_FIELD_TYPES, type TechnicalFieldConfig, type TechnicalFieldDefinition, type TechnicalFieldKind} from '../../Core/TechnicalFieldTypes'
import {PROPERTY_TYPE_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import {fileTechnicalBuiltins} from '../../Components/PropertyRecordForm/steps/FileTechnicalFields'
import type {PanelSettingsState, SettingsSetter} from './types'

export function prepareTechnicalFields(config: TechnicalFieldConfig): TechnicalFieldConfig {
    return Object.fromEntries(Object.entries(config).map(([type, rules]) => [type, {
        ...rules,
        fields: rules.fields.map(field => ({
            ...field, label: field.label.trim(), options: field.options.map(option => option.trim()).filter(Boolean),
        })),
    }]))
}

function createField(): TechnicalFieldDefinition {
    const bytes = crypto.getRandomValues(new Uint8Array(8))
    const id = 'field_' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    return {id, label: '', type: 'text', options: []}
}

export default function TechnicalFieldSettings({settings, setSettings}: {settings: PanelSettingsState; setSettings: SettingsSetter}) {
    const [propertyType, setPropertyType] = useState(PROPERTY_TYPE_OPTIONS[0])
    const rules = settings.technicalFields.config[propertyType] || {hiddenBuiltins: [], fields: []}
    const update = (changes: Partial<typeof rules>) => setSettings(previous => {
        const config = previous.technicalFields.config
        const current = config[propertyType] || {hiddenBuiltins: [], fields: []}
        return {...previous, technicalFields: {config: {...config, [propertyType]: {...current, ...changes}}}}
    })
    const changeField = (id: string, changes: Partial<TechnicalFieldDefinition>) =>
        update({fields: rules.fields.map(field => field.id === id ? {...field, ...changes} : field)})

    return <Paper variant="outlined" sx={{p: {xs: 2, sm: 3}, borderRadius: 3}}>
        <Stack gap={2.5}>
            <Typography component="h2" variant="h6" fontWeight={800}>فیلدهای اطلاعات فنی ملک</Typography>
            <TextField select label="نوع ملک" value={propertyType} onChange={event => setPropertyType(event.target.value)} fullWidth>
                {PROPERTY_TYPE_OPTIONS.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
            </TextField>
            <Stack gap={1} component="section" aria-label="فیلدهای پیش‌فرض">
                <Typography fontWeight={700}>فیلدهای پیش‌فرض</Typography>
                <FormGroup row>
                    {fileTechnicalBuiltins(propertyType).map(([key, label]) =>
                        <FormControlLabel key={key} label={label} control={<Checkbox checked={!rules.hiddenBuiltins.includes(key)}
                            onChange={(_, checked) => update({hiddenBuiltins: checked
                                ? rules.hiddenBuiltins.filter(item => item !== key) : [...rules.hiddenBuiltins, key]})}/>}/>)}
                </FormGroup>
            </Stack>
            <Stack gap={2} component="section" aria-label="فیلدهای اختصاصی">
                <Typography fontWeight={700}>فیلدهای اختصاصی</Typography>
                {rules.fields.map(field => {
                    const hasOptions = field.type === 'select' || field.type === 'multiselect'
                    return <Paper variant="outlined" sx={{p: 2}} key={field.id}><Stack gap={2}>
                        <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
                            <TextField label="عنوان فیلد" fullWidth value={field.label} inputProps={{maxLength: 80}}
                                onChange={event => changeField(field.id, {label: event.target.value})}/>
                            <TextField select label="نوع پاسخ" fullWidth value={field.type}
                                onChange={event => {
                                    const type = event.target.value as TechnicalFieldKind
                                    changeField(field.id, {type, options: ['select', 'multiselect'].includes(type) ? field.options : []})
                                }}>
                                {Object.entries(TECHNICAL_FIELD_TYPES).map(([type, label]) =>
                                    <MenuItem key={type} value={type}>{label}</MenuItem>)}
                            </TextField>
                        </Stack>
                        {hasOptions && <TextField label="گزینه‌ها" value={field.options.join('\n')} multiline minRows={2}
                            helperText="هر گزینه را در یک خط بنویسید." onChange={event =>
                                changeField(field.id, {options: event.target.value.split('\n')})}/>}
                        <Button sx={{alignSelf: 'flex-start'}} color="error"
                            onClick={() => update({fields: rules.fields.filter(item => item.id !== field.id)})}>حذف فیلد</Button>
                    </Stack></Paper>
                })}
                <Button variant="outlined" startIcon={<AddRoundedIcon/>} sx={{alignSelf: 'flex-start'}}
                    disabled={rules.fields.length >= 30} onClick={() => update({fields: [...rules.fields, createField()]})}>افزودن فیلد</Button>
            </Stack>
            <Typography color="text.secondary" variant="body2">فیلدهای پنهان یا حذف‌شده در فرم این نوع ملک نمایش داده نمی‌شوند. اطلاعات ثبت‌شدهٔ فایل‌های قبلی حفظ می‌شود.</Typography>
        </Stack>
    </Paper>
}
