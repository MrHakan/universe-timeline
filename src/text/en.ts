import type { ActType, BlightType, Civ, EraType, Ev, Gov, Trait, WorkType } from '../sim/types';
import { loreEn } from './lore';
import { t, trim, type Piece, type Source, type Text, type Told } from './piece';
import type { Tongue } from './tongue';

const FORMS: Record<Gov, [string, string, string]> = {
  crown: ['Empire', 'Crown', 'Realm'],
  republic: ['Republic', 'Commonwealth', 'Union'],
  league: ['League', 'Compact', 'Exchange'],
  synod: ['Synod', 'Covenant', 'Temple'],
  directorate: ['Directorate', 'Institute', 'Order'],
  host: ['Host', 'Legion', 'March'],
};
const WORK: Record<WorkType, string> = { dyson: 'Dyson Swarm', gate: 'Gate Nexus', ring: 'Ring Habitat', archive: 'Grand Archive', citadel: 'Citadel Array' };
const WORK_DOES: Record<WorkType, string> = {
  dyson: 'It drinks the light of a whole star and feeds every forge nearby.',
  gate: 'Two distant stars are now neighbours, for traders and for fleets.',
  ring: 'More people can live here than on any world.',
  archive: 'Everything known is kept in one place and open to all who come.',
  citadel: 'Nobody will take this system or the ones around it easily.',
};
const TECH: Record<number, string> = {
  2: 'fold navigation', 3: 'star lifting', 4: 'thinking hulls', 5: 'gravity shaping', 6: 'world seeding', 7: 'mind archives', 8: 'vacuum power',
  9: 'star moving', 10: 'cold time', 11: 'matter from light', 12: 'nested space', 13: 'causal engines', 14: 'silent travel',
};
const BLIGHT: Record<BlightType, string> = { swarm: 'the Swarm', machine: 'the Unbound', breach: 'the Breach' };
const TRAIT: Record<Trait, string> = {
  visionary: 'visionary', cautious: 'cautious', charismatic: 'charismatic', ruthless: 'ruthless', scholar: 'scholar', reformer: 'reformer',
  traditionalist: 'traditionalist', strategist: 'strategist', merchant: 'merchant', mystic: 'mystic',
};
const RESOLUTION: Record<string, string> = {
  research: 'Research Charter', trade: 'Free Lanes Act', colonies: 'Colonial Rights Convention', fund: 'Common Crisis Fund', frontier: 'Demilitarized Frontier Act',
};
const nth = (n: number): string => ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] ?? `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const dead = (n: number): string => (n < 0.1 ? 'millions of' : n < 1 ? `${Math.round(n * 1000)} million` : `${n} billion`);

const civ = (c: Civ): Piece => ({ k: 'civ', id: c.id, text: c.origin === 'blight' ? BLIGHT[c.root as BlightType] : c.root });
const formed = (root: string, form: string): string => {
  const g = form.slice(0, -1) as Gov;
  return FORMS[g] ? `${root} ${FORMS[g][+form.slice(-1)]}` : root;
};
const list = (xs: Piece[]): Text => xs.flatMap((x, i) => (i === 0 ? [x] : i === xs.length - 1 ? [' and ', x] : [', ', x]));

const tell = (e: Ev, src: Source): Told => {
  const p = e.p;
  const n = Number(p.n ?? 0);
  const years = Number(p.years ?? 0);
  const A: Piece = e.civs[0] !== undefined ? civ(src.civ(e.civs[0])) : '';
  const B: Piece = e.civs[1] !== undefined ? civ(src.civ(e.civs[1])) : '';
  const C: Piece = e.civs[2] !== undefined ? civ(src.civ(e.civs[2])) : '';
  const full = (k: number): Piece => ({ k: 'civ', id: e.civs[k]!, text: `the ${formed(src.civ(e.civs[k]!).root, e.forms[k]!)}` });
  const S: Piece = e.sys >= 0 ? { k: 'sys', id: e.sys, text: src.star(e.sys) } : 'deep space';
  const way = (x: string | number | undefined): Piece => ({ k: 'faith', id: src.faith(String(x)), text: `Way of ${x}` });
  const byYou = e.because.some((b) => src.log[b]?.kind === 'act');
  switch (e.kind) {
    case 'arise': {
      const c = src.civ(e.civs[0]!);
      if (c.origin === 'successor') return { title: t`${A} rises from the ruins of ${B}`, body: t`${S} becomes the capital of ${full(0)}, with ${some(n, 'system')}.` };
      if (p.late) return { title: t`${A} reaches the stars`, body: byYou ? t`On ${S}, ${String(p.ruler)} founds ${full(0)}. Nobody there knows who helped.` : t`On ${S}, a people nobody had noticed builds its first fold ship and founds ${full(0)}.` };
      return { title: t`${A} takes to the stars`, body: t`On ${S}, ${String(p.ruler)} founds ${full(0)}.` };
    }
    case 'spread':
      if (p.again) return { title: t`${A} resettles ${S}`, body: t`The first lights there since the ruin.` };
      if (n === 2) return { title: t`${A} plants its first colony`, body: t`Settlers land on ${S}.` };
      return n % 10 === 0 ? { title: t`${A} now spans ${n} systems`, body: t`${S} is the latest.` } : { title: t`${A} settles ${S}`, body: [] };
    case 'contact':
      return { title: t`${A} and ${B} meet`, body: t`Their ships find each other near ${S}.` };
    case 'ally':
      return { title: t`${A} and ${B} form an alliance`, body: p.foe ? t`Both fear ${C} more than they distrust each other.` : t`Each will answer when the other calls for help.` };
    case 'unally':
      return { title: t`${A} and ${B} part ways`, body: t`Their alliance lasted ${some(Math.max(1, years), 'year')}.` };
    case 'incident':
      switch (p.what) {
        case 'spies':
          return { title: t`${B} catches spies from ${A}`, body: t`Part of what they stole is already home.` };
        case 'clash':
          return { title: t`${A} and ${B} trade fire at ${S}`, body: t`Each says the other shot first.` };
        case 'traders':
          return { title: t`${A} seizes freighters from ${B}`, body: t`The crews are sent home. The cargo is not.` };
        case 'sabotage':
          return { title: t`Blasts on ${S} are traced to ${A}`, body: t`The yards of ${B} will need years to recover.` };
        case 'insult':
          return { title: t`${A} humiliates the envoys of ${B}`, body: t`The story is told on ${S} for a generation.` };
        case 'refugees':
          return { title: t`${A} drives refugees into ${B}`, body: t`Crowded ships arrive at ${S} for months.` };
        default:
          return { title: t`${A} has ${String(p.ruler)} of ${B} murdered`, body: t`The poison is found on ${S}, and so is the trail back.` };
      }
    case 'war': {
      const why = p.why;
      // A state named after its capital would otherwise be attacked "for the riches of" itself.
      const same = e.civs.slice(0, 2).some((x) => src.civ(x).root === (e.sys >= 0 ? src.star(e.sys) : ''));
      const helpers = (s: string | number | undefined): Piece[] => String(s ?? '').split(',').filter(Boolean).map((x) => civ(src.civ(+x)));
      const a = helpers(p.helpA);
      const b = helpers(p.helpB);
      const r = Number(p.ratio);
      const title =
        why === 'throne' ? t`${A} marches on ${B}`
        : why === 'independence' ? t`${A} refuses to let ${B} go`
        : why === 'hegemon' && a.length ? t`A coalition turns on ${B}`
        : p.great ? t`${A} and ${B} drag the galaxy into war`
        : why === 'reclaim' ? t`${A} goes to war to win back ${S}`
        : why === 'faith' ? t`${A} declares a holy war on ${B}`
        : why === 'revenge' ? t`${A} attacks ${B} to undo the last peace`
        : why === 'riches' ? same ? t`${A} attacks ${B} for its riches` : t`${A} attacks ${B} for the riches of ${S}`
        : why === 'border' ? same ? t`${A} and ${B} go to war over their border` : t`${A} and ${B} go to war over ${S}`
        : t`${A} attacks ${B}`;
      const reason =
        why === 'reclaim' ? t`Its people there never stopped calling it home. `
        : why === 'incident' ? t`The last provocation was one too many. `
        : why === 'hegemon' ? t`They would rather fight now, while there is still a choice. `
        : why === 'throne' ? t`Both claim to be the rightful state. `
        : why === 'faith' ? t`The border runs between two truths. `
        : [];
      const odds = r >= 1.6 ? t`${A} has ${r} times the ships. ` : r <= 0.7 && r > 0 ? t`${A} has fewer ships and goes anyway. ` : [];
      const allies = [...(a.length ? t`${list(a)} ${a.length > 1 ? 'join' : 'joins'} ${A}. ` : []), ...(b.length ? t`${list(b)} ${b.length > 1 ? 'stand' : 'stands'} by ${B}. ` : [])];
      const again = n > 1 && why !== 'throne' ? t`It is their ${nth(n)} war.` : [];
      return { title, body: [...reason, ...odds, ...allies, ...again] };
    }
    case 'take':
      return { title: p.freed ? t`${A} drives ${B} out of ${S}` : t`${A} occupies ${S}`, body: p.freed ? [] : t`Until now it belonged to ${B}.` };
    case 'capital':
      return { title: t`${S}, the capital of ${B}, falls`, body: t`Soldiers from ${A} raise their flag over it.` };
    case 'peace': {
      const cost = t`${some(years, 'year')} of war, ${dead(Number(p.dead))} dead.`;
      const rebel = p.why === 'independence' || p.why === 'throne';
      if (!p.won) return rebel ? { title: t`${A} and ${B} accept that they are two states`, body: cost } : { title: t`${A} and ${B} make peace, exhausted`, body: t`${cost} No border has moved.` };
      if (rebel && src.civ(e.civs[0]!).parent === e.civs[1]) return { title: t`${A} wins its independence from ${B}`, body: cost };
      return n ? { title: t`${A} wins ${some(n, 'system')} from ${B}`, body: cost } : { title: t`${A} beats ${B} but gains nothing`, body: cost };
    }
    case 'annex':
      return { title: t`${A} swallows ${B}`, body: t`${B} had lasted ${some(Number(p.life), 'year')}. The last war took ${some(years, 'year')} of them.` };
    case 'reunify':
      return { title: t`${A} is whole again`, body: t`The breakaway state of ${B} is gone after ${some(years, 'year')} of war.` };
    case 'secede':
      return { title: t`${A} breaks away from ${B}`, body: t`${n === 1 ? t`${S} declares itself` : t`${some(n, 'system')} around ${S} declare themselves`} ${full(0)}.` };
    case 'restore':
      return { title: t`${A} returns`, body: t`${Number(p.gap) > 1 ? `${p.gap} years` : 'Barely a year'} after its fall, ${some(n, 'system')} ${n === 1 ? 'rises' : 'rise'} against ${B} under the old flag.` };
    case 'defect':
      return { title: t`${some(n, 'system')} ${n === 1 ? 'leaves' : 'leave'} ${B} for ${A}`, body: t`People on ${S} never thought of themselves as anything else.` };
    case 'civil':
      return { title: t`Civil war tears ${B} apart`, body: t`${S} rejects the new ruler. ${some(n, 'system')} ${n === 1 ? 'follows' : 'follow'}.` };
    case 'shatter':
      return { title: t`${A} falls apart`, body: t`After ${some(years, 'year')}, a state of ${Number(p.size)} systems breaks into ${n}. Some worlds simply go silent.` };
    case 'revolt':
      return { title: t`Revolution in ${A}`, body: t`The ${formed(src.civ(e.civs[0]!).root, String(p.from))} becomes the ${formed(src.civ(e.civs[0]!).root, String(p.to))}.` };
    case 'ruler': {
      const how =
        p.how === 'founder' ? 'The first to lead it.'
        : p.how === 'term' ? `${p.old} steps down after ${some(years, 'year')}.`
        : p.how === 'killed' ? `${p.old} was killed after ${some(years, 'year')} in power.`
        : p.how === 'coup' ? `The revolution removed ${p.old}.`
        : `${p.old} dies after ${some(years, 'year')} in power.`;
      return { title: t`${String(p.name)} comes to power in ${A}`, body: t`${how}` };
    }
    case 'succession':
      return { title: t`${A} cannot agree on an heir`, body: t`${String(p.old)} is dead, and half the court will not kneel to ${String(p.name)}.` };
    case 'golden':
      return { title: t`${A} enters a golden age`, body: t`Under ${String(p.ruler)} the treasury is full and the streets are quiet.` };
    case 'goldenEnd':
      return { title: t`The golden age of ${A} fades`, body: [] };
    case 'workStart':
      return { title: t`${A} begins the ${WORK[p.type as WorkType]} at ${S}`, body: t`${String(p.ruler)} will not live to see it finished.` };
    case 'work':
      return { title: t`${A} completes the ${WORK[p.type as WorkType]} at ${S}`, body: t`${WORK_DOES[p.type as WorkType]}` };
    case 'workLost':
      return { title: t`The ${WORK[p.type as WorkType]} at ${S} is lost`, body: t`It had stood for ${some(Math.max(1, Number(p.age)), 'year')}.` };
    case 'prophet':
      return { title: t`A prophet is heard on ${S}`, body: t`People begin to follow the ${way(p.faith)}.` };
    case 'adopt':
      return { title: t`${A} adopts the ${way(p.faith)}`, body: p.old ? t`The ${way(p.old)} loses its place at court.` : t`Most of its people already had.` };
    case 'schism':
      return { title: t`The ${way(p.old)} splits`, body: t`On ${S}, ${String(p.faith)} teaches that the others have forgotten what it means.` };
    case 'plague':
      return { title: t`The ${String(p.name)} plague breaks out on ${S}`, body: t`Every freighter that leaves carries it further.` };
    case 'plagueEnd':
      return { title: t`The ${String(p.name)} plague burns out`, body: t`${some(years, 'year')}, ${dead(Number(p.dead))} dead.` };
    case 'dig':
      return {
        title: t`${A} opens a precursor vault on ${S}`,
        body: p.what === 'codex' ? t`It holds a library. Reading it takes a generation and changes everything after.` : p.what === 'map' ? t`It holds charts, and directions to things worth finding.` : p.what === 'arsenal' ? t`It holds weapons, still charged.` : t`Something inside is still running.`,
      };
    case 'awaken':
      return { title: t`The sleepers of ${S} wake`, body: t`${A} was here before anyone else, and expects its worlds back.` };
    case 'concord':
      return { title: t`${n} powers found the ${n && Number(p.nth) > 1 ? cap(nth(Number(p.nth))) + ' ' : ''}Concord`, body: t`They agree to meet at ${S} and to talk before they shoot.` };
    case 'resolution':
      return { title: t`The Concord ${p.pass ? 'passes' : 'rejects'} the ${RESOLUTION[String(p.what)] ?? ''}`, body: t`${Number(p.yes)} for, ${Number(p.no)} against.` };
    case 'concordEnd':
      return { title: t`The Concord collapses`, body: t`It kept its members talking for ${some(years, 'year')}.` };
    case 'blight': {
      const host = e.civs[1] !== undefined;
      if (p.type === 'machine') return { title: host ? t`The machines of ${B} stop obeying` : t`Old machines wake at ${S}`, body: t`From ${S} they begin to take worlds for themselves.` };
      if (p.type === 'breach') return { title: t`Space tears open at ${S}`, body: t`What comes through leaves nothing alive.` };
      return { title: t`The Swarm comes in from the dark`, body: t`${S} goes silent first.` };
    }
    case 'blightFall':
      return { title: p.capital ? t`${B} loses its capital, ${S}, to ${A}` : t`${S} is lost to ${A}`, body: p.capital ? [] : t`It belonged to ${B}.` };
    case 'blightEnd':
      return {
        title: p.type === 'machine' ? t`The last of the machines falls silent` : p.type === 'breach' ? t`The Breach closes` : t`The Swarm is beaten`,
        body: t`At its height it held ${some(Number(p.peak), 'system')}. It took ${some(years, 'year')} to end.`,
      };
    case 'crash':
      return { title: t`Markets collapse in ${A}`, body: t`Those who trade with it hold their breath.` };
    case 'hegemon':
      return { title: t`${A} stands above all others`, body: t`${Number(p.share)}% of all power, across ${n} systems. Everyone else begins to talk to each other.` };
    case 'union':
      return { title: t`${B} joins ${A} by treaty`, body: t`A long alliance ends in one flag over ${n === 1 ? 'one more system' : `${n} more systems`}.` };
    case 'first':
      return { title: t`${A} masters ${TECH[Number(p.level)] ?? `the ${nth(Number(p.level))} threshold`}`, body: t`Nobody had done it before.` };
    case 'fall':
      return { title: t`${A} is no more`, body: t`It existed for ${some(years, 'year')}.` };
    case 'act':
      switch (p.act as ActType) {
        case 'golden': return { title: t`You grant ${A} a golden age`, body: t`Harvests, luck and good counsel, all at once.` };
        case 'tech': return { title: t`You whisper a secret to ${A}`, body: t`Its engineers wake with the answer and no idea where it came from.` };
        case 'peace': return { title: t`You end the wars of ${A}`, body: t`Every gun jams on the same morning.` };
        case 'feud': return { title: t`You turn ${A} and ${B} against each other`, body: t`One forged letter is enough.` };
        case 'revolt': return { title: t`You stir a rebellion in ${A}`, body: t`It only needed someone to say it aloud.` };
        case 'nova': return { title: t`You make the star of ${S} flare`, body: t`Most of those who lived there are gone.` };
        case 'death': return { title: t`You end the life of ${String(p.ruler)} of ${A}`, body: t`No cause is ever found.` };
        case 'seed': return { title: t`You give the people of ${S} the stars`, body: t`They were a thousand years away from finding out for themselves.` };
        case 'awaken': return { title: t`You open the vault on ${S}`, body: t`It was sealed for a reason.` };
        case 'blight': return { title: t`You let something in at ${S}`, body: [] };
      }
      return { title: [], body: [] };
    case 'era':
      return { title: t`${era(p.type as EraType, e.civs.map((x) => src.civ(x)), Number(p.n))}`, body: [] };
    default:
      return { title: [], body: [] };
  }
};

const event = (e: Ev, src: Source): Told => trim(tell(e, src));

const era = (type: EraType, civs: Civ[], n: number): string => {
  const pick = (xs: string[]) => xs[(n - 1) % xs.length]!;
  const [a, b] = civs.map((c) => c.root);
  switch (type) {
    case 'settling': return 'The Age of Settlement';
    case 'balance': return pick(['The Age of Many Thrones', 'The Long Balance', 'The Even Years', 'The Age of Neighbours']);
    case 'rivalry': return pick([`${a} against ${b}`, `The Rivalry of ${a} and ${b}`]);
    case 'hegemony': return pick([`The ${a} Supremacy`, `The Shadow of ${a}`]);
    case 'war': return pick(['The Burning Years', 'The Age of Fleets', 'The Red Century', 'The Years Without Peace', 'The Second Fire', 'The Unquiet Age']);
    case 'dark': return pick(['The Dimming', 'The Silent Years', 'The Long Dark', 'The Poor Centuries']);
    case 'concord': return pick(['The Age of the Concord', 'The Years of Talking', 'The Second Peace', 'The Quiet Century']);
    case 'splinter': return pick(['The Age of Fragments', 'The Thousand Flags', 'The Broken Map']);
    case 'blight': return a === 'swarm' ? 'The Years of the Swarm' : a === 'machine' ? 'The Machine War' : 'The Breach Years';
  }
};

export const en: Tongue = {
  code: 'en',
  locale: 'en-GB',
  event,
  era,
  root: (c) => (c.origin === 'blight' ? cap(BLIGHT[c.root as BlightType]) : c.root),
  full: (c) => (c.origin === 'blight' ? cap(BLIGHT[c.root as BlightType]) : formed(c.root, c.gov + c.form)),
  faith: (name) => `Way of ${name}`,
  work: (w) => WORK[w],
  workDoes: (w) => WORK_DOES[w],
  trait: (x) => TRAIT[x],
  years: (n) => some(n, 'year'),
  systems: (n) => some(n, 'system'),
  people: (b) => (b < 1 ? `${Math.round(b * 1000)} million` : `${b.toLocaleString('en-GB', { maximumFractionDigits: b < 10 ? 1 : 0 })} billion`),
  lore: loreEn,
  // The interface itself
  ui: {
    title: 'Universe Timeline',
    tagline: 'A galaxy that writes its own history',
    chronicle: 'Chronicle', powers: 'Powers', timelines: 'Timelines', dossier: 'Details',
    map: 'Map', core: 'Core', chart: 'Wall chart',
    mapHint: 'Look down on the present', coreHint: 'See all of history from the side',
    rule: 'Rule', faithView: 'Faith', wealth: 'Wealth', unrest: 'Unrest',
    play: 'Play', pause: 'Pause', speed: 'Speed', perSecond: (n: number) => `${n} years a second`,
    slower: 'Slower', faster: 'Faster',
    toNow: 'To the latest year', latest: 'Latest', year: 'Year',
    follow: 'Follow events', followHint: 'The camera goes where history happens',
    major: 'Turning points', all: 'Everything', about: 'Only this civilization', earlier: 'Show earlier years',
    because: 'Because', ledTo: 'Led to', nothingYet: 'Nothing yet, as far as anyone can tell.', noCause: 'It had no cause that anyone recorded.',
    thread: 'How it came to this', showThread: 'Trace the causes', closeThread: 'Stop tracing',
    goTo: 'Go to this year', close: 'Close', back: 'Back',
    founded: 'Founded', ended: 'Ended', capital: 'Capital', ruler: 'Ruler', since: 'since', size: 'Systems', people: 'People', fleet: 'Fleet', tech: 'Technology',
    stability: 'Stability', vigor: 'Shared purpose', shareOfPower: 'Share of power', faith: 'Faith', none: 'None', war: 'At war with', allies: 'Allies', relations: 'Relations', rulers: 'Rulers', peak: 'At its height',
    vigorHint: 'Full at the founding, worn down by size, comfort and time. When it runs low, states break.',
    owner: 'Owner', unclaimed: 'Unclaimed', feelsLike: 'People feel they belong to', habitability: 'Habitability', riches: 'Riches', development: 'Development', unrestLabel: 'Unrest', heldBy: 'Occupied by', site: 'Precursor vault, unopened', siteOpen: 'Precursor vault, opened', ruined: 'In ruins', sick: 'Plague', history: 'Who has ruled here',
    star: ['Blue giant', 'Blue-white star', 'White star', 'Yellow-white star', 'Yellow star', 'Orange star', 'Red dwarf'],
    gone: 'No longer exists',
    intervene: 'Intervene', interveneNow: 'It will happen next.', interveneFork: (y: number) => `This splits history in ${y}. The timeline you are in is kept.`,
    acts: {
      golden: ['Grant a golden age', 'Forty years of calm, money and confidence.'],
      tech: ['Whisper a secret', 'A leap in technology that nobody can explain.'],
      peace: ['End its wars', 'Every war it is in stops today. Borders go back.'],
      feud: ['Sow a feud', 'Turn it against its most likely enemy.'],
      revolt: ['Stir a rebellion', 'An unhappy province breaks away.'],
      nova: ['Make the star flare', 'Most of the people here die. Neighbours suffer.'],
      death: ['End its ruler', 'Whoever comes next may not be accepted.'],
      seed: ['Give them the stars', 'The people of this world become a new power.'],
      awaken: ['Open the vault', 'Wake whatever is inside.'],
      blight: ['Let something in', 'Start a catastrophe from here.'],
    },
    cannot: {
      golden: 'It is already living through one.', tech: '', peace: 'It is not at war.', feud: 'It has nobody to quarrel with.', revolt: 'It is too small to split.',
      nova: 'Nobody lives here.', death: '', seed: 'Somebody already rules here.', awaken: '', blight: 'One catastrophe at a time.',
    },
    original: 'Original', whatIf: (y: number) => `What if, ${y}`, forkedFrom: (n: string, y: number) => `Split from ${n} in ${y}`, current: 'You are here', switchTo: 'Go there', remove: 'Delete', removed: 'Timeline deleted',
    noForks: 'Go back to any year, select a civilization or a star, and intervene. History splits there and you can compare what happens.',
    compareTitle: (y: number) => `By ${y}`, traced: (n: number) => (n === 1 ? 'One later event traces straight back to it.' : `${n.toLocaleString('en-GB')} later events trace straight back to it.`), differ: (n: number) => (n === 1 ? 'One thing has happened that never happened in the original.' : `${n.toLocaleString('en-GB')} things have happened that never happened in the original.`), tracedNone: 'Nothing has come of it so far.',
    strongest: 'Strongest', onlyHere: 'Exist only here', onlyThere: 'Exist only there',
    newGalaxy: 'New galaxy', seed: 'Seed', seedHint: 'The same seed always tells the same story.', random: 'Pick one for me', stars: 'Stars', civs: 'First civilizations', mood: 'Temperament',
    moods: { calm: 'Calm', balanced: 'Balanced', volatile: 'Volatile', chaos: 'Chaos' },
    begin: 'Begin', beginNote: 'Your current timelines stay saved in the link, not in the new galaxy.',
    share: 'Share', shared: 'Link copied. Whoever opens it sees this exact history.', shareFail: 'Could not copy. The link is in the address bar.',
    save: 'Save to file', open: 'Open file', saved: 'Saved', badFile: 'This is not a timeline file.', oldFile: 'This file is from version 1. Its simulation no longer exists, but its seed has been used.',
    menu: 'Menu', language: 'Türkçe', languageHint: 'Switch to Turkish', help: 'How it works',
    posterTitle: 'Who Ruled the Galaxy', posterSub: (seed: string) => `Relative power of all civilizations. Seed ${seed}.`, posterSave: 'Download as image', posterHint: 'Each band is a civilization. Its width is its share of all power at the time.',
    skip: 'Skip to now', opening: 'Writing history',
    copyText: 'Copy the chronicle', copiedText: 'Chronicle copied',
    noGl: 'This browser cannot draw the galaxy in 3D. The chart and the chronicle work as usual.',
    helpItems: [
      ['Zoom', 'Scroll towards a star and you fall into its system, where every world shows how far its people have come. Scroll away and the galaxy becomes one of many. Double-click anything to enter it.'],
      ['The core', 'Every star is a tile. Its past hangs beneath it, year by year, in the colour of whoever ruled it. Drag to turn it, scroll to zoom.'],
      ['The chart', 'Drag along the coloured bands at the bottom to move through time. The width of a band is that civilization’s share of all power.'],
      ['Causes', 'Every event knows what led to it. Choose one and trace its causes: the thread runs through the galaxy, from place to place and year to year.'],
      ['What if', 'Go back to any year and intervene. History splits there. The dice stay the same in both timelines, so whatever differs, differs because of you.'],
    ],
    keys: [['Space', 'Play or pause'], ['← →', 'Ten years back or forward'], ['Shift ← →', 'One year'], ['1 – 4', 'Speed'], ['M', 'Map or core'], ['U', 'Universe'], ['Enter', 'Enter the chosen star'], ['F', 'Follow events'], ['Esc', 'Close or step back']],
    scrub: 'Time', bandHint: 'Drag to move through time',
    level: 'Level', atWarNow: 'at war', peaceNow: 'at peace', noWars: 'Nobody. For now.', noAllies: 'None',
    concordNow: 'Concord', livePowers: (n: number) => some(n, 'power'), warsNow: (n: number) => (n ? `${some(n, 'war')} under way` : 'no wars'),
    reset: 'Whole galaxy',
  },
};
