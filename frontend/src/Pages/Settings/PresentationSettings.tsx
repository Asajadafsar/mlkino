import {useState} from 'react'
import {Grid, MenuItem, Stack, TextField} from '@mui/material'
import {drawerGroups, drawerItems} from '../../Components/Drawer/DrawerItems'
import {ImageUploadField} from './BrandingSettings'
import {SettingsSection} from './SettingsSection'
import type {PanelSettingsState, SettingsSetter} from './types'

const landingFields = {
    'landing.home.title': 'عنوان تصویر اصلی', 'landing.home.subtitle': 'توضیح تصویر اصلی',
    'landing.home.categories': 'عنوان دسته‌بندی‌ها',
    'landing.home.latestFiles': 'عنوان تازه‌ترین ملک‌ها', 'landing.home.latestRequests': 'عنوان تازه‌ترین درخواست‌ها',
    'landing.nav.home': 'خانه', 'landing.nav.files': 'فایل‌ها', 'landing.nav.requests': 'درخواست‌ها',
    'landing.nav.profile': 'ملکینوی من', 'landing.nav.vip': 'ویژه‌ها', 'landing.nav.saved': 'ذخیره‌ها',
    'landing.nav.reminders': 'یادآوری‌ها', 'landing.nav.search': 'جستجو',
    'landing.nav.submit': 'دکمهٔ ثبت در نوار پایین', 'landing.nav.submitDesktop': 'دکمهٔ ثبت ملک و درخواست',
    'landing.nav.drawer': 'عنوان منوی سایت', 'landing.nav.city': 'عنوان انتخاب شهر',
    'landing.page.search': 'عنوان صفحهٔ جستجو', 'landing.page.categories': 'عنوان صفحهٔ دسته‌بندی',
    'landing.page.files': 'عنوان صفحهٔ فایل‌ها', 'landing.page.requests': 'عنوان صفحهٔ درخواست‌ها',
}
const panelSections = Array.from(new Map(drawerItems.map(item => [item.link, item])).values())
const panelFields = {
    'panel.dashboard.title': 'عنوان خوش‌آمدگویی پیشخوان', 'panel.dashboard.subtitle': 'متن معرفی پیشخوان',
    'panel.sidebar.brand': 'نام بالای منوی پنل', 'panel.sidebar.caption': 'توضیح بالای منو',
    'panel.sidebar.support': 'عنوان پشتیبانی', 'panel.sidebar.supportText': 'توضیح پشتیبانی',
    'panel.quick.file': 'دکمهٔ سریع ثبت فایل', 'panel.quick.request': 'دکمهٔ سریع ثبت درخواست',
    'panel.quick.create': 'عنوان دکمهٔ ایجاد جدید',
}

export default function PresentationSettings({settings, setSettings}: {settings: PanelSettingsState; setSettings: SettingsSetter}) {
    const [section, setSection] = useState('dashboard')
    const [target, setTarget] = useState('sections')
    const labels = settings.presentation.labels
    const updateLabel = (key: string, value: string) => setSettings(previous => {
        const labels = {...previous.presentation.labels}
        if (value) labels[key] = value
        else delete labels[key]
        return {...previous, presentation: {...previous.presentation, labels}}
    })
    const labelInput = (key: string, label: string) => <TextField key={key} fullWidth label={label}
        value={labels[key] || ''} inputProps={{maxLength: 300}}
        placeholder="متن پیش‌فرض سامانه" onChange={event => updateLabel(key, event.target.value)}/>
    const current = panelSections.find(item => item.link === section)
    return <Stack gap={2}>
        <SettingsSection title="فونت و اندازهٔ متن" description="قلم و اندازهٔ متن عادی، عنوان‌ها و منوها را برای پنل و لندینگ تعیین کنید.">
            <Grid container spacing={2}>
                <Grid item xs={12}>
                    <TextField select fullWidth label="قلم نوشتار" value={settings.typography.family}
                        onChange={event => setSettings(old => ({...old, typography: {...old.typography,
                            family: event.target.value as PanelSettingsState['typography']['family']}}))}>
                        <MenuItem value="default">پیش‌فرض هر بخش</MenuItem>
                        <MenuItem value="samim">صمیم</MenuItem>
                        <MenuItem value="vazirmatn">وزیرمتن</MenuItem>
                        <MenuItem value="system">قلم دستگاه</MenuItem>
                    </TextField>
                </Grid>
                {([['body','متن عادی'], ['heading','عنوان‌ها'], ['menu','منوها']] as const).map(([key,title]) =>
                    <Grid item xs={12} sm={4} key={key}><TextField select fullWidth label={title} value={settings.typography[key]}
                        onChange={event => setSettings(old => ({...old, typography: {...old.typography, [key]: Number(event.target.value)}}))}>
                        {[80,90,100,110,120,130,140].map(size => <MenuItem key={size} value={size}>{size.toLocaleString('fa-IR')}٪</MenuItem>)}
                    </TextField></Grid>)}
            </Grid>
        </SettingsSection>
        <SettingsSection title="متن و تصویر بخش‌ها" description="با خالی‌کردن متن یا حذف تصویر، مقدار پیش‌فرض سامانه نمایش داده می‌شود.">
            <Stack gap={2}>
                <TextField select label="کدام بخش را ویرایش می‌کنید؟" value={target} onChange={event => setTarget(event.target.value)}>
                    <MenuItem value="sections">عنوان، توضیح و تصویر صفحه‌های پنل</MenuItem>
                    <MenuItem value="panel">پیشخوان، منو و دسترسی سریع</MenuItem>
                    <MenuItem value="landing">صفحهٔ اصلی و منوی لندینگ</MenuItem>
                </TextField>
                {target === 'sections' ? <>
                    <TextField select label="صفحهٔ پنل" value={section} onChange={event => setSection(event.target.value)}>
                        {panelSections.map(item => <MenuItem key={item.link} value={item.link}>{item.title}</MenuItem>)}
                    </TextField>
                    {labelInput(`panel.nav.${section}`, `نام در منو · ${current?.title}`)}
                    {labelInput(`panel.heading.${section}`, 'عنوان صفحه')}
                    {labelInput(`panel.description.${section}`, 'توضیح صفحه')}
                    <ImageUploadField key={section} name={section} label="تصویر این بخش" placeholder="آدرس تصویر"
                        value={settings.presentation.sectionImages[section] || ''} onChange={value => setSettings(previous => {
                            const sectionImages = {...previous.presentation.sectionImages}
                            if (value) sectionImages[section] = value
                            else delete sectionImages[section]
                            return {...previous, presentation: {...previous.presentation, sectionImages}}
                        })}/>
                </> : target === 'panel' ? <>
                    {Object.entries(panelFields).map(([key,title]) => labelInput(key,title))}
                    {drawerGroups.map(group => labelInput(`panel.group.${group.id}`, `عنوان گروه · ${group.title}`))}
                </> : Object.entries(landingFields).map(([key,title]) => labelInput(key,title))}
            </Stack>
        </SettingsSection>
    </Stack>
}
