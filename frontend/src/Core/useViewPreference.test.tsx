import '@testing-library/jest-dom'
import {fireEvent, render, screen} from '@testing-library/react'
import {useViewPreference} from './useViewPreference'
import {useViewMode as useLegacyViewMode} from '../Components/Card/useViewMode'

function Page({resource = 'files', fallback = 'card'}: {resource?: string; fallback?: string}) {
    const [view, select] = useViewPreference(resource, fallback, ['card', 'list', 'map'])
    return <><output>{view}</output><button onClick={() => select('list')}>فهرست</button><button onClick={() => select('map', false)}>نقشهٔ موقت</button></>
}
beforeEach(() => localStorage.clear())
afterEach(() => jest.restoreAllMocks())

test('a chosen view is saved and restored on the next visit', () => {
    const first = render(<Page/>)
    fireEvent.click(screen.getByRole('button', {name: 'فهرست'}))
    expect(localStorage.getItem('view-mode:files')).toBe('list')
    first.unmount()
    render(<Page/>)
    expect(screen.getByRole('status')).toHaveTextContent('list')
})

test('page keys are independent and changing the key in one mounted component restores that page', () => {
    localStorage.setItem('view-mode:users:expert', 'list')
    const page = render(<Page resource="files"/>)
    expect(screen.getByRole('status')).toHaveTextContent('card')
    page.rerender(<Page resource="users:expert"/>)
    expect(screen.getByRole('status')).toHaveTextContent('list')
    page.rerender(<Page resource="files"/>)
    expect(screen.getByRole('status')).toHaveTextContent('card')
})

test('valid choices saved by the old hook are retained and canonical choices take precedence', () => {
    localStorage.setItem('viewMode:files', 'list')
    const page = render(<Page/>)
    expect(screen.getByRole('status')).toHaveTextContent('list')
    page.unmount()
    localStorage.setItem('view-mode:files', 'map')
    render(<Page/>)
    expect(screen.getByRole('status')).toHaveTextContent('map')
})

test('unavailable persisted modes fall back to a real layout', () => {
    localStorage.setItem('view-mode:files', 'removed-layout')
    render(<Page/>)
    expect(screen.getByRole('status')).toHaveTextContent('card')
})

test('temporary navigation changes the screen without overwriting the chosen preference', () => {
    localStorage.setItem('view-mode:files', 'list')
    const page = render(<Page/>)
    fireEvent.click(screen.getByRole('button', {name: 'نقشهٔ موقت'}))
    expect(screen.getByRole('status')).toHaveTextContent('map')
    expect(localStorage.getItem('view-mode:files')).toBe('list')
    page.unmount()
    render(<Page/>)
    expect(screen.getByRole('status')).toHaveTextContent('list')
})

test('blocked browser storage does not break layout selection', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {throw Error('Storage disabled')})
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {throw Error('Quota exceeded')})
    render(<Page/>)
    fireEvent.click(screen.getByRole('button', {name: 'فهرست'}))
    expect(screen.getByRole('status')).toHaveTextContent('list')
})

test('the legacy import uses the same canonical storage and validates its available modes', () => {
    localStorage.setItem('viewMode:legacy', 'list')
    function Legacy() {const [view, select] = useLegacyViewMode('legacy', 'card'); return <button onClick={() => select('card')}>{view}</button>}
    render(<Legacy/>)
    fireEvent.click(screen.getByRole('button', {name: 'list'}))
    expect(localStorage.getItem('view-mode:legacy')).toBe('card')
})
