import FileInput from '../Files/FileInput'
import {useState} from 'react'
import {Alert, Autocomplete} from '@mui/material'
import {geographyEnabled, geographyLabels, geographyLevels, geographyPatch, useGeographyFilters} from '../../Components/Location/useGeographyFilters'

export default function OfficeLocation({initial}: {initial?: Record<string, string | boolean | null>}) {
    const [values, setValues] = useState<Record<string, string>>(() =>
        Object.fromEntries(geographyLevels.map(key => [key, String(initial?.['office_' + key] || '')])))
    const {options, error} = useGeographyFilters(values)

    return <>
        <div className="onboarding-location">
            {geographyLevels.map(key => <div key={key}>
                <input type="hidden" name={'office_' + key} value={values[key] || ''}/>
                <Autocomplete freeSolo={key === 'district' || key === 'neighborhood'} size="small"
                    value={values[key] || null} options={options[key] || []}
                    disabled={!geographyEnabled(key, values)}
                    onChange={(_, value) => setValues(previous => ({...previous, ...geographyPatch(key, value || '')}))}
                    onInputChange={(_, value, reason) => {
                        if (reason === 'input' && (key === 'district' || key === 'neighborhood')) {
                            setValues(previous => ({...previous, ...geographyPatch(key, value)}))
                        }
                    }}
                    renderInput={params => <FileInput {...params} label={geographyLabels[key]} required={key !== 'county'}/>}/>
            </div>)}
        </div>
        {error && <Alert severity="error">{error}</Alert>}
    </>
}
