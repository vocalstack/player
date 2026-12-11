import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARROW_AIM_MS, ARROW_REPEAT_MS, ArrowPace, arrowAct, stepTime } from '../src/core/arrowKeys.ts';

const noDoc = { querySelector: () => null };
const el = (owned: boolean, extra: Record<string, unknown> = {}) => ({ closest: () => (owned ? {} : null), ownerDocument: noDoc, ...extra }) as unknown as EventTarget;

test('arrow keys map to prev, next, back and forward', () => {
  assert.equal(arrowAct({ key: 'ArrowUp', target: el(false) }), 'prev');
  assert.equal(arrowAct({ key: 'ArrowDown', target: el(false) }), 'next');
  assert.equal(arrowAct({ key: 'ArrowLeft', target: el(false) }), 'back');
  assert.equal(arrowAct({ key: 'ArrowRight', target: el(false) }), 'fwd');
  assert.equal(arrowAct({ key: 'ArrowRight', target: null }, null), 'fwd');
  assert.equal(arrowAct({ key: ' ', target: el(false) }), null);
  assert.equal(arrowAct({ key: 'j', target: el(false) }), null);
});

test('modifiers and keys someone else took are left alone', () => {
  for (const m of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) assert.equal(arrowAct({ key: 'ArrowLeft', [m]: true, target: el(false) }), null);
  assert.equal(arrowAct({ key: 'ArrowLeft', defaultPrevented: true, target: el(false) }), null);
});

test('the full-screen player, a non-modal dialog, does not stop the keys', () => {
  const t = { closest: (s: string) => (s.split(',').includes('[role="dialog"]') ? {} : null), ownerDocument: noDoc } as unknown as EventTarget;
  assert.equal(arrowAct({ key: 'ArrowLeft', target: t }), 'back');
});

test('fields, sliders, lists and menus keep their arrow keys', () => {
  const asked: string[] = [];
  const t = { closest: (s: string) => { asked.push(s); return {}; }, ownerDocument: noDoc } as unknown as EventTarget;
  assert.equal(arrowAct({ key: 'ArrowDown', target: t }), null);
  for (const s of ['input', 'textarea', 'select', '[contenteditable="true"]', '[role="slider"]', '[role="listbox"]', '[role="menu"]', '[role="tablist"]', '[role="radiogroup"]', '[aria-modal="true"]']) assert.ok(asked[0].split(',').includes(s), s);
  assert.equal(arrowAct({ key: 'ArrowDown', target: el(false, { isContentEditable: true }) }), null);
});

test('an open modal or menu anywhere on the page stops the keys', () => {
  const asked: string[] = [];
  const doc = { querySelector: (s: string) => { asked.push(s); return {}; } };
  assert.equal(arrowAct({ key: 'ArrowUp', target: el(false, { ownerDocument: doc }) }), null);
  assert.ok(asked[0].includes('[aria-modal="true"]') && asked[0].includes('[role="menu"]') && asked[0].includes('dialog[open]'));
  assert.equal(arrowAct({ key: 'ArrowUp', target: el(false) }, doc), null);
});

test('left and right step five seconds, clamped to the recording', () => {
  assert.equal(stepTime(30, 100, 'fwd'), 35);
  assert.equal(stepTime(30, 100, 'back'), 25);
  assert.equal(stepTime(3, 100, 'back'), 0);
  assert.equal(stepTime(97, 100, 'fwd'), 100);
  assert.equal(stepTime(100, 100, 'fwd'), null);
  assert.equal(stepTime(0, 100, 'back'), null);
  assert.equal(stepTime(30, 0, 'fwd'), null);
  assert.equal(stepTime(30, 100, 'fwd', { step: 2 }), 32);
});

test('at live, forward does nothing and back still rewinds', () => {
  assert.equal(stepTime(100, 100, 'fwd', { live: true }), null);
  assert.equal(stepTime(100, 100, 'back', { live: true }), 95);
});

test('a held key repeats at a steady pace, the first press always acts', () => {
  const p = new ArrowPace();
  assert.equal(p.allow(false, 0), true);
  assert.equal(p.allow(true, 30), false);
  assert.equal(p.allow(true, ARROW_REPEAT_MS + 1), true);
  assert.equal(p.allow(false, ARROW_REPEAT_MS + 2), true);
});

test('repeats build on the last aim until the player catches up', () => {
  const p = new ArrowPace();
  assert.equal(p.from('t', 0, 10), 10);
  p.aim('t', 15, 0);
  assert.equal(p.from('t', 100, 10), 15);
  assert.equal(p.from('idx', 100, 3), 3);
  assert.equal(p.from('t', ARROW_AIM_MS + 1, 10), 10);
  p.aim('t', 20, 0);
  p.forget();
  assert.equal(p.from('t', 10, 10), 10);
});
