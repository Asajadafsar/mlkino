import '@testing-library/jest-dom'
import {render, screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {ListPage} from './ListPage'
import {selectView} from '../../testUtils/selectView'
import type {ViewMode} from '../../Core/useViewMode'

const props = {header: 'فهرست نمونه', searchText: 'عنوان', searchField: 'title', setParams: jest.fn(), params: {},
    filtersData: [], resource: 'view-selection-test', href: '/test/create', noCreate: true, getList: jest.fn()}
test('a list with both layouts has a working selector even without an explicit storage key', () => {
    localStorage.clear()
    render(<MemoryRouter><ListPage {...props}>{(view: ViewMode) => <div data-testid="layout">{view}</div>}</ListPage></MemoryRouter>)
    expect(screen.getByTestId('layout')).toHaveTextContent('list')
    selectView('نمای کارتی')
    expect(screen.getByTestId('layout')).toHaveTextContent('card')
    expect(localStorage.getItem('view-mode:view-selection-test')).toBe('card')
    expect(screen.getByRole('button', {name: 'جستجو و فیلترها'})).toHaveAttribute('aria-expanded', 'false')
})

test('a plain table does not offer a card view just because a storage key was provided', () => {
    render(<MemoryRouter><ListPage {...props} viewKey="table-only"><div>فقط جدول</div></ListPage></MemoryRouter>)
    expect(screen.getByText('فقط جدول')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'انتخاب نوع نمایش'})).not.toBeInTheDocument()
})
