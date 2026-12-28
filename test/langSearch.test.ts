import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searched } from '../src/core/langSearch';

const L = [['be', 'Belarusian', 'Беларуская'], ['bn', 'Bengali', 'বাংলা'], ['zh', 'Chinese', '中文'], ['en', 'English', 'English'], ['fr', 'French', 'Français'], ['de', 'German', 'Deutsch'], ['ht', 'Haitian Creole', 'Kreyòl Ayisyen'], ['no', 'Norwegian', 'Norsk'], ['es', 'Spanish', 'Español'], ['sv', 'Swedish', 'Svenska'], ['vi', 'Vietnamese', 'Tiếng Việt']];
const find = (q: string) => searched(L, q, (l) => [l[1], l[2]], (l) => l[0]).map((l) => l[0]);

test('names that start with the letters come first', () => {
  assert.deepEqual(find('eng'), ['en', 'bn', 'vi']);
  assert.equal(find('en')[0], 'en');
  assert.equal(find('an').length > 1, true);
  assert.deepEqual(find('de')[0], 'de', 'the native name counts');
  assert.deepEqual(find('creole'), ['ht'], 'a later word is found');
});

test('accents and capitals do not matter, and nothing found is empty', () => {
  assert.deepEqual(find('ESPANOL'), ['es']);
  assert.deepEqual(find('tieng'), ['vi']);
  assert.deepEqual(find('zzz'), []);
  assert.equal(find('  ').length, L.length);
});
