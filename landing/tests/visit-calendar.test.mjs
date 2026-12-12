import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addDays, availableSlots, calendarDays, dayKey, normalizePhone, persianDate, slotLabel, timeChoices} from '../app/Core/visitCalendar.mjs';
const now = Date.parse('2026-12-12T06:00:00Z');
const slot = {id: 1, starts_at: '2026-12-12T07:15:00Z', ends_at: '2026-12-12T08:15:00Z'};

test('Tehran day boundary is independent of the browser/system time zone', () => {
  for (const zone of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
    const previous = process.env.TZ;
    try {process.env.TZ = zone; assert.equal(dayKey('2026-12-12T21:00:00Z'), '2026-12-13'); assert.equal(persianDate(slot.starts_at).format('HH:mm'), '۱۰:۴۵');}
    finally {if (previous) process.env.TZ = previous; else delete process.env.TZ;}
  }
});
test('12 real Jalali dates cross month/year boundaries and mark today/tomorrow', () => {
  const days = calendarDays('2026-12-12', now);
  assert.equal(days.length, 12); assert.equal(days[0].weekday, 'امروز'); assert.equal(days[1].weekday, 'فردا');
  assert.equal(days[0].day, '۲۱'); assert.equal(days[0].month, 'آذر');
  assert.equal(days[9].day, '۳۰'); assert.equal(days[10].day, '۱'); assert.equal(days[10].month, 'دی');
  assert.equal(days[6].friday, true);
  assert.equal(addDays('2024-02-28', 1), '2024-02-29'); assert.equal(addDays('2025-02-28', 1), '2025-03-01');
  assert.equal(calendarDays('2026-03-20', now)[1].day, '۱'); assert.equal(calendarDays('2026-03-20', now)[1].month, 'فروردین');
});
test('invalid, expired, reversed, duplicate and timezone-less slots are rejected', () => {
  const input = [slot, slot, {...slot, id:2, starts_at:'2026-12-12T01:00:00Z'}, {...slot,id:3,starts_at:'2026-12-12T11:00:00'}, {...slot,id:4,ends_at:slot.starts_at}, {...slot,id:-1}, {...slot,id:5,starts_at:'invalid'}];
  assert.deepEqual(availableSlots(input, now), [slot]);
});
test('hour tiles retain exact non-hour times and never invent availability', () => {
  const choices = timeChoices('2026-12-12', [slot]);
  assert.equal(choices.length, 13); assert.deepEqual(choices.filter(choice => choice.slot).map(choice => choice.slot.id), [1]);
  assert.equal(choices.find(choice => choice.key === '10:45').label, '۱۰:۴۵');
  assert.equal(choices.find(choice => choice.key === '09:00').slot, undefined);
  assert.equal(timeChoices('2026-12-13', [slot]).filter(choice => choice.slot).length, 0);
});
test('confirmation includes Tehran dates for visits crossing midnight', () => {
  const label = slotLabel({id:9,starts_at:'2026-12-12T20:00:00Z',ends_at:'2026-12-12T21:00:00Z'});
  assert.match(label, /۲۳:۳۰/); assert.match(label, /۰۰:۳۰/); assert.match(label, /۲۱ آذر/); assert.match(label, /۲۲ آذر/);
});
test('Persian/Arabic digits and +98 contacts normalize consistently with backend', () => {
  assert.equal(normalizePhone('+۹۸ ۹۱۲-۳۴۵-۶۷۸۹'), '09123456789');
  assert.equal(normalizePhone('٠٩١٢٣٤٥٦٧٨٩'), '09123456789');
});
