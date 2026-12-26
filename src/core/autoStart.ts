export type Lead = 'video' | 'audio';

export interface StartState {
  lead: Lead;
  tried: Lead | null;
  playing: boolean;
  videoEnded: boolean;
  decided: boolean;
  autoplay: boolean;
  wanted: boolean;
  muted: boolean;
}

export type StartStep = 'stay' | 'resume' | 'quiet' | 'try';

export function startStep(s: StartState): StartStep {
  if (s.tried === s.lead) return 'stay';
  if (s.tried && (s.playing || (s.lead === 'audio' && s.videoEnded))) return 'stay';
  if (s.decided || !s.autoplay) return s.wanted && !s.playing ? 'resume' : 'stay';
  return s.muted ? 'quiet' : 'try';
}

export function answerCounts(asked: Lead, now: { tried: Lead | null; decided: boolean }): boolean {
  return now.tried === asked && !now.decided;
}

export function showSoundPill(tip: boolean, muted: boolean): boolean {
  return tip && muted;
}
