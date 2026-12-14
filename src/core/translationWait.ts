export const PENDING_FIRST_MS = 10_000;
export const PENDING_MAX_MS = 60_000;

export function pendingRefetchMs(n: number): number {
  return Math.min(PENDING_MAX_MS, PENDING_FIRST_MS * 2 ** Math.max(0, Math.min(n, 10)));
}

export function recordingEnded(state: string | null | undefined): boolean {
  return state === 'ended' || state === 'finalized';
}

export interface TranslationWait { lang: string; pending: boolean; state: string }

export function waitOf(snap: { translationPending?: boolean | null; state?: string | null }, asked: string): TranslationWait {
  return { lang: asked, pending: snap.translationPending === true, state: snap.state ?? '' };
}

export function stillPending(w: TranslationWait | null, lang: string | null): boolean {
  return !!w && !!lang && w.lang === lang && w.pending;
}

export function translatedLang(w: TranslationWait | null, lang: string | null): string | null {
  return !!w && !!lang && w.lang === lang && recordingEnded(w.state) && !w.pending ? lang : null;
}

export function keepsSubscribing(state: string, w: TranslationWait | null, lang: string | null): boolean {
  return state !== 'finalized' || stillPending(w, lang);
}

export function asksAtEnd(w: TranslationWait | null, lang: string | null, state: string): boolean {
  return !!lang && !(w && w.lang === lang && w.state === state);
}

export function waitsAgainAfter(status: number | undefined): boolean {
  return status == null || status === 408 || status === 429 || status >= 500;
}

export type WaitSnap = { translationPending?: boolean | null; state?: string | null };

export interface FollowHost<S extends WaitSnap> {
  fetch: (lang: string) => Promise<S>;
  heard: (snap: S, lang: string) => boolean;
  wait: (fn: () => void, ms: number) => unknown;
  cancel: (handle: unknown) => void;
}

export class PendingFollow<S extends WaitSnap> {
  private host: FollowHost<S>;
  private gen = 0;
  private live: number | null = null;
  private handle: unknown = undefined;

  constructor(host: FollowHost<S>) {
    this.host = host;
  }

  get running(): boolean { return this.live === this.gen; }

  stop(): void {
    this.gen += 1;
    this.live = null;
    this.clear();
  }

  start(lang: string, n = 0): void {
    const gen = this.gen;
    this.live = gen;
    this.clear();
    this.handle = this.host.wait(() => {
      this.handle = undefined;
      if (gen !== this.gen) return;
      this.host.fetch(lang).then((snap) => {
        if (gen !== this.gen) return;
        if (!this.host.heard(snap, lang)) { this.live = null; return; }
        if (snap.translationPending === true) this.start(lang, n + 1);
        else this.live = null;
      }, (e: unknown) => {
        if (gen !== this.gen) return;
        if (waitsAgainAfter((e as { status?: number } | null)?.status)) this.start(lang, n + 1);
        else this.live = null;
      });
    }, pendingRefetchMs(n));
  }

  private clear(): void {
    if (this.handle !== undefined) this.host.cancel(this.handle);
    this.handle = undefined;
  }
}
