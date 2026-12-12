import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PreviewWait, busyRetryMs, previewBusy, waitsForClone } from '../src/core/previewWait.ts';
import { STILL_BEING_MADE, cloneIdOf } from '../src/core/voicePreviewUrl.ts';

const A = '01a264d0-39dd-7680-9571-56f34cc20e96';
const B = '01a264d0-39dd-7680-9571-56f34cc20e97';

type Answer = { status: number; retryAfter?: string | null; body?: { code?: string; message?: string } | null; pushDuring?: string | null };

function page(answers: Answer[]) {
  const wait = new PreviewWait<{ id: string }>();
  const asked: string[] = [];
  const played: string[] = [];
  const timers: { at: number; fn: () => void }[] = [];
  const signal = (speakerId: string | null) => {
    const v = wait.ready(speakerId);
    if (v) press(v);
  };
  const press = (v: { id: string }) => {
    wait.cancel();
    timers.length = 0;
    wait.ask(v);
    const waits = cloneIdOf(v.id) != null;
    let timed = false;
    const ask = () => {
      asked.push(v.id);
      const a = answers.shift()!;
      if (a.pushDuring !== undefined) signal(a.pushDuring);
      if (a.status === 200) { played.push(v.id); return; }
      if (previewBusy(a.status)) {
        const after = timed ? null : busyRetryMs(a.retryAfter ?? null, a.body ?? null);
        if (after != null) { timed = true; timers.push({ at: after, fn: ask }); return; }
        wait.cancel();
        return;
      }
      if (waits && waitsForClone(v.id, a.status, a.body ?? null) && wait.hold(v)) ask();
    };
    ask();
  };
  const tick = () => { const t = timers.splice(0); for (const x of t) x.fn(); return t.map((x) => x.at); };
  return { wait, asked, played, press, signal, tick, timers };
}

const making: Answer = { status: 409, body: { code: 'invalid_state', message: STILL_BEING_MADE } };

test('a clone still being made waits, and plays once when its ready signal comes', () => {
  const p = page([making, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.equal(p.wait.id, `clone:${A}`);
  assert.deepEqual(p.played, []);
  p.signal(A);
  assert.deepEqual(p.asked, [`clone:${A}`, `clone:${A}`]);
  assert.deepEqual(p.played, [`clone:${A}`]);
  p.signal(A);
  p.signal(null);
  assert.equal(p.asked.length, 2);
  assert.deepEqual(p.played, [`clone:${A}`]);
});

test('one ready signal asks once: still being made then, it waits for the next signal', () => {
  const p = page([making, making, { status: 200 }]);
  p.press({ id: A });
  p.signal(A);
  assert.equal(p.asked.length, 2);
  assert.equal(p.wait.id, A);
  assert.deepEqual(p.played, []);
  p.signal(A.toUpperCase());
  assert.equal(p.asked.length, 3);
  assert.deepEqual(p.played, [A]);
});

test('pressing another voice cancels the wait', () => {
  const p = page([making, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  p.press({ id: 'aria' });
  assert.equal(p.wait.id, null);
  p.signal(A);
  assert.deepEqual(p.asked, [`clone:${A}`, 'aria']);
  assert.deepEqual(p.played, ['aria']);
});

test('a ready push that lands while the press is being answered is not lost: it asks once at once', () => {
  const p = page([{ ...making, pushDuring: A }, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.deepEqual(p.asked, [`clone:${A}`, `clone:${A}`]);
  assert.deepEqual(p.played, [`clone:${A}`]);
  assert.equal(p.wait.id, null);
});

test('a push for another speaker during the press is not taken for this one', () => {
  const p = page([{ ...making, pushDuring: B }, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.equal(p.asked.length, 1);
  assert.equal(p.wait.id, `clone:${A}`);
  p.signal(A);
  assert.deepEqual(p.played, [`clone:${A}`]);
});

test('a push during the press asks once only: still being made again, it waits for the next push', () => {
  const p = page([{ ...making, pushDuring: A }, making, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.equal(p.asked.length, 2);
  assert.equal(p.wait.id, `clone:${A}`);
  p.signal(A);
  assert.equal(p.asked.length, 3);
  assert.deepEqual(p.played, [`clone:${A}`]);
});

test('busy with a Retry-After: asked once more at that time, then only on a press, never on a timer or a push', () => {
  const p = page([{ status: 503, retryAfter: '4' }, { status: 503, retryAfter: '4' }, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.equal(p.asked.length, 1);
  assert.deepEqual(p.tick(), [4000]);
  assert.equal(p.asked.length, 2);
  assert.deepEqual(p.tick(), []);
  assert.equal(p.wait.id, null);
  p.signal(A);
  p.signal(null);
  assert.equal(p.asked.length, 2);
  assert.deepEqual(p.played, []);
  p.press({ id: `clone:${A}` });
  assert.deepEqual(p.played, [`clone:${A}`]);
});

test('a busy clone is not held: a reconnect minutes later plays nothing by itself', () => {
  const p = page([{ status: 202, body: { code: 'preview_pending' } }, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.deepEqual(p.tick(), []);
  assert.equal(p.asked.length, 1);
  assert.equal(p.wait.id, null);
  p.signal(null);
  p.signal(A);
  assert.equal(p.asked.length, 1);
  assert.deepEqual(p.played, []);
});

test('a busy answer after a push during the press is not held either', () => {
  const p = page([{ status: 202, pushDuring: A }, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  assert.equal(p.asked.length, 1);
  p.signal(null);
  assert.equal(p.asked.length, 1);
  assert.deepEqual(p.played, []);
});

test('a stock voice that is busy is asked at Retry-After once and then only on a press', () => {
  const p = page([{ status: 429, retryAfter: '2' }, { status: 429, retryAfter: '2' }]);
  p.press({ id: 'aria' });
  assert.deepEqual(p.tick(), [2000]);
  assert.deepEqual(p.tick(), []);
  p.signal(null);
  assert.equal(p.asked.length, 2);
  assert.equal(p.wait.id, null);
});

test('the time to ask again comes from Retry-After or retryAfterS, within a minute', () => {
  assert.equal(busyRetryMs('3', null), 3000);
  assert.equal(busyRetryMs(null, { data: { retryable: true, details: { retryAfterS: 5 } } }), 5000);
  assert.equal(busyRetryMs('', { retryAfterS: 2 }), 2000);
  assert.equal(busyRetryMs('0.2', null), 1000);
  assert.equal(busyRetryMs(null, { code: 'preview_pending', data: { retryable: true } }), null);
  assert.equal(busyRetryMs('1800', null), null);
  assert.equal(busyRetryMs('soon', null), null);
});

test('stopping cancels the wait', () => {
  const p = page([making]);
  p.press({ id: `clone:${A}` });
  p.wait.cancel();
  p.signal(A);
  assert.equal(p.asked.length, 1);
});

test('a ready signal for another voice does nothing', () => {
  const p = page([making, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  p.signal(B);
  assert.equal(p.asked.length, 1);
  assert.equal(p.wait.id, `clone:${A}`);
  assert.deepEqual(p.played, []);
});

test('a reconnect (no speaker named) asks the waiting voice once', () => {
  const p = page([making, { status: 200 }]);
  p.press({ id: `clone:${A}` });
  p.signal(null);
  assert.deepEqual(p.played, [`clone:${A}`]);
});

test('only a clone still being made waits; other refusals keep their message', () => {
  assert.equal(waitsForClone(`clone:${A}`, 409, making.body!), true);
  assert.equal(waitsForClone(A, 409, null), true);
  assert.equal(waitsForClone('aria', 409, making.body!), false);
  assert.equal(waitsForClone(A, 409, { code: 'invalid_state', message: "This voice is waiting for the speaker's permission." }), false);
  assert.equal(waitsForClone(A, 404, { code: 'not_found' }), false);
  assert.equal(waitsForClone(A, 409, { code: 'language_unavailable' }), false);
});
