import {canAccessUserRoute, canCreatePropertyFile} from './AccessControl'
import {UserRole} from '../redux/RoleSlice'

test.each(['/users', '/users/user', '/users/agencies/42', '/users/super-users/create', '/users/expert/42'])('superadmin can manage %s', path => {
    expect(canAccessUserRoute(UserRole.SUPERADMIN, path)).toBe(true)
})
test.each(['/users', '/users/expert', '/users/expert/42'])('agency can open only its expert area: %s', path => {
    expect(canAccessUserRoute(UserRole.AGENCY, path)).toBe(true)
})
test.each(['/users/expert/create', '/users/user', '/users/agencies', '/users/super-users/create'])('agency cannot open another management category: %s', path => {
    expect(canAccessUserRoute(UserRole.AGENCY, path)).toBe(false)
})
test.each([UserRole.USER, UserRole.EXPERT, null])('role %s cannot enter user management', role => {
    expect(canAccessUserRoute(role, '/users')).toBe(false)
    expect(canAccessUserRoute(role, '/users/expert')).toBe(false)
})

test('an approved expert can open role application history from their notification', () => {
    expect(canAccessUserRoute(UserRole.EXPERT, '/role-applications')).toBe(true)
    expect(canAccessUserRoute(null, '/role-applications')).toBe(false)
})

test('settings and task creation honor manager roles',()=>{expect(canAccessUserRoute('user','/settings')).toBe(false);expect(canAccessUserRoute('agency','/settings')).toBe(false);expect(canAccessUserRoute('expert','/tasks/create')).toBe(false);expect(canAccessUserRoute('agency','/tasks/create')).toBe(true)})


test.each([
    [UserRole.SUPERADMIN, false], [UserRole.AGENCY, true],
    [UserRole.EXPERT, true], [UserRole.USER, true], [null, false],
])('file creation entries and direct route agree for %s', (role, expected) => {
    expect(canCreatePropertyFile(role)).toBe(expected)
    expect(canAccessUserRoute(role, '/files/create')).toBe(expected)
    expect(canAccessUserRoute(role, '/files/create/')).toBe(expected)
})
test('denied experts cannot enter file creation; read routes and owner submissions remain available', () => {
    expect(canCreatePropertyFile(UserRole.EXPERT, {can_manage_files: false})).toBe(false)
    expect(canAccessUserRoute(UserRole.EXPERT, '/files/create', {can_manage_files: false})).toBe(false)
    expect(canAccessUserRoute(UserRole.SUPERADMIN, '/files')).toBe(true)
    expect(canAccessUserRoute(UserRole.USER, '/files/create')).toBe(true)
})
test.each(['files', 'fileCreation'])('file creation entries honor disabled %s feature', key => {
    expect(canCreatePropertyFile(UserRole.AGENCY, undefined, {[key]: false})).toBe(false)
    expect(canCreatePropertyFile(UserRole.EXPERT, undefined, {[key]: false})).toBe(false)
})
