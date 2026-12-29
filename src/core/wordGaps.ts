export function wordGaps(words: readonly { text: string }[], text: string): string[] {
  const n = words.length;
  const spaced = () => words.map((_, i) => (i < n - 1 ? ' ' : ''));
  const out: string[] = [];
  let at = 0;
  const pass = () => {
    const from = at;
    while (at < text.length && /\s/.test(text[at])) at++;
    return at > from;
  };
  pass();
  for (let i = 0; i < n; i++) {
    const w = words[i].text.trim();
    if (!text.startsWith(w, at) && text.slice(at, at + w.length).toLowerCase() !== w.toLowerCase()) return spaced();
    at += w.length;
    out.push(pass() && i < n - 1 ? ' ' : '');
  }
  return at === text.length ? out : spaced();
}

export const snug = (gaps: readonly string[], i: number): { paddingInlineStart?: number; paddingInlineEnd?: number } => ({
  ...(i > 0 && !gaps[i - 1] ? { paddingInlineStart: 0 } : {}),
  ...(i < gaps.length - 1 && !gaps[i] ? { paddingInlineEnd: 0 } : {}),
});

const TOGETHER = /[\u0e00-\u0eff\u1000-\u109f\u3005-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f\u{20000}-\u{323af}]/u;

export function reword<W extends { text: string }>(words: W[], was: string, text: string): { words: W[]; text: string } {
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length !== words.length) return { words, text };
  const next = words.map((w, i) => ({ ...w, text: parts[i] }));
  if (!TOGETHER.test(text)) return { words: next, text };
  const gaps = wordGaps(words, was);
  return { words: next, text: next.map((w, i) => w.text + gaps[i]).join('') };
}

export function joinLines(parts: string[]): string {
  const wide = /[\u3001-\u30ff\u3105-\u312f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff0f\uff1a-\uff20\uff66-\uff9f\u{20000}-\u{323af}]/u;
  return parts.filter(Boolean).reduce((a, b) => (a ? `${a}${wide.test([...a].pop() ?? '') && wide.test([...b][0] ?? '') ? '' : ' '}${b}` : b), '');
}
