import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import TodayImportantTasks from './TodayImportantTasks'
import {DataProvider} from '../../Core/DataProvider'

const mockDispatch = jest.fn()
jest.mock('react-redux', () => ({useDispatch: () => mockDispatch, useSelector: () => 'superadmin'}))
jest.mock('../../Core/DataProvider', () => ({DataProvider: {get: jest.fn(), patch: jest.fn()}}))
const task = {id: 7, title: 'پیگیری درخواست', due_date: '2026-10-29', status: 'pending'}
beforeEach(() => jest.clearAllMocks())

test('loads backend tasks and refreshes their status after toggling the actual task ID', async () => {
    ;(DataProvider.get as jest.Mock)
        .mockResolvedValueOnce({data: {total_results: 1, results: [task]}})
        .mockResolvedValueOnce({data: {total_results: 1, results: [{...task, status: 'done'}]}})
    ;(DataProvider.patch as jest.Mock).mockResolvedValue({})
    const updated=jest.fn()
    render(<TodayImportantTasks onUpdated={updated} />)
    const checkbox = await screen.findByRole('checkbox', {name: `تغییر وضعیت ${task.title}`})
    expect(DataProvider.get).toHaveBeenCalledWith('tasks/?period=today')
    expect((checkbox as HTMLInputElement).checked).toBe(false)
    fireEvent.click(checkbox)
    await waitFor(() => expect(DataProvider.patch).toHaveBeenCalledWith('dashboard/tasks/7/toggle/'))
    await waitFor(() => expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true))
    expect(DataProvider.get).toHaveBeenCalledTimes(2)
    expect(updated).toHaveBeenCalledTimes(1)
})

test('a failed toggle leaves the saved status unchanged and reports the error', async () => {
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data: {total_results: 1, results: [task]}})
    ;(DataProvider.patch as jest.Mock).mockRejectedValue(new Error('تغییر وضعیت انجام نشد'))
    render(<TodayImportantTasks />)
    fireEvent.click(await screen.findByRole('checkbox'))
    await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({payload: expect.objectContaining({severity: 'error'})})))
    await waitFor(() => expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(false))
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false)
})

test.each([false,true])('a date-only deadline does not show 03:30 in the dashboard (compact=%s)', async compact => {
    localStorage.setItem('mlkino:date-settings',JSON.stringify({timezone:'Asia/Tehran'}))
    ;(DataProvider.get as jest.Mock).mockResolvedValue({data:{total_results:1,results:[task]}})
    render(<TodayImportantTasks compact={compact}/>)
    await screen.findByText(task.title)
    const expected=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}).format(new Date(task.due_date+'T00:00:00Z'))
    expect(screen.getByText(expected)).toBeTruthy()
    expect(screen.queryByText(/۰۳:۳۰|03:30/)).toBeNull()
})
