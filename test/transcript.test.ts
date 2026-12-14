import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFrame, applyTranslationLines, empty, fromSnapshot, heldLine, lineShow, newSpeakerRows, rows, skeletonBars, speakerInitial, speakerLabel, speakerLook, speakerName, speakerNumber } from '../src/core/transcript.ts';

const committed = (seq: number, start: number, text: string) => ({
  type: 'transcript.committed',
  segment: {
    seq, speaker: 0, start, end: start + 2, text,
    words: text.split(' ').map((t, i) => ({ text: t, start: start + i * 0.2, end: start + i * 0.2 + 0.2, prob: 0.9 })),
  },
});
const sentence = (seqs: number[], text: string) => ({
  type: 'transcript.sentence',
  sentence: { sentenceId: 13, seqs, text, start: 84.71, end: 97.32, speaker: 0, status: 'open' },
});

test('a sentence missing one of its segments reads as its own text', () => {
  let m = empty();
  m = applyFrame(m, committed(15, 89.9, 'of the older model because'));
  m = applyFrame(m, committed(16, 92.62, 'the response to me speaking is quite fast.'));
  const text = 'It seems quite responsive instead of the older model because the response to me speaking is quite fast.';
  m = applyFrame(m, sentence([14, 15, 16], text));
  const [row] = rows(m);
  assert.equal(row.text, text);
  assert.deepEqual(row.words, [], 'no per-word line that would leave the start out');
});

test('held text shows a placeholder until its rows come', () => {
  let m = empty();
  m = applyFrame(m, committed(0, 1, 'Hello everyone'));
  m = applyFrame(m, sentence([0], 'Hello everyone'));
  m = applyFrame(m, { type: 'transcript.held', held: true, fromMediaS: 100, language: 'fr' });
  assert.equal(heldLine(m), 'French · transcribing…');
  assert.deepEqual(rows(m).map((r) => r.id), ['s:13'], 'not a row');
  m = applyFrame(m, { type: 'transcript.held', held: false, fromMediaS: 100, outcome: 'moved' });
  assert.equal(heldLine(m), null);
});

test('a sentence with all its segments reads word by word', () => {
  let m = empty();
  m = applyFrame(m, committed(14, 84.71, 'It seems quite responsive'));
  m = applyFrame(m, committed(15, 89.9, 'of the older model because'));
  m = applyFrame(m, sentence([14, 15], 'It seems quite responsive of the older model because'));
  const [row] = rows(m);
  assert.equal(row.words.map((w) => w.text).join(' '), 'It seems quite responsive of the older model because');
});

const spoken = (sentenceId: number, start: number, speaker: number, text = 'Amin.') => ({
  type: 'transcript.sentence',
  sentence: { sentenceId, seqs: [], text, start, end: start + 2, speaker, status: 'closed' },
});

test('speakers are numbered in the order they first speak, not by their raw id', () => {
  let m = empty();
  m = applyFrame(m, spoken(1, 0, 27));
  m = applyFrame(m, spoken(2, 5, 4));
  m = applyFrame(m, spoken(3, 9, 27));
  m = applyFrame(m, spoken(4, 12, 13));
  assert.equal(speakerLabel(m, 27), 'Speaker 1');
  assert.equal(speakerLabel(m, 4), 'Speaker 2');
  assert.equal(speakerLabel(m, 13), 'Speaker 3');
  assert.equal(speakerInitial(m, 13), 'S3');
});

test('the highest speaker number is the number of speakers shown', () => {
  let m = empty();
  const ids = [3, 9, 27, 3, 14, 9, 21, 0, 27];
  ids.forEach((spk, i) => { m = applyFrame(m, spoken(i + 1, i * 4, spk)); });
  const shown = new Set(rows(m).map((r) => r.speaker));
  const numbers = [...shown].map((s) => speakerNumber(m, s)).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: shown.size }, (_, i) => i + 1));
});

test('a sentence arriving out of order renumbers by time', () => {
  let m = empty();
  m = applyFrame(m, spoken(2, 10, 8));
  assert.equal(speakerLabel(m, 8), 'Speaker 1');
  m = applyFrame(m, spoken(1, 2, 5));
  assert.equal(speakerLabel(m, 5), 'Speaker 1');
  assert.equal(speakerLabel(m, 8), 'Speaker 2');
});

test('a speaker relabelled away from its lines gives up its number', () => {
  let m = empty();
  m = applyFrame(m, spoken(1, 0, 6));
  m = applyFrame(m, spoken(2, 4, 11));
  m = applyFrame(m, spoken(3, 8, 2));
  assert.equal(speakerLabel(m, 2), 'Speaker 3');
  m = applyFrame(m, spoken(2, 4, 6));
  assert.equal(speakerLabel(m, 2), 'Speaker 2');
});

test('a named speaker keeps its name and still holds its number', () => {
  let m = empty();
  m = applyFrame(m, spoken(1, 0, 19));
  m = applyFrame(m, spoken(2, 3, 7));
  m = applyFrame(m, { type: 'transcript.speakerNamed', speaker: 19, name: 'Pastor Ion' });
  assert.equal(speakerLabel(m, 19), 'Pastor Ion');
  assert.equal(speakerInitial(m, 19), 'PI');
  assert.equal(speakerLabel(m, 7), 'Speaker 2');
});

test('a known speaker with no lines yet is numbered after everyone heard', () => {
  let m = empty();
  m = applyFrame(m, spoken(1, 0, 12));
  m = applyFrame(m, { type: 'transcript.speakerIdentified', speaker: 30, name: 'Maria' });
  assert.equal(speakerNumber(m, 12), 1);
  assert.equal(speakerNumber(m, 30), 2);
  m = applyFrame(m, spoken(2, 6, 30));
  assert.equal(speakerNumber(m, 30), 2);
});

test('speaker colours follow the new numbers so the first speakers get distinct lanes', () => {
  let m = empty();
  [8, 16, 24].forEach((spk, i) => { m = applyFrame(m, spoken(i + 1, i, spk)); });
  const lanes = [8, 16, 24].map((s) => speakerLook(m, s).lane);
  assert.equal(new Set(lanes).size, 3);
});

test('an automatic clone named after the raw id does not bring the raw number back', () => {
  let m = empty();
  m = applyFrame(m, spoken(1, 0, 4));
  m = applyFrame(m, spoken(2, 5, 27));
  m = applyFrame(m, { type: 'transcript.speakerIdentified', speaker: 27, name: 'Speaker 28', speakerId: 'v1' });
  assert.equal(speakerLabel(m, 27), 'Speaker 2');
  assert.equal(speakerInitial(m, 27), 'S2');
  assert.equal(speakerName(m, 27), undefined);
  assert.equal(speakerLook(m, 27).hasSavedSpeaker, true, 'still linked to its saved speaker');
  m = applyFrame(m, { type: 'transcript.speakerNamed', speaker: 27, name: 'Speaker 28' });
  assert.equal(speakerLabel(m, 27), 'Speaker 2');
  m = applyFrame(m, { type: 'transcript.speakerNamed', speaker: 27, name: 'Speakers Corner' });
  assert.equal(speakerLabel(m, 27), 'Speakers Corner');
});

test('a recognised speaker is read from speakerId, or from voiceId on a server before the rename', () => {
  let m = empty();
  m = applyFrame(m, { type: 'transcript.speakerIdentified', speaker: 1, name: 'Maria', speakerId: 's1', color: '3' });
  m = applyFrame(m, { type: 'transcript.speakerIdentified', speaker: 2, name: 'Ion', voiceId: 'v2' });
  assert.deepEqual([m.speakerIds[1].speakerId, m.speakerIds[1].cloneId, m.speakerIds[1].color], ['s1', 's1', '3']);
  assert.deepEqual([m.speakerIds[2].speakerId, m.speakerIds[2].cloneId], ['v2', 'v2']);
  assert.equal(speakerLook(m, 2).hasSavedSpeaker, true);
});

test('a snapshot reads speakerId and speakerColor first, voiceId and voiceColor as a fallback, and the clone id from the nested voice', () => {
  const snap = {
    state: 'finalized',
    lastSeq: 0,
    spans: [],
    segments: [],
    sentences: [],
    speakers: [
      { speaker: 0, name: 'Maria', speakerId: 's1', speakerColor: '#ff0000', voice: { id: 'c1' } },
      { speaker: 1, name: 'Ion', voiceId: 'v2', voiceColor: '2' },
      { speaker: 2, name: 'Ana' },
    ],
  } as never;
  const m = fromSnapshot(snap);
  assert.deepEqual([m.speakerIds[0].speakerId, m.speakerIds[0].cloneId, m.speakerIds[0].color], ['s1', 'c1', '#ff0000']);
  assert.deepEqual([m.speakerIds[1].speakerId, m.speakerIds[1].cloneId, m.speakerIds[1].color], ['v2', 'v2', '2']);
  assert.equal(m.speakerIds[2], undefined);
});

test('the server numbers speakers for the whole transcription, and a returning one is not new', () => {
  let m = empty();
  m = applyFrame(m, { type: 'transcript.speakerNumbers', speakers: [{ speaker: 0, number: 2, returning: true }, { speaker: 1, number: 3 }] });
  assert.equal(speakerNumber(m, 0), 2);
  assert.equal(speakerNumber(m, 1), 3);
  assert.deepEqual([...newSpeakerRows([{ speaker: 0 }, { speaker: 1 }, { speaker: 0 }, { speaker: 2 }], m.returning)], [1, 3]);
  assert.deepEqual([...newSpeakerRows([{ speaker: 5 }, { speaker: -1 }, { speaker: 6 }])], [2]);
});

test('a language that is the recording\'s own is the original, whatever its region', async () => {
  const { sameLang } = await import('../src/core/transcript.ts');
  assert.equal(sameLang('ro', 'ro'), true);
  assert.equal(sameLang('en-US', 'en'), true);
  assert.equal(sameLang('EN', 'en-gb'), true);
  assert.equal(sameLang('en', 'ro'), false);
  assert.equal(sameLang(null, 'ro'), false);
});

test('a switch to a language the transcript already holds needs no fetch', async () => {
  const { hasLanguage, empty } = await import('../src/core/transcript.ts');
  const m = empty();
  const row = (id: number, text: string, translations: Record<string, string>) => ({ sentenceId: id, text, translations, seqs: [] }) as never;
  m.sentences.set(1, row(1, 'Bună ziua', { en: 'Good day' }));
  m.sentences.set(2, row(2, 'Mulțumesc', { en: 'Thank you' }));
  m.sentences.set(3, row(3, '', {}));
  assert.equal(hasLanguage(m, 'en'), true, 'every sentence with words has English');
  assert.equal(hasLanguage(m, 'fr'), false);
  m.sentences.set(4, row(4, 'Încă una', {}));
  assert.equal(hasLanguage(m, 'en'), false, 'one sentence still lacks English');
  assert.equal(hasLanguage(empty(), 'en'), false, 'nothing to show yet');
});

const translatedFile = () => fromSnapshot({
  transcriptionId: 'tx', state: 'finalized', lastSeq: 2, spans: [], speakers: [], segments: [],
  sentences: [
    { sentenceId: 1, seqs: [], speaker: 0, start: 0, wallStart: 0, text: 'Good morning.', status: 'closed', settled: true, language: 'en', translations: {} },
    { sentenceId: 2, seqs: [], speaker: 0, start: 3, wallStart: 3, text: 'Thank you all for coming.', status: 'closed', settled: true, language: 'en', translations: { es: 'Gracias a todos por venir.' } },
  ],
} as never);

test('translation.lines sets the shown language of each line by sentenceId', () => {
  const m = translatedFile();
  applyFrame(m, { type: 'translation.lines', recordingId: 'rec-1', lang: 'es', items: [{ sentenceId: 1, text: 'Buenos días.' }] }, 'es');
  assert.deepEqual(rows(m).map((r) => r.translations.es), ['Buenos días.', 'Gracias a todos por venir.']);
});

test('translation.lines for another language than the one shown changes nothing', () => {
  const m = translatedFile();
  applyFrame(m, { type: 'translation.lines', recordingId: 'rec-1', lang: 'fr', items: [{ sentenceId: 1, text: 'Bonjour.' }] }, 'es');
  assert.deepEqual(rows(m)[0].translations, {});
  applyFrame(m, { type: 'translation.lines', recordingId: 'rec-1', lang: 'es', items: [{ sentenceId: 1, text: 'Buenos días.' }] }, null);
  assert.deepEqual(rows(m)[0].translations, {}, 'nothing is shown in a language when none is picked');
});

test('translation.lines ignores unknown fields, unknown lines and empty texts, and has no seq', () => {
  const m = translatedFile();
  const seq = m.lastSeq;
  applyFrame(m, {
    type: 'translation.lines', recordingId: 'rec-1', lang: 'ES', source: 'llm', chunk: 3,
    items: [{ sentenceId: 1, text: 'Buenos días.', extra: true }, { sentenceId: 99, text: 'Nada.' }, { sentenceId: 2, text: '  ' }],
  }, 'es');
  const [a, b] = rows(m);
  assert.equal(a.translations.es, 'Buenos días.');
  assert.equal(b.translations.es, 'Gracias a todos por venir.', 'an empty text never replaces a translation');
  assert.equal(m.sentences.has(99), false, 'a line the reader does not have is not made up');
  assert.equal(m.lastSeq, seq);
  assert.equal(applyTranslationLines(m, { type: 'translation.lines', lang: 'es', items: null } as never, 'es'), false);
});

test('a line with no translation is a skeleton only once nothing more is coming', () => {
  const [a, b] = rows(translatedFile());
  assert.equal(lineShow(a, 'es', 'en', false, false), 'waiting', 'still pending: as before');
  assert.equal(lineShow(a, 'es', 'en', false, true), 'none');
  assert.equal(lineShow(b, 'es', 'en', false, true), 'translated');
  assert.equal(lineShow(a, null, 'en', false, true), 'original');
  assert.equal(lineShow(a, 'en', 'en', false, true), 'original', 'a line already in the language is never a gap');
  assert.equal(lineShow(a, 'es', 'en', true, true), 'original', 'unclear audio keeps its own look');
  assert.equal(lineShow({ ...a, text: ' ' }, 'es', 'en', false, true), 'original');
});

test('a skeleton line is about as long as the line it stands for', () => {
  assert.deepEqual(skeletonBars('Good morning.'), [24]);
  assert.deepEqual(skeletonBars('x'.repeat(48)), [75]);
  assert.deepEqual(skeletonBars('x'.repeat(150)), [96, 88, 34]);
  assert.equal(skeletonBars('x'.repeat(5000)).length, 4);
});
