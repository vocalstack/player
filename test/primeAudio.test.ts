import { test } from 'node:test';
import assert from 'node:assert/strict';
import { silentWav, silentWavUri } from '../src/core/primeAudio.ts';

test('the sound played inside a tap is a short, silent, well-formed WAV', () => {
  const b = silentWav();
  const v = new DataView(b.buffer);
  const tag = (at: number) => String.fromCharCode(...b.slice(at, at + 4));
  assert.equal(tag(0), 'RIFF');
  assert.equal(tag(8), 'WAVE');
  assert.equal(tag(36), 'data');
  assert.equal(v.getUint32(4, true), b.length - 8);
  assert.equal(v.getUint32(40, true), b.length - 44);
  assert.equal(v.getUint32(24, true), 44_100);
  assert.ok(b.slice(44).every((x) => x === 0));
  assert.ok(silentWavUri().startsWith('data:audio/wav;base64,UklGR'));
});

class Fake {
  paused = true;
  src = '';
  plays = 0;
  pauses = 0;
  resolve: (() => void) | null = null;
  play() { this.plays += 1; this.paused = false; return new Promise<void>((r) => { this.resolve = r; }); }
  pause() { this.pauses += 1; this.paused = true; }
}

test('the voice reuses its audio elements, and a tap plays silence in the very elements the clips will use', async () => {
  const { AudioPool } = await import('../src/core/primeAudio.ts');
  let made = 0;
  const pool = new AudioPool(() => { made += 1; return new Fake(); }, (a) => { a.src = ''; }, 3);
  const before = pool.take();
  before.src = 'clip-1';
  pool.prime((a) => { a.src = 'silence'; });
  assert.equal(pool.free.length, 3, 'the pool is filled inside the tap');
  assert.ok(pool.free.every((a) => a.src === 'silence' && a.plays === 1), 'each free element plays the silence');
  assert.equal(before.plays, 1, 'an element already holding a clip is started inside the tap too');
  assert.equal(before.paused, true, 'and stopped at once, so nothing of the clip is heard');
  assert.equal(before.src, 'clip-1');
  const next = pool.take();
  assert.ok(next.plays === 1, 'the next clip gets an element the tap already played');
  next.src = 'clip-2';
  next.resolve?.();
  for (const a of pool.free) a.resolve?.();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(next.src, 'clip-2', 'an element taken while its silence was still starting keeps its clip');
  assert.equal(next.paused, false);
  assert.ok(pool.free.every((a) => a.paused && a.src === ''), 'the others stop and are emptied once the silence started');
  pool.give(next);
  assert.equal(next.src, '');
  assert.ok(pool.free.includes(next), 'a finished clip gives its element back');
  assert.equal(made, 4);
  pool.give(next);
  assert.equal(pool.free.filter((a) => a === next).length, 1, 'giving twice keeps it once');
});

test('a tap does not touch an element that is speaking', async () => {
  const { AudioPool } = await import('../src/core/primeAudio.ts');
  const pool = new AudioPool(() => new Fake(), () => {}, 1);
  const a = pool.take();
  a.paused = false;
  pool.prime(() => {});
  assert.equal(a.plays, 0);
  assert.equal(a.pauses, 0);
});

const refusal = () => Object.assign(new Error('refused'), { name: 'NotAllowedError' });

test('each element is unlocked by one tap only; one the browser refused is tried again at the next tap', async () => {
  const { AudioPool } = await import('../src/core/primeAudio.ts');
  let allow = false;
  class El { paused = true; plays = 0; pauses = 0; play() { this.plays += 1; this.paused = false; if (allow) return Promise.resolve(); this.paused = true; return Promise.reject(refusal()); } pause() { this.pauses += 1; this.paused = true; } }
  const pool = new AudioPool(() => new El(), () => {}, 2);
  const next = pool.take();
  pool.prime(() => {});
  await new Promise((r) => setTimeout(r, 0));
  allow = true;
  pool.prime(() => {});
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([next.plays, ...pool.free.map((a) => a.plays)], [2, 2, 2], 'refused at the first, allowed at the second');
  pool.prime(() => {});
  assert.deepEqual([next.plays, ...pool.free.map((a) => a.plays)], [2, 2, 2], 'and left alone afterwards');
});

test('whether sound may play is asked with a silent sound; only a refusal says no, and a browser that never answers does not hold the start', async () => {
  const { soundAllowed } = await import('../src/core/primeAudio.ts');
  const el = (play: () => Promise<void>) => () => ({ paused: true, play, pause() {} });
  assert.equal(await soundAllowed(el(() => Promise.resolve())), true);
  assert.equal(await soundAllowed(el(() => Promise.reject(refusal()))), false);
  assert.equal(await soundAllowed(el(() => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })))), true);
  assert.equal(await soundAllowed(el(() => new Promise(() => {})), 10), true);
});

test('a clip that only played muted is not taken for unlocked, and a page that forbids the silent sound is not asked at every tap', async () => {
  const { AudioPool } = await import('../src/core/primeAudio.ts');
  class El { paused = true; muted = false; plays = 0; fail: Error | null = null; play() { this.plays += 1; return this.fail ? Promise.reject(this.fail) : Promise.resolve(); } pause() {} }
  const pool = new AudioPool(() => new El(), () => {}, 1);
  const quiet = pool.take();
  quiet.muted = true;
  const wait = () => new Promise((r) => setTimeout(r, 0));
  pool.prime((a) => { a.fail = Object.assign(new Error('policy'), { name: 'NotSupportedError' }); });
  await wait();
  quiet.muted = false;
  pool.prime(() => {});
  await wait();
  pool.prime(() => {});
  assert.equal(quiet.plays, 2, 'asked again once it is no longer muted, then left alone');
  assert.equal(pool.free[0].plays, 1);
});
