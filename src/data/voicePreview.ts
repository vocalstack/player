import { useCallback, useEffect, useRef, useState } from 'react';
import { deliveryFormat } from '../core/audio';
import { sampleDelay } from '../core/sampleDelay';
import { previewFailure, previewPath } from '../core/voicePreviewUrl';
import { describe, type ErrorLike } from './errors';
import { usePlayerApi } from './context';

export interface PreviewableVoice { id: string; previewUrl?: string }
const SAMPLE_GIVE_UP_MS = 120_000;

export function useVoicePreview(lang: string | null, transcriptionId?: string | null) {
  const api = usePlayerApi();
  const [armId, setArmId] = useState<string | null>(null);
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [dlId, setDlId] = useState<string | null>(null);
  const [error, setError] = useState<ErrorLike | null>(null);
  const el = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const run = useRef(0);

  const release = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (ctl.current) { ctl.current.abort(); ctl.current = null; }
    if (el.current) { el.current.pause(); el.current.removeAttribute('src'); el.current.load(); el.current = null; }
    if (url.current) { URL.revokeObjectURL(url.current); url.current = null; }
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    release();
    setSampleId(null);
    setDlId(null);
  }, [release]);

  const reset = useCallback(() => { stop(); setArmId(null); }, [stop]);

  useEffect(() => () => { run.current += 1; release(); }, [release]);

  const arm = useCallback((v: PreviewableVoice) => {
    run.current += 1;
    const mine = run.current;
    release();
    setArmId(v.id);
    setSampleId(null);
    setDlId(null);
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
        setDlId(null);
        const body = await res.json().catch(() => null) as { code?: string; message?: string } | null;
        setError({ message: previewFailure(res.status, body), status: res.status });
        return;
      }
      const blob = await res.blob().catch(() => null);
      if (run.current !== mine || !blob) return;
      setDlId(null);
      url.current = URL.createObjectURL(blob);
      const a = new Audio(url.current);
      (a as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      const done = () => { if (run.current === mine) { release(); setSampleId(null); } };
      a.onended = done;
      a.onerror = done;
      el.current = a;
      void a.play().then(() => { if (run.current === mine) setSampleId(v.id); }).catch(done);
    };
    void ask();
  }, [lang, release, api, transcriptionId]);

  return { armId, sampleId, dlId, error, clearError: () => setError(null), arm, stop, reset };
}
