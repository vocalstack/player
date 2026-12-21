import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkFailure } from '../src/data/tx.ts';

test('a video whose link failed says why', () => {
  const error = 'X asks for a sign-in to show this, and VocalStack can\'t sign in. It may be age-restricted or for members only.';
  for (const errorCode of ['link_refused', 'link_not_found', 'link_unreachable', 'link_empty', 'file_unreadable']) assert.equal(linkFailure({ error, errorCode }), error);
});

test('what is not about the link stays between the owner and VocalStack', () => {
  for (const errorCode of ['insufficient_credit', 'stopped', 'internal', null, undefined]) assert.equal(linkFailure({ error: 'x', errorCode }), null);
  for (const job of [null, undefined, { error: null, errorCode: 'link_refused' }, { error: ' ', errorCode: 'link_refused' }]) assert.equal(linkFailure(job), null);
});
