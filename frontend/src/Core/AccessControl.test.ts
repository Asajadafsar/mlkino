import {canAccessUserRoute, canCreatePropertyFile, canCreatePropertyRequest, canCreateFollowUp} from './AccessControl'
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

test.each([
    [UserRole.SUPERADMIN, false], [UserRole.AGENCY, true],
    [UserRole.EXPERT, true], [UserRole.USER, true], [null, false],
])('request creation entries and direct route agree for %s', (role, expected) => {
    expect(canCreatePropertyRequest(role)).toBe(expected)
    expect(canAccessUserRoute(role, '/requests/create')).toBe(expected)
    expect(canAccessUserRoute(role, '/requests/create/')).toBe(expected)
})

test('expert request permissions do not affect file or read access', () => {
    const permissions = {can_manage_requests: false}
    expect(canCreatePropertyRequest(UserRole.EXPERT, permissions)).toBe(false)
    expect(canAccessUserRoute(UserRole.EXPERT, '/requests/create', permissions)).toBe(false)
    expect(canAccessUserRoute(UserRole.EXPERT, '/requests', permissions)).toBe(true)
    expect(canCreatePropertyFile(UserRole.EXPERT, permissions)).toBe(true)
    expect(canCreatePropertyRequest(UserRole.USER, permissions)).toBe(true)
    expect(canCreatePropertyRequest(UserRole.AGENCY, permissions)).toBe(true)
})

test('disabled request creation is independent of the file creation feature', () => {
    expect(canCreatePropertyRequest(UserRole.USER, undefined, {requests: false})).toBe(false)
    expect(canCreatePropertyRequest(UserRole.USER, undefined, {files: false, fileCreation: false})).toBe(true)
})


test.each([[UserRole.SUPERADMIN, true], [UserRole.AGENCY, true], [UserRole.EXPERT, true], [UserRole.USER, false], [null, false]])('follow-up creation honors role %s', (role, expected) => {
    expect(canCreateFollowUp(role as UserRole | null)).toBe(expected)
})
test('follow-up creation honors expert permissions and feature availability', () => {
    expect(canCreateFollowUp(UserRole.EXPERT, {can_manage_followups: false})).toBe(false)
    expect(canCreateFollowUp(UserRole.AGENCY, {can_manage_followups: false})).toBe(true)
    expect(canCreateFollowUp(UserRole.EXPERT, {can_manage_followups: true})).toBe(true)
    for (const role of [UserRole.SUPERADMIN, UserRole.AGENCY, UserRole.EXPERT]) {
        expect(canCreateFollowUp(role, undefined, {'follow-ups': false})).toBe(false)
    }
})

test('experts can open their private accounting while ordinary finance grants do not open office accounting',()=>{
    expect(canAccessUserRoute(UserRole.EXPERT,'/finance')).toBe(true)
    expect(canAccessUserRoute(UserRole.USER,'/finance',{can_finance:true})).toBe(false)
    expect(canAccessUserRoute(UserRole.USER,'/finance/123',{can_finance:true})).toBe(false)
})

test('commission history remains private for ordinary users on canonical and trailing-slash routes',()=>{
    for(const path of ['/commission-agreements','/commission-agreements/']){
        expect(canAccessUserRoute(UserRole.USER,path)).toBe(false)
        for(const role of [UserRole.AGENCY,UserRole.EXPERT,UserRole.SUPERADMIN])expect(canAccessUserRoute(role,path)).toBe(true)
    }
})
