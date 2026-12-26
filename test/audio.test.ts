import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaKindOf } from '../src/core/audio.ts';

test('a media error names what failed to play, never its credentials', () => {
  assert.equal(mediaKindOf('https://api.vocalstack.com/v1/transcriptions/r1/audio?kind=delivery&format=ogg&access_token=secret'), 'delivery ogg');
  assert.equal(mediaKindOf('https://api.vocalstack.com/v1/transcriptions/r1/audio?kind=voice&lang=ro&format=caf&shareCode=abc'), 'voice caf ro');
  assert.equal(mediaKindOf('https://api.vocalstack.com/v1/transcriptions/r1/voice/12?lang=en&voice=x'), '12 en');
  assert.equal(mediaKindOf('/v1/transcriptions/r1/audio?kind=source&access_token=secret'), 'source', 'a relative link too');
});

test('Opus in CAF goes only to WebKit, which mis-plays Ogg; every other browser gets Ogg even when it claims CAF', async () => {
  const { pickDeliveryFormat } = await import('../src/core/audio.ts');
  assert.equal(pickDeliveryFormat({ vendor: 'Apple Computer, Inc.', caf: 'probably' }), 'caf', 'Safari, and every iOS browser');
  assert.equal(pickDeliveryFormat({ vendor: 'Google Inc.', caf: 'probably' }), 'ogg', 'Chrome said probably and could not decode it (Sentry WEB-F)');
  assert.equal(pickDeliveryFormat({ vendor: '', caf: '' }), 'ogg', 'Firefox');
  assert.equal(pickDeliveryFormat({ vendor: 'Apple Computer, Inc.', caf: '' }), 'ogg', 'an old WebKit without Opus in CAF');
});

test('a silenced clock goes quiet by volume, not mute, so a hidden Chrome tab keeps it playing; where volume is fixed (iOS) it is muted', async () => {
  const { applySound } = await import('../src/core/audio.ts');
  const el = { muted: false, volume: 1 };
  applySound(el, { muted: false, silenced: true, volume: 0.8 });
  assert.deepEqual(el, { muted: false, volume: 0 }, 'Chrome pauses a muted element in a background tab, so silence is volume 0');
  applySound(el, { muted: false, silenced: false, volume: 0.8 });
  assert.deepEqual(el, { muted: false, volume: 0.8 }, 'the volume comes back when the silence ends');
  applySound(el, { muted: true, silenced: true, volume: 0.8 });
  assert.deepEqual(el, { muted: true, volume: 0 }, 'a listener mute stays a mute');
  let v = 1;
  const fixed = { muted: false, get volume() { return v; }, set volume(_x: number) { v = 1; } };
  applySound(fixed, { muted: false, silenced: true, volume: 1 });
  assert.equal(fixed.muted, true, 'a browser that ignores volume is muted instead');
  applySound(fixed, { muted: false, silenced: false, volume: 1 });
  assert.equal(fixed.muted, false);
});

let tapping = false;
const tap = (run: () => void) => { tapping = true; try { run(); } finally { tapping = false; } };
const tick = () => new Promise((r) => setTimeout(r, 5));

class IPhone {
  private level = 1;
  private quiet = false;
  private open = false;
  paused = true;
  get volume() { return this.level; }
  set volume(x: number) { this.level = x; setTimeout(() => { this.level = 1; }, 0); }
  get muted() { return this.quiet; }
  set muted(m: boolean) {
    if (m === this.quiet) return;
    this.quiet = m;
    if (tapping) this.open = true;
    if (!m && !this.paused && !this.open) this.paused = true;
  }
  matches(s: string) { return s === ':volume-locked'; }
  play() {
    if (tapping) this.open = true;
    if (!this.quiet && !this.open) return Promise.reject(Object.assign(new Error('refused'), { name: 'NotAllowedError' }));
    this.paused = false;
    return Promise.resolve();
  }
  get heard() { return !this.paused && !this.quiet; }
}

const on = { muted: false, silenced: true, volume: 1 };
const off = { muted: false, silenced: false, volume: 1 };

test('on an iPhone a volume that was set reads back at once and is undone a moment later: the original must be silent all the same', async () => {
  const { applySound } = await import('../src/core/audio.ts');
  const a = new IPhone();
  a.volume = 0;
  assert.equal(a.volume, 0, 'the phone says the volume took');
  await tick();
  assert.equal(a.volume, 1, 'and puts it back');
  tap(() => { void a.play(); });
  assert.equal(a.heard, true);
  assert.equal(applySound(a, on), 'ok');
  await tick();
  assert.equal(a.heard, false, 'the original is not heard under the voice');
  assert.equal(a.paused, false, 'and keeps running as the clock');
  for (let k = 0; k <= 30; k++) { applySound(a, { ...on, volume: 1 - 0.8 * (k / 30) }); assert.equal(a.heard, false, 'a volume that fades does not bring it back'); }
  await tick();
  assert.equal(a.heard, false);
  assert.equal(applySound(a, off), 'ok');
  assert.equal(a.heard, true, 'a line left in the original is heard');
  applySound(a, { ...on, muted: true });
  applySound(a, { ...off, muted: true });
  assert.equal(a.heard, false, 'the listener mute outlives the voice');
});

test('an iPhone stops a sound turned on without a tap: the clock then runs on muted, and the player is told to ask for a tap', async () => {
  const { applySound, unlockSound } = await import('../src/core/audio.ts');
  const a = new IPhone();
  applySound(a, on);
  await a.play();
  assert.equal(applySound(a, off), 'refused');
  assert.equal(a.paused, false);
  assert.equal(a.muted, true);
  tap(() => unlockSound(a));
  assert.equal(applySound(a, off), 'ok');
  assert.equal(a.heard, true, 'after the next tap the sound comes on');
});

test('a tap while the original is silenced lets it be heard later without another tap, whether it was playing or paused', async () => {
  const { applySound, unlockSound } = await import('../src/core/audio.ts');
  for (const playing of [true, false]) {
    const a = new IPhone();
    applySound(a, on);
    if (playing) await a.play();
    tap(() => unlockSound(a));
    assert.equal(a.muted, true, 'the tap itself makes no sound');
    assert.equal(a.paused, !playing, 'and neither starts nor stops it');
    if (!playing) await a.play();
    assert.equal(applySound(a, off), 'ok');
    assert.equal(a.heard, true);
  }
});

test('where the volume works a tap leaves the sound alone', async () => {
  const { unlockSound } = await import('../src/core/audio.ts');
  let plays = 0;
  const a = { muted: false, volume: 0, paused: false, matches: () => false, play: () => { plays += 1; } };
  unlockSound(a);
  assert.deepEqual([a.muted, a.volume, plays], [false, 0, 0]);
});

test('a browser that does not know the volume-locked selector is not taken for an iPhone', async () => {
  const { volumeLocked } = await import('../src/core/audio.ts');
  assert.equal(volumeLocked({ matches: () => { throw new SyntaxError('unknown'); } }), false);
  assert.equal(volumeLocked({ matches: () => false }), false);
  assert.equal(volumeLocked({}), false);
  assert.equal(volumeLocked(new IPhone()), true);
});
