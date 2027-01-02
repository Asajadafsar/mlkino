export type UploadValue = File | string | null

export interface CommonUserType {
    permissions?: {can_finance?: boolean; can_manage_files?: boolean; can_manage_visits?: boolean; can_manage_followups?: boolean; can_publish?: boolean}
    workspace_roles?: {workspace_id:number;role:string}[]
    password?: string
    id: number
    first_name: string
    last_name: string
    full_name: string
    phone: string
    email: string | null
    national_code: string | null
    birth_date: string | null
    avatar: UploadValue
    province: string | null
    city: string | null
    district?: string | null
    neighborhood?: string | null
    location_defaults?: {province?: string; county?: string; city?: string; district?: string; neighborhood?: string}
    postal_code: string | null
    address: string | null
    user_type: 'consumer' | 'investor'
    role: string
    dashboard_welcome_image?: string | null
    dashboard_welcome_logo?: string | null
    office_reopen_requested?: boolean
    national_code_image?: UploadValue
    office_code?: string | null
    office_paused?: boolean
    account_status: string
    verification_status: string
    phone_verified: boolean
    national_code_verified: boolean
    is_active: boolean
    registration_required?: boolean
    managed_session?: boolean
    has_profile: boolean
    date_joined: string
    profile_updated_at?: string | null
    last_login: string | null
    role_display?: string
    user_type_display?: string
    account_status_display?: string
    verification_status_display?: string
}

export const commonUserDefaults: CommonUserType = {
    id: 0, first_name: '', last_name: '', full_name: '', phone: '',
    email: null, national_code: null, birth_date: null, avatar: null,
    province: null, city: null, postal_code: null, address: null,
    user_type: 'consumer', role: 'user', account_status: 'active',
    verification_status: 'not_started', phone_verified: false,
    national_code_verified: false, is_active: true, has_profile: false,
    date_joined: '', last_login: null,
}
