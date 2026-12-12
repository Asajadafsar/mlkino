import DateObjectExport from 'react-date-object';
import persian from 'react-date-object/calendars/persian.js';
import persianFa from 'react-date-object/locales/persian_fa.js';

// The package exposes a nested default in Node's CommonJS entry.
const DateObject = typeof DateObjectExport === 'function' ? DateObjectExport : DateObjectExport.default;

export const VISIT_ZONE = 'Asia/Tehran';
export const WINDOW_DAYS = 12;
const wallFormat = new Intl.DateTimeFormat('en-CA', {timeZone: VISIT_ZONE, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
/** @param {string | number | Date} value */
function wallTime(value) {
  const parts = Object.fromEntries(wallFormat.formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
/** @param {string | number | Date} value */
export const dayKey = value => wallTime(value).slice(0, 10);
/** @param {string} day @param {number} amount */
export const addDays = (day, amount) => new DateObject({date: day, format: 'YYYY-MM-DD'}).add(amount, 'days').format('YYYY-MM-DD');
/** @param {string | number | Date} value */
export const persianDate = value => new DateObject({date: wallTime(value), format: 'YYYY-MM-DD HH:mm'}).convert(persian, persianFa);
/** @param {string} start @param {number} [now] */
export function calendarDays(start, now = Date.now()) {
  const today = dayKey(now), tomorrow = addDays(today, 1);
  return Array.from({length: WINDOW_DAYS}, (_, index) => {
    const key = addDays(start, index);
    const date = new DateObject({date: key, format: 'YYYY-MM-DD'}).convert(persian, persianFa);
    return {key, weekday: key === today ? 'امروز' : key === tomorrow ? 'فردا' : date.format('dddd'), day: date.format('D'), month: date.format('MMMM'), label: date.format('dddd D MMMM YYYY'), friday: date.weekDay.index === 6};
  });
}
/** @typedef {{id: number, starts_at: string, ends_at: string}} VisitSlot */
/** @param {VisitSlot[]} input @param {number} [now] */
export function availableSlots(input, now = Date.now()) {
  const aware = /(?:Z|[+-]\d{2}:?\d{2})$/i;
  return Array.from(new Map(input.filter(slot => Number.isSafeInteger(slot?.id) && slot.id > 0 && aware.test(slot.starts_at) && aware.test(slot.ends_at) && Date.parse(slot.starts_at) > now && Date.parse(slot.ends_at) > Date.parse(slot.starts_at)).map(slot => [slot.id, slot])).values()).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id - b.id);
}
/** @param {string} day @param {VisitSlot[]} slots */
export function timeChoices(day, slots) {
  const times = new Map(Array.from({length: 12}, (_, index) => {
    const date = new DateObject({date: `${day} ${index + 9}:00`, format: 'YYYY-MM-DD H:mm'});
    return [date.format('HH:mm'), {key: date.format('HH:mm'), label: date.convert(persian, persianFa).format('H:mm'), slot: /** @type {VisitSlot | undefined} */ (undefined)}];
  }));
  for (const slot of slots.filter(slot => dayKey(slot.starts_at) === day)) {
    const key = wallTime(slot.starts_at).slice(11);
    if (!times.get(key)?.slot) times.set(key, {key, label: persianDate(slot.starts_at).format('H:mm'), slot});
  }
  return Array.from(times.values()).sort((a, b) => a.key.localeCompare(b.key));
}
/** @param {VisitSlot} slot */
export function slotLabel(slot) {
  const start = persianDate(slot.starts_at), end = persianDate(slot.ends_at);
  return `${start.format('dddd D MMMM YYYY')}، ${start.format('HH:mm')} تا ${dayKey(slot.starts_at) === dayKey(slot.ends_at) ? '' : end.format('dddd D MMMM YYYY') + '، '}${end.format('HH:mm')}`;
}
/** @param {string} value */
export const latinDigits = value => value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632)));
/** @param {string} value */
export const normalizePhone = value => latinDigits(value).replace(/[\s-]/g, '').replace(/^(?:\+98|98)/, '0');
