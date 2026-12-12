import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PreviewWait, waitsForClone } from '../src/core/previewWait.ts';
import { STILL_BEING_MADE } from '../src/core/voicePreviewUrl.ts';

const A = '01a264d0-39dd-7680-9571-56f34cc20e96';
const B = '01a264d0-39dd-7680-9571-56f34cc20e97';

type Answer = { status: number; body?: { code?: string; message?: string } | null };

function page(answers: Answer[]) {
  const wait = new PreviewWait<{ id: string }>();
  const asked: string[] = [];
  const played: string[] = [];
  const press = (v: { id: string }) => {
    wait.cancel();
    asked.push(v.id);
    const a = answers.shift()!;
    if (a.status === 200) { played.push(v.id); return; }
    if (waitsForClone(v.id, a.status, a.body ?? null)) wait.hold(v);
  };
  const signal = (speakerId: string | null) => {
    const v = wait.ready(speakerId);
    if (v) press(v);
  };
  return { wait, asked, played, press, signal };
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
