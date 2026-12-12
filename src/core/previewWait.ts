import { STILL_BEING_MADE, cloneIdOf, previewFailure } from './voicePreviewUrl';

export const READY_PRESS = 'This voice is ready. Press it to hear it.';
export const BUSY_PRESS = 'This voice is still being fetched. Try it again in a moment.';
export const BUSY_RETRY_MAX_S = 60;

export type CloneReady = (on: (speakerId: string | null) => void) => () => void;

export function waitsForClone(voiceId: string, status: number, body: { code?: string; message?: string } | null): boolean {
  return cloneIdOf(voiceId) != null && previewFailure(status, body) === STILL_BEING_MADE;
}

export function previewBusy(status: number): boolean {
  return status === 202 || status === 503 || status === 429;
}

export function busyRetryMs(retryAfter: string | null, body: unknown): number | null {
  const header = retryAfter == null || retryAfter.trim() === '' ? NaN : Number(retryAfter);
  const b = body as { retryAfterS?: unknown; data?: { details?: { retryAfterS?: unknown } | null } | null } | null;
  const told = b?.data?.details?.retryAfterS ?? b?.retryAfterS;
  const s = Number.isFinite(header) ? header : typeof told === 'number' ? told : NaN;
  if (!Number.isFinite(s) || s <= 0 || s > BUSY_RETRY_MAX_S) return null;
  return Math.max(1_000, s * 1000);
}

export class PreviewWait<V extends { id: string }> {
  private held: V | null = null;
  private asking: V | null = null;
  private heard = false;

  get id(): string | null { return this.held?.id ?? null; }

  ask(v: V): void {
    this.held = null;
    this.asking = v;
    this.heard = false;
  }

  hold(v: V): boolean {
    const pushed = this.heard && this.asking?.id === v.id;
    this.heard = false;
    if (pushed) return true;
    this.held = v;
    return false;
  }

  cancel(): void {
    this.held = null;
    this.asking = null;
    this.heard = false;
  }

  ready(speakerId: string | null): V | null {
    const named = (v: V) => speakerId == null || cloneIdOf(speakerId) === cloneIdOf(v.id);
    const v = this.held;
    if (v) {
      if (!named(v)) return null;
      this.held = null;
      return v;
    }
    if (this.asking && named(this.asking)) this.heard = true;
    return null;
  }
}
