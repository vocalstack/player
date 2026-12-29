const LETTERS: Record<string, string> = { ø: 'o', đ: 'd', ð: 'd', ł: 'l', ı: 'i', ə: 'e', ħ: 'h', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' };

export const foldText = (s: string) => s.normalize('NFD').replace(/[\p{M}ʻʼ‘’'`]/gu, '').trim().toLowerCase().replace(/[øđðłıəħßæœþ]/g, (c) => LETTERS[c]);

const ALSO: Record<string, readonly string[]> = {
  az: ['Azeri'],
  be: ['Byelorussian'],
  bn: ['Bangla'],
  ca: ['Valencian', 'Valencià', 'Valenciano'],
  el: ['Hellenic', 'Ellinika'],
  es: ['Castilian', 'Castellano', 'Castellà', 'Castelhano', 'Castigliano', 'Castillan', 'Kastilisch'],
  fa: ['Farsi', 'Dari', 'Parsi'],
  he: ['Ivrit'],
  hy: ['Hayeren'],
  ja: ['Nihongo'],
  ka: ['Kartuli'],
  km: ['Cambodian'],
  ko: ['Hangul', 'Hangugeo'],
  lb: ['Letzeburgesch'],
  lo: ['Laotian'],
  mg: ['Malgache'],
  my: ['Myanmar'],
  nl: ['Flemish', 'Vlaams', 'Flamand', 'Flämisch', 'Flamenco', 'Fiammingo', 'Flamengo'],
  no: ['Bokmål'],
  pa: ['Panjabi', 'Gurmukhi'],
  ps: ['Pushto', 'Pukhto'],
  ro: ['Moldovan', 'Moldavian', 'Moldovenească'],
  ru: ['Russkiy'],
  si: ['Sinhalese'],
  tl: ['Tagalog', 'Filipino', 'Pilipino'],
  yue: ['Guangdonghua', 'Gwongdungwaa', '广东话', '廣東話', '粤语', '粵語', '广州话', '廣州話', '白话', '白話'],
  zh: ['Mandarin', 'Mandarín', 'Putonghua', 'Guoyu', 'Hanyu', 'Zhongwen', '普通话', '普通話', '国语', '國語', '汉语', '漢語', '华语', '華語', '中文', '中国话', '中國話'],
};
const english = new Map<string, string>();
export const noteEnglishName = (code: string, name: string): void => { english.set(code, name); };
const alsoKnownAs = (code: string): readonly string[] => {
  const base = code.toLowerCase().split(/[-_]/)[0];
  const en = english.get(code) ?? english.get(base);
  return en ? [en, ...(ALSO[base] ?? [])] : ALSO[base] ?? [];
};

export const FEW_ROWS = 5;

export function searchRank(query: string, names: readonly string[], code = ''): number {
  const q = foldText(query);
  if (!q) return 0;
  const all = names.map(foldText);
  if (all.some((n) => n.startsWith(q)) || code.toLowerCase() === q) return 0;
  if (all.some((n) => n.split(/[^\p{L}\p{M}\p{N}]+/u).some((w) => w.startsWith(q)))) return 1;
  if (all.some((n) => n.includes(q)) || code.toLowerCase().includes(q)) return 2;
  return alsoKnownAs(code).some((n) => foldText(n).split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) ? 3 : -1;
}

export function searched<T>(rows: readonly T[], query: string, names: (row: T) => readonly string[], code?: (row: T) => string): T[] {
  if (!foldText(query)) return [...rows];
  return rows.map((row, i) => ({ row, i, r: searchRank(query, names(row), code?.(row)) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.row);
}
