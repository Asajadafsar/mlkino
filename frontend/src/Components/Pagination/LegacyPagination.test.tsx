import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {CustomTable} from '../Table/CustomTable'
import {CustomCardList} from '../Card/CustomCardList'
import {ThemeProvider} from '@mui/material/styles'
import {AppTheme} from '../../Theme'

jest.mock('react-redux', () => ({useDispatch: () => jest.fn()}))
function LegacyList({cards}: {cards: boolean}) {
    const [params, setParams] = useState({page: 1, page_size: 10, search: 'تهران'})
    const props = {params, setParams, rows: [{id: 1, _id: 1, name: 'نمونه'}], loading: false, count: 101,
        resource: 'test', title: 'نمونه', getList: jest.fn(), noEdit: true, noDelete: true}
    return <ThemeProvider theme={AppTheme}><MemoryRouter><output data-testid="params">{JSON.stringify(params)}</output>{cards
        ? <CustomCardList {...props} fields={[{name: 'name', label: 'نام'}]}/>
        : <CustomTable {...props} headCells={[]} tableBodyCells={[]} handleSort={jest.fn()}/>}</MemoryRouter></ThemeProvider>
}
test.each([false, true])('legacy list cards=%s sends one-based pages and resets page size without losing filters', cards => {
    render(<LegacyList cards={cards}/>)
    fireEvent.click(screen.getByRole('button', {name: 'صفحهٔ بعد'}))
    expect(JSON.parse(screen.getByTestId('params').textContent || '{}')).toEqual({page: 2, page_size: 10, search: 'تهران'})
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'تعداد در صفحه'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name: '۲۵'}))
    expect(JSON.parse(screen.getByTestId('params').textContent || '{}')).toEqual({page: 1, page_size: 25, search: 'تهران'})
    expect(screen.getByRole('button', {name: 'صفحهٔ قبل'})).toBeDisabled()
})
