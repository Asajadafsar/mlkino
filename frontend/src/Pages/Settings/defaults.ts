import featureOptions from './featureOptions.json'
import fieldOptions from './fieldOptions.json'
import type {PanelSettingsState} from './types'

export const SETTINGS_DEFAULTS: PanelSettingsState = {
    recordForms: {config: {}},
    technicalFields: {config: {}},
    general: {
        panelName: 'ملکینو',
        shortName: 'ملکینو',
        description: 'سیستم مدیریت و کنترل پنل',
        language: 'fa-IR',
        timezone: 'Asia/Tehran',
        dateFormat: 'YYYY/MM/DD',
        maintenanceMode: false,
        allowSharedNationalCode: false,
    },

    branding: {
        logo: '',
        mobileLogo: '',
        favicon: '',
        heroImage: '',
        dashboardImage: '',
        sidebarImage: '',
        landingLogo: '',
        landingMobileLogo: '',

    },

    theme: {
        mode: 'light',
        primary: '#246BFD',
        secondary: '#FAAE3A',
        success: '#2E7D32',
        warning: '#ED6C02',
        error: '#B3261E',
        background: '#F5F7FB',
        text: '#1E1E1E',
        paper: '',
        textSecondary: '',
        divider: '',
        info: '',
        sidebarBackground: '',
        sidebarText: '',
        sidebarActive: '',
        headerBackground: '',
        headerText: '',
        heroBackground: '',
        heroText: '',
        buttonText: '',

    },

    landingTheme: {
        mode: 'light',
        primary: '',
        secondary: '',
        success: '',
        warning: '',
        error: '',
        background: '',
        text: '',
        paper: '',
        textSecondary: '',
        divider: '',
        info: '',
        sidebarBackground: '',
        sidebarText: '',
        sidebarActive: '',
        headerBackground: '',
        headerText: '',
        heroBackground: '',
        heroText: '',
        buttonText: '',

    },

    typography: {family: 'default', customFont: '', body: 100, heading: 100, menu: 100},
    presentation: {labels: {}, sectionImages: {}},
    seo: {
        title: 'پنل مدیریت',
        description: 'پنل مدیریت سیستم',
        keywords: 'admin, dashboard, panel',
        ogImage: '',
        robots: 'index, follow',
    },
    contact: {
        phone: '',
        email: '',
        address: '',
        instagram: '',
        eitaa: '',
        telegram: '',
        linkedin: '',
        whatsapp: '',
    },
    fields: Object.fromEntries(fieldOptions.flatMap(option => [option.scope+'.'+option.key, ...(['file','request'].includes(option.scope)?[option.scope+'.sale.'+option.key,option.scope+'.rent.'+option.key]:[])].map(key=>[key,true]))),
    features: {...Object.fromEntries(featureOptions.map(option => [option.key, option.default])), fileCreation: true, experts: true},
}

