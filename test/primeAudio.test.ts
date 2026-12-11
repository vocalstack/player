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
