export function silentWav(samples = 441, rate = 44_100): Uint8Array {
  const data = samples * 2;
  const b = new Uint8Array(44 + data);
  const v = new DataView(b.buffer);
  const tag = (at: number, s: string) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + data, true); tag(8, 'WAVE');
  tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, data, true);
  return b;
}

export function silentWavUri(): string {
  let s = '';
  for (const x of silentWav()) s += String.fromCharCode(x);
  return `data:audio/wav;base64,${btoa(s)}`;
}

export interface PoolMedia { paused: boolean; play(): Promise<void> | void; pause(): void }

export class AudioPool<T extends PoolMedia> {
  readonly free: T[] = [];
  readonly used = new Set<T>();
  private make: () => T;
  private reset: (a: T) => void;
  readonly size: number;
  constructor(make: () => T, reset: (a: T) => void, size: number) { this.make = make; this.reset = reset; this.size = size; }
  take(): T {
    const a = this.free.pop() ?? this.make();
    this.used.add(a);
    return a;
  }
  give(a: T): void {
    if (!this.used.delete(a)) return;
    a.pause();
    this.reset(a);
    if (this.free.length < this.size) this.free.push(a);
  }
  prime(silence: (a: T) => void): void {
    while (this.free.length < this.size) this.free.push(this.make());
    for (const a of this.free) {
      silence(a);
      const done = () => { if (this.free.includes(a)) { a.pause(); this.reset(a); } };
      try { const p = a.play(); if (p) void p.then(done, () => {}); else done(); } catch { }
    }
    for (const a of this.used) {
      if (!a.paused) continue;
      try { const p = a.play(); if (p) void p.catch(() => {}); } catch { }
      a.pause();
    }
  }
}

const VOICE_POOL = 6;
let voicePool: AudioPool<HTMLAudioElement> | null = null;

function pool(): AudioPool<HTMLAudioElement> | null {
  if (typeof Audio === 'undefined') return null;
  voicePool ??= new AudioPool(() => new Audio(), (a) => { a.onerror = a.onloadeddata = a.onloadedmetadata = null; a.removeAttribute('src'); try { a.load(); } catch { } }, VOICE_POOL);
  return voicePool;
}

export function takeVoiceAudio(): HTMLAudioElement {
  return pool()?.take() ?? new Audio();
}

export function giveVoiceAudio(a: HTMLAudioElement): void {
  const p = pool();
  if (p) p.give(a);
  else { a.pause(); a.removeAttribute('src'); }
}

export function primeAudio(): void {
  const uri = silentWavUri();
  pool()?.prime((a) => { a.src = uri; });
}
