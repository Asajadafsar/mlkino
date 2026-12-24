import {test} from 'node:test';
import assert from 'node:assert/strict';
import {virtualTourLinks, tourUrl} from '../app/Core/virtualTours.ts';
import {toPublicFile} from '../app/Core/publicFiles.ts';

test('no links or empty platform objects cannot offer a tour', () => {
  for (const external_links of [undefined, {}, {telegram: '', eitaa: '   '}]) {
    assert.deepEqual(virtualTourLinks(toPublicFile({id: 1, kind: 'file', external_links})), {});
  }
});

test('direct API tour links are usable even without any social platform', () => {
  const file = toPublicFile({id: 1, kind: 'file', external_links: {virtual_tour: 'https://tour.example/1'}});
  assert.deepEqual(virtualTourLinks(file), {virtualTour: 'https://tour.example/1'});
});

test('all supported platform links and a direct tour remain available together', () => {
  const file = toPublicFile({id: 1, kind: 'file', external_links: {
    telegram: 'https://t.me/example/1', instagram: 'https://instagram.com/p/example/',
    eitaa: 'https://eitaa.com/example/1', virtual_tour: 'https://tour.example/1',
  }});
  assert.deepEqual(virtualTourLinks(file), {telegram: 'https://t.me/example/1',
    instagram: 'https://instagram.com/p/example/', eitaa: 'https://eitaa.com/example/1',
    virtualTour: 'https://tour.example/1'});
});

test('a supplementary link alone does not count as a virtual tour', () => {
  assert.deepEqual(virtualTourLinks(toPublicFile({id: 1, kind: 'file', external_links: {other: 'https://info.example/1'}})), {});
});

test('blank, malformed and non-web links cannot offer a tour', () => {
  for (const value of ['', ' ', null, {}, 'javascript:alert(1)', 'data:text/html,test', 'ftp://tour.example/1', 'not a url']) {
    assert.equal(tourUrl(value), undefined);
  }
});

test('legacy scheme-less platform links retain HTTPS normalization', () => {
  assert.equal(tourUrl('  t.me/example/1  '), 'https://t.me/example/1');
  assert.equal(tourUrl('http://tour.example/1'), 'http://tour.example/1');
});
