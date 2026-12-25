export const CUE_ROWS = 2;

export interface Cue { from: number; to: number; breakAt: number | null; fits: boolean }
export interface CueMeasure { widths: number[]; gaps: number[]; max: number; lead?: number }

const CLOSERS = /["'”’»)\]」』]+$/u;
const STOP = /[.!?…。！？؟۔।]$/u;
const PAUSE = /[,;:，、；：،؛–—]$/u;
const DASH = /^[-–—]$/u;
const MID_PHRASE = 2.5;

export function breakCost(words: string[], i: number): number {
  const last = (words[i - 1] ?? '').replace(CLOSERS, '');
  const letters = [...last.replace(/[^\p{L}\p{N}]/gu, '')].length;
  if (STOP.test(last) && (letters > 3 || !last.endsWith('.'))) return 0;
  if (PAUSE.test(last) || DASH.test(last)) return 0.4;
  if (DASH.test(words[i] ?? '')) return 0.4;
  return MID_PHRASE + (letters <= 3 ? 0.7 : 0);
}

function widthOf(m: CueMeasure): (a: number, b: number) => number {
  const at = [0];
  m.widths.forEach((w, i) => at.push(at[i] + w + (m.gaps[i] ?? 0)));
  return (a, b) => (b > a ? at[b] - at[a] - (m.gaps[b - 1] ?? 0) : 0) + (a === 0 ? m.lead ?? 0 : 0);
}

function cueOf(width: (a: number, b: number) => number, max: number, from: number, to: number, breakAt: number | null): Cue {
  return { from, to, breakAt, fits: width(from, breakAt ?? to) <= max && (breakAt == null || width(breakAt, to) <= max) };
}

function twoRows(words: string[], width: (a: number, b: number) => number, max: number, a: number, b: number): { breakAt: number | null; cost: number } | null {
  const whole = width(a, b);
  if (whole <= max || b - a === 1) return { breakAt: null, cost: 0 };
  let best: { breakAt: number; cost: number } | null = null;
  for (let r = a + 1; r < b; r++) {
    const top = width(a, r), bottom = width(r, b);
    if (top > max || bottom > max) continue;
    const cost = breakCost(words, r) * 0.3 + (Math.abs(top - bottom) / max) * 0.5;
    if (!best || cost < best.cost) best = { breakAt: r, cost };
  }
  return best;
}

export function subtitleCues(words: string[], m: CueMeasure): Cue[] {
  const n = words.length;
  if (!n || !(m.max > 0)) return [{ from: 0, to: n, breakAt: null, fits: false }];
  const width = widthOf(m);
  const best: { cost: number; from: number; breakAt: number | null }[] = [{ cost: 0, from: 0, breakAt: null }];
  for (let b = 1; b <= n; b++) {
    let pick = { cost: Infinity, from: b - 1, breakAt: null as number | null };
    for (let a = b - 1; a >= 0; a--) {
      const rows = twoRows(words, width, m.max, a, b);
      if (!rows) break;
      const short = Math.max(0, 0.6 - width(a, b) / m.max) * 6;
      const cost = best[a].cost + 1 + rows.cost + short + (b < n ? breakCost(words, b) : 0);
      if (cost < pick.cost) pick = { cost, from: a, breakAt: rows.breakAt };
    }
    best.push(pick);
  }
  const out: Cue[] = [];
  for (let b = n; b > 0; b = best[b].from) out.unshift(cueOf(width, m.max, best[b].from, b, best[b].breakAt));
  return out;
}

export function growingCues(words: string[], m: CueMeasure): Cue[] {
  const n = words.length;
  if (!n || !(m.max > 0)) return [{ from: 0, to: n, breakAt: null, fits: false }];
  const width = widthOf(m);
  const out: Cue[] = [];
  for (let a = 0; a < n;) {
    let b = a, row = a, second: number | null = null;
    for (let rows = 1; b < n; b++) {
      if (b === row || width(row, b + 1) <= m.max) continue;
      if (rows === CUE_ROWS) break;
      rows++;
      row = b;
      second = b;
    }
    let to = b;
    if (b < n) {
      const full = width(a, b);
      let low = Infinity;
      for (let k = b; k > a && width(a, k) >= full * 0.5; k--) {
        const cost = breakCost(words, k) + (1 - width(a, k) / full) * 3;
        if (cost < low) { low = cost; to = k; }
      }
    }
    out.push(cueOf(width, m.max, a, to, second != null && second < to ? second : null));
    a = to;
  }
  return out;
}

export function cueWord(words: { dim: boolean }[], cursor: number | null | undefined, live: boolean, held: number | null): number | null {
  if (cursor != null) return cursor;
  if (words.some((w) => w.dim)) return words.map((w) => w.dim).lastIndexOf(false);
  if (held == null) return cursor === null && !live ? 0 : null;
  return cursor === null ? held : words.length - 1;
}

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/gu;

export function textDir(text: string): 'rtl' | 'ltr' {
  const rtl = text.match(RTL)?.length ?? 0;
  return rtl * 2 > (text.match(/\p{L}/gu)?.length ?? 0) ? 'rtl' : 'ltr';
}

export function turnsAgainst(word: string, dir: 'rtl' | 'ltr'): boolean {
  return dir === 'rtl' ? /[\p{Script=Latin}\d]/u.test(word) : word.search(RTL) >= 0;
}

export function cueAt(cues: Cue[], word: number): Cue | undefined {
  let at = cues[0];
  for (const c of cues) if (c.from <= word) at = c;
  return at;
}
