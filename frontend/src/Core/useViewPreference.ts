import {useCallback, useEffect, useMemo, useState} from 'react'

function read<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
    try {
        for (const prefix of ['view-mode:', 'viewMode:']) {
            const value = window.localStorage.getItem(prefix + key)
            if (value !== null && allowed.includes(value as T)) return value as T
        }
    } catch { /* Storage restrictions must not prevent choosing a layout. */ }
    return fallback
}

/** Each page has its own preference. Temporary navigation can opt out of saving. */
export function useViewPreference<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
    const optionsKey = JSON.stringify(allowed)
    const options = useMemo<readonly T[]>(() => JSON.parse(optionsKey), [optionsKey])
    const [state, setState] = useState(() => ({key, value: read(key, fallback, options)}))
    const value = state.key === key && options.includes(state.value) ? state.value : read(key, fallback, options)
    useEffect(() => {setState({key, value: read(key, fallback, options)})}, [key, fallback, options])
    const select = useCallback((next: T, persist = true) => {
        if (!options.includes(next)) return
        setState({key, value: next})
        if (persist) {
            try {window.localStorage.setItem('view-mode:' + key, next)} catch { /* Keep the current selection usable. */ }
        }
    }, [key, options])
    return [value, select] as const
}
