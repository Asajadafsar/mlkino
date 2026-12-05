import {Box, MenuItem, Stack, TextField} from '@mui/material'
import {SettingsSection} from './SettingsSection'
import {PanelPreview} from './PanelPreview'
import type {PanelSettingsState, SettingsSetter} from './types'

export type ThemeTarget = 'theme' | 'landingTheme'

const colorFields: Array<{key: Exclude<keyof PanelSettingsState['theme'], 'mode'>; label: string}> = [
    {key: 'primary', label: 'رنگ اصلی و دکمهٔ اصلی'}, {key: 'secondary', label: 'رنگ تأکیدی'},
    {key: 'success', label: 'موفقیت'}, {key: 'warning', label: 'هشدار'}, {key: 'error', label: 'خطا'},
    {key: 'info', label: 'اطلاع‌رسانی'}, {key: 'background', label: 'پس‌زمینهٔ صفحه'},
    {key: 'paper', label: 'پس‌زمینهٔ کارت و فرم'}, {key: 'text', label: 'متن اصلی'},
    {key: 'textSecondary', label: 'متن فرعی'}, {key: 'divider', label: 'خطوط و حاشیه‌ها'},
    {key: 'sidebarBackground', label: 'پس‌زمینهٔ منو'}, {key: 'sidebarText', label: 'متن منو'},
    {key: 'sidebarActive', label: 'گزینهٔ فعال منو'}, {key: 'headerBackground', label: 'پس‌زمینهٔ هدر'},
    {key: 'headerText', label: 'متن هدر'}, {key: 'heroBackground', label: 'پس‌زمینهٔ بخش آغازین'},
    {key: 'heroText', label: 'متن بخش آغازین'}, {key: 'buttonText', label: 'متن دکمهٔ اصلی'},
]

type Props = {settings: PanelSettingsState; setSettings: SettingsSetter; target: ThemeTarget; setTarget: (target: ThemeTarget) => void}

export function ThemeSettings({settings, setSettings, target, setTarget}: Props) {
    const theme = settings[target]
    const update = (key: keyof typeof theme, value: string) => {
        setSettings(previous => ({...previous, [target]: {...previous[target], [key]: value}}))
    }
    return <Stack gap={2}>
        <SettingsSection title="رنگ و ظاهر" description="رنگ‌های پنل و لندینگ مستقل ذخیره می‌شوند. تغییرها در پیش‌نمایش همان بخش دیده می‌شوند.">
            <Box sx={{display:'grid', gap:2, gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'}}}>
                <TextField select label="محل اعمال رنگ" value={target} onChange={event => setTarget(event.target.value as ThemeTarget)}>
                    <MenuItem value="theme">پنل مدیریت</MenuItem><MenuItem value="landingTheme">لندینگ</MenuItem>
                </TextField>
                <TextField select label="حالت نمایش" value={theme.mode} onChange={event => update('mode', event.target.value)}>
                    <MenuItem value="light">روشن</MenuItem><MenuItem value="dark">تاریک</MenuItem><MenuItem value="system">تنظیم دستگاه</MenuItem>
                </TextField>
            </Box>
        </SettingsSection>
        <PanelPreview settings={settings} target={target}/>
        <SettingsSection title="رنگ‌ها">
            <Box sx={{display:'grid', gap:2, gridTemplateColumns:{xs:'1fr',sm:'repeat(2, 1fr)',lg:'repeat(3, 1fr)'}}}>
                {colorFields.map(({key,label}) => <Stack key={key} direction="row" spacing={1} alignItems="center">
                    <Box component="input" type="color" aria-label={'انتخاب ' + label}
                        value={/^#[0-9a-f]{6}$/i.test(theme[key]) ? theme[key] : '#246bfd'}
                        onChange={event => update(key, event.target.value)}
                        sx={{flexShrink:0, width:41, height:41, p:0.25, border:'1px solid', borderColor:'divider', borderRadius:2, cursor:'pointer'}}/>
                    <TextField label={label} size="small" fullWidth value={theme[key]} placeholder="پیش‌فرض"
                        onChange={event => update(key, event.target.value)} inputProps={{dir:'ltr', maxLength:7}}/>
                </Stack>)}
            </Box>
        </SettingsSection>
    </Stack>
}
