import '@testing-library/jest-dom'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {DataProvider} from '../../Core/DataProvider'
import {DeleteTaskButton} from './DeleteTaskButton'
import type {TasksType} from './Tasks'

jest.mock('../../Core/DataProvider', () => ({DataProvider: {delete: jest.fn()}}))
const task = {id: 1, title: 'وظیفهٔ تکمیل‌شده', status: 'done', can_delete: true} as TasksType
beforeEach(() => jest.clearAllMocks())

test.each([false, undefined])('does not offer deletion without the backend permission (%s)', can_delete => {
    render(<DeleteTaskButton task={{...task, can_delete}} onDeleted={jest.fn()}/>)
    expect(screen.queryByRole('button', {name: 'حذف وظیفه'})).not.toBeInTheDocument()
    expect(DataProvider.delete).not.toHaveBeenCalled()
})

test('requires confirmation, supports cancel, and sends only one delete while pending', async () => {
    let finish!: () => void
    ;(DataProvider.delete as jest.Mock).mockImplementation(() => new Promise<void>(resolve => {finish = resolve}))
    const deleted = jest.fn()
    render(<DeleteTaskButton task={task} onDeleted={deleted}/>)
    fireEvent.click(screen.getByRole('button', {name: 'حذف وظیفه'}))
    expect(screen.getByRole('dialog')).toHaveTextContent(task.title)
    fireEvent.click(screen.getByRole('button', {name: 'انصراف'}))
    expect(DataProvider.delete).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', {name: 'حذف وظیفه'}))
    fireEvent.click(screen.getByRole('button', {name: 'تأیید حذف'}))
    const pending = screen.getByRole('button', {name: 'در حال حذف…'})
    expect(pending).toBeDisabled()
    fireEvent.click(pending)
    expect(DataProvider.delete).toHaveBeenCalledTimes(1)
    expect(DataProvider.delete).toHaveBeenCalledWith('tasks/1/')
    expect(deleted).not.toHaveBeenCalled()
    await act(async () => finish())
    await waitFor(() => expect(deleted).toHaveBeenCalledTimes(1))
})

test('a failed delete keeps the task and allows a deliberate retry', async () => {
    ;(DataProvider.delete as jest.Mock).mockRejectedValueOnce(Error('حذف مجاز نیست')).mockResolvedValueOnce({data: {deleted_id: 1}})
    const deleted = jest.fn()
    render(<DeleteTaskButton task={task} onDeleted={deleted}/>)
    fireEvent.click(screen.getByRole('button', {name: 'حذف وظیفه'}))
    fireEvent.click(screen.getByRole('button', {name: 'تأیید حذف'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('حذف مجاز نیست')
    expect(deleted).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'تأیید حذف'}))
    await waitFor(() => expect(deleted).toHaveBeenCalledTimes(1))
    expect(DataProvider.delete).toHaveBeenCalledTimes(2)
})
