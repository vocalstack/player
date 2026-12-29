export interface FindRow { id: string; text: string; translations?: Record<string, string> }

export function findMatches(rows: FindRow[], q: string, lang?: string | null): number[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const out: number[] = [];
  rows.forEach((r, i) => {
    const tr = lang ? r.translations?.[lang] : undefined;
    if (r.text.toLowerCase().includes(needle) || (!!tr && tr.toLowerCase().includes(needle))) out.push(i);
  });
  return out;
}

export function stepMatch(at: number, total: number, dir: 1 | -1): number {
  if (total <= 0) return -1;
  if (at < 0 || at >= total) return dir > 0 ? 0 : total - 1;
  return (at + dir + total) % total;
}

export function matchAt(rows: FindRow[], matches: number[], id: string | null): number {
  if (!matches.length) return -1;
  const i = id == null ? -1 : matches.findIndex((m) => rows[m]?.id === id);
  return i >= 0 ? i : 0;
}

export function findCount(at: number, total: number): string {
  return total > 0 ? `${Math.max(0, at) + 1} / ${total}` : '0 found';
}

export function hitMarks(words: readonly { text: string }[], gaps: readonly string[], key: string): boolean[][] | null {
  const terms = key.split(' ').filter(Boolean);
  if (!terms.length || !words.length) return null;
  const low = (s: string) => {
    const all = s.toLowerCase();
    return all.length === s.length ? all : [...s].map((c) => c.toLowerCase().slice(0, c.length).padEnd(c.length)).join('');
  };
  const line = words.map((w, i) => low(w.text) + (gaps[i] ?? ''));
  const all = line.join('');
  const on = new Array<boolean>(all.length).fill(false);
  for (const n of terms) for (let k = all.indexOf(n); k >= 0; k = all.indexOf(n, k + 1)) on.fill(true, k, k + n.length);
  let at = 0;
  return words.map((w, i) => {
    const mine = on.slice(at, at + w.text.length);
    at += line[i].length;
    return mine;
  });
}
