import '@testing-library/jest-dom'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {configureStore} from '@reduxjs/toolkit'
import {Provider} from 'react-redux'
import {MemoryRouter, useLocation} from 'react-router-dom'
import {ThemeProvider} from '@mui/material'
import roleReducer, {UserRole} from '../../redux/RoleSlice'
import {AppTheme} from '../../Theme'
import {AppDrawer} from './AppDrawer'
import {useRealtime} from '../../Core/RealtimeContext'
import {canAccessUserRoute} from '../../Core/AccessControl'

jest.mock('../../Core/RealtimeContext', () => ({useRealtime: jest.fn()}))

function Location() { return <output data-testid="current-route">{useLocation().pathname}</output> }
function show(path = '/dashboard', collapsed = false, role = UserRole.SUPERADMIN) {
    const store = configureStore({reducer: {role: roleReducer}, preloadedState: {role: {role}}})
    return render(<Provider store={store}><ThemeProvider theme={AppTheme}><MemoryRouter initialEntries={[path]}><AppDrawer collapsed={collapsed} setSelectedTitle={() => {}} drawerOpen setDrawerOpen={() => {}}/><Location/></MemoryRouter></ThemeProvider></Provider>)
}
beforeEach(() => {
    localStorage.clear()
    ;(useRealtime as jest.Mock).mockReturnValue({pendingRoleReviews: 0})
})

test('reference groups start closed, persist expansion and keep the destination selectable', () => {
    show()
    const group = screen.getByRole('button', {name: 'فایل و درخواست'})
    expect(group).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', {name: 'فایل‌های ملکی'})).not.toBeInTheDocument()
    fireEvent.click(group)
    expect(group).toHaveAttribute('aria-expanded', 'true')
    expect(JSON.parse(localStorage.getItem('mlkino:drawer-groups')!)).toContain('estate')
    fireEvent.click(screen.getByRole('button', {name: 'فایل‌های ملکی'}))
    expect(screen.getByTestId('current-route')).toHaveTextContent('/files')
    expect(screen.getByRole('button', {name: 'فایل‌های ملکی'})).toHaveAttribute('aria-current', 'page')
})

test('opening a nested page expands its parent even with malformed saved preferences', () => {
    localStorage.setItem('mlkino:drawer-groups', '{}')
    show('/files/create')
    expect(screen.getByRole('button', {name: 'فایل و درخواست'})).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', {name: 'فایل‌های ملکی'})).toHaveAttribute('aria-current', 'page')
})

test('opening another group closes the previous one and clicking the open group closes it', () => {
    show()
    const estate = screen.getByRole('button', {name: 'فایل و درخواست'})
    const management = screen.getByRole('button', {name: 'مدیریت دفتر'})
    fireEvent.click(estate)
    fireEvent.click(management)
    expect(estate).toHaveAttribute('aria-expanded', 'false')
    expect(management).toHaveAttribute('aria-expanded', 'true')
    expect(JSON.parse(localStorage.getItem('mlkino:drawer-groups')!)).toEqual(['management'])
    fireEvent.click(management)
    expect(management).toHaveAttribute('aria-expanded', 'false')
    expect(JSON.parse(localStorage.getItem('mlkino:drawer-groups')!)).toEqual([])
})

test('legacy saved groups restore only the last available group and retain that choice after remount', () => {
    localStorage.setItem('mlkino:drawer-groups', JSON.stringify(['estate', 17, 'management', 'unknown']))
    const view = show()
    expect(screen.getByRole('button', {name: 'فایل و درخواست'})).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', {name: 'مدیریت دفتر'})).toHaveAttribute('aria-expanded', 'true')
    expect(JSON.parse(localStorage.getItem('mlkino:drawer-groups')!)).toEqual(['management'])
    view.unmount()
    show()
    expect(screen.getByRole('button', {name: 'فایل و درخواست'})).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', {name: 'مدیریت دفتر'})).toHaveAttribute('aria-expanded', 'true')
})

test('a direct nested destination takes precedence over another saved group', () => {
    localStorage.setItem('mlkino:drawer-groups', JSON.stringify(['management', 'account']))
    show('/files/create')
    expect(screen.getByRole('button', {name: 'فایل و درخواست'})).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', {name: 'مدیریت دفتر'})).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', {name: 'حساب و پشتیبانی'})).toHaveAttribute('aria-expanded', 'false')
    expect(JSON.parse(localStorage.getItem('mlkino:drawer-groups')!)).toEqual(['estate'])
})

test('support card navigates to existing support tickets', () => {
    show()
    fireEvent.click(screen.getByRole('button', {name: 'فایل و درخواست'}))
    fireEvent.click(screen.getByRole('button', {name: 'تماس با پشتیبانی'}))
    expect(screen.getByTestId('current-route')).toHaveTextContent('/tickets')
    expect(screen.getByRole('button', {name: 'حساب و پشتیبانی'})).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', {name: 'فایل و درخواست'})).toHaveAttribute('aria-expanded', 'false')
    expect(JSON.parse(localStorage.getItem('mlkino:drawer-groups')!)).toEqual(['account'])
})

test.each(Object.values(UserRole))('Divarkoob is marked as coming soon and remains navigable for %s', role => {
    show('/dashboard', false, role)
    fireEvent.click(screen.getByRole('button', {name: 'محتوا و اطلاع‌رسانی'}))
    const destination = screen.getByRole('button', {name: 'دیوارکوب'})
    expect(within(destination).getByText('به‌زودی')).toBeVisible()
    expect(destination).toHaveAttribute('aria-description', 'به‌زودی')
    fireEvent.click(destination)
    expect(screen.getByTestId('current-route')).toHaveTextContent('/advertisements')
    expect(canAccessUserRoute(role, '/advertisements')).toBe(true)
})

test('collapsed rail retains all permitted links and hides expanded support artwork', () => {
    show('/dashboard', true)
    expect(screen.queryByRole('heading', {name: 'پشتیبانی ملکینو'})).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', {name: 'بخش‌های پنل'})
    fireEvent.click(within(nav).getByRole('button', {name: 'مدیریت پلن‌ها'}))
    expect(screen.getByTestId('current-route')).toHaveTextContent('/plans')
})

test.each([
    [UserRole.SUPERADMIN, 'درخواست دفاتر'],
    [UserRole.AGENCY, 'همکاری و اشتراک دفتر'],
])('the reviewer badge is visible on the group and on the review destination for %s', (role, title) => {
    ;(useRealtime as jest.Mock).mockReturnValue({pendingRoleReviews: 2})
    show('/dashboard', false, role)
    const group = screen.getByRole('button', {name: 'مدیریت دفتر'})
    expect(group).toHaveAttribute('aria-description', '۲ درخواست در انتظار بررسی')
    expect(within(group).getByText('۲')).toBeVisible()
    fireEvent.click(group)
    const destination = screen.getByRole('button', {name: title})
    expect(destination).toHaveAttribute('aria-description', '۲ درخواست در انتظار بررسی')
    expect(within(destination).getByText('۲')).toBeVisible()
    expect(within(group).queryByText('۲')).not.toBeInTheDocument()
    fireEvent.click(destination)
    expect(screen.getByTestId('current-route')).toHaveTextContent('/role-applications')
})
