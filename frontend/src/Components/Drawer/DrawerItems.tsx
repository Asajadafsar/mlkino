
import type { ReactNode } from 'react'
import AccountCircleOutlinedIcon from '@mui/icons-material/AccountCircleOutlined'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import AltRouteOutlinedIcon from '@mui/icons-material/AltRouteOutlined'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined'
import AlarmOutlinedIcon from '@mui/icons-material/AlarmOutlined'
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined'
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import BusinessCenterOutlinedIcon from '@mui/icons-material/BusinessCenterOutlined'
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined'
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined'
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined'
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import DomainVerificationOutlinedIcon from '@mui/icons-material/DomainVerificationOutlined'
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined'
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined'
import FavoriteBorderOutlinedIcon from '@mui/icons-material/FavoriteBorderOutlined'
import FeedOutlinedIcon from '@mui/icons-material/FeedOutlined'
import FindInPageOutlinedIcon from '@mui/icons-material/FindInPageOutlined'
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined'
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined'
import HandshakeOutlinedIcon from '@mui/icons-material/HandshakeOutlined'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined'
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined'
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined'
import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined'
import PriceChangeOutlinedIcon from '@mui/icons-material/PriceChangeOutlined'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import SmsOutlinedIcon from '@mui/icons-material/SmsOutlined'
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined'
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined'
import TrackChangesOutlinedIcon from '@mui/icons-material/TrackChangesOutlined'
import UpgradeOutlinedIcon from '@mui/icons-material/UpgradeOutlined'
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import { UserRole } from '../../redux/RoleSlice'


export type DrawerRole = UserRole | 'all'

export type DrawerItemType = {
    title: string
    link: string
    role: DrawerRole | DrawerRole[]
    icon: ReactNode
    disabled?: boolean
    comingSoon?: boolean
    groupId?: string
}

export type DrawerGroupType = {
    id: string
    title: string
    icon: ReactNode
}

export const canAccessDrawerItem = (
    item: DrawerItemType,
    currentRole: UserRole | null
): boolean => {
    if (!currentRole) return false

    const allowedRoles = Array.isArray(item.role)
        ? item.role
        : [item.role]

    return allowedRoles.some(
        role => role === 'all' || role === currentRole
    )
}

const iconStyle = { fontSize: '1.9rem !important' }
const groupIconStyle = { fontSize: '1.6rem !important' }

export const drawerGroups: DrawerGroupType[] = [
    {id:'estate',title:'فایل و درخواست',icon:<HomeWorkOutlinedIcon sx={groupIconStyle}/>},
    {id:'crm',title:'اشخاص و ارتباطات',icon:<GroupOutlinedIcon sx={groupIconStyle}/>},
    {id:'operations',title:'عملیات و پیگیری',icon:<BusinessCenterOutlinedIcon sx={groupIconStyle}/>},
    {id:'management',title:'مدیریت دفتر',icon:<BusinessOutlinedIcon sx={groupIconStyle}/>},
    {id:'content',title:'محتوا و اطلاع‌رسانی',icon:<CampaignOutlinedIcon sx={groupIconStyle}/>},
    {id:'account',title:'حساب و پشتیبانی',icon:<AccountCircleOutlinedIcon sx={groupIconStyle}/>},
]

export const drawerItems: DrawerItemType[] = [
    {
        title: 'پیشخوان',
        link: 'dashboard',
        role: 'all',
        icon: <DashboardOutlinedIcon sx={iconStyle} />,
    },
    {title:'ارتقای حساب',groupId:'account',link:'role-applications',role:UserRole.USER,icon:<UpgradeOutlinedIcon sx={iconStyle}/>},
    {title:'ارتقای حساب',groupId:'account',link:'role-applications',role:UserRole.EXPERT,icon:<UpgradeOutlinedIcon sx={iconStyle}/>},
    {title:'همکاری و اشتراک دفتر',groupId:'management',link:'role-applications',role:UserRole.AGENCY,icon:<HandshakeOutlinedIcon sx={iconStyle}/>},
    {title:'درخواست دفاتر',groupId:'management',link:'role-applications',role:UserRole.SUPERADMIN,icon:<DomainVerificationOutlinedIcon sx={iconStyle}/>},
    {title:'بررسی ویرایش پروفایل‌ها',groupId:'management',link:'profile-review',role:[UserRole.SUPERADMIN,UserRole.AGENCY],icon:<HowToRegOutlinedIcon sx={iconStyle}/>},
    {title:'مدیریت پلن‌ها',groupId:'management',link:'plans',role:UserRole.SUPERADMIN,icon:<WorkspacePremiumOutlinedIcon sx={iconStyle}/>},
    {title:'امکانات پلن‌ها',groupId:'management',link:'plan-capabilities',role:UserRole.SUPERADMIN,icon:<ExtensionOutlinedIcon sx={iconStyle}/>},
    {title:'فایل‌های ملکی',link:'files',role:'all',groupId:'estate',icon:<HomeWorkOutlinedIcon sx={iconStyle}/>},
    {title:'درخواست فایل',link:'requests',role:'all',groupId:'estate',icon:<FindInPageOutlinedIcon sx={iconStyle}/>},
    {title:'سیستم ارجاع',link:'assignments',role:'all',groupId:'estate',icon:<AltRouteOutlinedIcon sx={iconStyle}/>},
    {title:'علاقه‌مندی‌ها',link:'favorites',role:'all',groupId:'estate',icon:<FavoriteBorderOutlinedIcon sx={iconStyle}/>},
    {title:'صاحبان ملک',link:'crm/owners',role:[UserRole.SUPERADMIN,UserRole.AGENCY,UserRole.EXPERT],groupId:'crm',icon:<VpnKeyOutlinedIcon sx={iconStyle}/>},
    {title:'متقاضیان ملک',link:'crm/customers',role:[UserRole.SUPERADMIN,UserRole.AGENCY,UserRole.EXPERT],groupId:'crm',icon:<PersonSearchOutlinedIcon sx={iconStyle}/>},
    {title:'چت و تماس',link:'chats',role:'all',groupId:'crm',icon:<ForumOutlinedIcon sx={iconStyle}/>},
    {title:'بازدیدها',link:'visits',role:'all',groupId:'operations',icon:<EventAvailableOutlinedIcon sx={iconStyle}/>},
    {title:'پیگیری‌ها',link:'follow-ups',role:'all',groupId:'operations',icon:<TrackChangesOutlinedIcon sx={iconStyle}/>},
    {title:'قراردادها',link:'contracts',role:'all',groupId:'operations',icon:<DescriptionOutlinedIcon sx={iconStyle}/>},
    {title:'یادآوری‌ها',link:'reminders',role:'all',groupId:'operations',icon:<AlarmOutlinedIcon sx={iconStyle}/>},
    {title:'کارهای امروز',link:'tasks',role:'all',groupId:'operations',icon:<TaskAltOutlinedIcon sx={iconStyle}/>},
    {title:'بایگانی‌ها',link:'archives',role:'all',groupId:'operations',icon:<ArchiveOutlinedIcon sx={iconStyle}/>},
    {title:'مرکز عملیات',link:'workflows',role:'all',groupId:'management',icon:<AccountTreeOutlinedIcon sx={iconStyle}/>},
    {title:'تنظیمات ارجاع',link:'routing-settings',role:UserRole.SUPERADMIN,groupId:'management',icon:<TuneOutlinedIcon sx={iconStyle}/>},
    {title:'گزارش‌ها',link:'reports',role:[UserRole.SUPERADMIN,UserRole.AGENCY],groupId:'management',icon:<AssessmentOutlinedIcon sx={iconStyle}/>},
    {title:'کارشناسان من',link:'users/expert',role:UserRole.AGENCY,groupId:'management',icon:<BadgeOutlinedIcon sx={iconStyle}/>},
    {title:'کاربران',link:'users',role:UserRole.SUPERADMIN,groupId:'management',icon:<GroupOutlinedIcon sx={iconStyle}/>},
    {title:'حسابداری',link:'finance',role:[UserRole.SUPERADMIN,UserRole.AGENCY,UserRole.EXPERT],groupId:'management',icon:<CalculateOutlinedIcon sx={iconStyle}/>},
    {title:'تنظیمات مالی',link:'financial-settings',role:[UserRole.SUPERADMIN,UserRole.AGENCY],groupId:'management',icon:<PriceChangeOutlinedIcon sx={iconStyle}/>},
    {title:'نقش‌های دفاتر',link:'workspace-roles',role:UserRole.SUPERADMIN,groupId:'management',icon:<AdminPanelSettingsOutlinedIcon sx={iconStyle}/>},
    {title:'اطلاعیه‌های من',link:'my-announcements',role:'all',groupId:'account',icon:<NotificationsOutlinedIcon sx={iconStyle}/>},
    {title:'اطلاعیه‌ها',link:'announcements',role:UserRole.SUPERADMIN,groupId:'content',icon:<CampaignOutlinedIcon sx={iconStyle}/>},
    {title:'دیوارکوب',link:'advertisements',comingSoon:true,role:'all',groupId:'content',icon:<FeedOutlinedIcon sx={iconStyle}/>},
    {title:'تنظیمات',link:'settings',role:UserRole.SUPERADMIN,groupId:'account',icon:<SettingsOutlinedIcon sx={iconStyle}/>},
    {title:'مدیریت پیامک',link:'sms-monitoring',role:UserRole.SUPERADMIN,groupId:'account',icon:<SmsOutlinedIcon sx={iconStyle}/>},
    {title:'پروفایل',link:'profile',role:'all',groupId:'account',icon:<AccountCircleOutlinedIcon sx={iconStyle}/>},
    {title:'لاگ سامانه',link:'logs',role:UserRole.SUPERADMIN,groupId:'account',icon:<HistoryOutlinedIcon sx={iconStyle}/>},
    {title:'پشتیبانی',link:'tickets',role:'all',groupId:'account',icon:<SupportAgentOutlinedIcon sx={iconStyle}/>},
]
