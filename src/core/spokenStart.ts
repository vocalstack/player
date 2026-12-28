const SAME: Record<string, string> = { nb: 'no', jv: 'jw', iw: 'he', in: 'id', fil: 'tl', ji: 'yi', mo: 'ro', sh: 'sr' };

const KNOWN = 'af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo yue zh'.split(' ');

export function startLanguage(last: string | null | undefined, browser: readonly (string | null | undefined)[], listed: readonly string[] | null | undefined): string {
  const known = listed?.length ? listed : KNOWN;
  if (last && known.includes(last)) return last;
  for (const tag of browser) {
    const base = (tag ?? '').trim().toLowerCase().split(/[-_]/)[0];
    const code = known.includes(base) ? base : SAME[base];
    if (code && known.includes(code)) return code;
  }
  return known.includes('en') ? 'en' : known[0];
}

export function spokenOf(set: string | null | undefined, start: string): string | null {
  return set === null ? null : set || start;
}
