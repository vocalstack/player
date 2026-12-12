import { STILL_BEING_MADE, cloneIdOf, previewFailure } from './voicePreviewUrl';

export const READY_PRESS = 'This voice is ready. Press it to hear it.';

export type CloneReady = (on: (speakerId: string | null) => void) => () => void;

export function waitsForClone(voiceId: string, status: number, body: { code?: string; message?: string } | null): boolean {
  return cloneIdOf(voiceId) != null && previewFailure(status, body) === STILL_BEING_MADE;
}

export class PreviewWait<V extends { id: string }> {
  private held: V | null = null;

  get id(): string | null { return this.held?.id ?? null; }

  hold(v: V): void { this.held = v; }

  cancel(): void { this.held = null; }

  ready(speakerId: string | null): V | null {
    const v = this.held;
    if (!v) return null;
    if (speakerId != null && cloneIdOf(speakerId) !== cloneIdOf(v.id)) return null;
    this.held = null;
    return v;
  }
}
