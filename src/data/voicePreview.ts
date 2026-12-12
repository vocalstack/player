import { useCallback, useEffect, useRef, useState } from 'react';
import { deliveryFormat } from '../core/audio';
import { giveVoiceAudio, primeAudio, takeVoiceAudio } from '../core/primeAudio';
import { PreviewWait, READY_PRESS, waitsForClone, type CloneReady } from '../core/previewWait';
import { sampleDelay } from '../core/sampleDelay';
import { previewFailure, previewPath } from '../core/voicePreviewUrl';
import { describe, type ErrorLike } from './errors';
import { usePlayerApi } from './context';

export interface PreviewableVoice { id: string; previewUrl?: string }
const SAMPLE_GIVE_UP_MS = 120_000;

export function useVoicePreview(lang: string | null, transcriptionId?: string | null, cloneReady?: CloneReady | null) {
  const api = usePlayerApi();
  const [armId, setArmId] = useState<string | null>(null);
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [dlId, setDlId] = useState<string | null>(null);
  const [readyId, setReadyId] = useState<string | null>(null);
  const [error, setError] = useState<ErrorLike | null>(null);
  const wait = useRef(new PreviewWait<PreviewableVoice>());
  const el = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const run = useRef(0);

  const release = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (ctl.current) { ctl.current.abort(); ctl.current = null; }
    wait.current.cancel();
    if (el.current) { const a = el.current; el.current = null; a.onended = null; giveVoiceAudio(a); }
    if (url.current) { URL.revokeObjectURL(url.current); url.current = null; }
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    release();
    setSampleId(null);
    setDlId(null);
    setReadyId(null);
  }, [release]);

  const reset = useCallback(() => { stop(); setArmId(null); }, [stop]);

  useEffect(() => () => { run.current += 1; release(); }, [release]);

  const start = useCallback((v: PreviewableVoice, auto: boolean) => {
    run.current += 1;
    const mine = run.current;
    release();
    if (!auto) primeAudio();
    setArmId(v.id);
    setSampleId(null);
    setDlId(null);
    setReadyId(null);
    setError(null);
    if (!lang) return;
    let src = `${api.origin}${previewPath(v, lang, transcriptionId)}`;
    if (deliveryFormat() === 'caf') src += `${src.includes('?') ? '&' : '?'}format=caf`;
    const started = Date.now();
    let attempt = 0;
    const c = new AbortController();
    ctl.current = c;
    if (api.shareCode && src.includes('transcription=')) src += `&shareCode=${encodeURIComponent(api.shareCode)}`;
    const ask = async () => {
      if (run.current !== mine) return;
      let res: Response;
      try {
        const token = api.owner ? await api.bearer() : undefined;
        res = await fetch(src, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: c.signal });
      } catch (e) {
        if (run.current !== mine) return;
        setDlId(null);
        setError(describe(e));
        return;
      }
      if (run.current !== mine) return;
      if (res.status === 202 || res.status === 503) {
        if (Date.now() - started > SAMPLE_GIVE_UP_MS) {
          setDlId(null);
          setError({ message: 'This voice is still being fetched. Try it again in a moment.' });
          return;
        }
        setDlId(v.id);
        timer.current = setTimeout(() => { void ask(); }, sampleDelay(attempt++));
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { code?: string; message?: string } | null;
        if (run.current !== mine) return;
        const held = !!cloneReady && waitsForClone(v.id, res.status, body);
        if (held) wait.current.hold(v);
        setDlId(held ? v.id : null);
        setError({ message: previewFailure(res.status, body), status: res.status });
        return;
      }
      const blob = await res.blob().catch(() => null);
      if (run.current !== mine || !blob) return;
      setDlId(null);
      url.current = URL.createObjectURL(blob);
      const a = takeVoiceAudio();
      (a as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      a.src = url.current;
      const done = () => { if (run.current === mine) { release(); setSampleId(null); } };
      const refused = (e: unknown) => {
        if (!auto || run.current !== mine || (e as { name?: string } | null)?.name !== 'NotAllowedError') { done(); return; }
        release();
        setSampleId(null);
        setReadyId(v.id);
        setError({ message: READY_PRESS });
      };
      a.onended = done;
      a.onerror = done;
      el.current = a;
      void a.play().then(() => { if (run.current === mine) setSampleId(v.id); }).catch(refused);
    };
    void ask();
  }, [lang, release, api, transcriptionId, cloneReady]);

  const arm = useCallback((v: PreviewableVoice) => start(v, false), [start]);
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    if (!cloneReady) return;
    return cloneReady((speakerId) => {
      const v = wait.current.ready(speakerId);
      if (v) startRef.current(v, true);
    });
  }, [cloneReady]);

  return { armId, sampleId, dlId, readyId, error, clearError: () => setError(null), arm, stop, reset };
}
