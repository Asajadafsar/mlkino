import {useEffect, useState} from 'react'
import api from '../../Core/Request'

type Place = {id: number | string; name: string; district?: string}

export function usePlaces(level: string, params: Record<string, string | undefined>, enabled = true) {
    const [state, setState] = useState<{key: string; rows: Place[]; error: string}>()
    const key = JSON.stringify({level, ...params})
    useEffect(() => {
        if (!enabled) return
        const controller = new AbortController()
        api.get('locations/', {params: JSON.parse(key), signal: controller.signal}).then(response => {
            if (!controller.signal.aborted) {
                const results = response.data?.data?.results
                setState({key, rows: Array.isArray(results) ? results : [], error: ''})
            }
        }).catch(() => {
            if (!controller.signal.aborted) setState({key, rows: [], error: 'دریافت فهرست مکان‌ها انجام نشد.'})
        })
        return () => controller.abort()
    }, [key, enabled])
    return enabled && state?.key === key ? state : {rows: [], error: ''}
}
