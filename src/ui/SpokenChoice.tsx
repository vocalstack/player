import { Fragment, useId, useState, type CSSProperties } from 'react';
import type { LanguageLists } from '@vocalstack/js-sdk';
import { D, Icon } from '../ds/Icons';
import { SpokenInfo } from './SettingInfo';

const SPEECH: [width: number, words: number[]][] = [[92, [5, 3, 7, 4]], [74, [3, 6, 4]]];
const OTHERS = ['es', 'ja', 'en', 'fr'];
const ONE = 'The right language from the first line. If someone speaks another one, it may come out wrong.';
const AUTO = 'Follows people from language to language. A noisy start can mislead it.';

const Speech = ({ line }: { line: number }) => <span className="vsp-spk__words" style={{ width: `${SPEECH[line][0]}%` }}>{SPEECH[line][1].map((n, i) => <i key={i} style={{ flexGrow: n }} />)}</span>;

export function SpokenChoice({ label, langs, value, lang, onChange, openPicker }: { label: string; langs: LanguageLists | null; value: string | null; lang: string; onChange: (lang: string | null) => void; openPicker: () => void }) {
  const id = useId();
  const [moved, setMoved] = useState(false);
  const auto = value === null;
  const about = (c: string) => langs?.languages.find((l) => l.code === c);
  const name = about(lang)?.name ?? lang.toUpperCase();
  const flags = [...new Set([lang, ...OTHERS].map((c) => about(c)?.flag).filter((f): f is string => !!f))].slice(0, 3);
  const more = (langs?.transcription.length ?? 0) - flags.length;
  const pickAuto = () => { setMoved(true); onChange(null); };
  const radio = (on: boolean, pick: () => void, k: string) => (
    <>
      <input type="radio" className="vsp-spk__radio" name={`${id}spoken`} checked={on} onChange={pick} aria-labelledby={`${id}${k}n`} aria-describedby={`${id}${k}s`} />
      <span className="vsp-spk__tint" aria-hidden="true" />
      <span className="vsp-spk__dot" aria-hidden="true" />
    </>
  );
  return (
    <div className="srow vsp-spokenrow">
      <div style={{ flex: 1, minWidth: 0 }}><div className="vsp-spk__label"><span id={`${id}q`} className="srow__t">{label}</span><SpokenInfo label={label} auto={auto} onOne={() => onChange(lang)} onAuto={pickAuto} /></div></div>
      <div className="vsp-spk">
        <div className="vsp-spk__two" role="radiogroup" aria-labelledby={`${id}q`}>
          <div className={`vsp-spk__side${auto ? '' : ' is-on'}`}>
            {radio(!auto, () => onChange(lang), 'o')}
            <span className="vsp-spk__name" id={`${id}on`}>One language</span>
            <button type="button" className="vsp-spk__lang" aria-label={`One language: ${name}. Choose another`} aria-haspopup="dialog" onClick={openPicker}>
              <span className="vsp-spk__flag" aria-hidden="true">{about(lang)?.flag ?? '🌐'}</span>
              <span className="vsp-spk__langname">{name}</span>
              <Icon d={D.chevronDown} size={13} sw={1.8} />
            </button>
            {[0, 1].map((n) => <span className="vsp-spk__line" key={n} aria-hidden="true"><Speech line={n} /></span>)}
            <span className="vsp-spk__sr" id={`${id}os`}>{ONE}</span>
          </div>
          <div className={`vsp-spk__side${auto ? ' is-on' : ''}${moved ? ' is-run' : ''}`}>
            {radio(auto, pickAuto, 's')}
            <span className="vsp-spk__name" id={`${id}sn`}>Auto detect</span>
            {flags.map((f, i) => (
              <Fragment key={f}>
                <span className="vsp-spk__flag" style={{ '--i': i } as CSSProperties} aria-hidden="true">{f}</span>
                <span className="vsp-spk__line" style={{ '--i': i } as CSSProperties} aria-hidden="true">
                  {i === flags.length - 1 && more > 0 ? <><span className="vsp-spk__words vsp-spk__words--last"><i /></span><span className="vsp-spk__plus">+{more} more</span></> : <Speech line={Math.min(i, 1)} />}
                </span>
              </Fragment>
            ))}
            <span className="vsp-spk__sr" id={`${id}ss`}>{AUTO}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
