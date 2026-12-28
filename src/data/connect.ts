export const DEFAULT_APP = 'https://app.vocalstack.com';
const PATH = '/connect/transcribe';

export interface Started { transcriptionId: string; token: string; expiresAt: string | null; shareCode?: string | null }

export type PopupStatus = 'signing-in' | 'consent' | 'looking' | 'confirm' | 'checking' | 'starting';

function nonce(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function openPopup(appUrl: string | undefined, ask: { url?: string; transcription?: string; ask?: boolean; connect?: boolean; spoken?: string | null; tx?: { voices: 'cloned' | 'synthetic'; spoken: string | null; speakers: 'auto' | 'on' | 'off' } }, onStatus?: (s: PopupStatus) => void): Promise<Started | 'connected' | null> {
  const app = new URL(appUrl ?? DEFAULT_APP);
  const n = nonce();
  const u = new URL(PATH, app);
  if (ask.url) u.searchParams.set('url', ask.url);
  if (ask.transcription) u.searchParams.set('transcription', ask.transcription);
  if (ask.ask) u.searchParams.set('ask', '1');
  if (ask.connect) u.searchParams.set('connect', '1');
  if (ask.url && ask.tx) {
    u.searchParams.set('voices', ask.tx.voices);
    if (ask.tx.voices === 'cloned') u.searchParams.set('consent', '1');
    if (ask.tx.spoken) u.searchParams.set('spoken', ask.tx.spoken);
    u.searchParams.set('labels', ask.tx.speakers);
  }
  if (ask.url && !ask.tx && ask.spoken) u.searchParams.set('spoken', ask.spoken);
  u.searchParams.set('origin', window.location.origin);
  u.searchParams.set('nonce', n);
  const w = 480, h = 640;
  const left = Math.max(0, (window.screenX ?? 0) + ((window.outerWidth ?? w) - w) / 2);
  const top = Math.max(0, (window.screenY ?? 0) + ((window.outerHeight ?? h) - h) / 2);
  const pop = window.open(u.toString(), 'vocalstack-connect', `popup=yes,width=${w},height=${h},left=${Math.round(left)},top=${Math.round(top)}`);
  if (!pop) return Promise.reject(new Error('Your browser blocked the VocalStack window. Allow pop-ups for this site and try again.'));
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => { if (done) return; done = true; window.removeEventListener('message', on); clearInterval(watch); fn(); };
    const on = (ev: MessageEvent) => {
      if (ev.origin !== app.origin || ev.source !== pop) return;
      const d = ev.data as { source?: string; type?: string; nonce?: string; [k: string]: any } | null;
      if (!d || d.source !== 'vocalstack' || d.nonce !== n) return;
      if (d.type === 'vocalstack:hello') { pop.postMessage({ source: 'vocalstack', type: 'vocalstack:hello-ack', nonce: n }, app.origin); return; }
      if (d.type === 'vocalstack:status') { onStatus?.(d.status); return; }
      if (d.type === 'vocalstack:started' || d.type === 'vocalstack:token' || d.type === 'vocalstack:found') {
        finish(() => resolve({ transcriptionId: String(d.transcriptionId), token: String(d.token), expiresAt: d.expiresAt ?? null, shareCode: typeof d.shareCode === 'string' && d.shareCode ? d.shareCode : null }));
        return;
      }
      if (d.type === 'vocalstack:connected') { finish(() => resolve('connected')); return; }
      if (d.type === 'vocalstack:declined') { finish(() => resolve(null)); return; }
      if (d.type === 'vocalstack:error') finish(() => reject(new Error(typeof d.message === 'string' && d.message ? d.message : 'VocalStack could not start this transcription.')));
    };
    window.addEventListener('message', on);
    const watch = setInterval(() => { if (pop.closed) finish(() => resolve(null)); }, 500);
  });
}

export async function startFromEmbed(appUrl: string | undefined, url: string, onStatus?: (s: PopupStatus) => void, spoken?: string | null): Promise<Started | null> {
  const r = await openPopup(appUrl, { url, spoken }, onStatus);
  return r === 'connected' ? null : r;
}

const CONNECTED = 'vsp.connected';

export function wasConnected(appUrl: string | undefined): boolean {
  try { return localStorage.getItem(CONNECTED) === new URL(appUrl ?? DEFAULT_APP).origin; } catch { return false; }
}

export function rememberConnected(appUrl: string | undefined): void {
  try { localStorage.setItem(CONNECTED, new URL(appUrl ?? DEFAULT_APP).origin); } catch { }
}

const LINKS = 'vsp.linkCodes';

function linkKey(link: string): string {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(link) ? link : `https://${link}`);
    const yt = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(u.hostname)
      ? (u.hostname.toLowerCase().endsWith('youtu.be') ? u.pathname.slice(1) : u.searchParams.get('v') ?? /\/(?:shorts|embed|live)\/([\w-]{11})/.exec(u.pathname)?.[1] ?? '')
      : '';
    if (yt) return `yt:${yt.slice(0, 11)}`;
    u.hash = '';
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return link.trim();
  }
}

function readLinks(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(LINKS) ?? '{}') ?? {}; } catch { return {}; }
}

export function rememberedCode(link: string): string | null {
  return readLinks()[linkKey(link)] ?? null;
}

export function rememberCode(link: string, code: string | null): void {
  try {
    const all = readLinks();
    if (code) all[linkKey(link)] = code; else delete all[linkKey(link)];
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k];
    localStorage.setItem(LINKS, JSON.stringify(all));
  } catch { }
}
