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
    render(<FilterPanel actions={<button>ثبت جدید</button>}><Search/></FilterPanel>)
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
        <FilterPanel><Search/></FilterPanel>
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
        return <FilterPanel view={{value: view, onChange: setView}}><Search/></FilterPanel>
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
    render(<FilterPanel embedded><Search/></FilterPanel>)
    expect(screen.getByRole('textbox')).toHaveValue('قم')
    expect(screen.queryByRole('button', {name: 'جستجو و فیلترها'})).not.toBeInTheDocument()
})
