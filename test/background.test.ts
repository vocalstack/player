import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bedNote, bedRetryS, followBed, hostRemovesBackground, nothingTranscribed, originalSound, partAt, partsOf, removeBgFromQuery, removeBgOf, shownBed, slotsFor, trackLost, trackPlan, trackSealed, withRemoveBg, type BedMedia, type SepPart } from '../src/core/background.ts';

function media(t = 0, paused = true): BedMedia & { plays: number; pauses: number } {
  const m = {
    currentTime: t, paused, muted: false, plays: 0, pauses: 0,
    play() { m.plays++; m.paused = false; return Promise.resolve(); },
    pause() { m.pauses++; m.paused = true; },
  };
  return m;
}

test('the background follows the spoken track and only seeks when it has drifted', () => {
  const a = media(10.1, true);
  followBed(a, { t: 10, playing: true, muted: false });
  assert.equal(a.currentTime, 10.1);
  assert.equal(a.plays, 1);
  followBed(a, { t: 42, playing: true, muted: false });
  assert.equal(a.currentTime, 42);
  assert.equal(a.plays, 1);
});

test('the background pauses with the voice and keeps its mute in step', () => {
  const a = media(5, false);
  followBed(a, { t: 5, playing: false, muted: true });
  assert.equal(a.pauses, 1);
  assert.equal(a.muted, true);
  followBed(a, { t: 5, playing: false, muted: true });
  assert.equal(a.pauses, 1);
});

test('a background still being made is asked again; anything else is final', () => {
  assert.equal(bedRetryS(503, { data: { details: { retryAfterS: 2 } } }), 2);
  assert.equal(bedRetryS(503, null), 3);
  assert.equal(bedRetryS(404, { message: 'no audio' }), null);
});

test('the setting row says when a track is being prepared or cannot be had', () => {
  const note = "Takes out everything that isn't speech: music, ambience and noise.";
  assert.equal(bedNote(true, 'making'), 'Separating the speech from the background…');
  assert.equal(bedNote(false, 'making'), 'Separating the speech from the background…');
  assert.equal(bedNote(true, 'ready'), note);
  assert.equal(bedNote(false, 'off'), note);
  assert.equal(bedNote(true, 'unavailable'), 'Not available for this transcription');
  assert.equal(bedNote(false, 'unavailable', 'video'), 'Not available for this video');
  assert.equal(bedNote(true, 'making', 'transcription', 95.4), 'Separating the speech from the background… ready up to 1:35');
});

test('removing the background drops the bed under a voice and swaps the original for its speech', () => {
  assert.deepEqual(trackPlan(false, true), { bed: true, speech: false });
  assert.deepEqual(trackPlan(true, true), { bed: false, speech: false });
  assert.deepEqual(trackPlan(false, false), { bed: false, speech: false });
  assert.deepEqual(trackPlan(true, false), { bed: false, speech: true });
});

test('the old keep-background choice carries over as its inverse', () => {
  assert.equal(removeBgOf(null, null), false);
  assert.equal(removeBgOf(null, true), false);
  assert.equal(removeBgOf(null, false), true);
  assert.equal(removeBgOf(false, false), false);
  assert.equal(removeBgOf(true, true), true);
});

test('the link keeps bg=off working and writes bg=remove', () => {
  assert.equal(removeBgFromQuery(new URLSearchParams('bg=off')), true);
  assert.equal(removeBgFromQuery(new URLSearchParams('bg=remove')), true);
  assert.equal(removeBgFromQuery(new URLSearchParams('')), false);
  const u = new URL('https://x.test/v/abc?bg=off&lang=fr');
  withRemoveBg(u, false);
  assert.equal(u.search, '?lang=fr');
  withRemoveBg(u, true);
  assert.equal(u.searchParams.get('bg'), 'remove');
});

const parts: SepPart[] = [
  { startS: 0, endS: 30, url: 'u1' },
  { startS: 30, endS: 60, url: 'u2' },
  { startS: 60, endS: 75.5, url: 'u3' },
];

test('the parts ready so far are read from the 503 and stop at the first gap or bad entry', () => {
  const body = (p: unknown) => ({ code: 'engine_unavailable', data: { details: { retryAfterS: 10, readyUntilS: 75.5, parts: p } } });
  assert.deepEqual(partsOf(body(parts)), { untilS: 75.5, parts });
  assert.deepEqual(partsOf(body([parts[0], parts[2]])), { untilS: 30, parts: [parts[0]] });
  assert.deepEqual(partsOf(body([parts[1]])), { untilS: 0, parts: [] });
  assert.deepEqual(partsOf(body([parts[0], { startS: 30, endS: 30, url: 'x' }])), { untilS: 30, parts: [parts[0]] });
  assert.deepEqual(partsOf(null), { untilS: 0, parts: [] });
  assert.deepEqual(partsOf({ data: { details: { retryAfterS: 30 } } }), { untilS: 0, parts: [] });
});

test('the separated track plays where a part covers the moment and the plain audio beyond it', () => {
  assert.equal(partAt(parts, 0), 0);
  assert.equal(partAt(parts, 29.99), 0);
  assert.equal(partAt(parts, 30), 1);
  assert.equal(partAt(parts, 61), 2);
  assert.equal(partAt(parts, 75.46), -1);
  assert.equal(partAt(parts, 80), -1);
  assert.equal(partAt(parts, -1), -1);
  assert.equal(partAt([], 0), -1);
});

test('the next part is loaded beside the playing one so the hand-over at its start needs no fetch', () => {
  let held: [number, number] = [NaN, NaN];
  let plan = slotsFor(parts, 0, held, 0);
  assert.deepEqual(plan, { play: 0, load: [[0, 0], [1, 1]] });
  held = [0, 30];
  plan = slotsFor(parts, 0, held, 0);
  assert.deepEqual(plan, { play: 0, load: [] });
  plan = slotsFor(parts, 1, held, 0);
  assert.deepEqual(plan, { play: 1, load: [[0, 2]] });
  held = [60, 30];
  plan = slotsFor(parts, 2, held, 1);
  assert.deepEqual(plan, { play: 0, load: [] });
  plan = slotsFor(parts, 0, [60, 30], 0);
  assert.deepEqual(plan, { play: 0, load: [[0, 0]] }, 'a seek back reloads the playing slot and keeps the next part');
});

test('a line played in its original audio during a reading never doubles the background', () => {
  assert.deepEqual(trackPlan(false, true, true), { bed: false, speech: false }, 'background kept: the full original plays and the bed pauses under that line');
  assert.deepEqual(trackPlan(true, true, true), { bed: false, speech: true }, 'background removed: the line plays the speech-only track');
  assert.deepEqual(trackPlan(false, true, false), { bed: true, speech: false }, 'the voiced lines keep their bed');
  assert.equal(originalSound(true, 'ready'), 'speech');
  assert.equal(originalSound(true, 'making'), 'source', 'speech track not ready yet (503 retryAfterS): the full original plays, with no bed under it');
  assert.equal(originalSound(true, 'unavailable'), 'source');
  assert.equal(originalSound(false, 'ready'), 'source', 'with the background kept, the original is the full source');
});

test("the host's background setting: remove only when the transcription says remove", () => {
  assert.equal(hostRemovesBackground(undefined), false);
  assert.equal(hostRemovesBackground(null), false);
  assert.equal(hostRemovesBackground({}), false, 'a transcription made before the setting keeps it');
  assert.equal(hostRemovesBackground({ backgroundSound: 'keep' }), false);
  assert.equal(hostRemovesBackground({ backgroundSound: 'remove' }), true);
});

test("the link keeps a listener's keep over a host's Remove", () => {
  const u = new URL('https://x.test/v/abc');
  withRemoveBg(u, false, true);
  assert.equal(u.searchParams.get('bg'), 'keep');
  assert.equal(removeBgFromQuery(u.searchParams), false);
  withRemoveBg(u, true, true);
  assert.equal(u.searchParams.get('bg'), 'remove');
  withRemoveBg(u, false, false);
  assert.equal(u.searchParams.get('bg'), null, 'keep over a host that keeps needs nothing in the link');
});

test('whether a track is sealed comes from the transcription and its pushes; with neither the player asks once', async () => {
  const { trackSealed } = await import('../src/core/background.ts');
  assert.equal(trackSealed(undefined, new Set(), 'background'), undefined, 'nothing known: ask the server once');
  assert.equal(trackSealed(undefined, new Set(['delivery']), 'background'), undefined, "another track's push says nothing about the background");
  assert.equal(trackSealed(undefined, new Set(['background']), 'background'), true, 'its own push does');
  const media = [{ kind: 'delivery', state: 'sealed' }, { kind: 'background', state: 'uploading' }];
  assert.equal(trackSealed(media, new Set(), 'background'), false, 'listed but not sealed yet: not asked for');
  assert.equal(trackSealed(media, new Set(), 'delivery'), true);
});

test('a finished recording with nothing transcribed says its tracks are not available instead of separating forever', () => {
  const line = new Map([[1, {}]]);
  const none = new Map();
  const silent = nothingTranscribed({ state: 'finalized', segments: none, sentences: none });
  assert.equal(silent, true);
  assert.equal(bedNote(true, shownBed('making', false, silent), 'video'), 'Not available for this video', 'listed media without the track');
  assert.equal(shownBed('making', undefined, silent), 'unavailable', 'nothing known of its media');
  assert.equal(shownBed('making', true, silent), 'making', 'an older one whose tracks were made still loads them');
  assert.equal(shownBed('ready', true, silent), 'ready');
  assert.equal(shownBed('off', false, silent), 'off', 'the switch is off: nothing to say');
  for (const state of ['pending', 'live', 'paused', 'ended', 'processing']) assert.equal(nothingTranscribed({ state, segments: none, sentences: none }), false, `${state}: lines may still come`);
  assert.equal(nothingTranscribed({ state: 'finalized', segments: line, sentences: none }), false);
  assert.equal(nothingTranscribed({ state: 'finalized', segments: none, sentences: line }), false);
  assert.equal(shownBed('making', false, false), 'making', 'with lines its tracks are still being made');
});

test('a finished recording whose tracks failed or were deleted says they are not available, until one is made after all', () => {
  const media = (state: string) => [{ kind: 'delivery', state: 'sealed' }, { kind: 'background', state }, { kind: 'speech', state: 'sealed' }];
  for (const state of ['failed', 'deleted']) {
    assert.equal(trackLost(media(state), 'background', 'finalized'), true, state);
    assert.equal(trackLost(media(state), 'speech', 'finalized'), false, 'each track for itself');
    assert.equal(bedNote(true, shownBed('making', trackSealed(media(state), new Set(), 'background'), trackLost(media(state), 'background', 'finalized')), 'video'), 'Not available for this video');
    assert.equal(shownBed('making', trackSealed(media(state), new Set(['background']), 'background'), trackLost(media(state), 'background', 'finalized')), 'making', 'made after all while the page is open: it loads');
  }
  for (const state of ['uploading', 'sealed']) assert.equal(trackLost(media(state), 'background', 'finalized'), false, state);
  for (const state of ['pending', 'live', 'paused', 'ended', 'processing']) assert.equal(trackLost(media('failed'), 'background', state), false, `${state}: it is tried again once the recording is over`);
  assert.equal(trackLost([{ kind: 'delivery', state: 'sealed' }], 'background', 'finalized'), false, 'not started yet');
  assert.equal(trackLost(undefined, 'background', 'finalized'), false, 'nothing known of its media');
  assert.equal(trackLost(null, 'background', 'finalized'), false);
});

test('a separated track the browser refuses to play says so, so the recording itself stays audible, and says when it plays again', async () => {
  let allow = false;
  const a = { currentTime: 0, paused: true, muted: false, pause() { this.paused = true; }, play() { if (!allow) return Promise.reject(Object.assign(new Error('no tap'), { name: 'NotAllowedError' })); this.paused = false; return Promise.resolve(); } };
  const said: boolean[] = [];
  const step = async (t: number) => { followBed(a, { t, playing: true, muted: false }, (ok) => said.push(ok)); await new Promise((r) => setTimeout(r, 0)); };
  await step(3);
  await step(3.1);
  allow = true;
  await step(3.2);
  await step(3.3);
  assert.deepEqual(said, [false, false, true]);
  assert.equal(a.paused, false);
});
