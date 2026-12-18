import {selectView} from '../../../testUtils/selectView'
import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {UserDirectory} from '../../User/UserDirectory'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {DataProvider} from '../../../Core/DataProvider'
import api from '../../../Core/Request'

jest.mock('../../../Core/DataProvider', () => ({DataProvider: {get: jest.fn()}}))
jest.mock('../../../Core/Request', () => ({__esModule: true, default: {get: jest.fn(), delete: jest.fn()}}))
jest.mock('../../../Components/Impersonation/ImpersonateButton', () => ({ImpersonateButton: ({target}: any) => <button data-target={target.id}>ورود مدیریتی</button>}))
const expert = {id: 10, role: 'expert', full_name: 'سارا احمدی', phone: '09120000000', avatar: 'https://example.com/avatar.png', province: 'تهران', city: 'تهران', account_status: 'active', account_status_display: 'فعال', is_active: true, date_joined: '2026-10-10T10:00:00Z', expert_profile: {expert_code: 'E-10', job_title: 'کارشناس فروش', specialties: ['فروش آپارتمان', 'املاک تجاری', 'مشارکت در ساخت'], experience_years: 5}}
function show(viewerRole = 'agency', role: 'expert' | 'user' = 'expert') {
    return render(<CurrentUserContext.Provider value={{user: {id: 9, role: viewerRole} as any, setUser: jest.fn()}}><MemoryRouter><UserDirectory role={role}/></MemoryRouter></CurrentUserContext.Provider>)
}
beforeEach(() => {
    jest.clearAllMocks()
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {results: [expert], total_results: 1}})
    ;(api.get as jest.Mock).mockResolvedValue({data: {data: expert}})
    ;(api.delete as jest.Mock).mockResolvedValue({data: {}})
})
afterEach(() => jest.restoreAllMocks())

test('expert card preserves the scoped list, actual profile data and existing edit route', async () => {
    show()
    const card = await screen.findByRole('article', {name: 'سارا احمدی'})
    expect(within(card).getByRole('img', {name: 'سارا احمدی'})).toHaveAttribute('src', expert.avatar)
    expect(within(card).getByText('کارشناس فروش')).toBeVisible()
    expect(within(card).getByText('۵ سال سابقه')).toBeVisible()
    expect(within(card).getByText('E-10')).toBeVisible()
    expect(within(card).getByRole('link', {name: 'تماس با سارا احمدی'})).toHaveAttribute('href', 'tel:09120000000')
    expect(within(card).getByRole('link', {name: 'مشاهده و ویرایش پرونده'})).toHaveAttribute('href', '/users/expert/10')
    expect(DataProvider.get).toHaveBeenCalledWith(expect.stringContaining('users/?group=expert'))
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'false')
})

test('profile and additional specialties open the existing real profile dialog', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'مشاهدهٔ همهٔ تخصص‌های سارا احمدی'}))
    const dialog = await screen.findByRole('dialog', {name: /پروفایل کاربر/})
    expect(await within(dialog).findByText('مشارکت در ساخت', {exact: false})).toBeVisible()
    expect(api.get).toHaveBeenCalledWith('users/10/', expect.objectContaining({signal: expect.anything()}))
    fireEvent.click(within(dialog).getByRole('button', {name: 'بستن'}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('management actions are disclosed without starting impersonation or ending membership', async () => {
    show()
    const more = await screen.findByRole('button', {name: 'اقدامات بیشتر سارا احمدی'})
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', {name: 'پایان همکاری'})).not.toBeInTheDocument()
    fireEvent.click(more)
    expect(await screen.findByRole('button', {name: 'ورود مدیریتی'})).toHaveAttribute('data-target', '10')
    expect(screen.getByRole('button', {name: 'پایان همکاری'})).toBeVisible()
    expect(api.delete).not.toHaveBeenCalled()
})

test('cancelled collaboration confirmation never deletes membership', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(false)
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'اقدامات بیشتر سارا احمدی'}))
    fireEvent.click(await screen.findByRole('button', {name: 'پایان همکاری'}))
    expect(window.confirm).toHaveBeenCalled()
    expect(api.delete).not.toHaveBeenCalled()
})

test('confirmed end of collaboration uses the same endpoint and refreshes the scoped list', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    ;(DataProvider.get as jest.Mock).mockResolvedValueOnce({data: {results: [expert], total_results: 1}}).mockResolvedValue({data: {results: [], total_results: 0}})
    show()
    fireEvent.click(await screen.findByRole('button', {name: 'اقدامات بیشتر سارا احمدی'}))
    const end = await screen.findByRole('button', {name: 'پایان همکاری'})
    await act(async () => {fireEvent.click(end)})
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('users/10/'))
    expect(await screen.findByText('هنوز کارشناسی ثبت نشده است.')).toBeVisible()
})

test('inactive expert cannot enter a managed session and missing profile values are not invented', async () => {
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {results: [{...expert, is_active: false, account_status: 'inactive', account_status_display: 'غیرفعال', expert_profile: {}, date_joined: ''}], total_results: 1}})
    show()
    const card = await screen.findByRole('article', {name: 'سارا احمدی'})
    expect(within(card).getByText('غیرفعال')).toBeVisible()
    expect(within(card).queryByText(/سال سابقه/)).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', {name: 'اقدامات بیشتر سارا احمدی'}))
    expect(screen.queryByRole('button', {name: 'ورود مدیریتی'})).not.toBeInTheDocument()
})

test('switching list view retains the correct expert actions without refetching all users', async () => {
    show('superadmin')
    await screen.findByRole('article', {name: 'سارا احمدی'})
    selectView('نمای لیستی')
    expect(screen.getByRole('button', {name: 'انتخاب نوع نمایش'})).toHaveTextContent('نمای لیستی')
    fireEvent.click(screen.getByRole('button', {name: 'اقدامات بیشتر سارا احمدی'}))
    expect(await screen.findByRole('button', {name: 'ورود مدیریتی'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'پایان همکاری'})).not.toBeInTheDocument()
    expect(DataProvider.get).toHaveBeenCalledTimes(1)
})

test('non-expert directory keeps its own existing card and route', async () => {
    show('superadmin', 'user')
    await screen.findByText('سارا احمدی')
    expect(screen.getByRole('link', {name: 'مشاهده و ویرایش پرونده'})).toHaveAttribute('href', '/users/user/10')
    expect(screen.queryByRole('button', {name: 'اقدامات بیشتر سارا احمدی'})).not.toBeInTheDocument()
})

test('shared clear removes expert search and status while retaining the selected layout', async () => {
    localStorage.setItem('view-mode:users:expert', 'list')
    show()
    await screen.findByRole('article', {name: 'سارا احمدی'})
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'جستجوی کارشناس'}), {target: {value: 'سارا'}})
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'وضعیت حساب'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: 'غیرفعال'}))
    fireEvent.click(screen.getByRole('button', {name: 'پاک‌کردن فیلترها'}))
    expect(screen.getByRole('textbox', {name: 'جستجوی کارشناس'})).toHaveValue('')
    expect(screen.getByRole('combobox', {name: 'وضعیت حساب'})).toHaveTextContent('همه وضعیت‌ها')
    expect(screen.getByRole('button', {name: 'انتخاب نوع نمایش'})).toHaveTextContent('نمای لیستی')
    expect(localStorage.getItem('view-mode:users:expert')).toBe('list')
})

test('header refresh reloads the same filtered expert list and retains layout and search', async () => {
    localStorage.setItem('view-mode:users:expert', 'list')
    show()
    await screen.findByRole('article', {name: 'سارا احمدی'})
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'جستجوی کارشناس'}), {target: {value: 'سارا'}})
    await waitFor(() => expect(screen.getByRole('button', {name: 'بازخوانی'})).toBeEnabled())
    const calls = (DataProvider.get as jest.Mock).mock.calls.length
    const query = (DataProvider.get as jest.Mock).mock.calls[calls - 1][0]
    expect(decodeURIComponent(query)).toContain('search=سارا')
    fireEvent.click(screen.getByRole('button', {name: 'بازخوانی'}))
    await waitFor(() => expect(DataProvider.get).toHaveBeenCalledTimes(calls + 1))
    expect((DataProvider.get as jest.Mock).mock.calls[calls][0]).toBe(query)
    expect(screen.getByRole('textbox', {name: 'جستجوی کارشناس'})).toHaveValue('سارا')
    expect(screen.getByRole('button', {name: 'انتخاب نوع نمایش'})).toHaveTextContent('نمای لیستی')
    expect(localStorage.getItem('view-mode:users:expert')).toBe('list')
})
