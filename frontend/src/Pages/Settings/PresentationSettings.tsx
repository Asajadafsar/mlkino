import {useState} from 'react'
import {Alert, Button, Grid, MenuItem, Stack, TextField, Typography} from '@mui/material'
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
    'panel.dashboard.title': 'عنوان خوش‌آمدگویی پیشخوان', 'panel.dashboard.subtitle': 'متن زیر لوگوی پیشخوان',
    'panel.dashboard.welcome': 'متن خوش‌آمدگویی پیشخوان', 'panel.dashboard.summary': 'توضیح خوش‌آمدگویی پیشخوان',
    'panel.sidebar.brand': 'نام بالای منوی پنل', 'panel.sidebar.caption': 'توضیح بالای منو',
    'panel.sidebar.support': 'عنوان پشتیبانی', 'panel.sidebar.supportText': 'توضیح پشتیبانی',
    'panel.quick.file': 'دکمهٔ سریع ثبت فایل', 'panel.quick.request': 'دکمهٔ سریع ثبت درخواست',
    'panel.quick.create': 'عنوان دکمهٔ ایجاد جدید',
}

const copyDefaults: Record<string, string> = {
    'landing.home.title': 'ملکینو، مدیریت هوشمند املاک',
    'landing.home.subtitle': 'خرید، فروش، رهن و اجاره ملک در سراسر کشور',
    'landing.home.categories': 'دسته‌بندی‌های ملک',
    'landing.home.latestFiles': 'فایل‌های ملکی', 'landing.home.latestRequests': 'درخواست‌های ملکی',
    'landing.nav.home': 'صفحه اصلی', 'landing.nav.files': 'فایل‌های ملکی', 'landing.nav.requests': 'درخواست‌های ملکی',
    'landing.nav.profile': 'ملکینوی من', 'landing.nav.vip': 'فایل‌های ویژه', 'landing.nav.saved': 'ذخیره‌ها',
    'landing.nav.reminders': 'یادآوری‌ها', 'landing.nav.search': 'جستجوی پیشرفته',
    'landing.nav.submit': 'ثبت', 'landing.nav.submitDesktop': 'ثبت ملک / درخواست', 'landing.nav.drawer': 'منوی ملکینو',
    'landing.nav.city': 'انتخاب شهر', 'landing.page.search': 'جستجوی پیشرفته ملک',
    'landing.page.categories': 'دسته‌بندی‌های ملک', 'landing.page.files': 'فایل‌های ملکی',
    'landing.page.requests': 'درخواست‌های ملکی',
    'panel.dashboard.title': '👋 سلام {نام} عزیز', 'panel.dashboard.subtitle': 'مدیریت هوشمند املاک',
    'panel.dashboard.welcome': 'به داشبورد مدیریتی {پلتفرم} خوش آمدید',
    'panel.dashboard.summary': 'نمای کلی عملکرد امروز، وضعیت املاک، درخواست‌ها و تیم مشاوران شما',
    'panel.sidebar.brand': 'ملکینو', 'panel.sidebar.caption': 'پنل مدیریت', 'panel.sidebar.support': 'پشتیبانی ملکینو',
    'panel.sidebar.supportText': 'در صورت نیاز با ما در تماس باشید.', 'panel.quick.file': 'ثبت فایل',
    'panel.quick.request': 'ثبت درخواست', 'panel.quick.create': 'جدید',
}
const sectionCopy: Record<string, [string, string]> = {
    dashboard: ['👋 سلام {نام} عزیز', copyDefaults['panel.dashboard.summary']],
    profile: ['پروفایل کاربری', 'مشاهده و ویرایش اطلاعات حساب کاربری، امنیت و ترجیحات شخصی.'],
    settings: ['تنظیمات سامانه', 'مدیریت تنظیمات کلی سامانه، اطلاعات عمومی و نحوه عملکرد پلتفرم.'],
    reminders: ['مدیریت یادآوری‌های من', 'یادداشت‌ها و کارهایی که نمی‌خواهید فراموش کنید، فقط برای خودتان.'],
    contracts: ['مدیریت قراردادها', 'ایجاد، مشاهده و مدیریت تمامی قراردادهای ملکی'],
    tickets: ['مدیریت تیکت‌ها و پشتیبانی', 'درخواست‌ها را بررسی کنید، پاسخ دهید و روند رسیدگی را مدیریت نمایید.'],
    announcements: ['مدیریت اطلاعیه‌ها', 'با ایجاد، ویرایش و مدیریت اطلاعیه‌ها، کاربران خود را از آخرین اخبار و تغییرات مطلع کنید.'],
    'activity-logs': ['گزارش فعالیت‌ها و لاگ‌ها', 'رویدادهای سیستم، عملیات کاربران و درخواست‌های موفق و ناموفق را بررسی کنید.'],
}

export default function PresentationSettings({settings, setSettings}: {settings: PanelSettingsState; setSettings: SettingsSetter}) {
    const [section, setSection] = useState('dashboard')
    const [target, setTarget] = useState('sections')
    const [fontError, setFontError] = useState('')
    const [fileName, setFileName] = useState('')
    const labels = settings.presentation.labels
    const uploadFont = async (file?: File) => {
        if (!file) return
        setFontError('')
        const extension = file.name.toLowerCase().split('.').pop()
        if (!['woff', 'woff2'].includes(extension || '') || !file.size || file.size > 2 * 1024 * 1024) {
            setFontError('فایل WOFF یا WOFF2 با حجم حداکثر ۲ مگابایت انتخاب کنید.')
            return
        }
        try {
            if (typeof FontFace === 'function') await new FontFace('MLKinoUpload', await file.arrayBuffer()).load()
            const blob = new Blob([file], {type:'font/' + extension})
            const data = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader()
                reader.onload = () => resolve(String(reader.result))
                reader.onerror = reject
                reader.readAsDataURL(blob)
            })
            setSettings(previous => ({...previous, typography:{...previous.typography, customFont:data, family:'custom'}}))
            setFileName(file.name)
        } catch {
            setFontError('خواندن وب‌فونت انجام نشد.')
        }
    }

    const updateLabel = (key: string, value: string) => setSettings(previous => {
        const labels = {...previous.presentation.labels}
        labels[key] = value
        return {...previous, presentation: {...previous.presentation, labels}}
    })
    const labelInput = (key: string, label: string, currentDefault = copyDefaults[key] || '') => <TextField key={key} fullWidth label={label}
        value={labels[key] ?? currentDefault} inputProps={{maxLength: 300}}
        helperText={key.startsWith('panel.dashboard.') && currentDefault.includes('{') ? 'می‌توانید از {نام} یا {پلتفرم} استفاده کنید.' : undefined} onChange={event => updateLabel(key, event.target.value)}/>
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
                        <MenuItem value="custom" disabled={!settings.typography.customFont}>وب‌فونت بارگذاری‌شده</MenuItem>
                    </TextField>
                </Grid>
                <Grid item xs={12}>
                    <Stack direction={{xs:'column',sm:'row'}} gap={1} alignItems={{sm:'center'}}>
                        <Button variant="outlined" component="label">بارگذاری وب‌فونت
                            <input hidden type="file" accept=".woff,.woff2,font/woff,font/woff2" aria-label="فایل وب‌فونت"
                                onChange={event => {void uploadFont(event.target.files?.[0]); event.target.value = ''}}/>
                        </Button>
                        <Typography variant="caption">{settings.typography.customFont ? fileName || 'وب‌فونت ذخیره‌شده' : 'WOFF یا WOFF2، حداکثر ۲ مگابایت'}</Typography>
                        {settings.typography.customFont && <Button onClick={() => {
                            setFileName('')
                            setSettings(old => ({...old, typography:{...old.typography, customFont:'', family:old.typography.family === 'custom' ? 'default' : old.typography.family}}))
                        }}>حذف وب‌فونت</Button>}
                    </Stack>
                    {fontError && <Alert severity="error">{fontError}</Alert>}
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
                    {labelInput(`panel.nav.${section}`, `نام در منو · ${current?.title}`, current?.title)}
                    {labelInput(`panel.heading.${section}`, 'عنوان صفحه', sectionCopy[section]?.[0] || current?.title)}
                    {labelInput(`panel.description.${section}`, 'توضیح صفحه', sectionCopy[section]?.[1])}
                    <ImageUploadField key={section} name={section} label="تصویر این بخش" placeholder="آدرس تصویر"
                        value={settings.presentation.sectionImages[section] || ''} onChange={value => setSettings(previous => {
                            const sectionImages = {...previous.presentation.sectionImages}
                            if (value) sectionImages[section] = value
                            else delete sectionImages[section]
                            return {...previous, presentation: {...previous.presentation, sectionImages}}
                        })}/>
                </> : target === 'panel' ? <>
                    {Object.entries(panelFields).map(([key,title]) => labelInput(key,title))}
                    {drawerGroups.map(group => labelInput(`panel.group.${group.id}`, `عنوان گروه · ${group.title}`, group.title))}
                </> : Object.entries(landingFields).map(([key,title]) => labelInput(key,title))}
            </Stack>
        </SettingsSection>
    </Stack>
}
