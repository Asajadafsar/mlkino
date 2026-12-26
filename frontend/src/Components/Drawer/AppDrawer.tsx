import {Box, Button, Collapse, Drawer, List, ListItemButton, ListItemIcon, Stack, Typography, IconButton, Tooltip, useMediaQuery, useTheme} from '@mui/material'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import {useEffect,useState} from 'react'
import {useLocation, useNavigate} from 'react-router-dom'
import {useSelector} from 'react-redux'
import featureOptions from '../../Pages/Settings/featureOptions.json'
import {drawerGroups,drawerItems, canAccessDrawerItem} from './DrawerItems'
import {selectRole} from '../../redux/RoleSlice'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {useRealtime} from '../../Core/RealtimeContext'
import {LANDING_URL} from '../../Pages/Auth/Shared/LandingEntry'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded'
import HeadsetMicOutlinedIcon from '@mui/icons-material/HeadsetMicOutlined'
import PhoneInTalkOutlinedIcon from '@mui/icons-material/PhoneInTalkOutlined'
import {SidebarBrandMark, SidebarSkyline} from './SidebarArtwork'
import type {DrawerItemType} from './DrawerItems'
import './sidebar.css'

export const drawerWidth = 264
export function AppDrawer({user,setSelectedTitle, drawerOpen, setDrawerOpen, collapsed = false}: {collapsed?: boolean; user?: any; setSelectedTitle: (title: string) => void; drawerOpen: boolean; setDrawerOpen: (open: boolean) => void}) {
    const role = useSelector(selectRole)
    const {settings} = usePanelSettings()
    const {pendingRoleReviews = 0, pendingProfileReviews = 0} = useRealtime()
    const reviewCounts: Record<string, number> = {
        'role-applications': role === 'superadmin' || role === 'agency' ? pendingRoleReviews : 0,
        'profile-review': pendingProfileReviews,
    }
    const labelCount = (count: number) => count ? `${count.toLocaleString('fa-IR')} درخواست در انتظار بررسی` : undefined
    const reviewBadge = (count: number) => count > 0 && <span className="sidebar-review-count" aria-hidden="true">{count.toLocaleString('fa-IR')}</span>
    const labels = settings.presentation?.labels || {}
    const label = (key: string, fallback: string) => labels[key]?.trim() || fallback
    const theme = useTheme()
    const mobile = useMediaQuery(theme.breakpoints.down('mdl'))
    const rail = collapsed && !mobile
    const location = useLocation()
    const navigate = useNavigate()
    const featureForLink = Object.fromEntries(featureOptions.map(x=>[x.link,x.key]))
    const expertPermissionForLink:Record<string,string>={files:'can_manage_files',requests:'can_manage_requests',owners:'can_manage_contacts',customers:'can_manage_contacts','landlord-tenant':'can_manage_contacts','crm/owners':'can_manage_contacts','crm/customers':'can_manage_contacts',visits:'can_manage_visits','follow-ups':'can_manage_followups',finance:'can_manage_finance'}
    const visible = drawerItems.filter(item => (canAccessDrawerItem(item, role)||(['finance','reports'].includes(item.link)&&user?.permissions?.can_finance===true)) && (item.link!=='users/expert'||settings.features.experts!==false) && (!['owners','customers','landlord-tenant','crm/owners','crm/customers'].includes(item.link)||settings.features.crm!==false) && (item.comingSoon || item.link==='settings' || settings.features[featureForLink[item.link]]!==false) && (role!=='expert'||!expertPermissionForLink[item.link]||user?.permissions?.[expertPermissionForLink[item.link]]!==false))
    const selected = visible.filter(item => location.pathname === `/${item.link}` || location.pathname.startsWith(`/${item.link}/`)).sort((a,b) => b.link.length - a.link.length)[0]
    const [openGroup, setOpenGroup] = useState<string | null>(() => {
        if (selected?.groupId) return selected.groupId
        try {
            const saved: unknown = JSON.parse(localStorage.getItem('mlkino:drawer-groups') || '[]')
            return Array.isArray(saved) ? saved.reverse().find(id => typeof id === 'string' && visible.some(item => item.groupId === id)) || null : null
        } catch { return null }
    })
    useEffect(() => {
        if (selected?.groupId) setOpenGroup(selected.groupId)
    }, [selected?.groupId])
    useEffect(() => {
        try { localStorage.setItem('mlkino:drawer-groups', JSON.stringify(openGroup ? [openGroup] : [])) } catch { /* Navigation remains usable when storage is unavailable. */ }
    }, [openGroup])
    const toggleGroup = (id: string) => setOpenGroup(old => old === id ? null : id)
    const selectedTitle = selected ? label(`panel.nav.${selected.link}`, selected.title) : ''
    useEffect(() => {setSelectedTitle(selectedTitle)}, [selectedTitle, setSelectedTitle])
    const visit = (path: string) => {
        navigate('/' + path)
        if (mobile) setDrawerOpen(false)
    }
    const navigationItem = (item: DrawerItemType, child = false) => {
        const active = selected?.link === item.link
        const title = label(`panel.nav.${item.link}`, item.title)
        const count = reviewCounts[item.link] || 0
        const reviewLabel = labelCount(count)
        const description = [item.comingSoon ? 'به‌زودی' : '', reviewLabel].filter(Boolean).join('، ')
        return <Tooltip key={item.link} title={rail ? [title, description].filter(Boolean).join('، ') : ''} placement="left">
            <ListItemButton className={'sidebar-menu-button ' + (child ? 'sidebar-submenu-button' : 'sidebar-dashboard')} aria-label={title} aria-description={description} aria-current={active ? 'page' : undefined} disabled={item.disabled} selected={active} onClick={() => visit(item.link)}>
                <ListItemIcon className="sidebar-menu-icon">{item.icon}</ListItemIcon>
                {!rail && <Typography component="span" className="sidebar-menu-label">{title}</Typography>}
                {!rail && item.comingSoon && <Typography component="span" sx={{fontSize: 10, whiteSpace: 'nowrap', color: 'primary.main', bgcolor: 'action.hover', px: 1, py: .25, borderRadius: 2}}>به‌زودی</Typography>}
                {reviewBadge(count)}
            </ListItemButton>
        </Tooltip>
    }
    return <Drawer className={'panel-sidebar ' + (rail ? 'sidebar-is-collapsed' : '')} anchor="left" variant={mobile ? 'temporary' : 'permanent'} open={!mobile || drawerOpen} onClose={() => setDrawerOpen(false)}
        sx={{'& .MuiDrawer-paper': {width: rail ? 78 : drawerWidth, left: mobile ? 0 : 12, top: mobile ? 0 : 'calc(var(--panel-header-height, 84px) + 12px)', height: mobile ? '100%' : 'calc(100dvh - var(--panel-header-height, 84px) - 24px)', borderRadius: mobile ? '20px' : '22px', boxSizing: 'border-box', transition: 'width .2s', overflow: 'hidden', border: 0}}}>
        {mobile && <Stack className="sidebar-mobile-heading" direction="row" alignItems="center" justifyContent="space-between"><Typography component="h2" fontSize={16} fontWeight={800}>فهرست بخش‌ها</Typography><IconButton aria-label="بستن منو" onClick={() => setDrawerOpen(false)}><CloseRoundedIcon/></IconButton></Stack>}
        <div className="sidebar-scroll">
            <a className="sidebar-brand" href={LANDING_URL} aria-label="ملکینو؛ پنل مدیریت">
                {(mobile && settings.branding.mobileLogo || settings.branding.logo)
                    ? <img src={mobile && settings.branding.mobileLogo || settings.branding.logo} alt=""/> : <SidebarBrandMark/>}
                {!rail && <div><strong>{label('panel.sidebar.brand', settings.general?.shortName || 'ملکینو')}</strong><span>{label('panel.sidebar.caption', 'پنل مدیریت')}</span></div>}
            </a>
            <List component="nav" className="sidebar-navigation" aria-label="بخش‌های پنل">
                <Tooltip title={rail ? 'ورود به صفحه اصلی' : ''} placement="left"><Button className="sidebar-home sidebar-menu-button" fullWidth component="a" href={LANDING_URL} aria-label="ورود به صفحه اصلی"><span className="sidebar-menu-icon"><HomeOutlinedIcon/></span>{!rail && <span className="sidebar-menu-label">ورود به صفحه اصلی</span>}</Button></Tooltip>
                {visible.filter(item => !item.groupId).map(item => navigationItem(item))}
                <div className="sidebar-groups">{drawerGroups.map(group => {
                    const items = visible.filter(item => item.groupId === group.id)
                    if (!items.length) return null
                    const expanded = rail || openGroup === group.id
                    const hiddenCount = expanded ? 0 : items.reduce((total, item) => total + (reviewCounts[item.link] || 0), 0)
                    return <Box key={group.id} className={'sidebar-group ' + (selected?.groupId === group.id ? 'sidebar-group-active' : '')}>
                        {!rail && <ListItemButton className="sidebar-menu-button sidebar-group-toggle" aria-label={label(`panel.group.${group.id}`, group.title)} aria-expanded={expanded} aria-description={labelCount(hiddenCount)} aria-controls={'sidebar-group-' + group.id} onClick={() => toggleGroup(group.id)}>
                            <ListItemIcon className="sidebar-menu-icon">{group.icon}</ListItemIcon><Typography component="span" className="sidebar-menu-label">{label(`panel.group.${group.id}`, group.title)}</Typography>{reviewBadge(hiddenCount)}{expanded ? <ExpandLessRoundedIcon className="sidebar-chevron"/> : <ExpandMoreRoundedIcon className="sidebar-chevron"/>}
                        </ListItemButton>}
                        <Collapse in={expanded} timeout="auto" unmountOnExit={!rail}><List id={'sidebar-group-' + group.id} className="sidebar-submenu" disablePadding>{items.map(item => navigationItem(item, true))}</List></Collapse>
                    </Box>
                })}</div>
            </List>
            {!rail && <div className="sidebar-footer">{settings.branding.sidebarImage ? <img className="sidebar-custom-artwork" alt="" src={settings.branding.sidebarImage}/> : <SidebarSkyline/>}<section className="sidebar-support" aria-labelledby="sidebar-support-title"><span className="sidebar-support-symbol"><HeadsetMicOutlinedIcon/></span><h2 id="sidebar-support-title">{label('panel.sidebar.support', 'پشتیبانی ملکینو')}</h2><p>{label('panel.sidebar.supportText', 'در صورت نیاز با ما در تماس باشید.')}</p><Button className="sidebar-support-button" fullWidth onClick={() => visit('tickets')}><PhoneInTalkOutlinedIcon/>تماس با پشتیبانی</Button></section></div>}
        </div>
    </Drawer>
}
