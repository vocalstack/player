import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinLines, reword, snug, wordGaps } from '../src/core/wordGaps.ts';
import { hitMarks } from '../src/core/find.ts';
import { applyFrame as apply, empty } from '../src/core/transcript.ts';

const w = (s: string) => s.split(' ').map((text, i) => ({ text, start: i, end: i + 1, prob: 0.5, seq: 1, idx: i }));
const drawn = (words: { text: string }[], text: string) => words.map((x, i) => x.text + wordGaps(words, text)[i]).join('');

test('words are drawn with the spaces their line has, in every language', () => {
  for (const [stored, shown] of [
    ['你 好 世 界', '你好世界'],
    ['我 用 iPhone 15 拍 照 。', '我用 iPhone 15 拍照。'],
    ['これ は テスト です', 'これはテストです'],
    ['สวัส ดี ครับ', 'สวัสดีครับ'],
    ['Hello there, friend', 'Hello there, friend'],
    ['안녕 하세요 여러분', '안녕 하세요 여러분'],
    ['你 好 世 界', '你 好 世 界'],
  ]) assert.equal(drawn(w(stored), shown), shown);
});

test('a line that starts with a capital its first word lacks is still the same line', () => {
  assert.equal(drawn(w('iphone 很 好 用'), 'Iphone 很好用'), 'iphone 很好用');
});

test('a line whose text says something else keeps a space between its words', () => {
  assert.equal(drawn(w('你 好'), '再见'), '你 好');
  assert.equal(drawn(w('hello world'), 'hello worlds'), 'hello world');
  assert.deepEqual(wordGaps([], 'x'), []);
});

test('a fix that names no words changes them one for one and leaves the spaces of the line as they were', () => {
  const said = (old: string, was: string, now: string) => {
    const r = reword(w(old), was, now);
    return [r.words.map((x) => x.text).join('|'), r.text];
  };
  assert.deepEqual(said('你 好 世 界', '你好世界', '你 好 时 界'), ['你|好|时|界', '你好时界']);
  assert.deepEqual(said('我 用 iPhone 拍 照', '我用 iPhone 拍照', '我 用 Android 拍 照'), ['我|用|Android|拍|照', '我用 Android 拍照']);
  assert.deepEqual(said('iPhone ไป', 'iPhone ไป', 'iPad มา'), ['iPad|มา', 'iPad มา']);
  assert.deepEqual(said('你 好 世 界', '你 好 世 界', '你 好 时 界'), ['你|好|时|界', '你 好 时 界']);
  assert.deepEqual(said('one two three', 'one two three', 'one too  three'), ['one|too|three', 'one too  three']);
  assert.deepEqual(said('one two three', 'one two three', 'one two and three'), ['one|two|three', 'one two and three']);
  assert.deepEqual(said('你 好', '你好', '你 好 吗'), ['你|好', '你 好 吗']);
});

test('lines meet without a space only between characters', () => {
  assert.equal(joinLines(['你好。', '世界', 'OK', '再见']), '你好。世界 OK 再见');
  assert.equal(joinLines(['Hello.', '', 'World']), 'Hello. World');
  assert.equal(joinLines(['สวัสดี', 'ครับ']), 'สวัสดี ครับ');
});

test('a find runs across characters and stays inside words that have a space between them', () => {
  const words = w('我 们 去 北 京 大学');
  const marks = hitMarks(words, wordGaps(words, '我们去北京大学'), '北京大')!;
  assert.deepEqual(marks, [[false], [false], [false], [true], [true], [true, false]]);
  assert.equal(hitMarks(words, wordGaps(words, '我们去北京大学'), ''), null);
  const en = w('Salt was money');
  assert.deepEqual(hitMarks(en, wordGaps(en, 'Salt was money'), 'mon was')!.map((m) => m.filter(Boolean).length), [0, 3, 3]);
});

test('live corrections without words reach the drawn line', () => {
  let m = empty();
  const seg = { seq: 1, speaker: 0, start: 0, end: 4, text: '你好世界', words: w('你 好 世 界') };
  m = apply(m, { type: 'transcript.committed', seq: 1, segment: seg } as any);
  m = apply(m, { type: 'transcript.corrected', seq: 1, wordIdx: 2, from: '世', to: '时', text: '你 好 时 界' } as any);
  let r = [...m.segments.values()][0] as any;
  assert.deepEqual(r.words.map((x: { text: string }) => x.text), ['你', '好', '时', '界']);
  assert.equal(r.words[2].prob, 1);
  assert.equal(r.text, '你好时界');
  m = empty();
  m = apply(m, { type: 'transcript.committed', seq: 1, segment: seg } as any);
  m = apply(m, { type: 'transcript.amended', seq: 1, speaker: -1, text: '你 好 事 界', fixes: [] } as any);
  r = [...m.segments.values()][0] as any;
  assert.deepEqual(r.words.map((x: { text: string }) => x.text), ['你', '好', '事', '界']);
  assert.equal(r.text, '你好事界');
  m = apply(m, { type: 'transcript.amended', seq: 1, speaker: -1, text: '你好事儿', fixes: [], tail: { replaced: 1, words: [{ text: '儿', start: 3, end: 4 }] } } as any);
  r = [...m.segments.values()][0] as any;
  assert.deepEqual([r.words.map((x: { text: string }) => x.text).join('|'), r.text], ['你|好|事|儿', '你好事儿']);
});

test('a find marks a word whose small letters are longer than its capitals', () => {
  const tr = w('Yarın İstanbul çok');
  assert.deepEqual(hitMarks(tr, wordGaps(tr, 'Yarın İstanbul çok'), 'istanbul')!.map((m) => m.filter(Boolean).length), [0, 8, 0]);
  const gr = w('Ο ΔΡΟΜΟΣ');
  assert.deepEqual(hitMarks(gr, wordGaps(gr, 'Ο ΔΡΟΜΟΣ'), 'δρομος')!.map((m) => m.filter(Boolean).length), [0, 6]);
});

test('only words that touch lose the room between them', () => {
  const gaps = ['', ' ', '', ''];
  assert.deepEqual(gaps.map((_, i) => Object.keys(snug(gaps, i)).map((k) => k.slice(13)).join('+')), ['End', 'Start', 'End', 'Start']);
  assert.deepEqual([0, 1, 2].map((i) => snug([' ', ' ', ''], i)), [{}, {}, {}]);
});
