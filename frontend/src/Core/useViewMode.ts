import {useViewPreference} from './useViewPreference'

export type ViewMode = 'list' | 'card'

export function useViewMode(resource: string, defaultMode: ViewMode = 'list') {
    return useViewPreference<ViewMode>(resource, defaultMode, ['card', 'list'])
}
