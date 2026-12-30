export const operationalCapabilities: Record<string, [string, 'toggle' | 'limit']> = {
    files_manage: ['مدیریت فایل‌ها', 'toggle'], files_create: ['ثبت فایل ملکی', 'toggle'],
    files_limit: ['سقف فایل‌های فعال', 'limit'], files_archive: ['بایگانی فایل‌ها', 'toggle'],
    files_featured: ['امکان ویژه‌کردن فایل', 'toggle'], featured_limit: ['سهمیه هفتگی فایل‌های ویژه (حداقل ۳)', 'limit'],
    requests_manage: ['مدیریت درخواست‌ها و ارجاع‌ها', 'toggle'], requests_limit: ['سقف درخواست‌های فعال', 'limit'],
    experts_manage: ['مدیریت کارشناسان', 'toggle'], experts_limit: ['سقف کارشناسان فعال', 'limit'],
    crm_manage: ['دسترسی به اشخاص و مشتریان', 'toggle'], reports_access: ['دسترسی به گزارش‌ها', 'toggle'],
    contracts_manage: ['مدیریت قراردادها', 'toggle'], visits_manage: ['مدیریت بازدیدها', 'toggle'],
    chat_access: ['دسترسی به گفتگو', 'toggle'], ai_copy: ['پیشنهاد متن آگهی با هوش مصنوعی', 'toggle'],
}
