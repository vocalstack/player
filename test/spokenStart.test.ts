import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spokenOf, startLanguage } from '../src/core/spokenStart';

const KNOWN = ['de', 'en', 'he', 'no', 'pt', 'ro'];

test('the last language used in this player comes first', () => {
  assert.equal(startLanguage('de', ['ro-RO'], KNOWN), 'de');
  assert.equal(startLanguage('xx', ['ro-RO'], KNOWN), 'ro', 'one that is no longer offered is skipped');
});

test('then the first browser language that can be transcribed', () => {
  assert.equal(startLanguage(null, ['ro-RO', 'en-US'], KNOWN), 'ro');
  assert.equal(startLanguage(null, ['pt_BR'], KNOWN), 'pt');
  assert.equal(startLanguage(null, ['xx', 'de'], KNOWN), 'de');
});

test('older and regional codes find the one the list uses', () => {
  assert.equal(startLanguage(null, ['nb-NO'], KNOWN), 'no');
  assert.equal(startLanguage(null, ['iw'], KNOWN), 'he');
});

test('then English', () => {
  assert.equal(startLanguage(null, ['xx', '', null, undefined], KNOWN), 'en');
  assert.equal(startLanguage(null, [], []), 'en');
  assert.equal(startLanguage(null, ['xx'], ['de', 'ro']), 'de');
});

test('a start before the language list has loaded gets the same answer', () => {
  assert.equal(startLanguage(null, ['ro-RO'], null), 'ro');
  assert.equal(startLanguage('ja', ['ro-RO'], null), 'ja');
  assert.equal(startLanguage(null, ['ga-IE'], null), 'en', 'never a language that cannot be transcribed');
});

test('never set is one language; only an explicit null is Auto detect', () => {
  assert.equal(spokenOf(undefined, 'ro'), 'ro');
  assert.equal(spokenOf('', 'ro'), 'ro');
  assert.equal(spokenOf(null, 'ro'), null);
  assert.equal(spokenOf('ja', 'ro'), 'ja');
});
