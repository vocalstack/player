import { useEffect, useMemo, useRef, useState } from 'react';
import { CLIP_RETRIES, CLIP_STARTING_MS, checkClip, clipStep, type ClipCheck } from './voiceRetry';
import { ClipPrefetch } from './clipPrefetch';
import { onTap } from './audio';
import { giveVoiceAudio, primeAudio, refusedPlay, takeVoiceAudio } from './primeAudio';

export interface FollowWord { start: number; end: number; text?: string }
export interface FollowLine { sid: number; start: number; end: number; words?: readonly FollowWord[] }
export type FollowTimes = Readonly<Record<string, readonly (readonly [number, number])[]>>;
export interface FollowClip { src: string; part: number; parts: number; durationS?: number | null }

export type FollowTarget =
  | { kind: 'play'; sid: number; src: string; offset: number }
  | { kind: 'missing'; sid: number }
  | { kind: 'original'; sid: number }
  | { kind: 'done'; sid: number }
  | { kind: 'none' };

export const FOLLOW_DRIFT_S = 0.5;
export const FOLLOW_AHEAD = 3;
export const FOLLOW_JUMP_S = 1.5;
export const FOLLOW_PRELOAD = 2;

export interface FollowPos { sid: number; t: number; dur: number; words: [number, number][] | null }

export function lineAt(lines: readonly FollowLine[], t: number): number {
  let k = -1;
  for (let i = 0; i < lines.length && lines[i].start <= t + 0.02; i++) k = i;
  return k;
}

export function clipTimeAt(line: FollowLine, t: number, totalS: number | null, times?: readonly (readonly [number, number])[]): number {
  const ws = line.words ?? [];
  let j = -1;
  for (let k = 0; k < ws.length; k++) if (ws[k].start <= t + 0.02) j = k;
  if (j < 0) return Math.max(0, t - line.start);
  const w = ws[j];
  const into = w.end > w.start ? Math.max(0, Math.min(1, (t - w.start) / (w.end - w.start))) : 0;
  if (times && times.length === ws.length) return times[j][0] + into * (times[j][1] - times[j][0]);
  if (totalS == null || j === 0 && into === 0) return Math.max(0, t - line.start);
  const len = (x: FollowWord) => Math.max(1, (x.text ?? '').trim().length);
  let all = 0;
  let before = 0;
  for (let k = 0; k < ws.length; k++) { all += len(ws[k]); if (k < j) before += len(ws[k]); }
  return ((before + into * len(w)) / all) * totalS;
}

export function followTarget(lines: readonly FollowLine[], clips: ReadonlyMap<number, readonly FollowClip[]>, t: number, times?: FollowTimes, original?: ReadonlySet<number>): FollowTarget {
  const k = lineAt(lines, t);
  if (k < 0) return { kind: 'none' };
  const line = lines[k];
  if (t >= line.end) return { kind: 'none' };
  if (original?.has(line.sid)) return { kind: 'original', sid: line.sid };
  const parts = [...(clips.get(line.sid) ?? [])].sort((a, b) => a.part - b.part);
  if (!parts.length) return { kind: 'missing', sid: line.sid };
  const total = Math.max(1, ...parts.map((p) => p.parts));
  const durs = Array.from({ length: total }, (_, p) => parts.find((x) => x.part === p)?.durationS ?? null);
  const totalS = durs.every((d) => d != null && d > 0) ? durs.reduce<number>((a, d) => a + (d ?? 0), 0) : null;
  let elapsed = clipTimeAt(line, t, totalS, total === 1 ? times?.[String(line.sid)] : undefined);
  for (let p = 0; p < total; p++) {
    const c = parts.find((x) => x.part === p);
    if (!c) return { kind: 'missing', sid: line.sid };
    const d = c.durationS && c.durationS > 0 ? c.durationS : Infinity;
    if (elapsed < d) return { kind: 'play', sid: line.sid, src: c.src, offset: elapsed };
    elapsed -= d;
  }
  return { kind: 'done', sid: line.sid };
}

export function mayRunOn(lines: readonly FollowLine[], t: number, playingSid: number | null): boolean {
  if (playingSid == null) return false;
  const k = lineAt(lines, t);
  if (k < 0) return false;
  const line = lines[k];
  if (t >= line.end || line.sid === playingSid) return line.sid === playingSid;
  return k > 0 && lines[k - 1].sid === playingSid && t - line.start < 1.5;
}

export function upcomingSrcs(lines: readonly FollowLine[], clips: ReadonlyMap<number, readonly FollowClip[]>, t: number, n = FOLLOW_AHEAD): string[] {
  const k = Math.max(0, lineAt(lines, t));
  const out: string[] = [];
  for (let i = k; i < lines.length && i <= k + n; i++) {
    const first = (clips.get(lines[i].sid) ?? []).find((c) => c.part === 0);
    if (first) out.push(first.src);
  }
  return out;
}

export function preloadSrcs(lines: readonly FollowLine[], clips: ReadonlyMap<number, readonly FollowClip[]>, t: number, n = FOLLOW_PRELOAD, original?: ReadonlySet<number>): string[] {
  const k = lineAt(lines, t);
  const out: string[] = [];
  const partsOf = (sid: number) => [...(clips.get(sid) ?? [])].sort((a, b) => a.part - b.part).map((c) => c.src);
  let from = k + 1;
  if (k >= 0 && t < lines[k].end && !original?.has(lines[k].sid)) out.push(...partsOf(lines[k].sid));
  if (k < 0) from = 0;
  let ahead = 0;
  for (let i = from; i < lines.length && ahead < n; i++) {
    if (original?.has(lines[i].sid)) continue;
    const srcs = partsOf(lines[i].sid);
    if (!srcs.length) continue;
    out.push(...srcs);
    ahead++;
  }
  return out;
}

export function withLengths(clips: readonly FollowClip[], lens: ReadonlyMap<string, number>): FollowClip[] {
  return clips.map((c) => {
    if (c.durationS != null && c.durationS > 0) return c;
    const d = lens.get(c.src);
    return d != null && Number.isFinite(d) && d > 0 ? { ...c, durationS: d } : c;
  });
}

export function followPos(sid: number, parts: readonly FollowClip[], src: string, at: number, len: number, ended: boolean, times?: readonly (readonly [number, number])[]): FollowPos | null {
  const sorted = [...parts].sort((a, b) => a.part - b.part);
  const i = sorted.findIndex((c) => c.src === src);
  if (i < 0) return null;
  const own = Number.isFinite(len) && len > 0 ? len : sorted[i].durationS ?? 0;
  let base = 0;
  for (let k = 0; k < i; k++) base += sorted[k].durationS ?? 0;
  let dur = 0;
  for (let k = 0; k < sorted.length; k++) dur += k === i ? own : sorted[k].durationS ?? 0;
  const t = base + (ended && own > 0 ? own : Math.max(0, at));
  const total = Math.max(1, ...sorted.map((c) => c.parts));
  const words = total === 1 && sorted.length === 1 && times?.length ? (times as [number, number][]) : null;
  return { sid, t, dur: dur > 0 ? dur : t, words };
}

export class FollowRetry {
  since: number | null = null;
  startingSrc: string | null = null;
  failed = false;
  wanted: string | null = null;
  private gen = 0;
  private busySrc = new Set<string>();
  private goneSrc = new Set<string>();
  private waitingSrc = new Set<string>();
  private askedAgain = new Set<string>();
  private tries = new Map<string, number>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private alive = true;
  private changed: () => void;
  private again: (src: string) => void;
  private check: (src: string) => Promise<ClipCheck>;
  constructor(changed: () => void, again: (src: string) => void, check: (src: string) => Promise<ClipCheck> = checkClip) {
    this.changed = changed;
    this.again = again;
    this.check = check;
  }

  busy(src: string): boolean { return this.busySrc.has(src); }
  gone(src: string): boolean { return this.goneSrc.has(src); }
  startingAt(src: string): number | null { return this.since != null && this.startingSrc === src ? this.since : null; }

  async errored(src: string): Promise<void> {
    if (this.busySrc.has(src) || this.goneSrc.has(src) || this.waitingSrc.has(src)) return;
    const tries = this.tries.get(src) ?? 0;
    if (tries >= CLIP_RETRIES && this.startingSrc !== src) { this.goneSrc.add(src); this.changed(); return; }
    this.busySrc.add(src);
    const gen = this.gen;
    const step = clipStep(await this.check(src), this.startingSrc === src ? this.since : null, tries, Date.now());
    if (!this.alive || gen !== this.gen) return;
    if (step.kind === 'ready') {
      this.busySrc.delete(src);
      this.tries.set(src, tries + 1);
      if (this.startingSrc === src) { this.since = null; this.startingSrc = null; }
      this.again(src);
      this.changed();
      return;
    }
    if (step.kind === 'drop') { this.busySrc.delete(src); this.goneSrc.add(src); this.changed(); return; }
    if (step.kind === 'gaveUp') { this.busySrc.delete(src); this.since = null; this.startingSrc = null; this.failed = true; this.changed(); return; }
    this.tries.set(src, tries + 1);
    this.busySrc.delete(src);
    this.waitingSrc.add(src);
    if (step.kind === 'starting') {
      const first = this.startingSrc !== src;
      this.since = step.since;
      this.startingSrc = src;
      if (first) this.later(Math.max(0, CLIP_STARTING_MS - (Date.now() - step.since)), () => {
        if (this.startingSrc !== src) return;
        this.since = null;
        this.startingSrc = null;
        this.waitingSrc.delete(src);
        this.goneSrc.add(src);
        this.failed = true;
        this.changed();
      });
      if (!this.askedAgain.has(src)) {
        this.askedAgain.add(src);
        this.later(step.ms, () => {
          if (!this.waitingSrc.delete(src)) return;
          this.again(src);
          this.changed();
        });
      }
    }
    this.changed();
  }

  waiting(src: string): boolean { return this.waitingSrc.has(src); }

  listChanged() {
    if (!this.waitingSrc.size) return;
    const was = [...this.waitingSrc];
    this.waitingSrc.clear();
    for (const src of was) this.again(src);
    this.changed();
  }

  loaded(src: string) {
    this.tries.delete(src);
    if (this.startingSrc !== src) return;
    this.since = null;
    this.startingSrc = null;
    this.changed();
  }

  resume() {
    const was = [...this.waitingSrc];
    this.waitingSrc.clear();
    for (const src of was) this.again(src);
    if (this.failed || was.length) { this.failed = false; this.changed(); }
  }

  reset() {
    this.gen += 1;
    this.wanted = null;
    for (const h of this.timers) clearTimeout(h);
    this.timers.clear();
    this.busySrc.clear();
    this.goneSrc.clear();
    this.waitingSrc.clear();
    this.askedAgain.clear();
    this.tries.clear();
    this.since = null;
    this.startingSrc = null;
    this.failed = false;
  }

  dispose() { this.alive = false; this.reset(); }

  revive() { this.alive = true; }

  private later(ms: number, run: () => void) {
    const h = setTimeout(() => {
      this.timers.delete(h);
      if (this.alive) run();
    }, ms);
    this.timers.add(h);
  }
}

export interface FollowState { missing: number | null; sid: number | null; original: boolean; starting: number | null; failed: boolean; pos?: FollowPos | null }

export function playsOut(o: { playing: boolean; atEnd: boolean; speaking: boolean }): boolean {
  return !o.playing && o.atEnd && o.speaking;
}

export function useVoiceFollow(o: { on: boolean; lines: readonly FollowLine[]; clips: readonly (FollowClip & { sentenceId: number })[]; t: number; playing: boolean; muted: boolean; times?: FollowTimes; original?: ReadonlySet<number>; atEnd?: boolean; onBlocked?: () => void }): FollowState {
  const lens = useRef(new Map<string, number>());
  const [lenN, setLenN] = useState(0);
  const bySid = useMemo(() => {
    const m = new Map<number, FollowClip[]>();
    for (const c of o.clips) m.set(c.sentenceId, [...(m.get(c.sentenceId) ?? []), c]);
    for (const [sid, cs] of m) m.set(sid, withLengths(cs, lens.current));
    return m;
  }, [o.clips, lenN]); // eslint-disable-line react-hooks/exhaustive-deps
  const cache = useRef(new Map<string, HTMLAudioElement>());
  const cur = useRef<{ src: string; sid: number; el: HTMLAudioElement; t: number; at: number; last: number } | null>(null);
  const [state, setState] = useState<FollowState>({ missing: null, sid: null, original: false, starting: null, failed: false });
  const [nudge, setNudge] = useState(0);
  const bump = () => setNudge((n) => n + 1);
  const preRef = useRef<ClipPrefetch | null>(null);
  if (!preRef.current) preRef.current = new ClipPrefetch();
  const pre = preRef.current;
  pre.onReady = bump;
  const [pos, setPos] = useState<FollowPos | null>(null);
  const retryRef = useRef<FollowRetry | null>(null);
  if (!retryRef.current) {
    retryRef.current = new FollowRetry(bump, (src) => {
      preRef.current?.forget(src);
      const a = cache.current.get(src);
      if (a) { giveVoiceAudio(a); cache.current.delete(src); }
      if (cur.current?.src === src) cur.current = null;
    });
  }
  const retry = retryRef.current;
  const el = (src: string) => {
    let a = cache.current.get(src);
    if (!a) {
      const made = takeVoiceAudio();
      made.preload = 'auto';
      if (made.dataset) made.dataset.vsVoice = '1';
      made.onerror = bump;
      made.onloadeddata = () => { if (retry.startingAt(src) != null) bump(); };
      made.onloadedmetadata = () => { const d = made.duration; if (Number.isFinite(d) && d > 0 && lens.current.get(src) !== d) { lens.current.set(src, d); setLenN((n) => n + 1); } };
      made.src = pre.urlFor(src);
      cache.current.set(src, made);
      a = made;
    }
    return a;
  };
  const stopCurrent = () => { cur.current?.el.pause(); cur.current = null; };
  const onBlocked = useRef(o.onBlocked); onBlocked.current = o.onBlocked;
  const refused = (e: unknown) => { if (refusedPlay(e) && !document.hidden) onBlocked.current?.(); };
  const tappable = o.on || o.playing;
  useEffect(() => {
    if (!tappable) return;
    return onTap(() => primeAudio());
  }, [tappable]);
  useEffect(() => { retry.revive(); return () => { retry.dispose(); preRef.current?.clear(); for (const a of cache.current.values()) giveVoiceAudio(a); cache.current.clear(); cur.current = null; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (o.playing) retry.resume(); }, [o.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const listed = o.clips.map((c) => `${c.sentenceId}:${c.src}:${c.durationS ?? ''}`).join('|');
  useEffect(() => { retry.listChanged(); }, [listed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const idle: FollowState = { missing: null, sid: null, original: false, starting: null, failed: false };
    if (!o.on) { stopCurrent(); retry.reset(); pre.want([]); setState((s) => (s.missing == null && s.sid == null && !s.original && s.starting == null && !s.failed ? s : idle)); return; }
    const aimed = followTarget(o.lines, bySid, o.t, o.times, o.original);
    const want: FollowTarget = aimed.kind === 'play' && retry.gone(aimed.src) ? { kind: 'missing', sid: aimed.sid } : aimed;
    const ahead = preloadSrcs(o.lines, bySid, o.t, FOLLOW_PRELOAD, o.original).filter((src) => !retry.gone(src));
    pre.want(ahead);
    const keep = new Set(ahead.filter((src) => cache.current.has(src) || pre.ready(src)));
    for (const src of keep) el(src);
    let blocked = false;
    retry.wanted = want.kind === 'play' ? want.src : null;
    if (want.kind === 'play') {
      const a = el(want.src);
      keep.add(want.src);
      if (a.error) {
        blocked = true;
        if (o.playing) void retry.errored(want.src);
      } else if (retry.busy(want.src)) blocked = true;
      else if (a.readyState >= 2) retry.loaded(want.src);
      if (retry.startingAt(want.src) != null) blocked = true;
    }
    const starting = want.kind === 'play' ? retry.startingAt(want.src) : null;
    const missing = want.kind === 'missing' ? want.sid : null;
    const sid = want.kind === 'none' ? null : want.sid;
    const c0 = cur.current;
    const runsOn = want.kind === 'original' && !!c0 && o.playing && !c0.el.paused && !c0.el.ended && mayRunOn(o.lines, o.t, c0.sid);
    const original = want.kind === 'original' && !runsOn;
    const failed = retry.failed;
    setState((s) => (s.missing === missing && s.sid === sid && s.original === original && s.starting === starting && s.failed === failed ? s : { missing, sid, original, starting, failed }));
    const c = cur.current;
    if (c) keep.add(c.src);
    for (const [src, a] of cache.current) if (!keep.has(src) && (!c || c.el !== a)) { giveVoiceAudio(a); cache.current.delete(src); }
    if (!o.playing) { if (c && playsOut({ playing: o.playing, atEnd: !!o.atEnd, speaking: !c.el.paused && !c.el.ended })) return; c?.el.pause(); return; }
    if (want.kind !== 'play') {
      const stillSpeaking = c && !c.el.paused && !c.el.ended && Math.abs(o.t - c.last) <= FOLLOW_JUMP_S;
      if (stillSpeaking && mayRunOn(o.lines, o.t, c.sid)) { c.last = o.t; return; }
      if (c) c.el.pause();
      cur.current = null;
      return;
    }
    if (blocked) { c?.el.pause(); cur.current = null; return; }
    if (c && c.src === want.src) {
      c.el.muted = o.muted;
      const jumped = Math.abs(o.t - c.last) > FOLLOW_JUMP_S;
      c.last = o.t;
      if (jumped) { c.t = o.t; c.at = want.offset; }
      const expect = c.at + (o.t - c.t);
      if (!c.el.ended && Math.abs(c.el.currentTime - expect) > FOLLOW_DRIFT_S) { try { c.el.currentTime = expect; } catch { } }
      if (c.el.paused && !c.el.ended) void c.el.play().catch(refused);
      return;
    }
    c?.el.pause();
    const a = el(want.src);
    a.muted = o.muted;
    try { a.currentTime = want.offset; } catch { }
    cur.current = { src: want.src, sid: want.sid, el: a, t: o.t, at: want.offset, last: o.t };
    void a.play().catch(refused);
  }, [o.on, o.t, o.playing, o.muted, o.lines, bySid, o.original, o.atEnd, nudge]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = cur.current;
    const next = !o.on || !c ? null : followPos(c.sid, bySid.get(c.sid) ?? [], c.src, c.el.currentTime, c.el.duration, c.el.ended, o.times?.[String(c.sid)]);
    setPos((p) => (samePos(p, next) ? p : next));
  }, [o.on, o.t, o.playing, o.lines, bySid, o.times, o.original, nudge]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => ({ ...state, pos }), [state, pos]);
}

export function samePos(a: FollowPos | null, b: FollowPos | null): boolean {
  if (!a || !b) return a === b;
  return a.sid === b.sid && Math.abs(a.t - b.t) < 0.03 && Math.abs(a.dur - b.dur) < 0.01 && a.words === b.words;
}

export type PlaybackClock = 'video' | 'audio' | 'clips';

export function playbackClock(videoLed: boolean, audio: boolean): PlaybackClock {
  return videoLed ? 'video' : audio ? 'audio' : 'clips';
}

export function readingClock(o: { timed: boolean; ended: boolean; audio: string | null | undefined }): PlaybackClock {
  if (o.timed) return 'video';
  return o.ended && !!o.audio ? 'audio' : 'clips';
}
