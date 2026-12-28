import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal, type ModalAction } from '../ds/Controls';
import { D, Icon } from '../ds/Icons';
import { SpeakerBadge } from './SpeakerBadge';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

function hostOf(el: HTMLElement): Element {
  const d = document as Document & { webkitFullscreenElement?: Element };
  const full = d.fullscreenElement ?? d.webkitFullscreenElement;
  return el.closest('.vsp--pseudofull') ?? (full?.contains(el) ? full : document.body);
}

export function InfoButton({ label, title, body, actions, children }: { label: string; title: string; body?: string; actions: (close: () => void) => ModalAction[]; children: ReactNode }) {
  const [at, setAt] = useState<{ host: Element; theme: string } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => { setAt(null); button.current?.focus({ preventScroll: true }); }, []);
  const show = () => { const el = button.current!; setAt({ host: hostOf(el), theme: el.closest<HTMLElement>('[data-theme]')?.dataset.theme ?? 'dark' }); };
  useEffect(() => {
    if (!at) return;
    const all = () => [...(box.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    all().at(-1)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      const list = all(), i = list.indexOf(document.activeElement as HTMLElement), next = i + (e.shiftKey ? -1 : 1);
      if (i >= 0 && next >= 0 && next < list.length) return;
      e.preventDefault();
      list.at(e.shiftKey ? -1 : 0)?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [at, close]);
  return (
    <>
      <button ref={button} type="button" className="vsp-spk__info" aria-label={`About this setting: ${label}`} aria-haspopup="dialog" onClick={show}><Icon d={D.info} size={14} sw={2} /></button>
      {at && createPortal(
        <div ref={box} className="vsp vsp-portal vsp-info" data-theme={at.theme} onClick={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop}>
          <Modal open onClose={close} title={title} body={body} actions={actions(close)}>{children}</Modal>
        </div>, at.host)}
    </>
  );
}

function Row({ icon, title, body, children }: { icon: string; title: string; body: string; children: ReactNode }) {
  return (
    <div className="vsp-info__row">
      <span className="vsp-info__ic"><Icon d={icon} size={18} sw={1.5} /></span>
      <div className="vsp-info__main">
        <div className="vsp-info__t">{title}</div>
        <div className="vsp-info__b">{body}</div>
        {children}
      </div>
    </div>
  );
}

const Note = ({ warn, children }: { warn?: boolean; children: string }) => <li className={warn ? 'is-warn' : undefined}><Icon d={warn ? D.infoNote : D.check} size={14} sw={warn ? 1.8 : 2.2} /><span className="vsp-info__b">{children}</span></li>;

const Said = ({ flag, lang, children }: { flag: string; lang: string; children: string }) => <div className="vsp-info__said"><span>{flag}</span><span lang={lang}>{children}</span></div>;

export function SpokenInfo({ label, auto, onOne, onAuto }: { label: string; auto: boolean; onOne: () => void; onAuto: () => void }) {
  return (
    <InfoButton label={label} title="Which language will people speak?" actions={(close) => (auto
      ? [{ label: 'Use One Language', variant: 'ghost', onClick: () => { close(); onOne(); } }, { label: 'Keep Auto Detect', variant: 'primary', onClick: close }]
      : [{ label: 'Use Auto Detect', variant: 'ghost', onClick: () => { close(); onAuto(); } }, { label: 'Keep One Language', variant: 'primary', onClick: close }])}>
      <div className="vsp-info__rows">
        <Row icon={D.user} title="One language" body="Everyone speaks the same language.">
          <div className="vsp-info__eg" aria-hidden="true"><Said flag="🇬🇧" lang="en">Good morning, everyone.</Said><Said flag="🇬🇧" lang="en">Shall we begin?</Said></div>
          <ul className="vsp-info__notes">
            <Note>The right language from the first line.</Note>
            <Note warn>Other languages may come out wrong.</Note>
          </ul>
        </Row>
        <Row icon={D.users} title="Auto detect" body="People speak different languages.">
          <div className="vsp-info__eg" aria-hidden="true"><Said flag="🇬🇧" lang="en">Good morning, everyone.</Said><Said flag="🇪🇸" lang="es">Buenos días a todos.</Said><Said flag="🇯🇵" lang="ja">皆さん、おはようございます。</Said></div>
          <ul className="vsp-info__notes">
            <Note>Follows people from language to language.</Note>
            <Note warn>A noisy start can mislead it.</Note>
          </ul>
        </Row>
      </div>
      <p className="vsp-info__foot">To translate, use the <b role="img" aria-label="Language"><Icon d={D.langAuto} size={16} sw={1.7} style={{ display: 'inline-block', verticalAlign: '-3px' }} /></b> button in the player.</p>
    </InfoButton>
  );
}

const PEOPLE = { m: { name: 'Maria', fg: 'var(--brand)', soft: 'var(--brand-tint)' }, j: { name: 'John', fg: 'var(--live)', soft: 'var(--live-soft)' } };
const Line = ({ who, children }: { who?: keyof typeof PEOPLE; children: string }) => (
  <div className="vsp-info__line">
    {who && <SpeakerBadge size="sm" name={PEOPLE[who].name} initials={PEOPLE[who].name[0]} fg={PEOPLE[who].fg} soft={PEOPLE[who].soft} />}
    <span lang="en">{children}</span>
  </div>
);

export function LabelsInfo({ label }: { label: string }) {
  return (
    <InfoButton label={label} title="See who said what" body="VocalStack tells people apart by their voice and shows who is speaking. You can name them on the transcript." actions={(close) => [{ label: 'Got It', variant: 'primary', onClick: close }]}>
      <div className="vsp-info__rows">
        <Row icon={D.users} title="When Needed" body="Labels appear when more than one person speaks.">
          <div className="vsp-info__eg" aria-hidden="true"><Line who="m">Shall we begin?</Line><Line who="j">Yes, I’m ready.</Line></div>
        </Row>
        <Row icon={D.user} title="On" body="Every line has a label, even with one speaker.">
          <div className="vsp-info__eg" aria-hidden="true"><Line who="m">Good morning, everyone.</Line></div>
        </Row>
        <Row icon={D.textLines} title="Off" body="Plain text, with no labels.">
          <div className="vsp-info__eg" aria-hidden="true"><Line>Good morning, everyone. Shall we begin?</Line></div>
        </Row>
      </div>
    </InfoButton>
  );
}
