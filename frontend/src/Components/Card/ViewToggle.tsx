import {ViewSelector} from '../Filter/ViewSelector'
import type {ViewMode} from '../../Core/useViewMode'

export function ViewToggle({view, onChange}: {view: ViewMode; onChange: (value: ViewMode) => void}) {
    return <ViewSelector value={view} onChange={value => onChange(value as ViewMode)}/>
}
