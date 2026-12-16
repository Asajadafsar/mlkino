import '@testing-library/jest-dom'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {ViewSelector} from './ViewSelector'

test('only existing views are offered and choosing the active mode does not dispatch a change', () => {
    const change = jest.fn()
    render(<ViewSelector value="map" onChange={change} options={[{value: 'map', label: 'نمای نقشه'}, {value: 'list', label: 'نمای لیستی'}]}/>)
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    expect(screen.queryByRole('menuitemradio', {name: 'نمای کارتی'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitemradio', {name: 'نمای نقشه'}))
    expect(change).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    fireEvent.click(screen.getByRole('menuitemradio', {name: 'نمای لیستی'}))
    expect(change).toHaveBeenCalledWith('list')
})

test('Escape dismisses the view menu without changing the selected layout', async () => {
    const change = jest.fn()
    render(<ViewSelector value="card" onChange={change}/>)
    const trigger = screen.getByRole('button', {name: 'انتخاب نوع نمایش'})
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('menu'), {key: 'Escape'})
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'))
    expect(change).not.toHaveBeenCalled()
})

test('a page with one layout never displays a nonfunctional view selector', () => {
    render(<ViewSelector value="list" onChange={jest.fn()} options={[{value: 'list', label: 'نمای لیستی'}]}/>)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
