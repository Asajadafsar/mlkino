import {Alert, Box, Button, Stack} from '@mui/material'
import {useContext, useState} from 'react'
import {usePanelSettings} from '../Core/PanelSettingsContext'
import {useFavorites} from '../Core/FavoritesContext'
import {CurrentUserContext} from '../Core/CurrentUser'
import Appbar from './Appbar/Appbar'
import {AppDrawer, drawerWidth} from './Drawer/AppDrawer'
import {RouteScrollReset} from './RouteScrollReset'

const MainLayout = ({children}: {children: React.ReactNode}) => {
    const [selectedTitle, setSelectedTitle] = useState<string>('')
    const [drawerOpen, setDrawerOpen] = useState(false)
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem('mlkino:sidebar-collapsed') === 'true')
    const toggleCollapsed = () => setCollapsed(value => {localStorage.setItem('mlkino:sidebar-collapsed', String(!value)); return !value})
    const {settings}=usePanelSettings()
    const {user} = useContext(CurrentUserContext)
    const favorites=useFavorites()

    return (
        <Stack direction="row" bgcolor="background.default" minHeight="100vh" position={'relative'} sx={{'--panel-header-height':{xs:'132px',sm:'84px'}}}>
            <RouteScrollReset/>
            <AppDrawer
                collapsed={collapsed}
                user={user}
                setSelectedTitle={setSelectedTitle}
                drawerOpen={drawerOpen}
                setDrawerOpen={setDrawerOpen}
            />
            <Box
                component="main"
                flexGrow={1}
                sx={{
                    ml: {xs: 0, mdl: `${collapsed ? 102 : drawerWidth + 24}px`},
                    transition: 'width .2s, margin .2s',
                    minWidth: 0,
                    width: {xs: '100%', mdl: `calc(100% - ${collapsed ? 102 : drawerWidth + 24}px)`},
                }}
            >
                <Appbar
                    collapsed={collapsed}
                    onToggleCollapse={toggleCollapsed}
                    selectedTitle={selectedTitle}
                    drawerOpen={drawerOpen}
                    setDrawerOpen={setDrawerOpen}
                    user={user}
                />
                <Box sx={{pt:'calc(var(--panel-header-height) + 12px)',minWidth:0}}>{settings.general.maintenanceMode&&<Alert severity="warning" sx={{mx:3,mb:2}}>سامانه در حالت نگهداری است. عملیات کاربران موقتاً محدود شده؛ پشتیبانی در دسترس است.</Alert>}{favorites.error&&settings.features.favorites!==false&&<Alert severity="warning" sx={{mx:3,mb:2}} action={<Button onClick={favorites.reload}>تلاش مجدد</Button>}>{favorites.error}</Alert>}{children}</Box>
            </Box>
        </Stack>
    )
}

export default MainLayout
