import { startLanguage } from '../core/spokenStart';
import { useStored } from './prefs';
import { useLanguages } from './transcript';

export function useSpokenStart(): [string, (code: string) => void] {
  const langs = useLanguages();
  const [last, setLast] = useStored<string | null>('vsp.spokenLang', null);
  const browser = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  return [startLanguage(typeof last === 'string' ? last : null, browser, langs?.transcription), setLast];
}
