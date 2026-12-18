import {UserRole} from '../redux/RoleSlice'

export function canAccessUserRoute(role: UserRole | string | null, pathname: string, permissions?: {can_finance?: boolean}) {
    if (role === UserRole.SUPERADMIN && /^\/(files|requests|owners-requests|customers-requests|contracts|customers|owners)\/create\/?$/.test(pathname)) return false
    // This destination exposes only the coming-soon placeholder.
    if (/^\/advertisements(?:\/|$)/.test(pathname)) return role === UserRole.USER || role === UserRole.EXPERT || role === UserRole.AGENCY || role === UserRole.SUPERADMIN
    if (pathname === '/role-applications') return role === UserRole.USER || role === UserRole.EXPERT ||
        role === UserRole.AGENCY || role === UserRole.SUPERADMIN
    if (['/plans','/plan-capabilities'].some(path=>pathname===path||pathname.startsWith(path+'/'))) return role===UserRole.SUPERADMIN
    if (pathname.replace(/\/+$/, '') === '/profile-review') return role === UserRole.SUPERADMIN || role === UserRole.AGENCY
    if (['/workspace-roles','/sms-monitoring'].includes(pathname)) return role === UserRole.SUPERADMIN
    if(pathname==='/reports')return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||permissions?.can_finance===true
    if (pathname==='/finance'||pathname.startsWith('/finance/')) return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||permissions?.can_finance===true
    if (['/financial-settings'].some(path=>pathname===path||pathname.startsWith(path+'/'))) return role===UserRole.SUPERADMIN||role===UserRole.AGENCY
    if (['/crm','/visit-slots','/customers','/owners','/landlord-tenant','/archives'].some(path=>pathname===path||pathname.startsWith(path+'/'))) return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||role===UserRole.EXPERT
    if (pathname === '/settings' || pathname.startsWith('/settings/')) return role === UserRole.SUPERADMIN
    if (pathname === '/tasks/create') return role === UserRole.SUPERADMIN || role === UserRole.AGENCY
    if (!pathname.startsWith('/users')) return true
    if (role === UserRole.SUPERADMIN) return true
    if (pathname.replace(/\/+$/, '') === '/users/expert/create') return false
    return role === UserRole.AGENCY && (pathname === '/users' || pathname === '/users/expert' || pathname.startsWith('/users/expert/'))
}
