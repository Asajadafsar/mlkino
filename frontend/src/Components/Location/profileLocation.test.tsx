import '@testing-library/jest-dom'
import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {CurrentUserContext} from '../../Core/CurrentUser'
import type {UsersType} from '../../Pages/User/Users'
import {LocationScopeChoice} from './LocationScopeChoice'
import {recordLocation, useProfileLocationQuery} from './profileLocation'

const location = {province:'قم', county:'قم', city:'قم', district:'منطقه ۴', neighborhood:'محله نمونه'}

test('the property draft keeps one locality for files and multiple-choice values for requests', () => {
    expect(recordLocation(location, false)).toEqual(location)
    expect(recordLocation(location, true)).toEqual({...location, district:['منطقه ۴'], neighborhood:['محله نمونه']})
    expect(recordLocation({}, true)).toEqual({})
})

function Filters() {
    const [query, setQuery] = useProfileLocationQuery()
    const values = Object.fromEntries(query)
    return <>
        <LocationScopeChoice values={values} onChange={patch => {
            const next = new URLSearchParams(query)
            for (const [key, value] of Object.entries(patch)) {
                if (value) next.set(key, value)
                else next.delete(key)
            }
            setQuery(next)
        }}/>
        <output data-testid="filters">{query.toString()}</output>
    </>
}

function showFilters(initialEntry: string) {
    render(<CurrentUserContext.Provider value={{user:{location_defaults: location} as UsersType, setUser: jest.fn()}}>
        <MemoryRouter initialEntries={[initialEntry]}><Filters/></MemoryRouter>
    </CurrentUserContext.Provider>)
}

const activeFilters = () => Object.fromEntries(new URLSearchParams(screen.getByTestId('filters').textContent!))

test('files and requests can leave and restore the profile location without losing other filters', () => {
    showFilters('/files?search=آپارتمان')
    expect(activeFilters()).toEqual({...location, search:'آپارتمان'})
    fireEvent.click(screen.getByRole('button',{name:'شهرهای دیگر'}))
    expect(activeFilters()).toEqual({search:'آپارتمان', allCities:'1'})
    fireEvent.click(screen.getByRole('button',{name:'استفاده از موقعیت پیش‌فرض'}))
    expect(activeFilters()).toEqual({...location, search:'آپارتمان'})
})

test('opening a link for another city does not inject the profile neighborhood', () => {
    showFilters('/requests?province=تهران&city=تهران')
    expect(activeFilters()).toEqual({province:'تهران', city:'تهران'})
})
