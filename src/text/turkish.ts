/** Suffixes for proper names, with vowel harmony, buffer letters and the apostrophe. */
const BACK = 'aıou';
const VOWELS = 'aeıioöuü';
const HARD = 'fstkçşhp';

const tail = (w: string): { v: string; ends: boolean; hard: boolean } => {
  const s = w.toLocaleLowerCase('tr');
  let v = 'e';
  for (let i = s.length - 1; i >= 0; i--)
    if (VOWELS.includes(s[i]!)) {
      v = s[i]!;
      break;
    }
  const last = s[s.length - 1] ?? '';
  return { v, ends: VOWELS.includes(last), hard: HARD.includes(last) };
};

const two = (v: string): string => (BACK.includes(v) ? 'a' : 'e');
const four = (v: string): string => (v === 'a' || v === 'ı' ? 'ı' : v === 'e' || v === 'i' ? 'i' : v === 'o' || v === 'u' ? 'u' : 'ü');

export type Case = 'gen' | 'dat' | 'acc' | 'abl' | 'loc';

/** `owned`: the name already ends in a possessive, as in "Kesh İmparatorluğu", and takes an n. */
export const suffix = (name: string, c: Case, owned = false): string => {
  const { v, ends, hard } = tail(name);
  const a = two(v);
  const i = four(v);
  const d = hard && !ends ? 't' : 'd';
  switch (c) {
    case 'gen':
      return `'${ends ? 'n' : ''}${i}n`;
    case 'dat':
      return `'${owned ? 'n' : ends ? 'y' : ''}${a}`;
    case 'acc':
      return `'${owned ? 'n' : ends ? 'y' : ''}${i}`;
    case 'abl':
      return `'${owned ? 'n' : ''}${owned ? 'd' : d}${a}n`;
    case 'loc':
      return `'${owned ? 'n' : ''}${owned ? 'd' : d}${a}`;
  }
};

/** Suffix for a year or count read aloud: 2391'de, 2400'de, 2406'da. */
export const yearLoc = (y: number): string => {
  const u = y % 10;
  const end = u === 0 ? (y % 100 === 0 ? 'de' : { 1: 'da', 2: 'de', 3: 'da', 4: 'ta', 5: 'de', 6: 'ta', 7: 'te', 8: 'de', 9: 'da' }[Math.floor((y % 100) / 10)]!) : { 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' }[u]!;
  return `${y}'${end}`;
};

/** "Yüzde 38'i", "yüzde 36'sı": the number with a possessive ending. */
export const possess = (n: number): string => {
  const u = n % 10;
  const end = u ? ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'][u]! : n % 100 === 0 ? 'ü' : ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'][Math.floor((n % 100) / 10)]!;
  return `${n}'${end}`;
};
