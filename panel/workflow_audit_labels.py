"""Human-readable workflow operations shared by stored descriptions and the API."""
WORKFLOW_ACTIVITY_LABELS = {
    'property.featured.activated': 'ویژه‌کردن هفت‌روزه فایل',
    'property.featured.removed': 'حذف فایل از ویژه‌ها',
    'property.featured.policy.updated': 'تغییر تنظیمات فایل ویژه',
    'property.featured.payment.started': 'آغاز پرداخت ویژه‌کردن فایل',
    'property.featured.payment.verified': 'تأیید پرداخت و ویژه‌کردن فایل',
    'property.featured.payment.review': 'ارجاع پرداخت فایل ویژه برای بررسی',

    'property.created': 'ثبت پرونده ملکی',
    'property.owner.submitted': 'ثبت ملک توسط مالک',
    'property.document.attached': 'افزودن مدرک ملک',
    'property.publication': 'تغییر وضعیت انتشار ملک',
    'property.pinned': 'ویژه‌کردن فایل ملکی',
    'property.unpinned': 'حذف فایل از ویژه‌ها',
    'routing.assigned': 'ارجاع پرونده به کارشناس',
    'routing.market': 'ارجاع پرونده به بازار املاک',
    'routing.responded': 'پاسخ به ارجاع پرونده',
    'routing.expired': 'پایان مهلت پاسخ به ارجاع',
    'routing.cancelled': 'لغو ارجاع درخواست بسته‌شده',
    'routing.settings.changed': 'ویرایش تنظیمات ارجاع',
    'crm.saved': 'ثبت یا ویرایش مخاطب',
    'expert.permissions.changed': 'ویرایش اختیارات کارشناس',
    'roles.business.changed': 'ویرایش نقش‌های دفتر',
    'visit.slot.created': 'ثبت زمان قابل بازدید',
    'visit.slot.updated': 'ویرایش زمان قابل بازدید',
    'visit.booked': 'رزرو بازدید ملک',
    'visit.changed': 'تغییر وضعیت بازدید',
    'visit.result': 'ثبت نتیجه بازدید',
    'visit.queue.assigned': 'ارجاع هماهنگی بازدید به کارشناس',
    'visit.queue.exhausted': 'پایان کارشناسان قابل ارجاع بازدید',
    'visit.queue.expired': 'پایان مهلت پاسخ به ارجاع بازدید',
    'visit.queue.responded': 'پاسخ به ارجاع بازدید',
    'visit.confirmed': 'تأیید بازدید ملک',
    'offer.created': 'ثبت پیشنهاد ملک برای درخواست',
    'archive.changed': 'تغییر وضعیت بایگانی',
    'activity.saved': 'ثبت یا ویرایش پیگیری یا قرارداد',
    'activity.attachment.saved': 'افزودن پیوست پیگیری یا قرارداد',
    'finance.rate.created': 'ثبت تعرفه مالی',
    'finance.draft.created': 'ثبت پیش‌نویس سند مالی',
    'finance.posted': 'ثبت قطعی سند مالی',
    'finance.receipt.attached': 'افزودن رسید مالی',
    'commission.hiring.accepted':'پذیرش درصد کمیسیون هنگام درخواست همکاری',
    'commission.default.created':'ثبت نسخهٔ درصد پیش‌فرض دفتر',
    'commission.agreement.created':'ثبت نسخهٔ توافق کمیسیون کارشناس',
    'finance.office.share_transfer':'کسر و انتقال سهم کمیسیون',
    'finance.office.policy': 'تغییر روش مالیات کمیسیون دفتر',
    'finance.office.income': 'ثبت ورودی مالی دفتر',
    'finance.office.expense': 'ثبت هزینه دفتر',
    'finance.office.invoice': 'ثبت کمیسیون دفتر',
    'finance.office.payment': 'ثبت دریافتی کمیسیون',
    'finance.office.settlement': 'ثبت پرداخت سهم دریافت‌کننده',
    'finance.office.share_accrual': 'شناسایی سهم دریافت‌کننده',
    'divar.submitted': 'ثبت آگهی دیوارکوب',
    'divar.payment_confirmed': 'تأیید پرداخت آگهی دیوارکوب',
    'divar.payment_reconciled': 'تطبیق وضعیت پرداخت آگهی دیوارکوب',
}


def workflow_activity_label(event, metadata):
    if event == 'property.created':
        kind = metadata.get('record_kind')
        if kind in ('file', 'request'):
            return 'ثبت فایل ملکی' if kind == 'file' else 'ثبت درخواست ملکی'
    if event == 'routing.responded':
        decision = metadata.get('decision')
        if decision in ('accept', 'reject'):
            return 'پذیرش ارجاع پرونده' if decision == 'accept' else 'رد ارجاع پرونده'
    if event == 'archive.changed':
        status = metadata.get('status')
        if status in ('archived', 'restored'):
            return 'بایگانی پرونده' if status == 'archived' else 'بازیابی پرونده از بایگانی'
    return WORKFLOW_ACTIVITY_LABELS.get(event)
