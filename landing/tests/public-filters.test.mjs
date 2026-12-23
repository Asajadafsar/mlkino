import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EMPTY_FILTERS, readPublicFilters, withPublicFilters, clearPublicFilters, catalogFilters, rangeError, expandedPublicParams, sliderAreaValue} from '../app/Core/publicFilters.ts';
import {getPublicFiles} from '../app/Core/publicFiles.ts';

test('no imaginary area, bedrooms, amenities or occupancy is selected by default', () => {
  assert.deepEqual(readPublicFilters(new URLSearchParams()), EMPTY_FILTERS);
});
test('area change preserves unrelated filters and has no implicit upper cap', () => {
  const params = new URLSearchParams({city: 'قم', priceFrom: '100', page: '4'});
  const next = withPublicFilters(params, {...EMPTY_FILTERS, areaRange: ['۹۰۰', '']});
  assert.equal(next.get('areaFrom'), '900'); assert.equal(next.has('areaTo'), false);
  assert.equal(next.get('city'), 'قم'); assert.equal(next.get('priceFrom'), '100'); assert.equal(next.has('page'), false);
  assert.deepEqual(readPublicFilters(next).areaRange, ['900', '']);
});
test('all amenities and real occupancy values survive URL, reload and API conversion', () => {
  const state = {...EMPTY_FILTERS, dealType: 'rent', roomCount: '4+', amenities: Object.fromEntries(Object.keys(EMPTY_FILTERS.amenities).map(key => [key, true])), propertyStatus: ['empty', 'owner']};
  const next = withPublicFilters(new URLSearchParams(), state);
  assert.deepEqual(readPublicFilters(new URLSearchParams(next.toString())), state);
  const api = catalogFilters(next, true);
  assert.equal(api.get('roomsFrom'), '4'); assert.equal(api.get('roomCount'), null);
  assert.equal(api.get('amenities'), 'پارکینگ|آسانسور|انباری|بالکن|روف گاردن');
  assert.equal(api.get('occupancyStatus'), 'تخلیه|مالک'); assert.equal(api.get('featured'), '1');
});
test('exact and minimum bedroom counts retain their different meanings', () => {
  assert.equal(readPublicFilters(new URLSearchParams({roomCount: '4'})).roomCount, '4');
  assert.equal(readPublicFilters(new URLSearchParams({roomsFrom: '2'})).roomCount, '2+');
  const next = withPublicFilters(new URLSearchParams({roomsFrom: '4'}), {...EMPTY_FILTERS, roomCount: '2'});
  assert.equal(next.get('roomCount'), '2'); assert.equal(next.has('roomsFrom'), false);
});
test('invalid, negative and reversed ranges are rejected before navigation', () => {
  for (const range of [['900', '100'], ['-1', ''], ['NaN', ''], ['Infinity', ''], ['1e20', '']]) {
    assert.ok(rangeError(...range)); assert.throws(() => withPublicFilters(new URLSearchParams(), {...EMPTY_FILTERS, areaRange: range}));
  }
  assert.equal(rangeError('0', '100'), ''); assert.equal(rangeError('۹۰۰', '۱۰۰۰'), '');
});
test('reset clears all filter types including search aliases and legacy advanced JSON', () => {
  const params = new URLSearchParams({deal: 'rent', areaFrom: '900', amenities: 'آسانسور', roomsFrom: '4', occupancyStatus: 'تخلیه', priceFrom: '100', city: 'قم', q: 'ملک', advanced: '{}', page: '5', ordering: 'newest'});
  assert.deepEqual(Object.fromEntries(clearPublicFilters(params)), {ordering: 'newest'});
});
test('legacy advanced search JSON is translated into real API parameters', () => {
  const params = expandedPublicParams(new URLSearchParams({propertyType: 'آپارتمان', advanced: JSON.stringify({...EMPTY_FILTERS, areaRange: [900, 1200], roomCount: '3', amenities: {...EMPTY_FILTERS.amenities, elevator: true}})}));
  const api = catalogFilters(params);
  assert.equal(api.get('areaFrom'), '900'); assert.equal(api.get('areaTo'), '1200'); assert.equal(api.get('propertyType'), 'آپارتمان');
  assert.equal(api.get('roomCount'), '3'); assert.equal(api.get('amenities'), 'آسانسور'); assert.equal(params.has('advanced'), false);
  assert.throws(() => expandedPublicParams(new URLSearchParams({advanced: 'not JSON'})));
});
test('API receives area, property type, all supported filters and correct result kind', async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      const params = new URL(url).searchParams;
      for (const [key, value] of Object.entries({areaFrom: '900', occupancyStatus: 'تخلیه', propertyType: 'آپارتمان', amenities: 'آسانسور', kind: 'request'})) assert.equal(params.get(key), value);
      return new Response(JSON.stringify({data: {results: [], total_results: 0, page_size: 24}}));
    };
    await getPublicFiles('https://catalog.example', catalogFilters(new URLSearchParams({areaFrom: '900', occupancyStatus: 'تخلیه', propertyType: 'آپارتمان', amenities: 'آسانسور'})).toString(), new AbortController().signal, 'request');
  } finally {globalThis.fetch = previous;}
});
test('server validation errors are visible instead of a generic empty result', async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({areaFrom: ['عدد معتبر وارد کنید.']}), {status: 400});
    await assert.rejects(getPublicFiles('https://catalog.example', '', new AbortController().signal), /عدد معتبر/);
  } finally {globalThis.fetch = previous;}
});

test('Persian numeric input is canonical for the API and safe for the slider', () => {
  const api = catalogFilters(new URLSearchParams({priceFrom: '۹٬۰۰۰٬۰۰۰', areaFrom: '۹۰۰'}));
  assert.equal(api.get('priceFrom'), '9000000'); assert.equal(api.get('areaFrom'), '900');
  assert.equal(sliderAreaValue('۹۰۰', 30), 900); assert.equal(sliderAreaValue('invalid', 30), 30);
  assert.ok(rangeError('0x10', '100'));
});
