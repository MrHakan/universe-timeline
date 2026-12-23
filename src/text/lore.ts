import type { Epithet } from '../lore/deeds';
import type { Leaning } from '../lore/people';
import type { PlanetType } from '../lore/planets';

export interface Lore {
  bodies: string[];
  customs: string[];
  leanings: Record<Leaning, string>;
  tenets: string[];
  practices: string[];
  planets: Record<PlanetType, string>;
  /** "The Kaki are …" */
  people(name: string, body: string): string;
  epithet(name: string, e: Epithet | null): string;
  /** What a ruler did, as short facts. */
  won(n: number): string;
  lost(n: number): string;
  wars(n: number): string;
  works(n: number): string;
  golden: string;
  moons(n: number): string;
  uninhabited: string;
  ui: {
    people: string;
    descended: string;
    worlds: string;
    founder: string;
    holy: string;
    teaches: string;
    splitFrom: string;
    splits: string;
    followers: string;
    states: string;
    noStates: string;
    lostFaith: string;
    warTitle: string;
    warLasted(n: number): string;
    warOn(n: number): string;
    worldsTaken: string;
    capitalsTaken: string;
    noFights: string;
    now: string;
  };
}

export const loreEn: Lore = {
  bodies: [
    'slender waders with four eyes', 'broad, stone-skinned burrowers', 'small winged gliders who never learned to swim', 'soft-bodied sea people who wear their own water',
    'tall herd people with long necks and longer memories', 'many-legged weavers who speak by touch', 'moss-backed sleepers who prefer to work in the rain', 'feathered night people who see heat',
    'colonies of thumb-sized beings that think as one', 'glass-boned climbers from thin air', 'armoured tide people who change their names when they change their shells', 'warm-blooded diggers with six clever hands',
  ],
  customs: [
    'Children belong to whoever teaches them.', 'A debt outlives the debtor.', 'Nobody speaks during the first meal of the day.', 'Drawing a map is considered a form of prayer.',
    'The oldest house in every city is left empty.', 'They bury their dead facing the home star.', 'A promise is only binding if it is sung.', 'Strangers are fed first and questioned afterwards.',
    'Every ship carries a stone from the place it was built.', 'Whoever wins an argument has to apologise.', 'They count years by the rulers they have outlived.', 'Doors are painted, walls never.',
  ],
  leanings: {
    'war+': 'This state settles its arguments with fleets.', 'war-': 'This state would rather pay than fight.', 'trade+': 'Everything here has a price, and usually a fair one.', 'trade-': 'Anything that arrives in a crate is suspect here.',
    'zeal+': 'Where the law is silent, faith decides.', 'zeal-': 'Its temples are small and kept that way.', 'open+': 'Its ports never close.', 'open-': 'Outsiders need a reason to stay.',
    'learn+': 'Its schools are older than its walls.', 'learn-': 'It teaches what it already knows.',
  },
  tenets: [
    'The universe is a question nobody has finished asking.', 'Every star is an ancestor looking back.', 'Nothing is owned, only carried for a while.', 'The dark between the stars is alive, and it listens.',
    'What is written cannot be undone, so write little.', 'Time runs in a circle, and this is the second round.', 'Suffering is a language, and the wise learn to read it.', 'The machine and the hand that made it share one soul.',
    'Silence came first and will come last.', 'Every world dreams of the one before it.',
  ],
  practices: [
    'Followers fast whenever a star is born.', 'They bow to strangers, never to rulers.', 'They keep no images of the founder.', 'Prayers are said while walking.',
    'Every seventh year all debts are forgiven.', 'They ring a bell for every ship that does not return.', 'Priests must first have had another trade.', 'One seat is left empty at every table.',
  ],
  planets: { lava: 'Molten world', rock: 'Bare rock', desert: 'Desert world', ocean: 'Ocean world', garden: 'Garden world', ice: 'Ice world', giant: 'Gas giant', ringed: 'Ringed giant', belt: 'Asteroid belt' },
  people: (name, body) => `The ${name} are ${body}.`,
  epithet: (name, e) => (e ? `${name} ${{ founder: 'the Founder', last: 'the Last', conqueror: 'the Conqueror', unlucky: 'the Unlucky', builder: 'the Builder', learned: 'the Learned', golden: 'the Golden', brief: 'the Brief', long: 'the Enduring', peaceful: 'the Peaceful' }[e]}` : name),
  won: (n) => `won ${n} ${n === 1 ? 'system' : 'systems'}`,
  lost: (n) => `lost ${n}`,
  wars: (n) => `began ${n} ${n === 1 ? 'war' : 'wars'}`,
  works: (n) => (n === 1 ? 'finished a great work' : `finished ${n} great works`),
  golden: 'opened a golden age',
  moons: (n) => (n === 0 ? 'no moons' : `${n} ${n === 1 ? 'moon' : 'moons'}`),
  uninhabited: 'Nobody lives here',
  ui: {
    people: 'The people', descended: 'Descended from', worlds: 'Worlds', founder: 'Founder', holy: 'Where it began', teaches: 'What it teaches', splitFrom: 'Split from', splits: 'Split into',
    followers: 'Worlds that follow it', states: 'States that hold it', noStates: 'None. It lives only among the people.', lostFaith: 'Nobody follows it any more.',
    warTitle: 'How the war went', warLasted: (n) => `It lasted ${n} ${n === 1 ? 'year' : 'years'}.`, warOn: (n) => `It has lasted ${n} ${n === 1 ? 'year' : 'years'} so far.`, worldsTaken: 'Worlds taken', capitalsTaken: 'Capitals taken', noFights: 'No world has changed hands yet.', now: 'now',
  },
};

const plural = (n: string): string => {
  const v = [...n.toLowerCase()].reverse().find((c) => 'aeıioöuü'.includes(c)) ?? 'e';
  return `${n}${'aıou'.includes(v) ? 'lar' : 'ler'}`;
};

export const loreTr: Lore = {
  bodies: [
    'dört gözlü, ince yapılı, sığ sularda yürüyen bir halk', 'geniş gövdeli, taş derili, yer altında yaşayan bir halk', 'yüzmeyi hiç öğrenmemiş, küçük kanatlı süzülücüler', 'kendi suyunu üstünde taşıyan, yumuşak bedenli bir deniz halkı',
    'uzun boyunlu, daha da uzun hafızalı bir sürü halkı', 'dokunarak konuşan, çok bacaklı dokumacılar', 'sırtı yosunlu, yağmurda çalışmayı seven uykucu bir halk', 'ısıyı gören, tüylü bir gece halkı',
    'tek bir zihin gibi düşünen, başparmak boyunda canlıların kolonileri', 'ince havadan gelen, cam kemikli tırmanıcılar', 'kabuğunu değiştirince adını da değiştiren, zırhlı bir gelgit halkı', 'altı becerikli eli olan, sıcakkanlı kazıcılar',
  ],
  customs: [
    'Çocuk, onu yetiştiren öğretmenindir.', 'Borç, borçluyla birlikte ölmez.', 'Günün ilk yemeğinde kimse konuşmaz.', 'Harita çizmek bir tür dua sayılır.',
    'Her şehrin en eski evi boş bırakılır.', 'Ölülerini yüzleri ana yıldıza dönük gömerler.', 'Söz, ancak şarkıyla verilirse bağlar.', 'Yabancıya önce yemek verilir, sonra soru sorulur.',
    'Her gemi, yapıldığı yerden bir taş taşır.', 'Tartışmayı kazanan özür dilemek zorundadır.', 'Yılları, arkalarında bıraktıkları liderlerle sayarlar.', 'Kapılar boyanır, duvarlar asla.',
  ],
  leanings: {
    'war+': 'Bu devlet tartışmalarını donanmayla çözer.', 'war-': 'Bu devlet savaşmaktansa ödemeyi yeğler.', 'trade+': 'Burada her şeyin bir fiyatı var, çoğu zaman da adil.', 'trade-': 'Burada sandıkla gelen her şeye kuşkuyla bakılır.',
    'zeal+': 'Yasanın sustuğu yerde inanç karar verir.', 'zeal-': 'Tapınakları küçüktür ve öyle kalır.', 'open+': 'Limanları hiç kapanmaz.', 'open-': 'Yabancının kalmak için bir nedeni olmalı.',
    'learn+': 'Okulları surlarından eski.', 'learn-': 'Zaten bildiğini öğretir.',
  },
  tenets: [
    'Evren, kimsenin sormayı bitiremediği bir sorudur.', 'Her yıldız, dönüp bakan bir atadır.', 'Hiçbir şeye sahip olunmaz, yalnızca bir süre taşınır.', 'Yıldızların arasındaki karanlık canlıdır ve dinler.',
    'Yazılan geri alınamaz, öyleyse az yaz.', 'Zaman bir çember çizer, bu ikinci turdur.', 'Acı bir dildir, bilge olan onu okumayı öğrenir.', 'Makine ile onu yapan el aynı ruhu paylaşır.',
    'Sessizlik ilk geldi, en son yine o gelecek.', 'Her dünya kendinden öncekini düşler.',
  ],
  practices: [
    'İnananlar bir yıldız doğduğunda oruç tutar.', 'Yabancıya eğilirler, lidere asla.', 'Kurucunun hiçbir tasvirini yapmazlar.', 'Dualar yürürken okunur.',
    'Yedi yılda bir bütün borçlar silinir.', 'Dönmeyen her gemi için bir çan çalarlar.', 'Rahip olmak isteyen önce başka bir iş yapmış olmalıdır.', 'Her sofrada bir yer boş bırakılır.',
  ],
  planets: { lava: 'Erimiş dünya', rock: 'Çıplak kaya', desert: 'Çöl dünyası', ocean: 'Okyanus dünyası', garden: 'Yeşil dünya', ice: 'Buz dünyası', giant: 'Gaz devi', ringed: 'Halkalı dev', belt: 'Asteroit kuşağı' },
  people: (name, body) => `${plural(name)}, ${body}.`,
  epithet: (name, e) => (e ? `${{ founder: 'Kurucu', last: 'Sonuncu', conqueror: 'Fatih', unlucky: 'Talihsiz', builder: 'Mimar', learned: 'Bilge', golden: 'Parlak', brief: 'Geçici', long: 'Koca', peaceful: 'Barışçı' }[e]} ${name}` : name),
  won: (n) => `${n} sistem kazandı`,
  lost: (n) => `${n} sistem yitirdi`,
  wars: (n) => `${n} savaş başlattı`,
  works: (n) => (n === 1 ? 'büyük bir eseri bitirdi' : `${n} büyük eser bitirdi`),
  golden: 'altın çağı başlattı',
  moons: (n) => (n === 0 ? 'uydusu yok' : `${n} uydu`),
  uninhabited: 'Burada kimse yaşamıyor',
  ui: {
    people: 'Halkı', descended: 'Soyu', worlds: 'Dünyaları', founder: 'Kurucusu', holy: 'Doğduğu yer', teaches: 'Öğretisi', splitFrom: 'Ayrıldığı inanç', splits: 'Ondan ayrılanlar',
    followers: 'İzleyen dünyalar', states: 'Benimseyen devletler', noStates: 'Yok. Yalnızca halkın arasında yaşıyor.', lostFaith: 'Artık onu izleyen kimse yok.',
    warTitle: 'Savaşın seyri', warLasted: (n) => `${n} yıl sürdü.`, warOn: (n) => `Şimdiye kadar ${n} yıl sürdü.`, worldsTaken: 'Alınan dünya', capitalsTaken: 'Alınan başkent', noFights: 'Henüz hiçbir dünya el değiştirmedi.', now: 'şimdi',
  },
};
