import {useEffect, useState} from 'react'
import {Alert, Autocomplete, Box, TextField} from '@mui/material'
import api from '../../Core/Request'
import type {ModeStepProps} from '../PropertyRecordForm/types'
import {CheckboxChoices} from '../PropertyRecordForm/components/CheckboxChoices'
import {asStringArray} from '../PropertyRecordForm/utils'
import {useRecordFields} from '../PropertyRecordForm/RecordFormScope'

type Place = {id: number | string; name: string; district?: string}

function usePlaces(level: string, params: Record<string, string | undefined>, enabled = true) {
    const [state, setState] = useState<{key: string; rows: Place[]; error: string}>()
    const key = JSON.stringify(params)
    useEffect(() => {
        if (!enabled) return
        const controller = new AbortController()
        api.get('locations/', {params: {level, ...JSON.parse(key)}, signal: controller.signal}).then(response => {
            if (!controller.signal.aborted) {
                const results = response.data?.data?.results
                setState({key, rows: Array.isArray(results) ? results : [], error: ''})
            }
        }).catch(() => {
            if (!controller.signal.aborted) setState({key, rows: [], error: 'دریافت فهرست مکان‌ها انجام نشد. اتصال را بررسی کنید.'})
        })
        return () => controller.abort()
    }, [level, key, enabled])
    return enabled && state?.key === key ? state : {rows: [], error: ''}
}

export function PropertyLocationFields({property, setProperty, mode}: ModeStepProps) {
    const fields = useRecordFields()
    const showDistrict = fields.visible('district')
    const showNeighborhood = fields.visible('neighborhood')
    const common = {province: property.province, county: property.county, city: property.city}
    const provinces = usePlaces('province', {})
    const counties = usePlaces('county', {province: property.province}, !!property.province)
    const cities = usePlaces('city', {province: property.province, county: property.county}, !!property.province)
    const districts = usePlaces('district', common, !!property.city && showDistrict)
    const selectedDistricts = asStringArray(property.district)
    const neighborhoods = usePlaces('neighborhood', {...common, districts: showDistrict ? selectedDistricts.join('|') : ''},
        !!property.city && showNeighborhood)
    const needsDistrict = showDistrict && !!districts.rows.length && !selectedDistricts.length
    const choice = (label: string, key: 'province' | 'county' | 'city', rows: Place[], disabled: boolean) =>
        fields.visible(key) && <Autocomplete data-record-field={key} options={rows.map(row => row.name)} value={property[key] || null} disabled={disabled}
            onChange={(_, next) => setProperty(prev => ({
                ...prev, [key]: next || '',
                ...(key === 'province' ? {county: '', city: ''} : key === 'county' ? {city: ''} : {}),
                district: mode === 'request' ? [] : '', neighborhood: mode === 'request' ? [] : '',
            }))} noOptionsText="موردی پیدا نشد"
            renderInput={params => <TextField {...params} label={fields.label(key, label)} required={fields.required(key)}
                error={Boolean(fields.error(key))} helperText={fields.error(key) || fields.hint(key)}/>}/>
    const error = provinces.error || counties.error || cities.error || districts.error || neighborhoods.error

    return <Box>
        <Box sx={{display: 'grid', gridTemplateColumns: {xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(3,1fr)'}, gap: 2}}>
            {choice('استان', 'province', provinces.rows, false)}
            {choice('شهرستان', 'county', counties.rows, !property.province)}
            {choice('شهر', 'city', cities.rows, !property.province)}
            {mode === 'request' ? <>
                {showDistrict && <CheckboxChoices label={fields.label('district', 'منطقه‌های موردنظر')}
                    options={['همه مناطق', ...districts.rows.map(row => row.name)]} value={selectedDistricts}
                    disabled={!property.city || !districts.rows.length}
                    onChange={district => setProperty(prev => ({
                        ...prev, district: district.includes('همه مناطق') && !selectedDistricts.includes('همه مناطق')
                            ? ['همه مناطق'] : district.filter(value => value !== 'همه مناطق'),
                        neighborhood: selectedDistricts.every(value => district.includes(value)) ? prev.neighborhood : [],
                    }))}
                    helperText={fields.hint('district', !districts.rows.length && property.city
                        ? 'برای این شهر منطقه شهری در منبع ثبت نشده است.' : undefined)}/>}
                {showNeighborhood && <CheckboxChoices label={fields.label('neighborhood', 'محله‌های موردنظر')}
                    options={neighborhoods.rows.map(row => row.name)} value={asStringArray(property.neighborhood)}
                    disabled={!property.city || needsDistrict} onChange={neighborhood => setProperty(prev => ({...prev, neighborhood}))}
                    helperText={fields.hint('neighborhood', needsDistrict ? 'ابتدا منطقه را انتخاب کنید.'
                        : !neighborhoods.rows.length && property.city ? 'محله‌ای در منبع این محدوده ثبت نشده است.' : 'چند محله را می‌توانید تیک بزنید.')}/>}
            </> : <>
                {showDistrict && <Autocomplete options={districts.rows.map(row => row.name)}
                    value={selectedDistricts[0] || null} disabled={!property.city}
                    onChange={(_, district) => setProperty(prev => ({...prev, district: district || '', neighborhood: ''}))}
                    renderInput={params => <TextField {...params} label={fields.label('district', 'منطقه')}
                        helperText={fields.hint('district')}/>}/>}
                {showNeighborhood && <Autocomplete freeSolo options={neighborhoods.rows.map(row => row.name)}
                    value={asStringArray(property.neighborhood)[0] || ''}
                    onInputChange={(_, neighborhood) => setProperty(prev => ({...prev, neighborhood}))}
                    renderInput={params => <TextField {...params} label={fields.label('neighborhood', 'محله')}
                        helperText={fields.hint('neighborhood')}/>}/>}
            </>}
        </Box>
        {error && <Alert severity="warning" sx={{mt: 2}}>{error}</Alert>}
    </Box>
}
