import type {RecordFormConfig} from '../../Core/RecordFormTypes'
import type { Dispatch, SetStateAction } from 'react'
import type {TechnicalFieldConfig} from '../../Core/TechnicalFieldTypes'

export type ThemeMode = 'light' | 'dark' | 'system'

export interface PanelSettingsState {
    general: {
        panelName: string
        shortName: string
        description: string
        language: string
        timezone: string
        dateFormat: string
        maintenanceMode: boolean
        allowSharedNationalCode: boolean
    }
    branding: {
        logo: string
        mobileLogo: string
        favicon: string
        heroImage: string
        dashboardImage: string
        sidebarImage: string
        landingLogo: string
        landingMobileLogo: string
    }
    theme: {
        mode: ThemeMode
        primary: string
        secondary: string
        success: string
        warning: string
        error: string
        background: string
        text: string
        paper: string
        textSecondary: string
        divider: string
        info: string
        sidebarBackground: string
        sidebarText: string
        sidebarActive: string
        headerBackground: string
        headerText: string
        heroBackground: string
        heroText: string
        buttonText: string
    }
    landingTheme: PanelSettingsState['theme']
    seo: {
        title: string
        description: string
        keywords: string
        ogImage: string
        robots: string
    }

    contact: {
        phone: string
        email: string
        address: string
        instagram: string
        eitaa: string
        telegram: string
        linkedin: string
        whatsapp: string
    }
    typography: {family: 'default' | 'samim' | 'vazirmatn' | 'system' | 'custom'; customFont: string; body: number; heading: number; menu: number}
    presentation: {labels: Record<string, string>; sectionImages: Record<string, string>}
    fields: Record<string, boolean>
    recordForms: {config: RecordFormConfig}
    technicalFields: {config: TechnicalFieldConfig}
    features: Record<string, boolean>
}

export type SettingsSetter = Dispatch<SetStateAction<PanelSettingsState>>
