import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerCounts, showSoundPill, startStep, type StartState } from '../src/core/autoStart';

const at = (o: Partial<StartState> = {}): StartState => ({ lead: 'video', tried: null, playing: false, videoEnded: false, decided: false, autoplay: true, wanted: false, muted: false, ...o });

test('a page starts by itself once for each player that leads', () => {
  assert.equal(startStep(at()), 'try');
  assert.equal(startStep(at({ tried: 'video', wanted: true })), 'stay');
  assert.equal(startStep(at({ lead: 'audio', tried: 'video', wanted: true })), 'try');
  assert.equal(startStep(at({ lead: 'audio', tried: 'audio', wanted: true })), 'stay');
});

test('a press before the recording takes over from YouTube carries on in the recording', () => {
  assert.equal(startStep(at({ lead: 'audio', tried: 'video', decided: true, wanted: true })), 'resume');
  assert.equal(startStep(at({ lead: 'audio', tried: 'video', decided: true, wanted: true, playing: true })), 'stay');
});

test('a pause before the recording takes over stays a pause', () => {
  assert.equal(startStep(at({ lead: 'audio', tried: 'video', decided: true })), 'stay');
  assert.equal(startStep(at({ decided: true })), 'stay');
});

test('a video that has ended does not start again when the recording takes over', () => {
  assert.equal(startStep(at({ lead: 'audio', tried: 'video', wanted: true, videoEnded: true })), 'stay');
});

test('with autoplay off nothing starts by itself, and what the person started carries on', () => {
  assert.equal(startStep(at({ autoplay: false })), 'stay');
  assert.equal(startStep(at({ autoplay: false, lead: 'audio', tried: 'video' })), 'stay');
  assert.equal(startStep(at({ autoplay: false, lead: 'audio', tried: 'video', decided: true, wanted: true })), 'resume');
});

test('a muted player starts muted, also after the recording takes over', () => {
  assert.equal(startStep(at({ muted: true })), 'quiet');
  assert.equal(startStep(at({ lead: 'audio', tried: 'video', wanted: true, muted: true })), 'quiet');
});

test('the late answer of the player that no longer leads is ignored', () => {
  assert.equal(answerCounts('video', { tried: 'video', decided: false }), true);
  assert.equal(answerCounts('video', { tried: 'audio', decided: false }), false);
  assert.equal(answerCounts('video', { tried: 'video', decided: true }), false);
});

test('"Tap for sound" never shows over a player that has its sound on', () => {
  assert.equal(showSoundPill(true, true), true);
  assert.equal(showSoundPill(true, false), false);
  assert.equal(showSoundPill(false, true), false);
});
