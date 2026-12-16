import {fireEvent, render, screen} from '@testing-library/react'
import {CustomFilter} from './CustomFilter'
import {useState} from 'react'
import {Searchbar} from '../Input/Searchbar'

test('text filters read and update the query parameter at the configured field key', () => {
    let next: any
    const setParams: any = (update: any) => {next = update({search: 'old'})}
    render(<CustomFilter filtersData={[{field: 'search', label: 'جستجو', type: 'text'}]} params={{filter: {}, search: 'old'} as any} setParams={setParams}/>)
    const input = screen.getByLabelText('جستجو')
    expect((input as HTMLInputElement).value).toBe('old')
    fireEvent.change(input, {target: {value: 'خانه'}})
    expect(next.search).toBe('خانه')
})

test('shared clear removes text and date filters while preserving page context', () => {
    function Workspace() {
        const [params, setParams] = useState<any>({search: 'خانه', city: 'قم', end_date: '2026-12-01', page: 3, ordering: '-created_at', group: 'expert'})
        return <><Searchbar onRefresh={jest.fn()} params={params} setParams={setParams} filtersData={[{field: 'city', label: 'شهر', type: 'text'}, {field: 'end_date', label: 'تا تاریخ', type: 'date'}]}/><output data-testid="params">{JSON.stringify(params)}</output></>
    }
    render(<Workspace/>)
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    expect((screen.getByLabelText('تا تاریخ') as HTMLInputElement).value).not.toBe('')
    fireEvent.click(screen.getByRole('button', {name: 'پاک‌کردن فیلترها'}))
    expect((screen.getByLabelText('تا تاریخ') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('شهر') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('جستجو در فهرست') as HTMLInputElement).value).toBe('')
    expect(JSON.parse(screen.getByTestId('params').textContent || '{}')).toEqual({page: 1, ordering: '-created_at', group: 'expert'})
})
