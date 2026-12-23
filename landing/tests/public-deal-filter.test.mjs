import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contractTypeForDeal, readPublicDeal, withPublicDeal} from '../app/Core/publicDealFilters.ts';
import {getPublicFiles} from '../app/Core/publicFiles.ts';

test('default selection and direct rent links use the same contract as the API', () => {
  for (const [query, deal, contract] of [
    ['', 'buy', 'فروش'], ['deal=buy', 'buy', 'فروش'], ['deal=rent', 'rent', 'رهن و اجاره'],
    ['deal=unknown', 'buy', 'فروش'],
  ]) {
    assert.equal(readPublicDeal(new URLSearchParams(query)), deal);
    assert.equal(contractTypeForDeal(deal), contract);
  }
});

test('existing explicit contract links retain their meaning when aliases conflict', () => {
  assert.equal(readPublicDeal(new URLSearchParams({deal: 'buy', contractType: 'رهن و اجاره'})), 'rent');
  assert.equal(readPublicDeal(new URLSearchParams({deal: 'rent', contractType: 'فروش'})), 'buy');
});

test('applying rent replaces stale sale criteria, resets page and preserves other filters', () => {
  const original = new URLSearchParams({deal: 'buy', contractType: 'فروش', page: '4', city: 'قم', areaFrom: '120', q: 'ملک تست'});
  const before = original.toString();
  const next = withPublicDeal(original, 'rent');
  assert.equal(next.get('deal'), 'rent');
  assert.equal(next.get('contractType'), 'رهن و اجاره');
  assert.equal(next.has('page'), false);
  assert.equal(next.get('city'), 'قم');
  assert.equal(next.get('areaFrom'), '120');
  assert.equal(next.get('q'), 'ملک تست');
  assert.equal(original.toString(), before);
});

test('switching back to sale survives serialized navigation and browser restoration', () => {
  const rent = withPublicDeal(new URLSearchParams({page: '2'}), 'rent');
  const buy = withPublicDeal(rent, 'buy');
  assert.equal(readPublicDeal(new URLSearchParams(buy.toString())), 'buy');
  assert.equal(buy.get('contractType'), 'فروش');
  assert.equal(readPublicDeal(new URLSearchParams(rent.toString())), 'rent');
});

test('the real catalog client sends the selected contract for files, requests and featured lists', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(new URL(url));
    return new Response(JSON.stringify({data: {results: [], total_results: 0, page_size: 24}}));
  };
  try {
    for (const kind of ['file', 'request']) {
      const filters = withPublicDeal(new URLSearchParams({featured: '1'}), 'rent');
      await getPublicFiles('https://catalog.example', filters.toString(), new AbortController().signal, kind);
      const query = requests.at(-1).searchParams;
      assert.equal(query.get('contractType'), 'رهن و اجاره');
      assert.equal(query.get('kind'), kind);
      assert.equal(query.get('featured'), '1');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
