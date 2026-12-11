export const STARTING_DEFAULT_MS = 3_000;

export function startingRetryMs(status: number, retryAfter: string | null, body: unknown): number | null {
  if (status !== 503) return null;
  const ra = retryAfter == null || retryAfter.trim() === '' ? NaN : Number(retryAfter);
  if (Number.isFinite(ra)) return Math.min(15_000, Math.max(1_000, ra * 1000));
  const b = body as { retryable?: unknown; code?: unknown } | null;
  if (b && (b.retryable === true || b.code === 'engine_unavailable')) return STARTING_DEFAULT_MS;
  return null;
}

export const CLIP_RETRIES = 4;
export const CLIP_RETRY_MS = 1200;
export const CLIP_STARTING_MS = 300_000;

export interface ClipCheck { ready: boolean; again: boolean; afterMs: number | null }

export async function checkClip(src: string): Promise<ClipCheck> {
  try {
    const r = await fetch(src, { method: 'GET' });
    const body = r.status === 503 ? await r.json().catch(() => null) : null;
    return { ready: r.ok, again: r.status === 202 || r.status === 503 || r.status === 429, afterMs: startingRetryMs(r.status, r.headers.get('Retry-After'), body) };
  } catch {
    return { ready: false, again: true, afterMs: null };
  }
}

export type ClipStep =
  | { kind: 'ready' }
  | { kind: 'drop' }
  | { kind: 'starting'; since: number; ms: number }
  | { kind: 'gaveUp' }
  | { kind: 'retry'; ms: number };

export function clipStep(c: ClipCheck, since: number | null | undefined, tries: number, now: number): ClipStep {
  if (c.ready) return { kind: 'ready' };
  if (!c.again) return { kind: 'drop' };
  if (c.afterMs != null) {
    const s = since ?? now;
    return now - s < CLIP_STARTING_MS ? { kind: 'starting', since: s, ms: c.afterMs } : { kind: 'gaveUp' };
  }
  return { kind: 'retry', ms: CLIP_RETRY_MS * (tries + 1) };
}

export const LIST_POLL_MS = 3_000;
export const LIST_POLL_MAX_MS = 15_000;

export function listPollMs(quiet: number): number {
  return Math.min(LIST_POLL_MAX_MS, LIST_POLL_MS * 2 ** Math.max(0, Math.min(quiet, 10)));
}

export const KICK_GRACE_MS = 15_000;

export function readingInProgress(o: { state: string | null | undefined; asking: boolean; kickedAgoMs: number | null }): boolean {
  if (o.state === 'queued' || o.state === 'running') return true;
  if (o.state === 'failed' || o.state === 'sealed') return false;
  return o.asking || (o.kickedAgoMs != null && o.kickedAgoMs >= 0 && o.kickedAgoMs < KICK_GRACE_MS);
}

export function comingLines(missing: readonly number[], inProgress: boolean): ReadonlySet<number> {
  return inProgress ? new Set(missing) : new Set();
}

export function kickRefused(status: number): boolean {
  return status >= 400 && status < 500;
}

export function keepsPolling(o: { inProgress: boolean; sinceChangeMs: number }): boolean {
  return o.inProgress || o.sinceChangeMs <= 10 * 60_000;
}
