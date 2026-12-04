import {useContext} from 'react'
import {UNSAFE_LocationContext} from 'react-router-dom'
import {usePanelSettings} from './PanelSettingsContext'
import {drawerItems} from '../Components/Drawer/DrawerItems'

export function useSectionAppearance(title: string, description = '', image = '') {
    const location = useContext(UNSAFE_LocationContext)?.location
    const {settings} = usePanelSettings()
    const labels = settings.presentation?.labels || {}
    const path = location?.pathname.replace(/^\//, '') || ''
    const section = drawerItems.map(item => item.link).filter(link => path === link || path.startsWith(link + '/'))
        .sort((a, b) => b.length - a.length)[0]
    return {
        title: labels[`panel.heading.${section}`]?.trim() || labels[`panel.nav.${section}`]?.trim() || title,
        description: labels[`panel.description.${section}`]?.trim() || description,
        image: settings.presentation?.sectionImages?.[section] || image,
    }
}
