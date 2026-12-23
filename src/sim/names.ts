import { hash, Rng } from './rng';

/**
 * Every species speaks its own language, so names carry geography: worlds first settled by one people
 * keep sounding like that people long after somebody else rules them.
 * The letters are limited to ones that read the same way in English and Turkish.
 */
interface Language {
  on: string[];
  v: string[];
  co: string[];
  end: string[];
  people: string[];
}

const L = (on: string, v: string, co: string, end: string, people: string): Language => ({
  on: on.split(' '),
  v: v.split(' '),
  co: ['', ...co.split(' ')],
  end: end.split(' '),
  people: people.split(' '),
});

export const LANGUAGES: Language[] = [
  L('v l s m n r', 'a e i ae ia', 'n l r s', 'ia is ael ane ure', 'el ian ara'),
  L('k g t d z kr dr gr', 'a o u', 'r k g z rk', 'og ar uk urz ak', 'ur gan ok'),
  L('h n m t k p', 'a o i u', '', 'oa iko anu una ope', 'ao iha umi'),
  L('b d n l z m g', 'a e u i', 'm n l d', 'ab un eshi im adu', 'il ammu eri'),
  L('s t r f v br tr st', 'e i o', 'n s t r nd', 'in ond eris est ir', 'en ott is'),
  L('n r h k y s', 'a i u ai', 'n', 'ari uko ane iro ima', 'aki uri en'),
  L('t k p l h m', 'a e i o', 't l n', 'atl epa itl alko otin', 'al etzi oma'),
  L('l r n v f', 'ea io a e ui', 's r n', 'ea iove ane uil ere', 'ion ael eo'),
  L('g m b d n', 'o u a', 'm n', 'omu undo aba ogo unda', 'obu ama uno'),
  L('sk st h r f g v br', 'a i u e', 'r rd ld n k', 'ald ir und orn ek', 'ulf ein ard'),
  L('p f s l m t', 'i e a', 'l n r', 'ili ette ano era ipi', 'ino ella iri'),
  L('z v d r m k', 'e a i o', 'r n v z', 'ev izar ona aven ir', 'an iza ov'),
];

/** Fragments that mean something unfortunate in English or Turkish. */
const AVOID = /fuk|sik|gay|nig|kunt|dik|tit|piss|sex|rape|naz|got|kaka|pic|orosp|bok|meme|anal|ass|kum|osur|aptal|mal$|salak|fag|hitl|isis|homo|puta|puto|kike|spik|dago|paki|nal$/i;

const word = (r: Rng, l: Language, syllables: number, tails: string[]): string => {
  let s = '';
  for (let i = 0; i < syllables; i++) {
    s += r.pick(l.on) + r.pick(l.v);
    if (i < syllables - 1 && r.next() < 0.34) s += r.pick(l.co);
  }
  const tail = r.pick(tails);
  // Avoid stacking vowels: drop the stem's last vowel when the ending starts with one.
  s = /^[aeiou]/.test(tail) ? s.replace(/[aeiou]+$/, '') + tail : s + tail;
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export type NameKind = 'world' | 'people' | 'person';

/** A name nobody has used yet. `key` makes the result repeatable. */
export const makeName = (key: number, lang: number, kind: NameKind, used: Set<string>): string => {
  const l = LANGUAGES[lang % LANGUAGES.length]!;
  for (let i = 0; ; i++) {
    const r = new Rng(hash(key, lang, i, kind.length));
    const n = kind === 'world' ? (r.next() < 0.55 ? 1 : 2) : kind === 'person' ? (r.next() < 0.5 ? 1 : 2) : 1;
    const tails = kind === 'world' ? l.end : l.people;
    const w = word(r, l, i > 30 ? 3 : n, tails);
    if (w.length < 4 || w.length > (kind === 'people' ? 7 : 9)) continue;
    if (AVOID.test(w) || /(.)\1\1|[aeiou]{3}/i.test(w) || used.has(w)) continue;
    used.add(w);
    return w;
  }
};
