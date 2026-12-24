import '@testing-library/jest-dom'
import {useLayoutEffect} from 'react'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {Link, MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {DataProvider} from '../../Core/DataProvider'
import api from '../../Core/Request'
import {SETTINGS_DEFAULTS} from '../Settings/defaults'
import {RecordCreateRoute} from './RecordCreateRoute'

jest.mock('react-redux', () => ({...jest.requireActual('react-redux'), useDispatch: () => jest.fn()}))
jest.mock('../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))
jest.mock('../../Core/DataProvider', () => ({DataProvider: {post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), post: jest.fn(), patch: jest.fn()}}))
jest.mock('../../Components/Location/OfficeMap', () => ({OfficeMap: () => <div>نقشه ملک</div>}))

type Snapshot = {path: string; step: string | null; propertyType?: string; province?: string}
function BeforePaint({snapshots}: {snapshots: Snapshot[]}) {
    const {pathname} = useLocation()
    useLayoutEffect(() => {
        snapshots.push({path: pathname,
            step: document.querySelector('.record-workflow [aria-current="step"]')?.getAttribute('aria-label') || null,
            propertyType: document.querySelector<HTMLInputElement>('[data-record-field="propertyType"] input')?.value,
            province: document.querySelector<HTMLInputElement>('[data-record-field="province"] input')?.value})
    }, [pathname, snapshots])
    return null
}
function show(role: string, initial = '/files/create') {
    const snapshots: Snapshot[] = []
    render(<MemoryRouter initialEntries={[initial]}>
        <CurrentUserContext.Provider value={{user: {id: 42, role, first_name: 'مالک', last_name: 'آزمایشی', phone: '09120000000'} as any, setUser: jest.fn()}}>
            <nav aria-label="تغییر فرم"><Link to="/files/create">فرم فایل</Link><Link to="/requests/create">فرم درخواست</Link><Link to="/owners-requests/create">فرم مالک</Link><Link to="/files">فهرست</Link></nav>
            <Routes>
                <Route path="/files/create" element={<RecordCreateRoute kind="file"/>}/>
                <Route path="/requests/create" element={<RecordCreateRoute kind="request"/>}/>
                <Route path="/owners-requests/create" element={<RecordCreateRoute kind="owner"/>}/>
                <Route path="/files" element={<p>فهرست فایل‌ها</p>}/>
            </Routes>
            <BeforePaint snapshots={snapshots}/>
        </CurrentUserContext.Provider>
    </MemoryRouter>)
    return snapshots
}
function chooseType() {
    fireEvent.click(screen.getByRole('button', {name: 'رهن و اجاره', exact: true}))
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'نوع ملک (الزامی)'}))
    fireEvent.click(screen.getByRole('option', {name: 'آپارتمان'}))
}
async function choosePlace(label: string) {
    fireEvent.keyDown(screen.getByRole('combobox', {name: new RegExp('^' + label)}), {key: 'ArrowDown'})
    fireEvent.click(await screen.findByRole('option', {name: 'قم'}, {timeout: 3000}))
}
function expectFresh(snapshots: Snapshot[]) {
    expect(snapshots[snapshots.length - 1]).toEqual(expect.objectContaining({step: 'مرحله 1: نوع معامله', propertyType: undefined, province: undefined}))
    expect(screen.getByRole('heading', {name: 'نوع معامله', level: 2})).toBeVisible()
    expect(screen.getByRole('button', {name: 'رهن و اجاره', exact: true})).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText('آپارتمان')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'فروش', exact: true}))
    expect(document.querySelector('[data-record-field="propertyType"] input')).toHaveValue('')
    expect(screen.getByRole('combobox', {name: /^استان/})).toHaveValue('')
    expect(screen.getByRole('combobox', {name: /^شهرستان/})).toBeDisabled()
    expect(screen.getByRole('combobox', {name: /^شهر(?: \*)?$/})).toBeDisabled()
    expect(screen.queryByText('متراژ را وارد کنید.')).not.toBeInTheDocument()
}
beforeEach(() => {
    jest.clearAllMocks()
    ;(usePanelSettings as jest.Mock).mockReturnValue({settings: SETTINGS_DEFAULTS})
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: {results: [{id: 1, name: 'قم'}]}}})
    ;(api.post as jest.Mock).mockResolvedValue({data: {data: {id: 99}}})
})

test.each(['agency', 'expert', 'user'])('%s starts a clean request before paint after entering a file', async role => {
    const snapshots = show(role)
    chooseType()
    await choosePlace('استان')
    await choosePlace('شهرستان')
    await choosePlace('شهر(?: \\*)?$')
    fireEvent.change(screen.getByRole('textbox', {name: 'آدرس (الزامی)'}), {target: {value: 'نشانی خصوصی فرم قبلی'}})
    fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
    expect(screen.getByRole('heading', {name: 'اطلاعات مالی', level: 2})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: /^مرحله \d+: مرور و ثبت$/}))
    fireEvent.click(screen.getByRole('link', {name: 'فرم درخواست'}))
    expectFresh(snapshots)
    expect(DataProvider.post).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
})

test.each(['agency', 'expert', 'user'])('%s does not carry request choices back into a file', async role => {
    const snapshots = show(role, '/requests/create')
    chooseType()
    await choosePlace('استان')
    fireEvent.click(screen.getByRole('link', {name: 'فرم فایل'}))
    expectFresh(snapshots)
    expect(screen.getByRole('textbox', {name: 'آدرس (الزامی)'})).toHaveValue('')
})

test('ordinary re-renders and previous/next steps preserve the active draft', async () => {
    show('agency')
    chooseType()
    await choosePlace('استان')
    await choosePlace('شهرستان')
    await choosePlace('شهر(?: \\*)?$')
    fireEvent.change(screen.getByRole('textbox', {name: 'آدرس (الزامی)'}), {target: {value: 'نشانی حفظ‌شده'}})
    fireEvent.click(screen.getByRole('button', {name: 'مرحلهٔ بعد'}))
    fireEvent.click(screen.getByRole('button', {name: 'بازگشت به مرحلهٔ قبل'}))
    expect(screen.getByRole('textbox', {name: 'آدرس (الزامی)'})).toHaveValue('نشانی حفظ‌شده')
    expect(screen.getByRole('combobox', {name: /^استان/})).toHaveValue('قم')
    expect(document.querySelector('[data-record-field="propertyType"] input')).toHaveValue('آپارتمان')
})

test('leaving a form for its list starts a new session when it is opened again', () => {
    const snapshots = show('agency')
    chooseType()
    fireEvent.click(screen.getByRole('link', {name: 'فهرست'}))
    fireEvent.click(screen.getByRole('link', {name: 'فرم فایل'}))
    expectFresh(snapshots)
})

test('owner routes do not reuse a saved draft id or its notice from the other owner entry', async () => {
    const snapshots = show('user')
    chooseType()
    fireEvent.click(screen.getByRole('button', {name: 'ذخیره پیش‌نویس'}))
    await screen.findByText('پیش‌نویس روی حساب شما ذخیره شد.')
    expect(api.post).toHaveBeenCalledWith('workflows/owner-submissions/', expect.objectContaining({ownerName: 'مالک آزمایشی', ownerPhone: '09120000000'}))
    fireEvent.click(screen.getByRole('link', {name: 'فرم مالک'}))
    expectFresh(snapshots)
    expect(screen.queryByText('پیش‌نویس روی حساب شما ذخیره شد.')).not.toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'نوع ملک (الزامی)'}))
    fireEvent.click(screen.getByRole('option', {name: 'آپارتمان'}))
    fireEvent.click(screen.getByRole('button', {name: 'ذخیره پیش‌نویس'}))
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2))
    expect(api.patch).not.toHaveBeenCalled()
})
