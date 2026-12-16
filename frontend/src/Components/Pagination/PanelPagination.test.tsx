import '@testing-library/jest-dom'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {PanelPagination} from './PanelPagination'

test('shows Persian ranges, selected page and usable next/previous controls', () => {
    const change = jest.fn()
    render(<PanelPagination total={241} pageSize={24} count={11} page={2} onChange={change} itemLabel="فایل"/>)
    expect(screen.getByText('۲۵ تا ۴۸')).toBeVisible()
    expect(screen.getByText('۲۴۱')).toBeVisible()
    expect(screen.getByRole('button', {name: 'صفحهٔ فعلی، صفحهٔ ۲'})).toHaveAttribute('aria-current', 'page')
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ بعد'}))
    expect(change).toHaveBeenLastCalledWith(expect.anything(), 3)
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ قبل'}))
    expect(change).toHaveBeenLastCalledWith(expect.anything(), 1)
})

test('last partial page displays only existing records and cannot advance', () => {
    render(<PanelPagination total={49} pageSize={24} count={3} page={3}/>)
    expect(screen.getByText('۴۹ تا ۴۹')).toBeVisible()
    expect(screen.getByRole('button', {name: 'صفحهٔ بعد'})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'صفحهٔ قبل'})).toBeEnabled()
})

test('empty data never invents a displayed record or page zero', () => {
    render(<PanelPagination total={0} pageSize={24} count={0} page={1}/>)
    expect(screen.getByText('۰')).toBeVisible()
    expect(screen.getByText('صفحهٔ ۱ از ۱')).toBeVisible()
    expect(screen.queryByText(/تا/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'صفحهٔ قبل'})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'صفحهٔ بعد'})).toBeDisabled()
})

test('page size is accessible, uses numeric callback and does not change page on its own', () => {
    const change = jest.fn(), size = jest.fn()
    render(<PanelPagination total={200} pageSize={24} pageSizeOptions={[10,24,48]} count={9} page={3} onPageSizeChange={size} onChange={change}/>)
    fireEvent.mouseDown(screen.getByRole('combobox', {name: /تعداد در صفحه/}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: '۴۸'}))
    expect(size).toHaveBeenCalledWith(48)
    expect(change).not.toHaveBeenCalled()
})

test('disabled results lock navigation and page-size selection', () => {
    const change = jest.fn(), size = jest.fn()
    render(<PanelPagination disabled total={100} pageSize={10} pageSizeOptions={[10,25]} count={10} page={2} onChange={change} onPageSizeChange={size}/>)
    expect(screen.getByRole('button', {name: 'صفحهٔ بعد'})).toBeDisabled()
    expect(screen.getByRole('combobox', {name: /تعداد در صفحه/})).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ بعد'}))
    expect(change).not.toHaveBeenCalled()
})

test('custom summary retains domain information without duplicated record counts', () => {
    render(<PanelPagination page={2} count={10} summary="۱۰۰ مورد · ۳۲ مورد دارای موقعیت قابل نمایش"/>)
    expect(screen.getByText('۱۰۰ مورد · ۳۲ مورد دارای موقعیت قابل نمایش')).toBeVisible()
    expect(screen.getByText('صفحهٔ ۲ از ۱۰')).toBeVisible()
})

test('unknown totals still allow existing page navigation without fabricating a total', () => {
    render(<PanelPagination count={5} page={2}/>)
    expect(screen.getByText('مرور نتایج')).toBeVisible()
    expect(screen.getByRole('button', {name: 'صفحهٔ ۳'})).toHaveTextContent('۳')
})

test('cursor pagination uses hasNext and never invents a final page or total', () => {
    const change = jest.fn()
    const {rerender} = render(<PanelPagination page={3} hasNext onChange={change}/>)
    expect(screen.getByText('صفحهٔ ۳')).toBeVisible()
    expect(screen.queryByText(/ از /)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ بعد'}))
    expect(change).toHaveBeenLastCalledWith(expect.anything(), 4)
    rerender(<PanelPagination page={3} hasNext={false} onChange={change}/>)
    expect(screen.getByRole('button', {name: 'صفحهٔ بعد'})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'صفحهٔ قبل'})).toBeEnabled()
})
