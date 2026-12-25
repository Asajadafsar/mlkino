import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogFeedQuery, createPublicCatalogFeed} from '../app/Core/publicCatalogFeed.ts';
import {getPublicFiles} from '../app/Core/publicFiles.ts';

const item = id => ({id, title: 'ملک '+id});
const page = (number, ids, hasMore=true, count=60) => ({page: number, items: ids.map(item), count, pageSize: 20, hasMore});
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => {resolve=ok;reject=fail;});
  return {promise, resolve, reject};
}

test('feed query preserves filters/sort, fixes page size and supports legacy page links', () => {
  const result = catalogFeedQuery('featured=1&ordering=cheapest&areaFrom=900&page=3&page_size=99');
  assert.equal(result.firstPage, 3);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(result.filters)), {areaFrom:'900', featured:'1', ordering:'cheapest', page_size:'20'});
  for (const value of ['', '0', '-1', '1.5', 'Infinity', 'bad', '9007199254740992']) {
    assert.equal(catalogFeedQuery('page='+value).firstPage, 1);
  }
});

test('pages append in order, keep old items during loading and stop after the final page', async () => {
  const next = deferred(), calls = [];
  const feed = createPublicCatalogFeed(async number => {
    calls.push(number);
    return number===1 ? page(1,[1,2]) : next.promise;
  });
  await feed.loadMore();
  const firstItem = feed.getSnapshot().items[0];
  const loading = feed.loadMore();
  assert.equal(feed.getSnapshot().loading, true);
  assert.deepEqual(feed.getSnapshot().items.map(row=>row.id), [1,2]);
  next.resolve(page(2,[3,4],false,4));
  await loading;
  assert.deepEqual(feed.getSnapshot().items.map(row=>row.id), [1,2,3,4]);
  assert.equal(feed.getSnapshot().items[0], firstItem);
  assert.equal(feed.getSnapshot().loading, false);
  assert.equal(feed.getSnapshot().count, 4);
  assert.equal(feed.getSnapshot().pageSize, 20);
  assert.equal(feed.getSnapshot().hasMore, false);
  await feed.loadMore();
  assert.deepEqual(calls, [1,2]);
});

test('repeated observer callbacks make only one request for a page', async () => {
  const pending = deferred(), calls = [];
  const feed = createPublicCatalogFeed(number => {calls.push(number);return pending.promise;});
  const first = feed.loadMore();
  await Promise.all([feed.loadMore(),feed.loadMore(),feed.loadMore()]);
  assert.deepEqual(calls, [1]);
  pending.resolve(page(1,[1],false,1));await first;
  assert.equal(feed.getSnapshot().items.length, 1);
});

test('overlapping pages and duplicate rows do not duplicate displayed cards', async () => {
  const feed = createPublicCatalogFeed(async number => number===1 ? page(1,[1,1,2]) : page(2,[2,3,3,4],false));
  await feed.loadMore();await feed.loadMore();
  assert.deepEqual(feed.getSnapshot().items.map(row=>row.id), [1,2,3,4]);
});

test('a later-page error preserves old items, stops automatic retries and retries that same page', async () => {
  let fail = true;
  const calls = [];
  const feed = createPublicCatalogFeed(async number => {
    calls.push(number);
    if (number===2 && fail) throw Error('network unavailable');
    return number===1 ? page(1,[1,2]) : page(2,[3],false,3);
  });
  await feed.loadMore();await feed.loadMore();
  assert.deepEqual(feed.getSnapshot().items.map(row=>row.id), [1,2]);
  assert.equal(feed.getSnapshot().error, 'network unavailable');
  assert.equal(feed.getSnapshot().page, 1);
  await feed.loadMore();await feed.loadMore();
  assert.deepEqual(calls,[1,2]);
  fail=false;await feed.retry();
  assert.deepEqual(calls,[1,2,2]);
  assert.deepEqual(feed.getSnapshot().items.map(row=>row.id),[1,2,3]);
  assert.equal(feed.getSnapshot().error,'');
});

test('an initial request failure can be retried without skipping the first page', async () => {
  let attempts = 0;
  const feed = createPublicCatalogFeed(async number => {
    assert.equal(number,1);
    if (++attempts===1) throw Error('offline');
    return page(1,[1],false,1);
  });
  await feed.loadMore();assert.equal(feed.getSnapshot().items.length,0);
  await feed.retry();assert.equal(feed.getSnapshot().items.length,1);
});

test('cancel aborts a pending request and ignores its late response after a restart', async () => {
  const old = deferred();let oldSignal,calls=0;
  const feed = createPublicCatalogFeed((number,signal) => {
    calls++;
    if(calls===1){oldSignal=signal;return old.promise;}
    return Promise.resolve(page(number,[10],false,1));
  });
  const stale = feed.loadMore();feed.cancel();assert.equal(oldSignal.aborted,true);
  await feed.loadMore();old.resolve(page(1,[99]));await stale;
  assert.deepEqual(feed.getSnapshot().items.map(row=>row.id),[10]);
});

test('separate query/kind feeds never mix records when an old request finishes late', async () => {
  const stalePage = deferred();
  const old = createPublicCatalogFeed(()=>stalePage.promise);
  const pending = old.loadMore();old.cancel();
  const fresh = createPublicCatalogFeed(async()=>page(1,[8],false,1));
  await fresh.loadMore();stalePage.resolve(page(1,[99]));await pending;
  assert.deepEqual(fresh.getSnapshot().items.map(row=>row.id),[8]);
  assert.deepEqual(old.getSnapshot().items,[]);
});

test('empty pages stop fetching even if the server still reports more results', async () => {
  let calls=0;
  const feed=createPublicCatalogFeed(async number=>{calls++;return page(number,[],true,100);});
  await feed.loadMore();await feed.loadMore();
  assert.equal(feed.getSnapshot().hasMore,false);assert.equal(calls,1);
});

test('legacy deep links load the requested page first, then append its successor', async () => {
  const calls=[];
  const feed=createPublicCatalogFeed(async number=>{calls.push(number);return page(number,[number],number<4);},3);
  await feed.loadMore();await feed.loadMore();
  assert.deepEqual(calls,[3,4]);assert.equal(feed.getSnapshot().firstPage,3);
});

test('snapshot subscriptions observe loading and completion and unsubscribe cleanly', async () => {
  const feed=createPublicCatalogFeed(async()=>page(1,[1],false,1));
  const states=[];
  const unsubscribe=feed.subscribe(()=>states.push(feed.getSnapshot().loading));
  await feed.loadMore();assert.deepEqual(states,[true,false]);
  unsubscribe();feed.cancel();assert.deepEqual(states,[true,false]);
});

test('catalog client exposes server pagination metadata for all three catalog scopes', async () => {
  const original=globalThis.fetch;
  try {
    for (const [kind,featured] of [['file','0'],['file','1'],['request','']]) {
      globalThis.fetch=async url=>{
        const params=new URL(url).searchParams;
        assert.equal(params.get('kind'),kind);assert.equal(params.get('page'),'2');assert.equal(params.get('page_size'),'20');
        if(featured)assert.equal(params.get('featured'),featured);
        return new Response(JSON.stringify({data:{results:[{id:7,kind}],total_results:25,page_size:20,page:2,has_more:false}}));
      };
      const result=await getPublicFiles('https://catalog.example', 'page=2&page_size=20'+(featured?'&featured='+featured:''),new AbortController().signal,kind);
      assert.equal(result.page,2);assert.equal(result.hasMore,false);assert.equal(result.count,25);
    }
  } finally {globalThis.fetch=original;}
});
