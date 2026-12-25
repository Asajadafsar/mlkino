import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogViewKey, createCatalogViewPreferenceStore} from '../app/Core/catalogViewPreference.ts';

function browserStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}

test('all three catalogs default to grid without writing a preference', () => {
  const storage = browserStorage();
  const store = createCatalogViewPreferenceStore(() => storage);
  for (const scope of ['files', 'vip', 'requests']) {
    assert.equal(store.read(scope), 'grid');
    assert.equal(storage.getItem(catalogViewKey(scope)), null);
  }
});

test('each catalog keeps its own selection across a fresh browser session', () => {
  const storage = browserStorage();
  const store = createCatalogViewPreferenceStore(() => storage);
  store.set('files', 'list');
  store.set('vip', 'grid');
  store.set('requests', 'list');
  const reopened = createCatalogViewPreferenceStore(() => storage);
  assert.equal(reopened.read('files'), 'list');
  assert.equal(reopened.read('vip'), 'grid');
  assert.equal(reopened.read('requests'), 'list');
  reopened.set('files', 'grid');
  assert.equal(reopened.read('requests'), 'list');
  assert.equal(createCatalogViewPreferenceStore(() => storage).read('files'), 'grid');
});

test('invalid saved values use the default and invalid selections are ignored', () => {
  const storage = browserStorage();
  storage.setItem(catalogViewKey('vip'), 'unexpected');
  const store = createCatalogViewPreferenceStore(() => storage);
  assert.equal(store.read('vip'), 'grid');
  store.set('vip', 'list');
  store.set('vip', null);
  assert.equal(store.read('vip'), 'list');
  assert.equal(storage.getItem(catalogViewKey('vip')), 'list');
});

test('a blocked storage getter still allows switching and keeps scopes separate', () => {
  const store = createCatalogViewPreferenceStore(() => {throw new Error('SecurityError');});
  assert.equal(store.read('files'), 'grid');
  store.set('files', 'list');
  assert.equal(store.read('files'), 'list');
  assert.equal(store.read('vip'), 'grid');
  store.set('files', 'grid');
  assert.equal(store.read('files'), 'grid');
});

test('a failed storage write does not revert the visible selection', () => {
  const store = createCatalogViewPreferenceStore(() => ({
    getItem: () => 'grid', setItem: () => {throw new Error('QuotaExceededError');},
  }));
  assert.equal(store.read('requests'), 'grid');
  store.set('requests', 'list');
  assert.equal(store.read('requests'), 'list');
});

test('refresh propagates changes and removals from another tab', () => {
  const storage = browserStorage();
  const store = createCatalogViewPreferenceStore(() => storage);
  assert.equal(store.read('vip'), 'grid');
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  storage.setItem(catalogViewKey('vip'), 'list');
  store.refresh();
  assert.equal(store.read('vip'), 'list');
  storage.removeItem(catalogViewKey('vip'));
  store.refresh();
  assert.equal(store.read('vip'), 'grid');
  assert.equal(notifications, 2);
  unsubscribe();
  store.set('vip', 'list');
  assert.equal(notifications, 2);
});
