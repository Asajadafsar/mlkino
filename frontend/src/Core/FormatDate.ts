/** A calendar deadline has no clock time or time-zone conversion. */
export const formatDateOnly = (value: string | undefined) => {
    if (!value) return 'تاریخ موجود نیست'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'تاریخ نامعتبر'
    const date = new Date(value + 'T00:00:00Z')
    if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return 'تاریخ نامعتبر'
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric'}).format(date)
}

export const formatDate = (dateString: string | undefined) => {
    if (!dateString) return 'تاریخ موجود نیست'
    const date = new Date(dateString)
    if (isNaN(date.getTime())) return 'تاریخ نامعتبر'
    let preferences={timezone:'Asia/Tehran',dateFormat:'jalali'}
    try {preferences={...preferences,...JSON.parse(localStorage.getItem('mlkino:date-settings')||'{}')}} catch {}
    try {return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        timeZone:preferences.timezone,year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',
    }).format(date)} catch {return date.toLocaleString('fa-IR')}
}
