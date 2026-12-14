export interface VoiceAsk {
  langs: string[];
  near?: number;
  voices?: 'synthetic';
  consent?: boolean;
  whenFinished?: true;
}

export function selectionAsk(o: { lang: string | null; ended: boolean; file: boolean; synthetic: boolean; consent: boolean; near?: number | null }): VoiceAsk | null {
  if (!o.lang) return null;
  const voice = o.synthetic ? { voices: 'synthetic' as const } : { consent: o.consent };
  if (o.ended) return o.near == null ? null : { langs: [o.lang], near: o.near, ...voice };
  if (!o.file) return null;
  return { langs: [o.lang], ...voice, whenFinished: true };
}
