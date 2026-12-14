import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageLists, Subscription, TranscriptSnapshot } from '@vocalstack/js-sdk';
import { applyFrame, empty, fromSnapshot, hasLanguage, type Model } from '../core/transcript';
import { asksAtEnd, keepsSubscribing, PendingFollow, recordingEnded, stillPending, translatedLang, waitOf, type TranslationWait, type WaitSnap } from '../core/translationWait';
import { describe, type ErrorLike } from './errors';
import { usePlayerApi, type PlayerApi } from './context';

export { describe, type ErrorLike };

const langCache = new Map<string, LanguageLists>();
export function useLanguages(): LanguageLists | null {
  const api = usePlayerApi();
  const [l, setL] = useState<LanguageLists | null>(langCache.get(api.origin) ?? null);
  useEffect(() => {
    if (langCache.has(api.origin)) return;
    api.client.languages.list().then((x) => { langCache.set(api.origin, x); setL(x); }).catch(() => {});
  }, [api]);
  return l;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: ErrorLike | null; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ErrorLike | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    fn().then((d) => alive && setData(d)).catch((e) => alive && setError(describe(e)));
    return () => { alive = false; };
  }, [...deps, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: () => setN((x) => x + 1) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useTranscript(transcriptionId: string | null, opts: { lang?: string | null; voice?: string | null; onState?: (s: string, reason?: string) => void; onFrame?: (f: any) => void }) {
  const api: PlayerApi = usePlayerApi();
  const apiRef = useRef(api);
  apiRef.current = api;
  const [model, setModel] = useState<Model>(empty);
  const modelRef = useRef<Model>(empty());
  const subRef = useRef<Subscription | null>(null);
  const langRef = useRef<string | null>(opts.lang ?? null);
  const txRef = useRef(transcriptionId);
  txRef.current = transcriptionId;
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<ErrorLike | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const bump = useCallback(() => {
    const m = modelRef.current;
    setModel({ ...m });
  }, []);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const [wait, setWait] = useState<TranslationWait | null>(null);
  const waitRef = useRef<TranslationWait | null>(null);
  const noteWait = useCallback((w: TranslationWait | null) => {
    waitRef.current = w;
    setWait(w);
  }, []);
  const followRef = useRef<PendingFollow<TranscriptSnapshot> | null>(null);
  if (!followRef.current) {
    followRef.current = new PendingFollow<TranscriptSnapshot>({
      fetch: (lang) => {
        const a = apiRef.current;
        const tx = txRef.current;
        if (!tx) return Promise.reject({ status: 404 });
        return a.client.transcriptions.transcript(tx, { lang, ...a.readAs, asListener: !a.owner });
      },
      heard: (snap, lang) => {
        if (langRef.current !== lang) return false;
        modelRef.current = fromSnapshot(snap, modelRef.current);
        bump();
        noteWait(waitOf(snap, lang));
        return true;
      },
      wait: (fn, ms) => setTimeout(fn, ms),
      cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
  }
  const pendingFollow = followRef.current;
  const heardWait = useCallback((snap: WaitSnap, asked: string | null | undefined) => {
    const lang = langRef.current;
    if (!lang || asked?.toLowerCase() !== lang.toLowerCase()) return;
    const w = waitOf(snap, lang);
    noteWait(w);
    if (w.pending && !pendingFollow.running) pendingFollow.start(lang);
  }, [noteWait, pendingFollow]);
  const atEnd = useCallback((state: string) => {
    const lang = langRef.current;
    if (!lang || pendingFollow.running || !asksAtEnd(waitRef.current, lang, state)) return;
    pendingFollow.start(lang);
  }, [pendingFollow]);
  useEffect(() => () => { pendingFollow.stop(); noteWait(null); }, [transcriptionId, pendingFollow, noteWait]);

  useEffect(() => {
    if (!transcriptionId) return;
    let alive = true;
    let attempt = 0;
    modelRef.current = empty();
    setModel(empty());
    setNotFound(false);
    const client = api.client;
    let announced = modelRef.current.state;
    const announceState = () => {
      const s = modelRef.current.state;
      if (s === announced) return;
      announced = s;
      optsRef.current.onState?.(s);
    };
    (async () => {
      while (alive) {
        let sub: Subscription | null = null;
        try {
          const asked = langRef.current;
          sub = await client.transcriptions.subscribe(transcriptionId, { lang: asked ?? undefined, ...api.readAs, asOwner: api.owner, voice: opts.voice ?? undefined });
          if (!alive) { sub.close(); return; }
          attempt = 0;
          subRef.current = sub;
          if (langRef.current !== asked) sub.setLanguage(langRef.current);
          setConnected(true);
          setError(null);
          modelRef.current = fromSnapshot(sub.snapshot!, modelRef.current);
          bump();
          heardWait(sub.snapshot!, asked);
          setLoadedFor(transcriptionId);
          announceState();
          for (const kind of (sub as { sealed?: unknown }).sealed as string[] | undefined ?? []) if (typeof kind === 'string') optsRef.current.onFrame?.({ type: 'recording.media', transcriptionId, kind, state: 'sealed' });
          for await (const ev of sub) {
            if (!alive) break;
            if (ev.type === 'snapshot') { modelRef.current = fromSnapshot(ev.snapshot, ev.reason === 'gap' ? modelRef.current : empty()); bump(); heardWait(ev.snapshot, ev.snapshot.lang); announceState(); }
            else if (ev.type === 'frame') {
              applyFrame(modelRef.current, ev.frame, langRef.current);
              const f: any = ev.frame;
              if (f.type === 'recording.state') { announced = modelRef.current.state; optsRef.current.onState?.(f.state, f.reason); if (recordingEnded(f.state)) atEnd(f.state); }
              optsRef.current.onFrame?.(f);
              bump();
            } else if (ev.type === 'closed') {
              setConnected(false);
            }
          }
        } catch (e) {
          if (!alive) return;
          const d = describe(e);
          if (d.code === 'not_found' || d.status === 404) { setNotFound(true); setError(d); return; }
          try {
            await client.transcriptions.get(transcriptionId, api.readAs);
          } catch (pe) {
            const pd = describe(pe);
            if (pd.code === 'not_found' || pd.status === 404) { setNotFound(true); setError(pd); return; }
            if (pd.code === 'forbidden' || pd.code === 'invalid_token' || pd.code === 'password_required' || pd.status === 401 || pd.status === 403) { setError(pd); return; }
          }
          if (d.code === 'forbidden' || d.code === 'invalid_token' || d.code === 'password_required' || d.status === 401 || d.status === 403) { setError(d); return; }
          setError(d);
        } finally {
          if (subRef.current === sub) subRef.current = null;
          setConnected(false);
        }
        if (!alive || !keepsSubscribing(modelRef.current.state, waitRef.current, langRef.current)) return;
        attempt += 1;
        await sleep(Math.min(15000, 1000 * 2 ** Math.min(attempt, 4)));
        if (!alive || !keepsSubscribing(modelRef.current.state, waitRef.current, langRef.current)) return;
      }
    })();
    return () => {
      alive = false;
      subRef.current?.close();
      subRef.current = null;
      setConnected(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcriptionId, api, opts.voice]);

  const [translating, setTranslating] = useState(false);
  const [translateFailed, setTranslateFailed] = useState<string | null>(null);
  const langTurn = useRef(0);
  const [shownLang, setShownLang] = useState<string | null>(null);
  const setLanguage = useCallback((lang: string | null) => {
    langRef.current = lang;
    subRef.current?.setLanguage(lang);
    pendingFollow.stop();
    noteWait(null);
    if (!transcriptionId) return;
    const turn = ++langTurn.current;
    if (lang == null || hasLanguage(modelRef.current, lang)) {
      setTranslateFailed(null);
      setTranslating(false);
      setShownLang(lang);
      return;
    }
    const client = apiRef.current.client;
    setTranslating(true);
    setTranslateFailed(null);
    client.transcriptions.transcript(transcriptionId, { lang: lang ?? undefined, ...apiRef.current.readAs, asListener: !apiRef.current.owner })
      .then((snap) => {
        if (turn !== langTurn.current) return;
        modelRef.current = fromSnapshot(snap, modelRef.current);
        setShownLang(lang);
        bump();
        heardWait(snap, lang);
      })
      .catch(() => { if (turn === langTurn.current && lang) setTranslateFailed(lang); })
      .finally(() => { if (turn === langTurn.current) setTranslating(false); });
  }, [bump, transcriptionId, pendingFollow, noteWait, heardWait]);

  const mergeTranslations = useCallback((lang: string, made: Record<string, string>) => {
    const m = modelRef.current;
    let touched = false;
    for (const [id, text] of Object.entries(made)) {
      const s = m.sentences.get(Number(id));
      if (!s) continue;
      s.translations = { ...s.translations, [lang]: text };
      touched = true;
    }
    if (touched) bump();
  }, [bump]);
  const clearError = useCallback(() => setError(null), []);

  const loading = !!transcriptionId && loadedFor !== transcriptionId && !error;
  const lang = langRef.current;
  const translationPending = wait && lang && wait.lang === lang ? stillPending(wait, lang) : null;
  return { model, loading, connected, error, notFound, clearError, setLanguage, mergeTranslations, translating, translateFailed, shownLang, translationPending, translatedLang: translatedLang(wait, lang) };
}
