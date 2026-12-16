import {ViewSelector} from '../../Components/Filter/ViewSelector'
import type {ViewMode} from '../../Core/useViewMode'

export function ViewModeToggle({value, onChange}: {value: ViewMode; onChange: (value: ViewMode) => void}) {
    return <ViewSelector value={value} onChange={value => onChange(value as ViewMode)}/>
}
