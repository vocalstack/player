import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startingRetryMs, STARTING_DEFAULT_MS } from '../src/core/voiceRetry.ts';

test('a 503 with Retry-After waits that long, within 1-15 s', () => {
  assert.equal(startingRetryMs(503, '1', null), 1000);
  assert.equal(startingRetryMs(503, '5', null), 5000);
  assert.equal(startingRetryMs(503, '600', null), 15000);
  assert.equal(startingRetryMs(503, '0', null), 1000);
});

test('a 503 whose Retry-After the page cannot read is still a voice starting when its body says so', () => {
  assert.equal(startingRetryMs(503, null, { code: 'engine_unavailable', retryable: true }), STARTING_DEFAULT_MS);
  assert.equal(startingRetryMs(503, null, { retryable: true }), STARTING_DEFAULT_MS);
  assert.equal(startingRetryMs(503, '', { code: 'engine_unavailable' }), STARTING_DEFAULT_MS);
});

test('anything else is not a voice starting', () => {
  assert.equal(startingRetryMs(503, null, null), null);
  assert.equal(startingRetryMs(503, null, { code: 'internal' }), null);
  assert.equal(startingRetryMs(429, '3', { retryable: true }), null);
  assert.equal(startingRetryMs(404, null, null), null);
});

test('the reading list is asked again sooner after a change and backs off while nothing new is made', async () => {
  const { listPollMs, LIST_POLL_MS, LIST_POLL_MAX_MS } = await import('../src/core/voiceRetry.ts');
  assert.equal(listPollMs(0), LIST_POLL_MS);
  assert.equal(listPollMs(1), 6_000);
  assert.equal(listPollMs(2), 12_000);
  assert.equal(listPollMs(3), LIST_POLL_MAX_MS);
  assert.equal(listPollMs(500), LIST_POLL_MAX_MS);
  assert.equal(listPollMs(-1), LIST_POLL_MS);
});

test('a line counts as coming only while its reading is being made', async () => {
  const { readingInProgress, comingLines, KICK_GRACE_MS } = await import('../src/core/voiceRetry.ts');
  assert.equal(readingInProgress({ state: 'queued', asking: false, kickedAgoMs: null }), true);
  assert.equal(readingInProgress({ state: 'running', asking: false, kickedAgoMs: null }), true);
  assert.equal(readingInProgress({ state: 'clips', asking: true, kickedAgoMs: null }), true, 'a reading being asked for');
  assert.equal(readingInProgress({ state: 'clips', asking: false, kickedAgoMs: 2_000 }), true, 'just started near the listener, before the list says so');
  assert.equal(readingInProgress({ state: 'clips', asking: false, kickedAgoMs: KICK_GRACE_MS }), false, 'a start the list never showed does not hold for ever');
  assert.equal(readingInProgress({ state: 'clips', asking: false, kickedAgoMs: null }), false, 'a reading that finished without a line does not hold on it');
  assert.equal(readingInProgress({ state: 'sealed', asking: true, kickedAgoMs: 0 }), false);
  assert.equal(readingInProgress({ state: 'failed', asking: false, kickedAgoMs: 0 }), false);
  assert.equal(readingInProgress({ state: null, asking: false, kickedAgoMs: null }), false);
  assert.deepEqual([...comingLines([4, 7], true)], [4, 7]);
  assert.equal(comingLines([4, 7], false).size, 0);
});

test('a refused start of the reading is a failure to show, a server error is tried again', async () => {
  const { kickRefused } = await import('../src/core/voiceRetry.ts');
  for (const s of [400, 403, 404, 409, 429]) assert.equal(kickRefused(s), true, String(s));
  for (const s of [200, 202, 500, 502, 503]) assert.equal(kickRefused(s), false, String(s));
});

test('the reading list is asked for as long as the reading goes on, and stops 10 minutes after the last change otherwise', async () => {
  const { keepsPolling } = await import('../src/core/voiceRetry.ts');
  assert.equal(keepsPolling({ inProgress: true, sinceChangeMs: 60 * 60_000 }), true);
  assert.equal(keepsPolling({ inProgress: false, sinceChangeMs: 9 * 60_000 }), true);
  assert.equal(keepsPolling({ inProgress: false, sinceChangeMs: 11 * 60_000 }), false);
});
