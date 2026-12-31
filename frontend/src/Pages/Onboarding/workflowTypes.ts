import type {CommissionOffer} from '../Finance/CommissionAgreements'
import type {GatewayOptions} from '../Settings/GatewaySettings'
export type Plan = {id: string; label: string; price: number; promotions: number; ai_copy?: boolean; color?: string; description?: string; features?: string[]}
export type Office = {commission_offer?:CommissionOffer;name: string; logo?: string; address: string; active_experts: number; province?: string; city?: string; district?: string}
export type ApplicationDocumentKind = 'logo' | 'license' | 'resume'
export type Application = {
    id: number; created_at: string; kind: 'expert' | 'office' | 'upgrade'; status: 'pending' | 'await_pay' | 'fix' | 'approved' | 'rejected'
    tier: string; name: string; phone: string; office_name?: string; terms_accepted_at?: string
    documents?: Partial<Record<ApplicationDocumentKind, string>>
    review_actions?: Array<'approve' | 'reject' | 'fix' | 'confirm_payment'>
    details: {commission_default_percent?:string;commission_consent?:CommissionOffer&{accepted_at:string;accepted_by:number};office_approved?: boolean; job_title?: string; specialties?: string[]; experience_years?: number; job_details?: string; monthly_price?: number; review_note?: string; payment_reference?: string; payment_provider?: string; office_transition_rules?: string[]; focus_areas?: string; property_types?: string}
    profile?: Record<string, string | boolean | null>
    completion_percent?: number
    awaiting_office_review?: boolean
    summary_only?: boolean
    zibal_checkout?: {review_required: boolean; track_id?: string; retry_verification_url?: string}
}
export type OfficeReopening = {id: number; name: string; code: string; requested_at: string}
export type WorkflowState = {
    office_reopenings?: OfficeReopening[]
    can_reuse_expert_profile?: boolean
    office_transition?: {rules: string[]; version: string} | null
    payment_provider?: 'manual' | 'zibal'
    demo_gateway: GatewayOptions; own: Application[]; incoming: Application[]; reviewed: Application[]; plans: Plan[]; terms: string
    subscription?: {office_name?: string; logo?: string; code: string; tier: string; active_tier: string; paid_until?: string; started_at?: string; ai_available: boolean; ai_entitled?: boolean; weekly_remaining?: number; weekly_limit?: number; promotion_limit?: number; promotion_duration_days?: number; promoted_files: number[]}
}
export const applicationNames = {expert: 'درخواست همکاری', office: 'درخواست دفتر املاک', upgrade: 'تمدید یا ارتقای اشتراک'}
export const statuses = {pending: 'در انتظار بررسی', await_pay: 'در انتظار پرداخت', fix: 'نیاز به اطلاعات بیشتر', approved: 'تأیید شده', rejected: 'رد شده'}
export const number = (value: number) => value.toLocaleString('fa-IR')
export const date = (value?: string) => value ? new Date(value).toLocaleDateString('fa-IR') : '—'
export const profileLabels: Record<string, string> = {
    agency_name: 'نام دفتر', office_province: 'استان', office_city: 'شهر', office_address: 'نشانی', occupancy_type: 'نوع مالکیت',
    lease_end_date: 'پایان اجاره', landline: 'تلفن ثابت', office_district: 'منطقه', office_neighborhood: 'محله',
    license_number: 'شماره پروانه', license_expires_at: 'اعتبار پروانه', description: 'نوع فعالیت',
}
