import { useEffect, useRef } from 'react';

export type ArrowAct = 'prev' | 'next' | 'back' | 'fwd';

export const ARROW_STEP_S = 5;
export const ARROW_REPEAT_MS = 160;
export const ARROW_AIM_MS = 1200;

const EDGE_S = 0.05;

export interface ArrowKey {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  target?: EventTarget | null;
}

interface Owner {
  isContentEditable?: boolean;
  closest?: (sel: string) => unknown;
  ownerDocument?: { querySelector?: (sel: string) => unknown } | null;
}

export const KEY_OWNERS = [
  'input', 'textarea', 'select', '[contenteditable=""]', '[contenteditable="true"]', '[contenteditable="plaintext-only"]',
  '[role="slider"]', '[role="spinbutton"]', '[role="scrollbar"]', '[role="menu"]', '[role="menubar"]', '[role="menuitem"]',
  '[role="listbox"]', '[role="option"]', '[role="combobox"]', '[role="tablist"]', '[role="tab"]', '[role="radiogroup"]',
  '[role="radio"]', '[role="grid"]', '[role="tree"]', '[role="treegrid"]', '[role="alertdialog"]', '[aria-modal="true"]',
].join(',');

export const KEY_COVERS = '[aria-modal="true"],dialog[open],[role="menu"],[role="alertdialog"]';

const ACTS: Record<string, ArrowAct> = { ArrowUp: 'prev', ArrowDown: 'next', ArrowLeft: 'back', ArrowRight: 'fwd' };

export function arrowAct(e: ArrowKey, doc?: { querySelector?: (sel: string) => unknown } | null): ArrowAct | null {
  const act = ACTS[e.key];
  if (!act || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const el = (e.target ?? null) as Owner | null;
  if (el?.isContentEditable) return null;
  if (el && typeof el.closest === 'function' && el.closest(KEY_OWNERS)) return null;
  const d = doc !== undefined ? doc : el?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  if (d && typeof d.querySelector === 'function' && d.querySelector(KEY_COVERS)) return null;
  return act;
}

export function stepTime(t: number, dur: number, act: 'back' | 'fwd', opts: { live?: boolean; step?: number } = {}): number | null {
  if (!(dur > 0) || !Number.isFinite(t)) return null;
  const step = opts.step ?? ARROW_STEP_S;
  const at = Math.max(0, Math.min(dur, t));
  if (act === 'fwd') {
    if (opts.live || at >= dur - EDGE_S) return null;
    return Math.min(dur, at + step);
  }
  if (at <= EDGE_S) return null;
  return Math.max(0, at - step);
}

export class ArrowPace {
  private last = -Infinity;
  private kept: { kind: string; v: unknown; at: number } | null = null;

  allow(repeat: boolean, now: number): boolean {
    if (repeat && now - this.last < ARROW_REPEAT_MS) return false;
    this.last = now;
    return true;
  }

  from<T>(kind: string, now: number, fresh: T): T {
    const k = this.kept;
    return k && k.kind === kind && now - k.at < ARROW_AIM_MS ? (k.v as T) : fresh;
  }

  aim<T>(kind: string, v: T, now: number): T {
    this.kept = { kind, v, at: now };
    return v;
  }

  forget(): void {
    this.kept = null;
  }
}

export type ArrowHandler = (act: ArrowAct, pace: ArrowPace, now: number) => boolean;

export function useArrowNav(on: boolean, handle: ArrowHandler): void {
  const ref = useRef(handle);
  ref.current = handle;
  const pace = useRef<ArrowPace | null>(null);
  if (!pace.current) pace.current = new ArrowPace();
  useEffect(() => {
    if (!on) return undefined;
    const p = pace.current!;
    let acted = false;
    const key = (e: KeyboardEvent) => {
      const act = arrowAct(e);
      if (!act) return;
      const now = performance.now();
      if (!p.allow(e.repeat, now)) { if (acted) e.preventDefault(); return; }
      acted = ref.current(act, p, now);
      if (acted) e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [on]);
}
