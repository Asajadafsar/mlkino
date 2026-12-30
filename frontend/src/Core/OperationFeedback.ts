import type {AxiosInstance, AxiosRequestConfig} from 'axios'
import {apiErrorMessage} from './ApiError'

type Notify = (message: string, level: 'success' | 'error') => void

function isAction(config?: AxiosRequestConfig) {
    if (!config || !/^(post|patch|put|delete)$/i.test(config.method || '')) return false
    const base = (config.baseURL || window.location.origin).replace(/\/$/, '') + '/'
    try {
        const path = new URL(config.url || '', base).pathname.replace(/^\/api\//, '/')
        return /^\/(panel|accounts)\//.test(path) &&
            !/^\/accounts\/(csrf|token|session|logout)(\/|$)/.test(path) &&
            !/^\/panel\/chats\/\d+\/read\/?$/.test(path) &&
            !/^\/panel\/locations\/geocode\/?$/.test(path) &&
            !/\/advertisements\/\d+\/(status|quote)\/?$/.test(path)
    } catch {
        return false
    }
}

export function installOperationFeedback(api: AxiosInstance, notify: Notify) {
    const seen = new WeakSet<object>()
    return api.interceptors.response.use(response => {
        if (isAction(response.config) && !seen.has(response)) {
            seen.add(response)
            const message = response.data?.message
            notify(typeof message === 'string' && /[\u0600-\u06ff]/.test(message) ? message : 'عملیات با موفقیت انجام شد.', 'success')
        }
        return response
    }, error => {
        if (error?.code !== 'ERR_CANCELED' && isAction(error?.config) && !seen.has(error)) {
            seen.add(error)
            const fallback = 'عملیات انجام نشد. دوباره تلاش کنید.'
            const message = apiErrorMessage(error, fallback)
            notify(/[\u0600-\u06ff]/.test(message) ? message : fallback, 'error')
        }
        return Promise.reject(error)
    })
}
