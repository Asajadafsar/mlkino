import {formatDate, formatDateOnly} from './FormatDate'
beforeEach(() => localStorage.clear())

test.each(['Asia/Tehran', 'Pacific/Kiritimati', 'America/Los_Angeles'])('calendar deadlines have the same Persian day and no invented time in %s', timezone => {
    localStorage.setItem('mlkino:date-settings', JSON.stringify({timezone}))
    const expected = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric'}).format(new Date('2026-10-29T00:00:00Z'))
    expect(formatDateOnly('2026-10-29')).toBe(expected)
    expect(formatDateOnly('2026-10-29')).not.toMatch(/[:٫]/)
})
test('real timestamps still show their Tehran clock time', () => {
    expect(formatDate('2026-10-29T00:00:00Z')).toContain('۰۳:۳۰')
})
test.each(['2026-02-30', 'not-a-date', '2026-10-29T00:00:00Z'])('rejects invalid calendar-only input %s', value => {
    expect(formatDateOnly(value)).toBe('تاریخ نامعتبر')
})
