import {UserRole} from '../redux/RoleSlice'

export type FileCreationPermissions = {can_finance?: boolean; can_manage_files?: boolean; can_manage_requests?: boolean}

export function canCreatePropertyFile(role: UserRole | string | null, permissions?: FileCreationPermissions, features?: Record<string, boolean>) {
    // Ordinary users submit an owner record through the separate owner-submission API.
    return [UserRole.AGENCY, UserRole.EXPERT, UserRole.USER].includes(role as UserRole)
        && (role !== UserRole.EXPERT || permissions?.can_manage_files !== false)
        && features?.files !== false && features?.fileCreation !== false
}

export function canCreatePropertyRequest(role: UserRole | string | null, permissions?: FileCreationPermissions, features?: Record<string, boolean>) {
    return [UserRole.AGENCY, UserRole.EXPERT, UserRole.USER].includes(role as UserRole)
        && (role !== UserRole.EXPERT || permissions?.can_manage_requests !== false)
        && features?.requests !== false
}

export function canCreateFollowUp(role: UserRole | string | null, permissions?: {can_manage_followups?: boolean}, features?: Record<string, boolean>) {
    return [UserRole.SUPERADMIN, UserRole.AGENCY, UserRole.EXPERT].includes(role as UserRole)
        && (role !== UserRole.EXPERT || permissions?.can_manage_followups !== false)
        && features?.['follow-ups'] !== false
}

export function canAccessUserRoute(role: UserRole | string | null, pathname: string, permissions?: FileCreationPermissions) {
    if (/^\/routing-settings(?:\/|$)/.test(pathname)) return role === UserRole.SUPERADMIN
    if (/^\/files\/create\/?$/.test(pathname)) return canCreatePropertyFile(role, permissions)
    if (/^\/requests\/create\/?$/.test(pathname)) return canCreatePropertyRequest(role, permissions)
    if (role === UserRole.SUPERADMIN && /^\/(files|requests|owners-requests|customers-requests|contracts|customers|owners)\/create\/?$/.test(pathname)) return false
    // This destination exposes only the coming-soon placeholder.
    if (/^\/advertisements(?:\/|$)/.test(pathname)) return role === UserRole.USER || role === UserRole.EXPERT || role === UserRole.AGENCY || role === UserRole.SUPERADMIN
    if (pathname === '/role-applications') return role === UserRole.USER || role === UserRole.EXPERT ||
        role === UserRole.AGENCY || role === UserRole.SUPERADMIN
    if (['/plans','/plan-capabilities'].some(path=>pathname===path||pathname.startsWith(path+'/'))) return role===UserRole.SUPERADMIN
    if (pathname.replace(/\/+$/, '') === '/profile-review') return role === UserRole.SUPERADMIN || role === UserRole.AGENCY
    if (['/workspace-roles','/sms-monitoring'].includes(pathname)) return role === UserRole.SUPERADMIN
    if(pathname==='/reports')return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||permissions?.can_finance===true
    if(/^\/commission-agreements(?:\/|$)/.test(pathname))return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||role===UserRole.EXPERT
    if (pathname==='/finance'||pathname.startsWith('/finance/')) return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||role===UserRole.EXPERT
    if (['/financial-settings'].some(path=>pathname===path||pathname.startsWith(path+'/'))) return role===UserRole.SUPERADMIN||role===UserRole.AGENCY
    if (['/crm','/visit-slots','/customers','/owners','/landlord-tenant','/archives'].some(path=>pathname===path||pathname.startsWith(path+'/'))) return role===UserRole.SUPERADMIN||role===UserRole.AGENCY||role===UserRole.EXPERT
    if (pathname === '/settings' || pathname.startsWith('/settings/')) return role === UserRole.SUPERADMIN
    if (pathname === '/tasks/create') return role === UserRole.SUPERADMIN || role === UserRole.AGENCY
    if (!pathname.startsWith('/users')) return true
    if (role === UserRole.SUPERADMIN) return true
    if (pathname.replace(/\/+$/, '') === '/users/expert/create') return false
    return role === UserRole.AGENCY && (pathname === '/users' || pathname === '/users/expert' || pathname.startsWith('/users/expert/'))
}
