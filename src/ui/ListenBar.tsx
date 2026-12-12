import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { D, Icon, PauseGlyph, PlayGlyph } from '../ds/Icons';
import { VIDEO_D } from './full';

export type ListenMode = 'read' | 'listen' | 'watch';

export interface ListenModeOption {
  mode: ListenMode;
  label: string;
  note: string;
  off?: boolean;
  busy?: boolean;
}

export interface ListenBarProps {
  mode: ListenMode;
  modes: ListenModeOption[];
  onMode: (m: ListenMode) => void;
  start: 'listen' | 'watch';
  from?: string | null;
  lang?: { flag: ReactNode; code: string; label?: string | null; active?: boolean; onClick: () => void } | null;
  play: { playing: boolean; busy?: boolean; disabled?: boolean; label?: string; onPlay: () => void };
  steps: { prevOn: boolean; nextOn: boolean; onPrev: () => void; onNext: () => void };
  mute: { muted: boolean; onToggle: () => void };
  seek: {
    pct: number;
    at: string;
    end: string;
    durS: number;
    onSeek: (frac: number) => void;
    labelAt?: (frac: number) => string;
    onStart?: () => void;
    onEnd?: () => void;
    onRelease?: boolean;
    glideMs?: number;
  } | null;
  count?: string | null;
  wait?: string | null;
  className?: string;
}

const ICON = { read: D.book, listen: D.headphones, watch: VIDEO_D } as const;
const EASE = 'cubic-bezier(.32,.72,0,1)';
const KEY_S: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -60, PageUp: 60 };

function Seek({ s }: { s: NonNullable<ListenBarProps['seek']> }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const [held, setHeld] = useState<number | null>(null);
  const pct = held != null ? held * 100 : Math.min(100, Math.max(0, s.pct));
  const glide = held == null && s.glideMs ? `${s.glideMs}ms linear` : 'none';
  const fracOf = (e: React.PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width)));
  };
  const move = (e: React.PointerEvent) => { const f = fracOf(e); setHeld(f); if (!s.onRelease) s.onSeek(f); };
  const end = (seek: boolean) => {
    if (!drag.current) return;
    drag.current = false;
    if (s.onRelease && seek && held != null) s.onSeek(held);
    setHeld(null);
    s.onEnd?.();
  };
  const at = held != null && s.labelAt ? s.labelAt(held) : s.at;
  return (
    <>
      <span className="lbar__t">{at}</span>
      <div ref={track} className={`lbar__seek${held != null ? ' is-held' : ''}`} role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-valuetext={`${at} of ${s.end}`}
        onPointerDown={(e) => { if (e.button !== 0) return; drag.current = true; track.current?.setPointerCapture(e.pointerId); s.onStart?.(); move(e); e.preventDefault(); }}
        onPointerMove={(e) => { if (drag.current) move(e); }}
        onPointerUp={() => end(true)} onPointerCancel={() => end(false)}
        onKeyDown={(e) => {
          const by = KEY_S[e.key];
          if (by == null || !(s.durS > 0) || e.metaKey || e.ctrlKey || e.altKey) return;
          e.preventDefault();
          e.stopPropagation();
          s.onSeek(Math.min(1, Math.max(0, pct / 100 + by / s.durS)));
        }}>
        <i className="lbar__rail" />
        <i className="lbar__fill" style={{ width: `${pct}%`, transition: glide === 'none' ? 'none' : `width ${glide}` }} />
        <i className="lbar__knob" style={{ left: `${pct}%`, transition: glide === 'none' ? 'none' : `left ${glide}` }} />
      </div>
      <span className="lbar__t lbar__t--end">{s.end}</span>
    </>
  );
}

export function ListenBar(p: ListenBarProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const width = useRef(0);
  const reading = p.mode === 'read';
  const cur = p.modes.find((m) => m.mode === p.mode) ?? p.modes[0];
  const go = p.modes.find((m) => m.mode === p.start) ?? p.modes.find((m) => m.mode !== 'read');
  const shut = (back: boolean) => { setOpen(false); if (back) chip.current?.focus({ preventScroll: true }); };

  useLayoutEffect(() => {
    const el = main.current;
    if (!el) return;
    const was = width.current;
    const now = el.offsetWidth;
    width.current = now;
    if (!was || Math.abs(was - now) < 24 || typeof el.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ width: `${was}px` }, { width: `${now}px` }], { duration: 320, easing: EASE });
  }, [reading]);
  useEffect(() => {
    const el = main.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (!el.getAnimations?.().length) width.current = el.offsetWidth; });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopImmediatePropagation(); shut(true); };
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', down, true);
    return () => { window.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', down, true); };
  }, [open]);

  const pick = (m: ListenModeOption) => { if (m.off) return; shut(true); if (m.mode !== p.mode) p.onMode(m.mode); };
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') { e.preventDefault(); shut(true); return; }
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
    if (to == null) return;
    e.preventDefault();
    e.stopPropagation();
    items[(to + items.length) % items.length]?.focus();
  };
  const playLabel = p.play.label ?? (p.play.busy && !p.play.playing ? 'Preparing audio' : p.play.playing ? 'Pause' : 'Play');

  return (
    <div ref={root} className={`lbar${p.className ? ` ${p.className}` : ''}`} data-mode={p.mode}>
      {(p.seek || p.wait) && !reading && (
        <div className="lbar__time">
          {p.wait ? <span className="lbar__wait" role="status">{p.wait}</span> : p.seek && (
            <>
              <button type="button" className="lbar__b" aria-label="Previous line" disabled={!p.steps.prevOn} onClick={p.steps.onPrev}><Icon d={D.chevronLeft} size={20} sw={1.8} /></button>
              <Seek s={p.seek} />
              {p.count && <span className="lbar__t lbar__count" style={{ minWidth: `${p.count.split(" / ").pop()!.length * 2 + 3}ch` }}>{p.count}</span>}
              <button type="button" className="lbar__b" aria-label="Next line" disabled={!p.steps.nextOn} onClick={p.steps.onNext}><Icon d={D.chevronRight} size={20} sw={1.8} /></button>
            </>
          )}
        </div>
      )}
      <div className="lbar__row">
        {p.lang && (
          <button type="button" className={`lbar__chip${p.lang.active ? ' is-on' : ''}`} aria-haspopup="dialog" aria-label={`Language: ${p.lang.label || p.lang.code || 'Original'}`} onClick={p.lang.onClick}>
            <span className="lbar__flag">{p.lang.flag}</span>
            {p.lang.code && <span>{p.lang.code}</span>}
          </button>
        )}
        {!reading && (
          <button type="button" className="lbar__b lbar__mute" aria-label={p.mute.muted ? 'Unmute' : 'Mute'} aria-pressed={p.mute.muted} onClick={p.mute.onToggle}>
            <Icon d={p.mute.muted ? D.volumeOff : D.volume} size={21} sw={1.6} />
          </button>
        )}
        <span className="lbar__sp" />
        <div className="lbar__cap">
          <button ref={chip} type="button" className="lbar__chip lbar__mode" aria-haspopup="menu" aria-expanded={open} aria-label={`${cur.label}. Change to read, listen or watch`} onClick={() => setOpen((o) => !o)}>
            <Icon d={ICON[cur.mode]} size={18} sw={1.6} />
            <span>{cur.label}</span>
            <Icon d={D.chevronUp} size={13} sw={2.2} className="lbar__ch" />
          </button>
          {reading && go ? (
            <button ref={main} key="main" type="button" className="lbar__main lbar__main--go" aria-disabled={go.off || undefined} aria-label={go.off ? go.note : p.from ? `${go.label}, ${p.from}` : go.label} onClick={() => { if (!go.off) { setOpen(false); p.onMode(go.mode); } }}>
              <Icon d={go.off ? D.headphonesOff : ICON[go.mode]} size={21} sw={1.6} />
              <span>{go.label}</span>
              {p.from && !go.off && <small>{p.from}</small>}
            </button>
          ) : (
            <button ref={main} key="main" type="button" className="lbar__main" aria-label={playLabel} aria-busy={p.play.busy || undefined} disabled={p.play.disabled} onClick={p.play.onPlay}>
              {p.play.busy ? <span className="lbar__spin" aria-hidden="true" /> : p.play.playing ? <PauseGlyph size={24} /> : <PlayGlyph size={24} />}
            </button>
          )}
        </div>
      </div>
      {open && (
        <>
          <div className="lbar__scrim" onClick={() => shut(false)} />
          <div ref={menu} className="lbar__menu" role="menu" aria-label="Read, listen or watch" onKeyDown={onMenuKey}>
            {p.modes.map((m) => (
              <button key={m.mode} type="button" role="menuitemradio" tabIndex={-1} aria-checked={m.mode === p.mode} aria-disabled={m.off || undefined} onClick={() => pick(m)}>
                <Icon d={m.off && m.mode === 'listen' ? D.headphonesOff : ICON[m.mode]} size={21} sw={1.6} />
                <span className="lbar__tx"><b>{m.label}</b><small>{m.note}</small></span>
                {m.mode === p.mode ? <Icon d={D.check} size={18} sw={2.2} className="lbar__ck" /> : m.busy ? <span className="lbar__spin lbar__spin--menu" aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
