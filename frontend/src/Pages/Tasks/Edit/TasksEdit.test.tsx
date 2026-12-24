import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {DataProvider} from '../../../Core/DataProvider'
import {TasksEdit} from './TasksEdit'
import {CurrentUserContext} from '../../../Core/CurrentUser'

jest.mock('../../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), delete: jest.fn()}}))
jest.mock('../../../Components/Table/EditPage', () => ({EditPage: ({children}) => <div>{children}</div>}))


test('loads task details after opening a direct link without navigation state', async () => {
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {id: 17, title: 'کار روزمره'}})
    render(<MemoryRouter initialEntries={['/tasks/17']}><Routes><Route path="/tasks/:id" element={<TasksEdit />} /></Routes></MemoryRouter>)
    expect(await screen.findByRole('heading', {name:'کار روزمره'})).toBeTruthy()
    expect(DataProvider.get).toHaveBeenCalledWith('tasks/17/')
})

test('displays request failures without crashing the page', async () => {
    ;(DataProvider.get as jest.Mock).mockRejectedValue(new Error('سرور در دسترس نیست'))
    render(<MemoryRouter initialEntries={['/tasks/17']}><Routes><Route path="/tasks/:id" element={<TasksEdit />} /></Routes></MemoryRouter>)
    expect((await screen.findByRole('alert')).textContent).toContain('سرور در دسترس نیست')
})

test('a creator can delete from the edit page and returns to the task list', async () => {
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {id: 17, title: 'کار روزمره', due_date: '2026-12-24', created_by_id: 42, can_delete: true, assignments: []}})
    ;(DataProvider.delete as jest.Mock).mockResolvedValue({data: {deleted_id: 17}})
    render(<CurrentUserContext.Provider value={{user: {id: 42, role: 'agency'} as any, setUser: jest.fn()}}><MemoryRouter initialEntries={['/tasks/17']}><Routes>
        <Route path="/tasks/:id" element={<TasksEdit/>}/><Route path="/tasks" element={<p>بازگشت به فهرست وظایف</p>}/>
    </Routes></MemoryRouter></CurrentUserContext.Provider>)
    fireEvent.click(await screen.findByRole('button', {name: 'حذف وظیفه'}))
    fireEvent.click(screen.getByRole('button', {name: 'تأیید حذف'}))
    await screen.findByText('بازگشت به فهرست وظایف')
    expect(DataProvider.delete).toHaveBeenCalledWith('tasks/17/')
})
