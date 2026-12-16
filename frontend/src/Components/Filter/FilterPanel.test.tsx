import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, useNavigate} from 'react-router-dom'
import {FilterPanel} from './FilterPanel'

function Search() {
    const [value, setValue] = useState('قم')
    return <input aria-label="عبارت جستجو" value={value} onChange={event => setValue(event.target.value)}/>
}

test('starts closed, keeps actions available and preserves search when collapsed', async () => {
    render(<><button>ثبت جدید</button><FilterPanel onRefresh={jest.fn()} onReset={jest.fn()}><Search/></FilterPanel></>)
    const toggle = screen.getByRole('button', {name: 'جستجو و فیلترها'})
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('button', {name: 'ثبت جدید'})).toBeVisible()
    fireEvent.click(toggle)
    const input = screen.getByRole('textbox', {name: 'عبارت جستجو'})
    expect(input).toHaveValue('قم')
    fireEvent.change(input, {target: {value: 'تهران'}})
    fireEvent.click(toggle)
    await waitFor(() => expect(input).not.toBeVisible())
    fireEvent.click(toggle)
    expect(screen.getByRole('textbox', {name: 'عبارت جستجو'})).toHaveValue('تهران')
})

function RoutedSearch() {
    const navigate = useNavigate()
    return <>
        <button onClick={() => navigate('/files?search=قم')}>تغییر جستجو</button>
        <button onClick={() => navigate('/requests')}>صفحه دیگر</button>
        <FilterPanel onRefresh={jest.fn()} onReset={jest.fn()}><Search/></FilterPanel>
    </>
}

test('query changes keep filters open while entering another page closes them', () => {
    render(<MemoryRouter initialEntries={['/files?search=تهران']}><RoutedSearch/></MemoryRouter>)
    const toggle = () => screen.getByRole('button', {name: 'جستجو و فیلترها'})
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle())
    fireEvent.click(screen.getByRole('button', {name: 'تغییر جستجو'}))
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', {name: 'صفحه دیگر'}))
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('textbox')).toBeNull()
})

test('view selection stays available with filters closed and preserves the expanded search', async () => {
    function Workspace() {
        const [view, setView] = useState('card')
        return <FilterPanel onRefresh={jest.fn()} onReset={jest.fn()} view={{value: view, onChange: setView}}><Search/></FilterPanel>
    }
    render(<Workspace/>)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    expect(screen.getByRole('menuitemradio', {name: 'نمای کارتی'})).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('menuitemradio', {name: 'نمای لیستی'}))
    expect(screen.getByRole('button', {name: 'انتخاب نوع نمایش'})).toHaveTextContent('نمای لیستی')
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox'), {target: {value: 'تهران'}})
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    fireEvent.click(screen.getByRole('menuitemradio', {name: 'نمای کارتی'}))
    expect(screen.getByRole('textbox')).toHaveValue('تهران')
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'true')
})

test('embedded filters use the same content container inside an explicitly opened dialog', () => {
    render(<FilterPanel onRefresh={jest.fn()} embedded onReset={jest.fn()}><Search/></FilterPanel>)
    expect(screen.getByRole('textbox')).toHaveValue('قم')
    expect(screen.queryByRole('button', {name: 'جستجو و فیلترها'})).not.toBeInTheDocument()
})

test('all pages have shared header refresh and a single clear action', () => {
    const reset = jest.fn(), refresh = jest.fn()
    render(<FilterPanel onRefresh={refresh} onReset={reset}><input aria-label="فیلد فیلتر"/></FilterPanel>)
    expect(screen.queryByRole('button', {name: 'انتخاب نوع نمایش'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'بازخوانی'}))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    expect(screen.getAllByRole('button', {name: 'پاک‌کردن فیلترها'})).toHaveLength(1)
    expect(screen.queryByRole('button', {name: /بازنشانی|پاکسازی/})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'پاک‌کردن فیلترها'}))
    expect(reset).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'true')
})


test('refresh is disabled during loading and does not change the search or layout', () => {
    const refresh = jest.fn(), reset = jest.fn()
    const props = {onRefresh: refresh, onReset: reset, view: {value: 'list', onChange: jest.fn()}}
    const {rerender} = render(<FilterPanel {...props} refreshing><Search/></FilterPanel>)
    const button = screen.getByRole('button', {name: 'بازخوانی'})
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(refresh).not.toHaveBeenCalled()
    rerender(<FilterPanel {...props}><Search/></FilterPanel>)
    fireEvent.click(screen.getByRole('button', {name: 'جستجو و فیلترها'}))
    fireEvent.change(screen.getByRole('textbox'), {target: {value: 'تهران'}})
    fireEvent.click(button)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toHaveValue('تهران')
    expect(screen.getByRole('button', {name: 'انتخاب نوع نمایش'})).toHaveTextContent('نمای لیستی')
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'true')
})
