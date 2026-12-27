import {estateDate} from './estateFormat'

export const CONTRACT_STATUSES = ['پیش‌نویس', 'در حال بررسی', 'در انتظار امضا', 'نهایی', 'لغو شده', 'بایگانی‌شده', 'فعال', 'پایان یافته']

// Keep legacy API/database spellings readable without rewriting stored records.
export function contractStatus(value?: string) {
    const status = value || 'فعال'
    return status.replace(/[\s\u200c]/g, '') === 'لغوشده' ? 'لغو شده' : status
}

const labels: Record<string, string> = {
    file_name: 'ملک', status: 'وضعیت', description: 'توضیحات', full_name: 'نام و نام خانوادگی', phone_number: 'شماره تماس',
    meeting_manager: 'مدیر جلسه', contract_type: 'نوع قرارداد', contract_datetime: 'تاریخ قرارداد', date: 'تاریخ',
    agreed_price: 'مبلغ توافق', price_difference: 'اختلاف قیمت', owner_commission: 'کمیسیون مالک', buyer_commission: 'کمیسیون خریدار',
    property_id: 'شناسه ملک مرتبط', party_id: 'شناسه طرف قرارداد', party_ids: 'شناسه طرف‌های قرارداد', expert_id: 'شناسه کارشناس',
    expert_name: 'کارشناس', office_id: 'شناسه دفتر', assignee_id: 'شناسه مسئول', created_by: 'ثبت‌کننده', created_by_id: 'شناسه ثبت‌کننده',
    priority: 'اولویت', result: 'نتیجه پیگیری', call_result: 'نتیجه تماس', notes: 'یادداشت', due_at: 'مهلت اقدام', visit_id: 'شناسه بازدید',
    statusDescription: 'شرح وضعیت', nextStatus: 'وضعیت بعدی', visitStatus: 'وضعیت بازدید', archive: 'بایگانی',
    created_at: 'تاریخ ثبت', updated_at: 'آخرین ویرایش', metadata: 'اطلاعات تکمیلی',
}
const moneyFields = new Set(['agreed_price', 'price_difference', 'owner_commission', 'buyer_commission'])
const dateFields = new Set(['date', 'contract_datetime', 'due_at', 'created_at', 'updated_at'])
const priorityLabels: Record<string, string> = {low: 'کم', normal: 'عادی', high: 'فوری'}

export const contractFieldLabel = (key: string) => labels[key] || (/^[\u0600-\u06ff\s\u200c]+$/.test(key) ? key : 'اطلاعات تکمیلی')

export function contractFieldValue(key: string, value: unknown): string {
    if (value === null || value === undefined || value === '') return '—'
    if (typeof value === 'boolean') return value ? 'بله' : 'خیر'
    if (Array.isArray(value)) return value.length ? value.map(item => contractFieldValue(key, item)).join('، ') : '—'
    if (typeof value === 'object') return Object.entries(value).map(([field, item]) => `${contractFieldLabel(field)}: ${contractFieldValue(field, item)}`).join(' · ') || '—'
    if (key === 'status' || key === 'nextStatus') return contractStatus(String(value))
    if (key === 'priority') return priorityLabels[String(value)] || 'تعیین نشده'
    if (dateFields.has(key)) return estateDate(String(value), true)
    if (moneyFields.has(key) && Number.isFinite(Number(value))) return `${Number(value).toLocaleString('fa-IR')} تومان`
    if (typeof value === 'number') return value.toLocaleString('fa-IR')
    return String(value)
}
