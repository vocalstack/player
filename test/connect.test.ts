import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPopup, startFromEmbed } from '../src/data/connect';

function asked(run: () => Promise<unknown>): URLSearchParams {
  let opened = '';
  (globalThis as any).window = { location: { origin: 'https://blog.example' }, open: (u: string) => { opened = u; return null; } };
  void run().catch(() => {});
  delete (globalThis as any).window;
  return new URL(opened).searchParams;
}

test('a start from the settings sends its language, and none for Auto detect', () => {
  const tx = { voices: 'synthetic' as const, speakers: 'off' as const };
  assert.equal(asked(() => openPopup(undefined, { url: 'https://a.example/v', tx: { ...tx, spoken: 'ro' } })).get('spoken'), 'ro');
  assert.equal(asked(() => openPopup(undefined, { url: 'https://a.example/v', tx: { ...tx, spoken: null } })).has('spoken'), false);
});

test('a link pasted on the end card sends the language and nothing else new', () => {
  const q = asked(() => startFromEmbed(undefined, 'https://a.example/v', undefined, 'ro'));
  assert.equal(q.get('spoken'), 'ro');
  assert.deepEqual([...q.keys()].sort(), ['nonce', 'origin', 'spoken', 'url']);
  assert.equal(asked(() => startFromEmbed(undefined, 'https://a.example/v', undefined, null)).has('spoken'), false);
});
