import '@testing-library/jest-dom'
import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {Provider} from 'react-redux'
import {configureStore} from '@reduxjs/toolkit'
import roleReducer, {setRole, UserRole} from '../../../redux/RoleSlice'
import NewActivity from '../../../Components/Appbar/NewActivity'
import {CreateFormRoute} from '../../Home/CreateFormRoute'
import {UsersCreate} from './UsersCreate'
import {DataProvider} from '../../../Core/DataProvider'

jest.mock('../../../Core/PanelSettingsContext', () => ({usePanelSettings: () => ({settings: require('../../Settings/defaults').SETTINGS_DEFAULTS})}))
jest.mock('../../../Core/DataProvider', () => ({DataProvider: {post: jest.fn()}}))
function show(path = '/files/37', role = UserRole.SUPERADMIN) {
    const store = configureStore({reducer: {role: roleReducer}})
    store.dispatch(setRole(role))
    render(<Provider store={store}><MemoryRouter initialEntries={[path]}>
        <NewActivity/>
        <Routes>
            <Route path="/files/37" element={<p>جزئیات فایل</p>}/>
            <Route path="/users/user/create" element={<CreateFormRoute>{props => <UsersCreate {...props}/>}</CreateFormRoute>}/>
            <Route path="*" element={<p>مسیر فرم پیدا نشد</p>}/>
        </Routes>
    </MemoryRouter></Provider>)
}
beforeEach(() => jest.clearAllMocks())

test('the admin quick action opens an actual editable user form from a nested page', async () => {
    show()
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    fireEvent.click(await screen.findByRole('menuitem', {name: /کاربر جدید/}))
    expect(await screen.findByRole('heading', {name: 'افزودن کاربر عادی'})).toBeVisible()
    expect(screen.queryByText('مسیر فرم پیدا نشد')).not.toBeInTheDocument()
    const name = screen.getByRole('textbox', {name: /^نام\s*\*?$/})
    fireEvent.change(name, {target: {value: 'نام بررسی'}})
    expect(name).toHaveValue('نام بررسی')
    expect(screen.getByRole('textbox', {name: /شماره موبایل/})).toBeEnabled()
    expect(screen.getByLabelText(/رمز عبور اولیه/)).toBeEnabled()
    expect(DataProvider.post).not.toHaveBeenCalled()
})

test('the canonical user creation URL still opens directly', async () => {
    show('/users/user/create')
    expect(await screen.findByRole('heading', {name: 'افزودن کاربر عادی'})).toBeVisible()
})

test.each([UserRole.AGENCY, UserRole.EXPERT, UserRole.USER])('the quick action does not grant user creation to %s', async role => {
    show('/files/37', role)
    fireEvent.click(screen.getByRole('button', {name: 'ایجاد جدید'}))
    expect(screen.queryByRole('menuitem', {name: /کاربر جدید/})).not.toBeInTheDocument()
    expect(DataProvider.post).not.toHaveBeenCalled()
})
