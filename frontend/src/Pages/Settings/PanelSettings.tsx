import FeaturedPromotionSettings from './FeaturedPromotionSettings'
import {useSearchParams} from 'react-router-dom'
import PresentationSettings from './PresentationSettings'
import GatewaySettings from './GatewaySettings'
import OfficeTransitionSettings from './OfficeTransitionSettings'
import GeographySettings from './GeographySettings'
import {FieldSettings} from './FieldSettings'
import RecordFormSettings from './RecordFormSettings'
import {apiErrorMessage} from '../../Core/ApiError'
import {useEffect, useRef, useState} from 'react'
import {Alert, Box, Button, Dialog, DialogTitle, DialogContent, DialogActions, LinearProgress, Stack, Typography, Paper, List, ListItemButton, ListItemIcon, ListItemText} from '@mui/material'

import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined'
import ContactMailOutlinedIcon from '@mui/icons-material/ContactMailOutlined'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import {AccountHero} from '../../Components/AccountWorkspace/AccountHero'
import {SettingsHelp} from './SettingsHelp'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {useSelector} from 'react-redux'
import {selectIsSuperAdmin} from '../../redux/RoleSlice'
import type {PanelSettingsState} from './types'

import {GeneralSettings} from './GeneralSettings'
import {BrandingSettings} from './BrandingSettings'
import {ThemeSettings, type ThemeTarget} from './ThemeSettings'
import {SeoSettings} from './SeoSettings'
import { ContactSettings } from './ContactSettings'
import {FeatureSettings} from './FeatureSettings'
import {SETTINGS_DEFAULTS} from './defaults'
import RestartAltRounded from '@mui/icons-material/RestartAltRounded'

const categories = [
    {id:'general',title:'تنظیمات عمومی',description:'نام پنل، زبان و زمان',icon:<SettingsOutlinedIcon/>},
    {id:'branding',title:'لوگو و هویت بصری',description:'لوگو، نسخه موبایل و آیکون',icon:<ImageOutlinedIcon/>},
    {id:'presentation',title:'متن، اندازه و تصویر بخش‌ها',description:'نام بخش‌ها، عنوان صفحه‌ها و تصاویر',icon:<TuneRoundedIcon/>},
    {id:'theme',title:'رنگ و ظاهر',description:'رنگ‌های اصلی و پیش‌نمایش',icon:<PaletteOutlinedIcon/>},
    {id:'seo',title:'موتورهای جستجو',description:'عنوان، توضیحات و اشتراک‌گذاری',icon:<SearchOutlinedIcon/>},
    {id:'contact',title:'اطلاعات تماس',description:'آدرس و شبکه‌های اجتماعی',icon:<ContactMailOutlinedIcon/>},
    {id:'featured',title:'فایل‌های ویژه',description:'تعرفه، سهمیه هفتگی و مدت اعتبار',icon:<TuneRoundedIcon/>},
    {id:'gateway',title:'درگاه پرداخت',description:'روش پرداخت و مرچنت زیبال',icon:<SettingsOutlinedIcon/>},
    {id:'office-transition',title:'قوانین تبدیل کارشناس',description:'بندهای پذیرش هنگام تبدیل به املاکی',icon:<SettingsOutlinedIcon/>},
    {id:'geography',title:'مناطق و محله‌ها',description:'ثبت منطقه و محله هر شهر',icon:<TuneRoundedIcon/>},
    {id:'fields',title:'فیلدهای فرم‌ها',description:'نمایش فیلدها در هر بخش',icon:<TuneRoundedIcon/>},
    {id:'technical-fields',title:'فرم ثبت فایل و درخواست',description:'ویرایش مراحل، فیلدها و نوع ورودی',icon:<TuneRoundedIcon/>},
    {id:'features',title:'بخش‌های پنل',description:'نمایش امکانات در منو',icon:<TuneRoundedIcon/>},
]

export default function PanelSettings() {
    const {settings: saved, loading, error, save} = usePanelSettings()
    const isAdmin = useSelector(selectIsSuperAdmin)
    const [settings, setSettings] = useState<PanelSettingsState>(saved)
    const [params, setParams] = useSearchParams()
    const requestedSection = params.get('section') || 'general'
    const section = categories.some(item => item.id === requestedSection) ? requestedSection : 'general'
    const setSection = (value: string) => {
        const next = new URLSearchParams(params)
        next.set('section', value)
        setParams(next)
    }
    const [saving, setSaving] = useState(false)
    const [message, setMessage] = useState('')
    const [saveError, setSaveError] = useState('')
    const [confirmThemeReset, setConfirmThemeReset] = useState(false)
    const [themeTarget, setThemeTarget] = useState<ThemeTarget>('theme')
    const themeResetPending = useRef<ThemeTarget>()
    useEffect(() => {
        if (themeResetPending.current) {
            const target = themeResetPending.current
            themeResetPending.current = undefined
            setSettings(current => ({...current, [target]: saved[target]}))
        } else {
            setSettings(saved)
        }
    }, [saved])
    const saveChanges = async () => {
        setSaving(true); setMessage(''); setSaveError('')
        try {
            if (section === 'theme') {
                themeResetPending.current = themeTarget
                await save({[themeTarget]: settings[themeTarget]})
            } else {
                await save(settings)
            }
            setMessage(section === 'theme' ? 'رنگ‌های بخش انتخاب‌شده ذخیره شد.' : 'تنظیمات ذخیره و روی پنل اعمال شد.')
        }
        catch (error) {
            themeResetPending.current = undefined
            const details = (error as {response?: {data?: {errors?: Record<string, string[]>}}})?.response?.data?.errors
            setSaveError(details?.['recordForms.config']?.[0] || details?.['technicalFields.config']?.[0] || apiErrorMessage(error, 'ذخیره انجام نشد'))
        }
        finally {setSaving(false)}
    }

    const resetSettings = () => setSettings(saved)

    const restoreDefaultTheme = async () => {
        setConfirmThemeReset(false)
        setSaving(true); setMessage(''); setSaveError('')
        themeResetPending.current = themeTarget
        try {
            await save({[themeTarget]: {...SETTINGS_DEFAULTS[themeTarget]}})
            setMessage('رنگ و ظاهر پیش‌فرض سامانه بازنشانی شد.')
        } catch (reason) {
            themeResetPending.current = undefined
            setSaveError(apiErrorMessage(reason, 'بازنشانی رنگ‌ها انجام نشد.'))
        } finally {
            setSaving(false)
        }
    }

    return <Stack spacing={2.5} className="account-workspace settings-workspace">
        <AccountHero/>
        {loading && <LinearProgress/>}
        {(error || saveError) && <Alert severity="error">{saveError || error}</Alert>}
        {message && <Alert severity="success" onClose={()=>setMessage('')}>{message}</Alert>}
        {!isAdmin && <Alert severity="info">تغییر تنظیمات عمومی توسط سوپرادمین انجام می‌شود.</Alert>}
        <Box className="account-layout" sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'235px minmax(0,1fr)'},gap:2,alignItems:'start'}}>
            <Paper className="account-nav" variant="outlined" sx={{p:1.5,borderRadius:4,minWidth:0,maxWidth:'100%'}}><List sx={{display:{xs:'flex',md:'block'},overflowX:'auto',maxWidth:'100%',gap:1}}>{categories.map(item=><ListItemButton key={item.id} selected={section===item.id} onClick={()=>{setSection(item.id);setMessage('')}} sx={{borderRadius:2.5,mb:{md:.75},minWidth:{xs:180,md:0},'&.Mui-selected':{background:'linear-gradient(100deg,#eaf2ff,#f4f8ff)',color:'primary.main'}}}><ListItemIcon sx={{minWidth:38,color:section===item.id?'primary.main':'text.secondary'}}>{item.icon}</ListItemIcon><ListItemText primary={item.title} secondary={item.description} primaryTypographyProps={{fontWeight:700,fontSize:14}} secondaryTypographyProps={{fontSize:11,mt:.5}}/></ListItemButton>)}</List><Box sx={{p:2,borderTop:'1px solid',borderColor:'divider'}}><Typography variant="caption" color="text.secondary">تغییرات پس از ذخیره در سراسر پنل اعمال می‌شوند.</Typography></Box></Paper>
            <Stack className="account-main" spacing={2.5} sx={{minWidth:0}}>
                <Stack component="fieldset" disabled={!isAdmin || saving || loading} sx={{border:0,p:0,m:0,minWidth:0}}>
                    {section==='general' && <div className="account-general-layout"><GeneralSettings settings={settings} setSettings={setSettings}/><SettingsHelp maintenance={settings.general.maintenanceMode}/></div>}
                    {section==='branding' && <BrandingSettings settings={settings} setSettings={setSettings}/>}
                    {section==='presentation' && <PresentationSettings settings={settings} setSettings={setSettings}/>}
                    {section==='theme' && <ThemeSettings settings={settings} setSettings={setSettings} target={themeTarget} setTarget={setThemeTarget}/>}
                    {section==='seo' && <SeoSettings settings={settings} setSettings={setSettings}/>}
                    {section==='contact' && <ContactSettings settings={settings} setSettings={setSettings}/>}
                    {section==='featured' && isAdmin && <FeaturedPromotionSettings/>}
                    {section==='gateway' && isAdmin && <GatewaySettings/>}
                    {section==='office-transition' && isAdmin && <OfficeTransitionSettings/>}
                    {section==='geography' && isAdmin && <GeographySettings/>}
                    {section==='fields' && <FieldSettings settings={settings} setSettings={setSettings}/>}
                    {section==='technical-fields' && <RecordFormSettings settings={settings} setSettings={setSettings}/>}
                    {section==='features' && <FeatureSettings settings={settings} setSettings={setSettings}/>}
                </Stack>
                {!['geography', 'gateway', 'office-transition', 'featured'].includes(section) && <Paper className="account-save-bar" variant="outlined" sx={{p:2,borderRadius:3}}><Stack direction="row" justifyContent="flex-end" gap={1} flexWrap="wrap">{section==='theme' && isAdmin && <Button startIcon={<RestartAltRounded/>} onClick={()=>setConfirmThemeReset(true)} disabled={saving||loading}>بازنشانی رنگ و ظاهر</Button>}<Button variant="outlined" onClick={resetSettings} disabled={saving||loading}>بازگرداندن تغییرات ذخیره‌نشده</Button>{isAdmin&&<Button variant="contained" startIcon={<SaveOutlinedIcon/>} onClick={saveChanges} disabled={saving||loading}>{saving ? 'در حال ذخیره…' : section === 'theme' ? 'ذخیره رنگ‌های ' + (themeTarget === 'theme' ? 'پنل' : 'لندینگ') : 'ذخیره تنظیمات'}</Button>}</Stack></Paper>}
            </Stack>
        </Box>
        <Dialog open={confirmThemeReset} onClose={()=>setConfirmThemeReset(false)} fullWidth maxWidth="xs">
            <DialogTitle>بازنشانی رنگ و ظاهر</DialogTitle>
            <DialogContent><Typography>رنگ‌ها و حالت نمایش {themeTarget === 'theme' ? 'پنل مدیریت' : 'لندینگ'} به مقادیر اولیهٔ ملکینو برمی‌گردند.</Typography></DialogContent>
            <DialogActions><Button onClick={()=>setConfirmThemeReset(false)}>انصراف</Button><Button variant="contained" onClick={restoreDefaultTheme}>بازنشانی به پیش‌فرض</Button></DialogActions>
        </Dialog>
    </Stack>
}
