import {Box, Stack, Typography, useMediaQuery} from '@mui/material'
import type {PanelSettingsState} from './types'
import type {ThemeTarget} from './ThemeSettings'
import {SETTINGS_DEFAULTS} from './defaults'

export function PanelPreview({settings, target}: {settings: PanelSettingsState; target: ThemeTarget}) {
    const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
    const theme = settings[target]
    const landing = target === 'landingTheme'
    const dark = theme.mode === 'dark' || theme.mode === 'system' && systemDark
    const color = (key: Exclude<keyof typeof theme, 'mode'>, fallback: string) => /^#[0-9a-f]{6}$/i.test(theme[key]) ? theme[key] : fallback
    const ink = dark && theme.text === SETTINGS_DEFAULTS[target].text ? '#f1f5f9' : color('text', '#17243e')
    const page = dark && theme.background === SETTINGS_DEFAULTS[target].background ? '#111827' : color('background', '#f5f7fb')
    const paper = color('paper', dark ? '#1e293b' : '#ffffff')
    const border = color('divider', dark ? '#334155' : '#e3e9f3')
    const primary = color('primary', landing ? '#1354da' : '#246bfd')
    const logo = (landing ? settings.branding.landingLogo : settings.branding.logo) || '/assets/melkino-logo-hd.webp'

    return <Box component="section" aria-label={landing ? 'پیش‌نمایش لندینگ' : 'پیش‌نمایش پنل مدیریت'}
        sx={{border:'1px solid',borderColor:border,bgcolor:page,color:ink,borderRadius:3,overflow:'hidden'}}>
        <Stack direction="row" gap={1.2} alignItems="center" sx={{px:2,py:1,bgcolor:color('headerBackground', paper),color:color('headerText', ink),borderBottom:'1px solid',borderColor:border}}>
            <Box component="img" src={logo} alt="" width={28} height={28} sx={{objectFit:'contain'}}/>
            <Typography fontWeight={800}>{settings.general.shortName}</Typography>
            <Typography variant="caption" sx={{marginInlineStart:'auto'}}>{landing ? 'پیش‌نمایش لندینگ' : 'پیش‌نمایش پنل مدیریت'}</Typography>
        </Stack>
        <Box sx={{display:'grid',gridTemplateColumns:landing?'1fr':{xs:'1fr', sm:'9rem 1fr'}}}>
            {!landing && <Stack gap={1} sx={{p:1,bgcolor:color('sidebarBackground','#102a57'),color:color('sidebarText','#ffffff')}}>
                <Box sx={{borderRadius:1,p:0.7,bgcolor:color('sidebarActive',primary),fontSize:13}}>پیشخوان</Box>
                <Box sx={{px:0.7,fontSize:13}}>فایل‌های ملکی</Box>
            </Stack>}
            <Stack gap={1.2} p={1.4}>
                <Stack gap={0.4} sx={{p:1.5,borderRadius:2,bgcolor:color('heroBackground',landing?'#e7efff':'#163766'),color:color('heroText',landing?'#142d5c':'#ffffff')}}>
                    <Typography fontWeight={800}>{landing ? 'خرید، فروش، رهن و اجاره ملک' : 'به پیشخوان ملکینو خوش آمدید'}</Typography>
                    <Box sx={{width:'fit-content',borderRadius:1,px:1.3,py:0.5,bgcolor:primary,color:color('buttonText','#ffffff'),fontSize:13}}>
                        {landing ? 'جستجوی ملک' : 'ثبت فایل'}
                    </Box>
                </Stack>
                <Box sx={{p:1.1,bgcolor:paper,borderRadius:2,border:'1px solid',borderColor:border}}>
                    <Typography variant="body2" fontWeight={750}>فایل‌های ملکی</Typography>
                    <Typography variant="caption" sx={{color:color('textSecondary',dark?'#b9c9e6':'#58677e')}}>نمایش اطلاعات پرونده</Typography>
                    <Stack direction="row" gap={1.2} flexWrap="wrap" sx={{mt:0.6}}>
                        {([['success','تأیید','#2e7d32'],['warning','هشدار','#b65b00'],['error','خطا','#b3261e'],
                            ['info','اطلاع‌رسانی','#145da2'],['secondary','تأکید','#aa6200']] as const).map(([key,label,fallback]) =>
                            <Typography key={key} variant="caption" sx={{color:color(key,fallback),fontWeight:750}}>{label}</Typography>)}
                    </Stack>
                </Box>
            </Stack>
        </Box>
    </Box>
}
