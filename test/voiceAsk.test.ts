import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectionAsk } from '../src/core/voiceAsk.ts';

const base = { lang: 'es', synthetic: false, consent: true };

test('a file that has not ended asks for its reading when it finishes', () => {
  assert.deepEqual(selectionAsk({ ...base, ended: false, file: true }), { langs: ['es'], consent: true, whenFinished: true });
  assert.deepEqual(selectionAsk({ ...base, ended: false, file: true, synthetic: true }), { langs: ['es'], voices: 'synthetic', whenFinished: true }, 'the same voices as the reading asked for after the end');
});

test('an ended recording asks as before, near a line and without whenFinished', () => {
  assert.deepEqual(selectionAsk({ ...base, ended: true, file: true, near: 12 }), { langs: ['es'], near: 12, consent: true });
  assert.deepEqual(selectionAsk({ ...base, ended: true, file: false, near: 0, synthetic: true }), { langs: ['es'], near: 0, voices: 'synthetic' });
  assert.deepEqual(selectionAsk({ ...base, ended: true, file: false, near: 3, consent: false }), { langs: ['es'], near: 3, consent: false });
});

test('a live recording that has not ended asks for nothing', () => {
  assert.equal(selectionAsk({ ...base, ended: false, file: false }), null);
  assert.equal(selectionAsk({ ...base, ended: false, file: false, near: 4 }), null);
});

test('no language, no ask', () => {
  assert.equal(selectionAsk({ ...base, lang: null, ended: false, file: true }), null);
  assert.equal(selectionAsk({ ...base, lang: null, ended: true, file: true, near: 1 }), null);
});
