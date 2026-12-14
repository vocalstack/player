import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksAtEnd, keepsSubscribing, PendingFollow, pendingRefetchMs, translatedLang, waitOf, type WaitSnap } from '../src/core/translationWait.ts';

type Answer = WaitSnap | { fail: number | undefined };

function page(answers: Answer[], lang = { current: 'es' as string | null }) {
  const timers: { fn: () => void; ms: number }[] = [];
  const waited: number[] = [];
  const asked: string[] = [];
  const heard: WaitSnap[] = [];
  const follow = new PendingFollow<WaitSnap>({
    fetch: async (l) => {
      asked.push(l);
      const a = answers.shift();
      if (!a) throw new Error('asked once too often');
      if ('fail' in a) throw { status: a.fail };
      return a;
    },
    heard: (snap, l) => { if (lang.current !== l) return false; heard.push(snap); return true; },
    wait: (fn, ms) => { const t = { fn, ms }; timers.push(t); waited.push(ms); return t; },
    cancel: (t) => { const i = timers.indexOf(t as never); if (i >= 0) timers.splice(i, 1); },
  });
  const tick = async () => {
    const t = timers.shift();
    if (!t) return false;
    t.fn();
    await new Promise((r) => setImmediate(r));
    return true;
  };
  return { follow, timers, waited, asked, heard, tick, lang };
}

const pending = { translationPending: true, state: 'finalized' };
const done = { translationPending: false, state: 'finalized' };

test('the wait between asks starts at 10 s and rises to 60 s', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 20].map(pendingRefetchMs), [10_000, 20_000, 40_000, 60_000, 60_000, 60_000]);
});

test('a pending translation is asked for again with backoff for as long as it stays pending, with no cut-off', async () => {
  const p = page([...Array(80).fill(pending), done]);
  p.follow.start('es');
  while (await p.tick()) { }
  assert.equal(p.asked.length, 81, 'more than the old 72 asks, and the answer that is no longer pending ends it');
  assert.deepEqual(p.waited.slice(0, 5), [10_000, 20_000, 40_000, 60_000, 60_000]);
  assert.equal(p.waited.length, 81);
  assert.equal(p.follow.running, false);
  assert.equal(p.timers.length, 0);
});

test('asking stops when the answer says nothing is pending', async () => {
  const p = page([pending, done]);
  p.follow.start('es');
  assert.equal(p.follow.running, true);
  while (await p.tick()) { }
  assert.equal(p.asked.length, 2);
  assert.equal(p.follow.running, false);
});

test('picking another language or leaving stops the asking at once', async () => {
  const p = page([pending, pending]);
  p.follow.start('es');
  await p.tick();
  p.follow.stop();
  assert.equal(p.timers.length, 0);
  assert.equal(p.follow.running, false);
  assert.equal(p.asked.length, 1);
});

test('an answer for a language no longer shown is dropped and ends the asking', async () => {
  const p = page([pending]);
  p.follow.start('es');
  p.lang.current = 'fr';
  await p.tick();
  assert.deepEqual(p.heard, []);
  assert.equal(p.follow.running, false);
  assert.equal(p.timers.length, 0);
});

test('a server error or a dropped connection is asked again later; a refusal is not', async () => {
  const p = page([{ fail: 503 }, { fail: undefined }, { fail: 429 }, { fail: 403 }]);
  p.follow.start('es');
  while (await p.tick()) { }
  assert.equal(p.asked.length, 4);
  assert.deepEqual(p.waited, [10_000, 20_000, 40_000, 60_000]);
  assert.equal(p.follow.running, false);
});

test('only an ended recording that says nothing is pending counts as translated', () => {
  assert.equal(translatedLang(waitOf({ translationPending: false, state: 'finalized' }, 'es'), 'es'), 'es');
  assert.equal(translatedLang(waitOf({ state: 'ended' }, 'es'), 'es'), 'es', 'an absent flag is false');
  assert.equal(translatedLang(waitOf({ translationPending: true, state: 'finalized' }, 'es'), 'es'), null);
  assert.equal(translatedLang(waitOf({ translationPending: false, state: 'live' }, 'es'), 'es'), null, 'a file or stream still going keeps translating its new lines');
  assert.equal(translatedLang(waitOf({ translationPending: false, state: 'processing' }, 'es'), 'es'), null);
  assert.equal(translatedLang(waitOf({ translationPending: false, state: 'finalized' }, 'es'), 'fr'), null, 'an answer about another language says nothing');
  assert.equal(translatedLang(null, 'es'), null);
});

test('a finalized recording keeps its subscription while its translation is pending', () => {
  const p = waitOf(pending, 'es');
  const d = waitOf(done, 'es');
  assert.equal(keepsSubscribing('finalized', p, 'es'), true);
  assert.equal(keepsSubscribing('finalized', d, 'es'), false);
  assert.equal(keepsSubscribing('finalized', null, 'es'), false, 'as before when nothing is known');
  assert.equal(keepsSubscribing('finalized', p, 'fr'), false, 'pending in a language no longer shown does not count');
  assert.equal(keepsSubscribing('finalized', p, null), false);
  assert.equal(keepsSubscribing('live', null, null), true, 'an open recording reconnects as before');
  assert.equal(keepsSubscribing('ended', d, 'es'), true);
});

test('the shown language is asked for again when the recording ends, once per state', () => {
  assert.equal(asksAtEnd(waitOf({ translationPending: false, state: 'live' }, 'es'), 'es', 'ended'), true);
  assert.equal(asksAtEnd(waitOf({ translationPending: false, state: 'ended' }, 'es'), 'es', 'finalized'), true);
  assert.equal(asksAtEnd(waitOf({ translationPending: false, state: 'finalized' }, 'es'), 'es', 'finalized'), false);
  assert.equal(asksAtEnd(null, 'es', 'finalized'), true);
  assert.equal(asksAtEnd(null, null, 'finalized'), false);
});
