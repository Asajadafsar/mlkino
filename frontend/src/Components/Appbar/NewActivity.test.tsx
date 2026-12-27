import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {configureStore} from '@reduxjs/toolkit'
import {Provider} from 'react-redux'
import {MemoryRouter, useLocation} from 'react-router-dom'
import {ThemeProvider, createTheme} from '@mui/material'
import roleReducer, {setRole, UserRole} from '../../redux/RoleSlice'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {SETTINGS_DEFAULTS} from '../../Pages/Settings/defaults'
import NewActivity from './NewActivity'

jest.mock('../../Core/PanelSettingsContext', () => ({usePanelSettings: jest.fn()}))

let features: Record<string, boolean>
const theme = createTheme()
beforeEach(() => {
    features = {...SETTINGS_DEFAULTS.features}
    ;(usePanelSettings as jest.Mock).mockImplementation(() => ({settings: {...SETTINGS_DEFAULTS, features}}))
})

function Location() {
    const location = useLocation()
    return <output data-testid="location">{location.pathname}</output>
}

function show(role: UserRole | null = UserRole.USER, permissions: Record<string, boolean> = {}) {
    const store = configureStore({reducer: {role: roleReducer}})
    if (role) store.dispatch(setRole(role))
    const view = (values = permissions) => <Provider store={store}><ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={['/requests/123']}><NewActivity permissions={values}/><Location/></MemoryRouter>
    </ThemeProvider></Provider>
    const rendered = render(view())
    return {...rendered, store, refresh: (values = permissions) => rendered.rerender(view(values))}
}

test('ordinary users can create a request from a nested page without receiving user management access', async () => {
    show()
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    expect(await screen.findByRole('menuitem', {name: /ثبت درخواست/})).toBeVisible()
    expect(screen.getByRole('menuitem', {name: /ثبت فایل/})).toBeVisible()
    expect(screen.queryByRole('menuitem', {name: /کاربر جدید/})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', {name: /ثبت درخواست/}))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/requests\/create$/)
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
})

test.each(['files', 'fileCreation'])('ordinary users still receive the request option when %s is disabled', async key => {
    features[key] = false
    show()
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    expect(await screen.findByRole('menuitem', {name: /ثبت درخواست/})).toBeVisible()
    expect(screen.queryByRole('menuitem', {name: /ثبت فایل/})).not.toBeInTheDocument()
})

test('a user with only owner submission available can navigate to that existing flow', async () => {
    features.requests = false
    show()
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    fireEvent.click(await screen.findByRole('menuitem', {name: /ثبت فایل/}))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/files\/create$/)
    expect(screen.queryByRole('menuitem', {name: /ثبت درخواست/})).not.toBeInTheDocument()
})

test.each([UserRole.USER, UserRole.AGENCY, UserRole.EXPERT])('the empty create trigger is hidden for %s when no creation feature is available', role => {
    features.files = false; features.requests = false
    show(role)
    expect(screen.queryByRole('button', {name: 'ایجاد جدید'})).not.toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

test('no role receives no create trigger while authentication is loading', () => {
    show(null)
    expect(screen.queryByRole('button', {name: 'ایجاد جدید'})).not.toBeInTheDocument()
})

test.each<[Record<string, boolean>, string, string]>([
    [{can_manage_files: false, can_manage_requests: true}, 'ثبت درخواست', 'ثبت فایل'],
    [{can_manage_files: true, can_manage_requests: false}, 'ثبت فایل', 'ثبت درخواست'],
])('expert options respect independent office permissions %j', async (permissions, offered, hidden) => {
    show(UserRole.EXPERT, permissions)
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    expect(await screen.findByRole('menuitem', {name: new RegExp(offered)})).toBeVisible()
    expect(screen.queryByRole('menuitem', {name: new RegExp(hidden)})).not.toBeInTheDocument()
})

test('an expert denied both permissions has no create trigger', () => {
    show(UserRole.EXPERT, {can_manage_files: false, can_manage_requests: false})
    expect(screen.queryByRole('button', {name: 'ایجاد جدید'})).not.toBeInTheDocument()
})

test('superadmin retains only user management in this menu', async () => {
    show(UserRole.SUPERADMIN)
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    fireEvent.click(await screen.findByRole('menuitem', {name: /کاربر جدید/}))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/users\/user\/create$/)
    expect(screen.queryByRole('menuitem', {name: /ثبت فایل|ثبت درخواست/})).not.toBeInTheDocument()
})

test('switching from management to an ordinary role closes the menu and removes management actions', async () => {
    const app = show(UserRole.SUPERADMIN)
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    await screen.findByRole('menuitem', {name: /کاربر جدید/})
    act(() => {app.store.dispatch(setRole(UserRole.USER))})
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    expect(await screen.findByRole('menuitem', {name: /ثبت درخواست/})).toBeVisible()
    expect(screen.queryByRole('menuitem', {name: /کاربر جدید/})).not.toBeInTheDocument()
})

test('disabling all options closes the open menu and restoring them does not reopen a stale anchor', async () => {
    const app = show()
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    await screen.findByRole('menu')
    features = {...features, files: false, requests: false}
    app.refresh()
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', {name: 'ایجاد جدید'})).not.toBeInTheDocument()
    features = {...features, requests: true}
    app.refresh()
    expect(screen.getByRole('button', {name: 'ایجاد جدید'})).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    expect(await screen.findByRole('menuitem', {name: /ثبت درخواست/})).toBeVisible()
})
