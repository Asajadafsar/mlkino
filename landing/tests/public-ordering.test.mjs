import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPublicOrdering, withPublicOrdering} from '../app/Core/publicOrdering.ts';
import {catalogFilters, clearPublicFilters, readPublicFilters, withPublicFilters} from '../app/Core/publicFilters.ts';
import {getPublicFiles} from '../app/Core/publicFiles.ts';

test('direct links and default selection have a valid supported ordering', () => {
  for (const value of ['newest', 'cheapest', 'expensive']) assert.equal(readPublicOrdering(new URLSearchParams({ordering: value})), value);
  assert.equal(readPublicOrdering(new URLSearchParams()), 'newest');
  assert.equal(readPublicOrdering(new URLSearchParams({ordering: 'invalid'})), 'newest');
});
test('changing ordering resets pagination and preserves all existing filters', () => {
  const params = new URLSearchParams({page: '4', deal: 'rent', areaFrom: '900', amenities: 'آسانسور', q: 'ملک'});
  const before = params.toString();
  const next = withPublicOrdering(params, 'cheapest');
  assert.equal(next.get('ordering'), 'cheapest'); assert.equal(next.has('page'), false);
  for (const key of ['deal', 'areaFrom', 'amenities', 'q']) assert.equal(next.get(key), params.get(key));
  assert.equal(params.toString(), before);
});
test('API conversion forwards sorting for normal and featured lists', () => {
  for (const value of ['newest', 'cheapest', 'expensive']) {
    const params = catalogFilters(new URLSearchParams({ordering: value, deal: 'rent'}), true);
    assert.equal(params.get('ordering'), value); assert.equal(params.get('featured'), '1');
    assert.equal(params.get('contractType'), 'رهن و اجاره');
  }
});
test('filter changes and clearing filters keep the selected ordering', () => {
  const params = new URLSearchParams({ordering: 'expensive', areaFrom: '900'});
  const changed = withPublicFilters(params, {...readPublicFilters(params), roomCount: '4+'});
  assert.equal(changed.get('ordering'), 'expensive');
  assert.equal(clearPublicFilters(changed).get('ordering'), 'expensive');
});
test('catalog client sends actual ordering and request kind to the backend', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      const params = new URL(url).searchParams;
      assert.equal(params.get('ordering'), 'cheapest'); assert.equal(params.get('kind'), 'request');
      return new Response(JSON.stringify({data: {results: [], total_results: 0, page_size: 24}}));
    };
    await getPublicFiles('https://catalog.example', catalogFilters(new URLSearchParams({ordering: 'cheapest'})).toString(), new AbortController().signal, 'request');
  } finally {globalThis.fetch = original;}
});
