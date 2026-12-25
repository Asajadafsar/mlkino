import {useLayoutEffect} from 'react'
import {useLocation} from 'react-router-dom'

/** Page navigation starts at the top; filtering the current page keeps its scroll. */
export function RouteScrollReset() {
    const {pathname, hash} = useLocation()
    useLayoutEffect(() => {
        if (!hash) window.scrollTo({top: 0, left: 0, behavior: 'auto'})
    }, [pathname, hash])
    return null
}
