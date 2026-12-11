import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STILL_BEING_MADE, cloneIdOf, previewFailure, previewPath } from '../src/core/voicePreviewUrl.ts';

const ID = '01a264d0-39dd-7680-9571-56f34cc20e96';

test('a voice with a previewUrl is previewed where the server says', () => {
  assert.equal(previewPath({ id: `clone:${ID}`, previewUrl: `/v1/speakers/${ID}/preview?lang=ro&transcription=t1` }, 'en', 't2'), `/v1/speakers/${ID}/preview?lang=ro&transcription=t1`);
});

test('a clone without a previewUrl goes to the speaker preview, never the catalogue route', () => {
  assert.equal(previewPath({ id: ID }, 'ro', 'tx-1'), `/v1/speakers/${ID}/preview?lang=ro&transcription=tx-1`);
  assert.equal(previewPath({ id: `clone:${ID}` }, 'ro', null), `/v1/speakers/${ID}/preview?lang=ro`);
  assert.equal(previewPath({ id: ID.toUpperCase() }, 'ro'), `/v1/speakers/${ID}/preview?lang=ro`);
});

test('a stock voice without a previewUrl uses the catalogue route', () => {
  assert.equal(previewPath({ id: 'aria' }, 'en', 'tx-1'), '/v1/voices/preview?voice=aria&lang=en');
  assert.equal(previewPath({ id: 'clone:aria' }, 'en'), '/v1/voices/preview?voice=clone%3Aaria&lang=en');
});

test('clone ids are recognised with or without the clone: prefix, nothing else is', () => {
  assert.equal(cloneIdOf(ID), ID);
  assert.equal(cloneIdOf(`clone:${ID}`), ID);
  assert.equal(cloneIdOf('aria'), null);
  assert.equal(cloneIdOf('clone:aria'), null);
});

test('a clone still being made says so in plain words, never a bare status', () => {
  assert.equal(previewFailure(409, { code: 'invalid_state', message: 'This voice is still being made. It can be heard as soon as it is ready.' }), 'This voice is still being made. It can be heard as soon as it is ready.');
  assert.equal(previewFailure(409, null), STILL_BEING_MADE);
  assert.ok(!previewFailure(409, { code: 'conflict' }).includes('409'));
  assert.equal(previewFailure(400, { code: 'language_unavailable', message: 'x' }), 'No voice can speak this language yet.');
  assert.equal(previewFailure(404, null), 'This voice could not be previewed (404).');
});
