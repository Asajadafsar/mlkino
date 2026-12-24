import type {ReactNode} from 'react'
import './heroActions.css'

export function HeroActions({children, className = ''}: {children?: ReactNode; className?: string}) {
    if (children === null || children === undefined || children === false) return null
    return <div className={'panel-hero-actions ' + className} data-panel-hero-actions>{children}</div>
}
