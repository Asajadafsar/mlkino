import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import ContactsWorkspace, {LegacyContactRoute} from './ContactsWorkspace'
import api from '../../Core/Request'

jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn()}}))
jest.mock('../Files/FileCard', () => ({__esModule: true, default: ({file, handlers}: any) => <button onClick={() => handlers.onView(file)}>{file.title}</button>}))
const owner = {id: 1, name: 'مریم احمدی', phone: '09121112233', roles: ['owner', 'landlord'], file_count: 2, request_count: 0, contract_count: 1, property_count: 2, city: 'تهران'}
const tenant = {id: 2, name: 'علی رضایی', phone: '09121114455', roles: ['buyer', 'tenant'], file_count: 1, request_count: 1, contract_count: 1, property_count: 2}
const list = (results: Array<typeof owner | typeof tenant> = [owner], total = results.length) => ({results, total_results: total, page_size: 24, group_counts: {owners: 1, customers: 1}})
const details = {contact: tenant, results: [
    {property: {id: 8, kind: 'file', title: 'آپارتمان خریداری‌شده'}, roles: [], direct: false, contracts: [{id: 9, status: 'نهایی', contract_type: 'فروش'}]},
    {property: {id: 10, kind: 'request', title: 'درخواست اجاره آپارتمان', city: 'تهران'}, roles: ['tenant'], direct: true, contracts: [{id: 11, status: 'لغو شده', contract_type: 'رهن و اجاره'}]},
], total_results: 2, page_size: 12}
function Location() {const location = useLocation(); return <output data-testid="location">{location.pathname}{location.search}</output>}
function show(path = '/crm/owners') {
    return render(<MemoryRouter initialEntries={[path]}><Location/><Routes>
        <Route path="/crm/:group" element={<ContactsWorkspace/>}/>
        <Route path="/owners/:id" element={<LegacyContactRoute group="owners"/>}/>
        <Route path="/landlord-tenant/tenants/:id" element={<LegacyContactRoute group="customers"/>}/>
        <Route path="/files" element={<div>جزئیات فایل اصلی</div>}/>
    </Routes></MemoryRouter>)
}
beforeEach(() => {
    jest.clearAllMocks()
    ;(api.get as jest.Mock).mockImplementation(async (path, config) => ({data: {data: path.includes('/properties/') ? details : config.params.group === 'customers' ? list([tenant]) : list()}}))
})

test('one shared page groups owner/landlord and buyer/tenant without duplicating cards', async () => {
    show()
    const card = await screen.findByRole('button', {name: 'ملک‌های مرتبط با مریم احمدی'})
    expect(screen.getAllByRole('button', {name: 'ملک‌های مرتبط با مریم احمدی'})).toHaveLength(1)
    expect(within(card).getByText('مالک')).toBeVisible()
    expect(within(card).getByText('موجر')).toBeVisible()
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('tab', {name: /متقاضیان ملک/}))
    expect(await screen.findByRole('button', {name: 'ملک‌های مرتبط با علی رضایی'})).toBeVisible()
    expect(screen.getByTestId('location')).toHaveTextContent('/crm/customers')
    expect(api.get).toHaveBeenLastCalledWith('workflows/contacts/', expect.objectContaining({params: expect.objectContaining({group: 'customers'})}))
})

test('selecting a contact loads its actual property and contract relationships', async () => {
    show('/crm/customers')
    fireEvent.click(await screen.findByRole('button', {name: 'ملک‌های مرتبط با علی رضایی'}))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('آپارتمان خریداری‌شده')).toBeVisible()
    expect(within(dialog).getByText('نهایی')).toBeVisible()
    expect(within(dialog).getByText('لغو شده')).toBeVisible()
    expect(within(dialog).getByRole('link', {name: 'مشاهدهٔ درخواست'})).toHaveAttribute('href', '/requests/10')
    expect(within(dialog).getByRole('link', {name: /قرارداد ۹/})).toHaveAttribute('href', '/contracts/9')
    expect(api.get).toHaveBeenCalledWith('workflows/contacts/2/properties/', expect.objectContaining({params: {page: 1, page_size: 12}}))
    fireEvent.click(within(dialog).getByRole('button', {name: 'آپارتمان خریداری‌شده'}))
    expect(screen.getByTestId('location')).toHaveTextContent('/files?demo=0&detail=8')
})

test('closing a contact ignores a late property response', async () => {
    let finish!: (value: any) => void
    ;(api.get as jest.Mock).mockImplementation((path) => path.includes('/properties/') ? new Promise(resolve => {finish = resolve}) : Promise.resolve({data: {data: list()}}))
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'ملک‌های مرتبط با مریم احمدی'}))
    fireEvent.click(screen.getByRole('button', {name: 'بستن ملک‌های مرتبط'}))
    await act(async () => {finish({data: {data: details}})})
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).not.toHaveTextContent('contact=')
})

test('a late response from the previous group cannot replace the active group', async () => {
    let finish!: (value: any) => void
    ;(api.get as jest.Mock).mockImplementation((_, config) => config.params.group === 'owners' ? new Promise(resolve => {finish = resolve}) : Promise.resolve({data: {data: list([tenant])}}))
    show()
    fireEvent.click(screen.getByRole('tab', {name: /متقاضیان ملک/}))
    await screen.findByRole('button', {name: 'ملک‌های مرتبط با علی رضایی'})
    await act(async () => {finish({data: {data: list()}})})
    expect(screen.queryByRole('button', {name: 'ملک‌های مرتبط با مریم احمدی'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'ملک‌های مرتبط با علی رضایی'})).toBeVisible()
})

test('failed property loading offers retry without showing another contact records', async () => {
    let failed = false
    ;(api.get as jest.Mock).mockImplementation(async path => {
        if (path.includes('/properties/')) {if (!failed) {failed = true; throw Error('دریافت ناموفق')} return {data: {data: details}}}
        return {data: {data: list([tenant])}}
    })
    await act(async () => {show('/crm/customers?contact=2')})
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('alert')
    fireEvent.click(within(dialog).getByRole('button', {name: 'تلاش مجدد'}))
    expect(await within(dialog).findByText('آپارتمان خریداری‌شده')).toBeVisible()
})

test('empty related properties have an explicit state and no invented properties', async () => {
    ;(api.get as jest.Mock).mockImplementation(async path => ({data: {data: path.includes('/properties/') ? {...details, results: [], total_results: 0} : list([tenant])}}))
    await act(async () => {show('/crm/customers?contact=2')})
    expect(await screen.findByText('ملک مرتبطی برای نمایش وجود ندارد')).toBeVisible()
    expect(screen.queryByText('آپارتمان خریداری‌شده')).not.toBeInTheDocument()
})

test.each([['/owners/1', '/crm/owners?contact=1'], ['/landlord-tenant/tenants/2', '/crm/customers?contact=2']])('legacy detail %s keeps the selected contact', async (path, destination) => {
    show(path)
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(destination))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('آپارتمان خریداری‌شده')).toBeVisible()
})
