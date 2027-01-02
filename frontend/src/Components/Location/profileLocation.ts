import {useContext} from 'react'
import {useSearchParams, type NavigateOptions} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {geographyLevels, type GeographyLevel} from './useGeographyFilters'

export type LocationValues = Partial<Record<GeographyLevel, string>>

export const clearLocation = {province:'', county:'', city:'', district:'', neighborhood:''}

export function useProfileLocation(): LocationValues {
    const {user} = useContext(CurrentUserContext)
    const location = user.location_defaults
    return location?.province && location.city ? location : {}
}

export function isProfileCity(values: Pick<LocationValues, 'city' | 'province'>, profile: LocationValues) {
    return Boolean(profile.city && values.city === profile.city && values.province === profile.province)
}

export function defaultLocationQuery(query: URLSearchParams, defaults: LocationValues) {
    if (!defaults.city || query.has('allCities') || geographyLevels.some(key => query.has(key))) return query
    const next = new URLSearchParams(query)
    for (const key of geographyLevels) {
        const value = defaults[key]
        if (value) next.set(key, value)
    }
    return next
}

export function useProfileLocationQuery() {
    const [query, setQuery] = useSearchParams()
    const defaults = useProfileLocation()
    return [defaultLocationQuery(query, defaults), (next: URLSearchParams, options?: NavigateOptions) => {
        if (defaults.city && !geographyLevels.some(key => next.get(key))) next.set('allCities', '1')
        else next.delete('allCities')
        setQuery(next, options)
    }] as const
}

export function recordLocation(defaults: LocationValues, request: boolean) {
    if (!defaults.city) return {}
    return {
        ...defaults,
        ...(request ? {
            district: defaults.district ? [defaults.district] : [],
            neighborhood: defaults.neighborhood ? [defaults.neighborhood] : [],
        } : {}),
    }
}
