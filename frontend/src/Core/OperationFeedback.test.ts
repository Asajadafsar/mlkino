import axios, {type AxiosAdapter} from 'axios'
import {installOperationFeedback} from './OperationFeedback'

test('reports persisted operations and errors while ignoring background reads and refresh', async () => {
    const adapter: AxiosAdapter = async config => {
        if (config.url?.includes('invalid')) {
            throw Object.assign(new Error('invalid'), {
                config, response:{status:400, data:{detail:'اطلاعات دفتر معتبر نیست.'}},
            })
        }
        return {config, status:200, statusText:'OK', headers:{}, data:{message:'تغییر ذخیره شد.'}}
    }
    const api = axios.create({baseURL:'https://mlkino.com/api/panel', adapter})
    const notice = jest.fn()
    installOperationFeedback(api, notice)
    await api.get('settings/')
    await api.post('https://mlkino.com/api/accounts/token/refresh/')
    await api.post('advertisements/42/status/')
    expect(notice).not.toHaveBeenCalled()
    await api.patch('settings/', {})
    await expect(api.delete('files/invalid/')).rejects.toThrow('invalid')
    expect(notice.mock.calls).toEqual([
        ['تغییر ذخیره شد.', 'success'],
        ['اطلاعات دفتر معتبر نیست.', 'error'],
    ])
})

test.each([200, 404, 503])('automatic geocoding does not announce a saved or failed operation (%s)', async status => {
    const adapter: AxiosAdapter = async config => {
        if (status >= 400) throw Object.assign(new Error('geocode unavailable'), {config, response: {status, data: {message: 'نشانی دقیق پیدا نشد.'}}})
        return {config, status, statusText: 'OK', headers: {}, data: {data: {latitude: 34.64, longitude: 50.87}}}
    }
    const api = axios.create({baseURL: 'https://mlkino.com/api/panel', adapter})
    const notify = jest.fn()
    installOperationFeedback(api, notify)
    await api.post('locations/geocode/', {}).catch(() => undefined)
    expect(notify).not.toHaveBeenCalled()
})
