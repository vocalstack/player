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

export function primeAudio(): void {
  if (typeof Audio === 'undefined') return;
  try {
    const a = new Audio(silentWavUri());
    const p = a.play();
    if (p) void p.then(() => a.pause(), () => {});
  } catch { }
}
