import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import {ThemeProvider} from '@mui/material/styles'
import {AppTheme} from '../../../Theme'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {usePanelSettings} from '../../../Core/PanelSettingsContext'
import {SETTINGS_DEFAULTS} from '../../Settings/defaults'
import {DataProvider} from '../../../Core/DataProvider'
import api from '../../../Core/Request'
import RequestDetails from './RequestDetails'
import {FollowUpsList} from '../../FollowUps/List/FollowUpsList'
import {WorkflowPage} from '../../Workflows/WorkflowPage'

jest.mock('react-redux', () => ({useDispatch: () => jest.fn()}))
jest.mock('../../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))
jest.mock('../../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn()}}))
const row = {id: 5, title: 'درخواست خرید قم', customerName: 'متقاضی درخواست', customerPhone: '09120000000', city: 'قم', contractType: 'فروش'}
function Location() {const l = useLocation(); return <output data-testid="location">{l.pathname+l.search}|{String(Boolean((l.state as {followUp?:unknown}|null)?.followUp))}</output>}
function show(role = 'agency', permissions = {}, path = '/panel/requests?detail=5', state: any = null) {
    return render(<ThemeProvider theme={AppTheme}><CurrentUserContext.Provider value={{user: {id: 7, role, permissions} as any, setUser: jest.fn()}}>
        <MemoryRouter basename="/panel" initialEntries={[{pathname: path.split('?')[0], search: path.includes('?') ? '?'+path.split('?')[1] : '', state}]}><Routes>
            <Route path="/requests" element={<RequestDetails row={row} onClose={jest.fn()} onSave={jest.fn()} onEdit={jest.fn()} manage={role !== 'superadmin'}/>}/>
            <Route path="/follow-ups" element={<FollowUpsList/>}/>
            <Route path="/offers" element={<WorkflowPage section="offers"/>}/>
            <Route path="*" element={<div>مسیر نامعتبر</div>}/>
        </Routes><Location/></MemoryRouter>
    </CurrentUserContext.Provider></ThemeProvider>)
}
beforeEach(() => {
    localStorage.clear(); jest.clearAllMocks()
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: SETTINGS_DEFAULTS})
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {results: []}})
    ;(DataProvider.post as jest.Mock).mockImplementation((_path, {data}) => Promise.resolve({data: {id: 88, ...data}}))
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: [], total_results: 0}}})
})
jest.setTimeout(25000)

test.each([['agency', 0], ['agency', 1], ['expert', 0], ['expert', 1]] as const)('%s follow-up action %s opens shared create form and posts the linked request', async (role, index) => {
    show(role)
    const link = screen.getAllByRole('link', {name: 'ثبت پیگیری'})[index]
    expect(link).toHaveAttribute('href', '/panel/follow-ups')
    fireEvent.click(link)
    const dialog = within(await screen.findByRole('dialog', {name: 'ثبت پیگیری جدید'}))
    expect(dialog.getByRole('textbox', {name: 'نام ملک'})).toHaveValue(row.title)
    expect(dialog.getByRole('textbox', {name: 'نام و نام خانوادگی'})).toHaveValue(row.customerName)
    expect(dialog.getByRole('textbox', {name: 'شماره تماس'})).toHaveValue(row.customerPhone)
    expect(dialog.getByRole('combobox', {name: 'ملک مرتبط'})).toHaveTextContent(row.title)
    expect(screen.getByTestId('location')).toHaveTextContent('/follow-ups|false')
    expect(screen.queryByText('مسیر نامعتبر')).not.toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', {name: 'ذخیره', exact: true}))
    await waitFor(() => expect(DataProvider.post).toHaveBeenCalledWith('follow-ups/', {data: expect.objectContaining({property_id: 5, file_name: row.title, full_name: row.customerName, phone_number: row.customerPhone})}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(DataProvider.post).toHaveBeenCalledTimes(1)
    expect(DataProvider.patch).not.toHaveBeenCalled()
})

test.each([['user', {}], ['expert', {can_manage_followups: false}], ['superadmin', {}]])('%s does not see a prohibited follow-up action in request details', (role, permissions) => {
    show(role as string, permissions)
    expect(screen.queryByRole('link', {name: 'ثبت پیگیری'})).not.toBeInTheDocument()
    expect(screen.getByRole('link', {name: 'مشاهده پیشنهادها'})).toHaveAttribute('href', '/panel/offers?request=5')
})

test.each(['agency', 'expert', 'user', 'superadmin'])('%s opens offers under the panel basename with the request filter', async role => {
    show(role)
    fireEvent.click(screen.getByRole('link', {name: 'مشاهده پیشنهادها'}))
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('workflows/offers/', {params: expect.objectContaining({request_id: '5'})}))
    expect(screen.getByTestId('location')).toHaveTextContent('/offers?request=5')
    expect(screen.queryByText('مسیر نامعتبر')).not.toBeInTheDocument()
})

test('feature flags hide disabled destination actions', () => {
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: {...SETTINGS_DEFAULTS, features: {...SETTINGS_DEFAULTS.features, 'follow-ups': false, offers: false}}})
    show()
    expect(screen.queryByRole('link', {name: 'ثبت پیگیری'})).not.toBeInTheDocument()
    expect(screen.queryByRole('link', {name: 'مشاهده پیشنهادها'})).not.toBeInTheDocument()
})

test.each(['user', 'expert'])('tampered navigation state cannot give %s a prohibited create form', async role => {
    show(role, {can_manage_followups: false}, '/panel/follow-ups', {followUp: {property_id: 5, file_name: row.title}})
    await waitFor(() => expect(DataProvider.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(DataProvider.post).not.toHaveBeenCalled()
})

test('cancelled navigation draft is consumed and does not reopen', async () => {
    show()
    fireEvent.click(screen.getAllByRole('link', {name: 'ثبت پیگیری'})[0])
    const dialog = within(await screen.findByRole('dialog', {name: 'ثبت پیگیری جدید'}))
    fireEvent.click(dialog.getByRole('button', {name: 'انصراف'}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).toHaveTextContent('/follow-ups|false')
    expect(DataProvider.post).not.toHaveBeenCalled()
})

test.each([0, -1, '5', {}])('ignores malformed request context %j', async property_id => {
    show('agency', {}, '/panel/follow-ups', {followUp: {property_id, file_name: row.title}})
    await waitFor(() => expect(DataProvider.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(DataProvider.post).not.toHaveBeenCalled()
})
