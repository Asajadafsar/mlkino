import {Alert, Autocomplete, Box, TextField} from '@mui/material'
import type {ModeStepProps} from '../PropertyRecordForm/types'
import {CheckboxChoices} from '../PropertyRecordForm/components/CheckboxChoices'
import {asStringArray} from '../PropertyRecordForm/utils'
import {useRecordFields} from '../PropertyRecordForm/RecordFormScope'
import {usePlaces} from './usePlaces'
import {LocationScopeChoice} from './LocationScopeChoice'
import {isProfileCity, recordLocation, useProfileLocation} from './profileLocation'

export function PropertyLocationFields({property, setProperty, mode, editMode}: ModeStepProps) {
    const fields = useRecordFields()
    const showDistrict = fields.visible('district')
    const showNeighborhood = fields.visible('neighborhood')
    const common = {province: property.province, county: property.county, city: property.city}
    const profile = useProfileLocation()
    const useSavedCity = !editMode && mode !== 'ad' && isProfileCity(property, profile)
        && (!!property.county || !fields.required('county'))
    const provinces = usePlaces('province', {}, !useSavedCity)
    const counties = usePlaces('county', {province: property.province}, !useSavedCity && !!property.province)
    const cities = usePlaces('city', {province: property.province, county: property.county}, !useSavedCity && !!property.province)
    const districts = usePlaces('district', common, !!property.city && showDistrict)
    const selectedDistricts = asStringArray(property.district)
    const selectedNeighborhoods = asStringArray(property.neighborhood)
    const neighborhoods = usePlaces('neighborhood', {...common, districts: showDistrict ? selectedDistricts.join('|') : ''},
        !!property.city && showNeighborhood)
    const districtOptions = Array.from(new Set([
        ...districts.rows.map(row => row.name), ...selectedDistricts.filter(value => value !== 'همه مناطق'),
    ]))
    const neighborhoodOptions = Array.from(new Set([...neighborhoods.rows.map(row => row.name), ...selectedNeighborhoods]))
    const needsDistrict = showDistrict && !!districts.rows.length && !selectedDistricts.length
    const choice = (label: string, key: 'province' | 'county' | 'city', rows: {name: string}[], disabled: boolean) =>
        fields.visible(key) && <Autocomplete data-record-field={key} options={rows.map(row => row.name)} value={property[key] || null} disabled={disabled}
            onChange={(_, next) => setProperty(prev => ({
                ...prev, [key]: next || '',
                ...(key === 'province' ? {county: '', city: ''} : key === 'county' ? {city: ''} : {}),
                district: mode === 'request' ? [] : '', neighborhood: mode === 'request' ? [] : '',
                latitude: null, longitude: null,
            }))} noOptionsText="موردی پیدا نشد"
            renderInput={params => <TextField {...params} label={fields.label(key, label)} required={fields.required(key)}
                error={Boolean(fields.error(key))} helperText={fields.error(key) || fields.hint(key)}/>}/>
    const error = provinces.error || counties.error || cities.error || districts.error || neighborhoods.error

    return <Box>
        <Box sx={{display: 'grid', gridTemplateColumns: {xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(3,1fr)'}, gap: 2}}>
            {!editMode && mode !== 'ad' && <LocationScopeChoice values={property} onChange={location => setProperty(prev => ({
                ...prev, ...location, ...recordLocation(location, mode === 'request'),
                ...(mode === 'request' && !location.city ? {district: [], neighborhood: []} : {}),
                latitude: null, longitude: null,
            }))}/>}
            {!useSavedCity && choice('استان', 'province', provinces.rows, false)}
            {!useSavedCity && choice('شهرستان', 'county', counties.rows, !property.province)}
            {!useSavedCity && choice('شهر', 'city', cities.rows, !property.province)}
            {mode === 'request' ? <>
                {showDistrict && <CheckboxChoices label={fields.label('district', 'منطقه‌های موردنظر')}
                    options={['همه مناطق', ...districtOptions]} value={selectedDistricts}
                    disabled={!property.city || !districtOptions.length}
                    onChange={district => setProperty(prev => ({
                        ...prev, district: district.includes('همه مناطق') && !selectedDistricts.includes('همه مناطق')
                            ? ['همه مناطق'] : district.filter(value => value !== 'همه مناطق'),
                        neighborhood: selectedDistricts.every(value => district.includes(value)) ? prev.neighborhood : [],
                    }))}
                    helperText={fields.hint('district', !districts.rows.length && property.city
                        ? 'برای این شهر منطقه شهری در منبع ثبت نشده است.' : undefined)}/>}
                {showNeighborhood && <CheckboxChoices label={fields.label('neighborhood', 'محله‌های موردنظر')}
                    options={neighborhoodOptions} value={selectedNeighborhoods}
                    disabled={!property.city || needsDistrict} onChange={neighborhood => setProperty(prev => ({...prev, neighborhood}))}
                    helperText={fields.hint('neighborhood', needsDistrict ? 'ابتدا منطقه را انتخاب کنید.'
                        : !neighborhoods.rows.length && property.city ? 'محله‌ای در منبع این محدوده ثبت نشده است.' : 'چند محله را می‌توانید تیک بزنید.')}/>}
            </> : <>
                {showDistrict && <Autocomplete options={districtOptions}
                    value={selectedDistricts[0] || null} disabled={!property.city}
                    onChange={(_, district) => setProperty(prev => ({...prev, district: district || '', neighborhood: ''}))}
                    renderInput={params => <TextField {...params} label={fields.label('district', 'منطقه')}
                        helperText={fields.hint('district')}/>}/>}
                {showNeighborhood && <Autocomplete freeSolo options={neighborhoodOptions}
                    value={selectedNeighborhoods[0] || ''}
                    onInputChange={(_, neighborhood) => setProperty(prev => ({...prev, neighborhood}))}
                    renderInput={params => <TextField {...params} label={fields.label('neighborhood', 'محله')}
                        helperText={fields.hint('neighborhood')}/>}/>}
            </>}
        </Box>
        {error && <Alert severity="warning" sx={{mt: 2}}>{error}</Alert>}
    </Box>
}
