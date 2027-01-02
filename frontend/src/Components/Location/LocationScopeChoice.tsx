import {Button, Stack, Typography} from '@mui/material'
import {clearLocation, isProfileCity, useProfileLocation, type LocationValues} from './profileLocation'

export function LocationScopeChoice({values, onChange}: {
    values: Pick<LocationValues, 'city' | 'province'>
    onChange: (location: Record<string, string>) => void
}) {
    const profile = useProfileLocation()
    if (!profile.city) return null
    const isDefault = isProfileCity(values, profile)

    return <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{gridColumn:'1 / -1'}}>
        <Typography variant="body2">{isDefault ? `شهر پیش‌فرض: ${profile.city}` : values.city || 'شهرهای دیگر'}</Typography>
        <Button type="button" size="small" variant="outlined"
            onClick={() => onChange(isDefault ? clearLocation : {...clearLocation, ...profile})}>
            {isDefault ? 'شهرهای دیگر' : 'استفاده از موقعیت پیش‌فرض'}
        </Button>
    </Stack>
}
