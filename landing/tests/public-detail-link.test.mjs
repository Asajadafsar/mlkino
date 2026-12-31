import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacyPropertyPath} from '../app/Core/publicDetailLink.ts';

for (const origin of ['https://mlkino.com', 'https://stage.example.com', 'http://localhost:3001']) {
  test(`legacy file detail opens the canonical property route on ${origin}`, () => {
    const path = legacyPropertyPath('7');
    const destination = new URL(path, origin);
    assert.equal(destination.origin, origin);
    assert.equal(destination.pathname, '/property/7');
  });
}

test('ordinary catalog filters without a detail id do not become detail navigation', () => {
  assert.equal(legacyPropertyPath(undefined), null);
  assert.equal(legacyPropertyPath(null), null);
});

test('invalid or ambiguous identifiers never become redirect destinations', () => {
  for (const detail of ['', '0', '-7', '00007', '7.1', 'abc', '7/other', '//other.example', 'https://other.example', ['7','8'], 7]) {
    assert.equal(legacyPropertyPath(detail), null, String(detail));
  }
});
