import '@testing-library/jest-dom'
import {act, fireEvent, render, screen} from '@testing-library/react'
import * as L from 'leaflet'
import api from '../../Core/Request'
import {OfficeMap} from './OfficeMap'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))
jest.mock('leaflet', () => {
    const map = {setView: jest.fn().mockReturnThis(), on: jest.fn().mockReturnThis(), flyTo: jest.fn(), invalidateSize: jest.fn(), remove: jest.fn()}
    const marker = {addTo: jest.fn().mockReturnThis(), on: jest.fn().mockReturnThis(), setLatLng: jest.fn(), remove: jest.fn()}
    return {map: jest.fn(() => map), marker: jest.fn(() => marker), divIcon: jest.fn(), latLng: jest.fn((latitude, longitude) => ({latitude, longitude})), control: {zoom: jest.fn(() => ({addTo: jest.fn()}))}, tileLayer: jest.fn(() => ({on: jest.fn().mockReturnThis(), addTo: jest.fn()}))}
})
const address = {city: 'قم', province: 'قم', office_address: 'کوچه ۱۰۴ پلاک ۷'}
async function lookup() {await act(async () => {jest.advanceTimersByTime(800)})}
beforeEach(() => {
    jest.useFakeTimers();jest.clearAllMocks()
    ;(L.map as jest.Mock).mockReturnValue({setView: jest.fn().mockReturnThis(), on: jest.fn().mockReturnThis(), flyTo: jest.fn(), invalidateSize: jest.fn(), remove: jest.fn()})
    ;(L.marker as jest.Mock).mockReturnValue({addTo: jest.fn().mockReturnThis(), on: jest.fn().mockReturnThis(), setLatLng: jest.fn(), remove: jest.fn()})
    ;(L.latLng as jest.Mock).mockImplementation((latitude, longitude) => ({latitude, longitude}))
    ;(L.control.zoom as jest.Mock).mockReturnValue({addTo: jest.fn()})
    ;(L.tileLayer as unknown as jest.Mock).mockReturnValue({on: jest.fn().mockReturnThis(), addTo: jest.fn()})
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: []}}})
})
afterEach(() => {jest.useRealTimers()})

test('a missing property address has an inline property-specific warning', async () => {
    ;(api.post as jest.Mock).mockRejectedValue({response: {status: 404, data: {message: 'نشانی دقیق روی نقشه پیدا نشد؛ محل دفتر را با لمس نقشه مشخص کنید.'}}})
    render(<OfficeMap value={address} onChange={jest.fn()} placeLabel="ملک"/>)
    await lookup()
    expect(screen.getByRole('alert')).toHaveTextContent('محل ملک را با لمس نقشه مشخص کنید')
    expect(screen.queryByText(/محل دفتر/)).not.toBeInTheDocument()
})
test('manual selection wins over a delayed lookup failure', async () => {
    let reject!: (reason: unknown) => void
    ;(api.post as jest.Mock).mockReturnValue(new Promise((_, no) => {reject = no}))
    const change = jest.fn()
    render(<OfficeMap value={address} onChange={change} placeLabel="ملک"/>)
    await lookup()
    const map = (L.map as jest.Mock).mock.results[0].value
    const onClick = map.on.mock.calls.find(([event]: [string]) => event === 'click')[1]
    act(() => onClick({latlng: {lat: 34.64, lng: 50.87}}))
    await act(async () => {reject({response: {status: 404}})})
    expect(change).toHaveBeenCalledWith(expect.objectContaining({latitude: 34.64, longitude: 50.87}))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('موقعیت انتخاب شد و همراه مشخصات ملک ذخیره می‌شود.')).toBeVisible()
})
test('an explicit retry does not cause later address edits to overwrite an existing point', async () => {
    ;(api.post as jest.Mock).mockResolvedValue({data: {data: {latitude: 34.65, longitude: 50.88}}})
    const value = {...address, latitude: 34.64, longitude: 50.87}
    const change = jest.fn(), view = render(<OfficeMap value={value} onChange={change} placeLabel="ملک"/>)
    await lookup();expect(api.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'یافتن دوباره از روی نشانی'}))
    await lookup();expect(api.post).toHaveBeenCalledTimes(1)
    view.rerender(<OfficeMap value={{...value, office_address: 'نشانی اصلاح‌شده'}} onChange={change} placeLabel="ملک"/>)
    await lookup();expect(api.post).toHaveBeenCalledTimes(1)
})
test('rejects invalid provider coordinates without reporting a selected location', async () => {
    ;(api.post as jest.Mock).mockResolvedValue({data: {data: {latitude: NaN, longitude: 50.87}}})
    const change = jest.fn()
    render(<OfficeMap value={address} onChange={change} placeLabel="ملک"/>)
    await lookup()
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('موقعیت ملک باید داخل محدوده ایران باشد')
    expect(screen.queryByText('موقعیت ملک از روی نشانی پیدا شد.')).not.toBeInTheDocument()
})
test('geolocation failure describes the property and keeps an existing point', () => {
    Object.defineProperty(navigator, 'geolocation', {configurable: true, value: {getCurrentPosition: (_: unknown, failure: () => void) => failure()}})
    const change = jest.fn()
    render(<OfficeMap value={{...address, latitude: 34.64, longitude: 50.87}} onChange={change} placeLabel="ملک"/>)
    fireEvent.click(screen.getByRole('button', {name: 'موقعیت فعلی من'}))
    expect(screen.getByRole('alert')).toHaveTextContent('محل ملک را روی نقشه انتخاب کنید')
    expect(change).not.toHaveBeenCalled()
})
