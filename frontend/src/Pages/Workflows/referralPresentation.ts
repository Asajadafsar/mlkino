export type Referral = {
    id: number; property_id: number; property_kind: 'file' | 'request'; property_title: string
    location?: Record<string, string | string[] | null>; contract_type?: string; property_type?: string
    can_open_property: boolean; can_accept: boolean; expert_id: number | null; expert_name: string
    office_name?: string; status: string; expires_at: string | null; attempt: number; created_at: string
    history?: {event: string; actor_id: number | null; created_at: string}[]
}
export type ReferralResult = {results: Referral[]; total_results: number; page_size: number}
export const referralStatuses = [
    ['pending', 'در انتظار پاسخ'], ['accepted', 'پذیرفته‌شده'], ['market', 'بازار املاک ملکینو'],
    ['rejected', 'ردشده'], ['expired', 'مهلت پایان‌یافته'],
    ['cancelled', 'لغوشده'],
]
export const referralColors: Record<string, 'warning' | 'success' | 'primary' | 'error' | 'default'> = {
    pending: 'warning', accepted: 'success', market: 'primary', rejected: 'error', expired: 'default', cancelled: 'default',
}
export const referralStatus = (status: string) => referralStatuses.find(([key]) => key === status)?.[1] || 'وضعیت نامشخص'
export const referralLocation = (row: Referral) => ['province', 'city', 'district', 'neighborhood']
    .flatMap(key => row.location?.[key] || []).filter(Boolean).join('، ')
export function referralExpired(row: Referral, now: number) {
    if (row.status !== 'pending' || !row.expires_at) return false
    const expires = Date.parse(row.expires_at)
    return !Number.isFinite(expires) || expires <= now
}
export function referralDeadline(row: Referral, now: number) {
    if (row.status === 'market') return 'در انتظار پذیرش دفتر بازار'
    if (row.status !== 'pending') return 'بررسی این نوبت تمام شده است'
    if (!row.expires_at) return 'مهلت پاسخ ثبت نشده است'
    if (referralExpired(row, now)) return 'مهلت پاسخ پایان یافته است'
    return `${Math.ceil((Date.parse(row.expires_at) - now) / 60000).toLocaleString('fa-IR')} دقیقه تا پایان مهلت`
}
export const referralEvents: Record<string, string> = {
    'routing.assigned': 'پرونده به کارشناس ارجاع شد', 'routing.market': 'پرونده به بازار املاک رسید',
    'routing.responded': 'پاسخ ارجاع ثبت شد', 'routing.expired': 'مهلت پاسخ پایان یافت',
    'routing.cancelled': 'ارجاع به علت بسته‌شدن درخواست لغو شد',
}
