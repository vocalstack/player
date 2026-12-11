const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const STILL_BEING_MADE = 'This voice is still being made. It can be heard as soon as it is ready.';

export function cloneIdOf(id: string): string | null {
  const raw = id.startsWith('clone:') ? id.slice(6) : id;
  return UUID.test(raw) ? raw.toLowerCase() : null;
}

export function previewPath(v: { id: string; previewUrl?: string | null }, lang: string, transcriptionId?: string | null): string {
  if (v.previewUrl) return v.previewUrl;
  const l = `lang=${encodeURIComponent(lang)}`;
  const clone = cloneIdOf(v.id);
  if (!clone) return `/v1/voices/preview?voice=${encodeURIComponent(v.id)}&${l}`;
  return `/v1/speakers/${clone}/preview?${l}${transcriptionId ? `&transcription=${encodeURIComponent(transcriptionId)}` : ''}`;
}

export function previewFailure(status: number, body: { code?: string; message?: string } | null): string {
  if (body?.code === 'language_unavailable') return 'No voice can speak this language yet.';
  if (body?.code === 'invalid_state' && body.message) return body.message;
  if (status === 409) return STILL_BEING_MADE;
  return `This voice could not be previewed (${status}).`;
}
