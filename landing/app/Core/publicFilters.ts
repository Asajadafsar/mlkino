import {readPublicOrdering} from './publicOrdering.ts';
import {readPublicDeal, withPublicDeal, type PublicDeal} from './publicDealFilters.ts';

export const AREA_MIN = 30;
export const AREA_MAX = 1000;
export const AMENITY_VALUES = {privateDeed: 'پارکینگ', elevator: 'آسانسور', warehouse: 'انباری', largeBalcony: 'بالکن', roofGarden: 'روف گاردن'} as const;
export const OCCUPANCY_VALUES = {empty: 'تخلیه', owner: 'مالک', tenant: 'مستاجر'} as const;
export type AmenityKey = keyof typeof AMENITY_VALUES;
export type PropertyStatus = keyof typeof OCCUPANCY_VALUES;
export type RoomCount = 'all' | `${number}` | `${number}+`;
export interface FilterState {
  dealType: PublicDeal;
  areaRange: [string, string];
  roomCount: RoomCount;
  amenities: Record<AmenityKey, boolean>;
  propertyStatus: PropertyStatus[];
}
export const EMPTY_FILTERS: FilterState = {
  dealType: 'buy', areaRange: ['', ''], roomCount: 'all',
  amenities: {privateDeed: false, elevator: false, warehouse: false, largeBalcony: false, roofGarden: false}, propertyStatus: [],
};
const numberText = (value: string) => value.replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[٬,]/g, '').trim();
export function rangeError(from: string, to: string, label = 'متراژ') {
  const values = [from, to].map(numberText);
  if (values.some(value => value && (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1e16))) return `${label} را به صورت عدد معتبر و نامنفی وارد کنید.`;
  if (values.every(Boolean) && Number(values[0]) > Number(values[1])) return `حداقل ${label} نباید بیشتر از حداکثر باشد.`;
  return '';
}
export function sliderAreaValue(value: string, fallback: number) {
  const number = Number(numberText(value));
  return !value || !Number.isFinite(number) ? fallback : Math.max(AREA_MIN, Math.min(AREA_MAX, number));
}
export function readPublicFilters(params: URLSearchParams): FilterState {
  const rooms = params.get('roomCount');
  const minimum = params.get('roomsFrom') || params.get('rooms');
  const roomCount: RoomCount = rooms && /^\d+$/.test(rooms) ? rooms as RoomCount : minimum && /^\d+$/.test(minimum) ? `${Number(minimum)}+` as RoomCount : 'all';
  const amenities = new Set((params.get('amenities') || '').split('|'));
  const occupancy = new Set((params.get('occupancyStatus') || '').split('|'));
  return {
    dealType: readPublicDeal(params), areaRange: [params.get('areaFrom') || '', params.get('areaTo') || ''], roomCount,
    amenities: Object.fromEntries(Object.entries(AMENITY_VALUES).map(([key, value]) => [key, amenities.has(value)])) as FilterState['amenities'],
    propertyStatus: (Object.keys(OCCUPANCY_VALUES) as PropertyStatus[]).filter(key => occupancy.has(OCCUPANCY_VALUES[key])),
  };
}
export function withPublicFilters(params: {toString(): string}, filters: FilterState) {
  const error = rangeError(...filters.areaRange);
  if (error) throw Error(error);
  const next = withPublicDeal(params, filters.dealType);
  for (const [key, raw] of [['areaFrom', filters.areaRange[0]], ['areaTo', filters.areaRange[1]]] as const) {
    const value = numberText(raw);
    if (value) next.set(key, ['areaFrom', 'areaTo', 'priceFrom', 'priceTo', 'roomCount', 'roomsFrom', 'buildYear', 'buildYearFrom', 'buildYearTo', 'totalFloor', 'floor'].includes(key) ? numberText(value) : value); else next.delete(key);
  }
  next.delete('roomCount'); next.delete('roomsFrom'); next.delete('rooms'); next.delete('advanced');
  if (filters.roomCount !== 'all') next.set(filters.roomCount.endsWith('+') ? 'roomsFrom' : 'roomCount', filters.roomCount.replace('+', ''));
  const supported = new Set<string>(Object.values(AMENITY_VALUES));
  const amenities = new Set((next.get('amenities') || '').split('|').filter(value => value && !supported.has(value)));
  for (const key of Object.keys(AMENITY_VALUES) as AmenityKey[]) if (filters.amenities[key]) amenities.add(AMENITY_VALUES[key]);
  if (amenities.size) next.set('amenities', [...amenities].join('|')); else next.delete('amenities');
  if (filters.propertyStatus.length) next.set('occupancyStatus', filters.propertyStatus.map(key => OCCUPANCY_VALUES[key]).join('|')); else next.delete('occupancyStatus');
  return next;
}
export function clearPublicFilters(params: {toString(): string}) {
  const next = new URLSearchParams(params.toString());
  for (const key of ['page', 'province', 'county', 'city', 'district', 'neighborhood', 'propertyType', 'landUse', 'landSubtype', 'contractType', 'deal', 'areaFrom', 'areaTo', 'priceFrom', 'priceTo', 'roomCount', 'rooms', 'roomsFrom', 'buildYear', 'buildYearFrom', 'buildYearTo', 'totalFloor', 'floor', 'amenities', 'occupancyStatus', 'documentType', 'q', 'search', 'advanced']) next.delete(key);
  return next;
}
export function catalogFilters(params: URLSearchParams, featured = false) {
  const next = new URLSearchParams();
  for (const key of ['page', 'province', 'county', 'city', 'district', 'neighborhood', 'propertyType', 'landUse', 'areaFrom', 'areaTo', 'priceFrom', 'priceTo', 'roomCount', 'roomsFrom', 'buildYear', 'buildYearFrom', 'buildYearTo', 'totalFloor', 'floor', 'amenities', 'occupancyStatus', 'documentType']) {
    const value = params.get(key); if (value) next.set(key, ['areaFrom', 'areaTo', 'priceFrom', 'priceTo', 'roomCount', 'roomsFrom', 'buildYear', 'buildYearFrom', 'buildYearTo', 'totalFloor', 'floor'].includes(key) ? numberText(value) : value);
  }
  next.set('contractType', readPublicDeal(params) === 'rent' ? 'رهن و اجاره' : 'فروش');
  if (params.get('landSubtype')) next.set('landUse', params.get('landSubtype')!);
  if (params.get('q') || params.get('search')) next.set('search', params.get('q') || params.get('search')!);
  if (!next.has('roomsFrom') && params.get('rooms')) next.set('roomsFrom', params.get('rooms')!);
  next.set('ordering', readPublicOrdering(params));
  if (featured) next.set('featured', '1');
  return next;
}

export function expandedPublicParams(params: URLSearchParams) {
  const raw = params.get('advanced');
  if (!raw) return params;
  let input: Partial<FilterState>;
  try {input = JSON.parse(raw);} catch {throw Error('اطلاعات فیلترهای پیشرفته معتبر نیست؛ فیلترها را پاک کنید.');}
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('ساختار فیلترهای پیشرفته معتبر نیست.');
  if (input.areaRange && (!Array.isArray(input.areaRange) || input.areaRange.length !== 2)) throw Error('بازه متراژ معتبر نیست.');
  const statuses = input.propertyStatus || [];
  if (!Array.isArray(statuses) || statuses.some(key => !Object.hasOwn(OCCUPANCY_VALUES, key))) throw Error('وضعیت قدیمی ملک قابل اعمال نیست؛ وضعیت سکونت را دوباره انتخاب کنید.');
  const state: FilterState = {...EMPTY_FILTERS, ...input, areaRange: input.areaRange ? input.areaRange.map(value => String(value ?? '')) as [string, string] : ['', ''], amenities: {...EMPTY_FILTERS.amenities, ...input.amenities}, propertyStatus: statuses};
  if (!['buy', 'rent'].includes(state.dealType) || typeof state.roomCount !== 'string' || !/^(all|[0-9]+\+?)$/.test(state.roomCount)) throw Error('نوع معامله یا تعداد خواب معتبر نیست.');
  const translated = withPublicFilters(new URLSearchParams(), state);
  const next = new URLSearchParams(params);
  for (const [key, value] of translated) if (!next.has(key)) next.set(key, value);
  next.delete('advanced');
  return next;
}
