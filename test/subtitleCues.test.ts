import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cueAt, growingCues, subtitleCues, type Cue } from '../src/core/subtitleCues.ts';

const measure = (words: string[], max: number, lead = 0) => ({ widths: words.map((w) => [...w].length), gap: 1, max, lead });
const text = (words: string[], c: Cue) => words.slice(c.from, c.to).join(' ');
const sermon = 'Îmi amintesc că într-o zi înainte de Crăciun, m-am întâlnit din întâmplare cu o cunoștință și eram amândoi în fugă, acum știți voi cum este înainte de Crăciun, și încercam amândoi să rezolvăm cât mai multe probleme înainte de Crăciun.'.split(' ');

function covers(words: string[], cues: Cue[]) {
  assert.equal(cues[0].from, 0);
  assert.equal(cues[cues.length - 1].to, words.length);
  for (let i = 1; i < cues.length; i++) assert.equal(cues[i].from, cues[i - 1].to, 'no word is shown twice or skipped');
}

test('a sentence of four rows becomes two subtitles, each starting where the speaker pauses', () => {
  const cues = subtitleCues(sermon, measure(sermon, 70));
  covers(sermon, cues);
  assert.deepEqual(cues.map((c) => text(sermon, c)), [
    'Îmi amintesc că într-o zi înainte de Crăciun, m-am întâlnit din întâmplare cu o cunoștință și eram amândoi în fugă,',
    'acum știți voi cum este înainte de Crăciun, și încercam amândoi să rezolvăm cât mai multe probleme înainte de Crăciun.',
  ]);
  assert.equal(sermon[cues[0].breakAt! - 1], 'Crăciun,');
});

test('at every width a subtitle is at most two rows and no word is left out', () => {
  for (let max = 14; max <= 120; max++) {
    const cues = subtitleCues(sermon, measure(sermon, max));
    covers(sermon, cues);
    for (const c of cues) {
      const rows = c.breakAt == null ? [[c.from, c.to]] : [[c.from, c.breakAt], [c.breakAt, c.to]];
      for (const [a, b] of rows) assert.ok(sermon.slice(a, b).join(' ').length <= max, `${max}: ${sermon.slice(a, b).join(' ')}`);
    }
  }
});

test('a sentence that fits stays whole, and a last word is not left alone', () => {
  const short = 'Bună seara tuturor.'.split(' ');
  assert.deepEqual(subtitleCues(short, measure(short, 60)), [{ from: 0, to: 3, breakAt: null }]);
  const words = 'aaaaaaaaa bbbbbbbbb ccccccccc ddddddddd eeeeeeeee fffffffff ggggg'.split(' ');
  const cues = subtitleCues(words, measure(words, 30));
  covers(words, cues);
  assert.ok(cues[cues.length - 1].to - cues[cues.length - 1].from > 1);
});

test('the speaker name takes room on the first row only', () => {
  const words = 'one two three four five six seven eight nine ten'.split(' ');
  const plain = subtitleCues(words, measure(words, 24));
  const named = subtitleCues(words, measure(words, 24, 14));
  assert.ok(named[0].to <= plain[0].to);
  covers(words, named);
});

test('while a sentence is still growing, a subtitle already passed never changes', () => {
  let before: Cue[] = [];
  for (let n = 1; n <= sermon.length; n++) {
    const words = sermon.slice(0, n);
    const cues = growingCues(words, measure(words, 40));
    covers(words, cues);
    before.slice(0, -1).forEach((c, i) => assert.deepEqual(cues[i], c));
    before = cues;
  }
  assert.ok(before.length > 2);
});

test('a word wider than the screen still gets a subtitle', () => {
  const words = ['短い', '這是一個沒有空格的非常長的句子這是一個沒有空格的非常長的句子', '終'];
  covers(words, subtitleCues(words, measure(words, 10)));
  covers(words, growingCues(words, measure(words, 10)));
  assert.equal(subtitleCues([], measure([], 10)).length, 1);
});

test('the subtitle on screen is the one holding the spoken word', () => {
  const cues = [{ from: 0, to: 4, breakAt: null }, { from: 4, to: 9, breakAt: null }];
  assert.equal(cueAt(cues, -1), cues[0]);
  assert.equal(cueAt(cues, 3), cues[0]);
  assert.equal(cueAt(cues, 4), cues[1]);
  assert.equal(cueAt(cues, 99), cues[1]);
});
