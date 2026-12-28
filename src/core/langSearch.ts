export const foldText = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

export const FEW_ROWS = 5;

export function searchRank(query: string, names: readonly string[], code = ''): number {
  const q = foldText(query);
  if (!q) return 0;
  const all = names.map(foldText);
  if (all.some((n) => n.startsWith(q)) || code.toLowerCase() === q) return 0;
  if (all.some((n) => n.split(/[^\p{L}\p{M}\p{N}]+/u).some((w) => w.startsWith(q)))) return 1;
  return all.some((n) => n.includes(q)) || code.toLowerCase().includes(q) ? 2 : -1;
}

export function searched<T>(rows: readonly T[], query: string, names: (row: T) => readonly string[], code?: (row: T) => string): T[] {
  if (!foldText(query)) return [...rows];
  return rows.map((row, i) => ({ row, i, r: searchRank(query, names(row), code?.(row)) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.row);
}
