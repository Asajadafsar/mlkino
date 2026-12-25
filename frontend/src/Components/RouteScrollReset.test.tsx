import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter, Link} from 'react-router-dom'
import {RouteScrollReset} from './RouteScrollReset'
beforeEach(()=>{window.scrollTo=jest.fn()})
test('new pages start at the top while filters on the same page keep scroll',()=>{
 render(<MemoryRouter initialEntries={['/users/agencies']}><RouteScrollReset/><Link to="/files">Files</Link><Link to="/files?search=test">Filter</Link><Link to="/files#details">Anchor</Link></MemoryRouter>)
 expect(window.scrollTo).toHaveBeenCalledTimes(1)
 fireEvent.click(screen.getByText('Files'));expect(window.scrollTo).toHaveBeenCalledTimes(2)
 expect(window.scrollTo).toHaveBeenLastCalledWith({top:0,left:0,behavior:'auto'})
 fireEvent.click(screen.getByText('Filter'));expect(window.scrollTo).toHaveBeenCalledTimes(2)
 fireEvent.click(screen.getByText('Anchor'));expect(window.scrollTo).toHaveBeenCalledTimes(2)
})
