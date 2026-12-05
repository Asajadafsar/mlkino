import './platformAppearance.css'
import {createContext, useContext, useEffect, useLayoutEffect, useMemo, useState} from 'react'
import {Box, CircularProgress, createTheme, ThemeProvider, useMediaQuery} from '@mui/material'
import api from './Request'
import {useSelector} from 'react-redux'
import {selectIsSuperAdmin} from '../redux/RoleSlice'
import type {PanelSettingsState} from '../Pages/Settings/types'
import {SETTINGS_DEFAULTS} from '../Pages/Settings/defaults'
import {AppTheme} from '../Theme'
import {normalizePanelSettings} from './normalizePanelSettings'

const Context = createContext({settings: SETTINGS_DEFAULTS, loading: false, error: '', save: async (_settings: Partial<PanelSettingsState>) => {}})
export const usePanelSettings = () => useContext(Context)

export function PanelSettingsProvider({children}: {children: React.ReactNode}) {
    const isAdmin=useSelector(selectIsSuperAdmin)
    const [settings, setSettings] = useState(SETTINGS_DEFAULTS)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const dark = useMediaQuery('(prefers-color-scheme: dark)')
    useEffect(() => {
        let active = true
        const load = () => {
            api.get(isAdmin?'settings/':'appearance/').then(response => {
                if (active) {
                    setSettings(normalizePanelSettings(response.data.data))
                    setError('')
                }
            }).catch(error => {if (active) setError(error.message || 'دریافت تنظیمات انجام نشد')}).finally(() => {if (active) setLoading(false)})
        }
        load()
        if (!isAdmin) window.addEventListener('focus', load)
        return () => {
            active = false
            window.removeEventListener('focus', load)
        }
    }, [isAdmin])
    useEffect(() => {
        document.documentElement.lang = 'fa-IR'
        document.documentElement.dir = 'rtl'
        document.title = settings.seo.title || settings.general.panelName
        const meta = (name: string, content: string) => {
            let element = document.querySelector(`meta[name="${name}"]`)
            if (!element) {element = document.createElement('meta'); element.setAttribute('name', name); document.head.appendChild(element)}
            element.setAttribute('content', content)
        }
        meta('description', settings.seo.description)
        meta('keywords', settings.seo.keywords)
        meta('robots', settings.seo.robots)
        let og = document.querySelector('meta[property="og:image"]')
        if (!og) {og=document.createElement('meta');og.setAttribute('property','og:image');document.head.appendChild(og)}
        og.setAttribute('content',settings.seo.ogImage)
        try {window.localStorage.setItem('mlkino:date-settings',JSON.stringify({timezone:settings.general.timezone,dateFormat:settings.general.dateFormat}))} catch { /* A blocked storage must not interrupt Persian rendering. */ }
        if (settings.branding.favicon) {
            let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
            if (!icon) {icon = document.createElement('link'); icon.rel = 'icon'; document.head.appendChild(icon)}
            icon.href = settings.branding.favicon
        }
    }, [settings])
    const customFont = settings.typography.family === 'custom' && /^\/media\/panel-settings\/fonts\/[a-f0-9]{32}\.woff2?$/.test(settings.typography.customFont) ? settings.typography.customFont : ''
    const font = {default: 'Samim, Tahoma, sans-serif', samim: 'Samim, Tahoma, sans-serif',
        vazirmatn: 'Vazirmatn, Tahoma, sans-serif', system: 'system-ui, Tahoma, sans-serif', custom: customFont ? 'MLKinoWeb, Samim, Tahoma, sans-serif' : 'Samim, Tahoma, sans-serif'}[settings.typography.family]
    useLayoutEffect(() => {
        const root = document.documentElement
        const appearance = settings.theme
        const properties = {
            '-font': font, '-body-scale': settings.typography.body / 100, '-heading-scale': settings.typography.heading / 100,
            '-menu-scale': settings.typography.menu / 100, '-sidebar-bg': appearance.sidebarBackground,
            '-sidebar-text': appearance.sidebarText, '-sidebar-active': appearance.sidebarActive,
            '-header-bg': appearance.headerBackground, '-header-text': appearance.headerText,
            '-hero-bg': appearance.heroBackground, '-hero-text': appearance.heroText, '-button-text': appearance.buttonText,
            '-surface': appearance.paper, '-divider': appearance.divider, '-accent': appearance.primary,
            '-text': appearance.text, '-text-secondary': appearance.textSecondary,
        }
        for (const [key, value] of Object.entries(properties)) {
            root.toggleAttribute('data-mlkino' + key, value !== '' && (typeof value !== 'number' || value !== 1))
            if (value !== '') root.style.setProperty('--mlkino' + key, String(value))
            else root.style.removeProperty('--mlkino' + key)
        }
        return () => {for (const key of Object.keys(properties)) {
            root.style.removeProperty('--mlkino' + key)
            root.removeAttribute('data-mlkino' + key)
        }}
    }, [settings.theme, settings.typography, font])
    const theme = useMemo(() => {
        const colors = settings.theme
        const mode = colors.mode === 'system' ? (dark ? 'dark' : 'light') : colors.mode
        const darkMode = mode === 'dark'
        const background = darkMode && colors.background === SETTINGS_DEFAULTS.theme.background ? '#111827' : colors.background
        const mainText = darkMode && colors.text === SETTINGS_DEFAULTS.theme.text ? '#f1f5f9' : colors.text
        return createTheme(AppTheme, {
            typography: {fontFamily: font},
            palette: {
                mode, primary: {main: colors.primary, ...(colors.buttonText ? {contrastText: colors.buttonText} : {})},
                secondary: {main: colors.secondary}, success: {main: colors.success},
                warning: {main: colors.warning}, error: {main: colors.error}, ...(colors.info ? {info: {main: colors.info}} : {}),
                background: {default: background, paper: colors.paper || (darkMode ? '#1e293b' : '#ffffff'), main: background},
                text: {primary: mainText, secondary: colors.textSecondary || (darkMode ? '#a8b6c8' : '#7b8498')},
                divider: colors.divider || (darkMode ? '#334155' : '#e7ecf4'),
            },
        })
    }, [settings.theme, font, dark])
    const save = async (value: Partial<PanelSettingsState>) => {
        const response = await api.patch('settings/', value)
        setSettings(normalizePanelSettings(response.data.data))
        setError('')
        try {window.localStorage.setItem('mlkino:appearance-revision', String(Date.now()))} catch {}
    }
    if (loading) return <Box sx={{minHeight:'60vh',display:'grid',placeItems:'center'}}><CircularProgress aria-label="لود پنل"/></Box>
    return <Context.Provider value={{settings, loading, error, save}}><ThemeProvider theme={theme}>{customFont && <style>{`@font-face{font-family:MLKinoWeb;src:url("${customFont}") format("${customFont.endsWith(".woff2") ? "woff2" : "woff"}");font-style:normal;font-weight:100 900;font-display:swap}`}</style>}{children}</ThemeProvider></Context.Provider>
}
