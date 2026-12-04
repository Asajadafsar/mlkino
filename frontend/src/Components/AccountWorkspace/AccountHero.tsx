import {useSectionAppearance} from '../../Core/useSectionAppearance'
import {PersonOutline,SettingsOutlined} from '@mui/icons-material'
import './accountWorkspace.css'
export function AccountHero({profile=false}:{profile?:boolean}){const copy=useSectionAppearance(profile?'پروفایل کاربری':'تنظیمات سامانه',profile?'مشاهده و ویرایش اطلاعات حساب کاربری، امنیت و ترجیحات شخصی.':'مدیریت تنظیمات کلی سامانه، اطلاعات عمومی و نحوه عملکرد پلتفرم.',profile?'/assets/users-3d.webp':'/assets/settings-3d.webp');return <header className="account-hero panel-section-hero"><span>{profile?<PersonOutline/>:<SettingsOutlined/>}</span><div><h1>{copy.title}</h1><p>{copy.description}</p></div><img src={copy.image} alt=""/></header>}
