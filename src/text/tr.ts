import type { ActType, BlightType, Civ, EraType, Ev, Gov, Trait, WorkType } from '../sim/types';
import { loreTr } from './lore';
import { t, trim, type Piece, type Source, type Text, type Told } from './piece';
import type { Tongue } from './tongue';
import { possess, suffix, yearLoc, type Case } from './turkish';

const FORMS: Record<Gov, [string, string, string]> = {
  crown: ['İmparatorluğu', 'Krallığı', 'Hanedanlığı'],
  republic: ['Cumhuriyeti', 'Federasyonu', 'Birliği'],
  league: ['Ligi', 'Ticaret Birliği', 'Ortaklığı'],
  synod: ['Tapınağı', 'Kutsal Meclisi', 'Mabedi'],
  directorate: ['Direktörlüğü', 'Enstitüsü', 'Konseyi'],
  host: ['Askerî Devleti', 'Lejyonu', 'Uçbeyliği'],
};
const WORK: Record<WorkType, string> = { dyson: 'Dyson Sürüsü', gate: 'Geçit Düğümü', ring: 'Halka Kent', archive: 'Büyük Arşiv', citadel: 'Kale Ağı' };
const WORK_DOES: Record<WorkType, string> = {
  dyson: 'Koca bir yıldızın ışığını içiyor, yakındaki bütün tersaneleri besliyor.',
  gate: 'Birbirinden uzak iki yıldız artık komşu: hem tüccarlar hem donanmalar için.',
  ring: 'Burada, herhangi bir gezegende yaşayabilecek olandan çok insan yaşayabilir.',
  archive: 'Bilinen her şey tek bir yerde ve gelen herkese açık.',
  citadel: 'Bu sistemi ve çevresindekileri kimse kolay kolay alamaz.',
};
const TECH: Record<number, string> = {
  2: 'katlama seyrini', 3: 'yıldızdan maden çekmeyi', 4: 'düşünen gövdeleri', 5: 'kütleçekimini biçimlendirmeyi', 6: 'dünya tohumlamayı', 7: 'zihin arşivlerini', 8: 'boşluk enerjisini',
  9: 'yıldız taşımayı', 10: 'soğuk zamanı', 11: 'ışıktan madde yapmayı', 12: 'iç içe uzayı', 13: 'nedensellik motorlarını', 14: 'sessiz yolculuğu',
};
const BLIGHT: Record<BlightType, string> = { swarm: 'Sürü', machine: 'Zincirsizler', breach: 'Yarık' };
const TRAIT: Record<Trait, string> = {
  visionary: 'öngörülü', cautious: 'temkinli', charismatic: 'karizmatik', ruthless: 'acımasız', scholar: 'bilgin', reformer: 'yenilikçi',
  traditionalist: 'gelenekçi', strategist: 'stratejist', merchant: 'tüccar', mystic: 'mistik',
};
const RESOLUTION: Record<string, string> = {
  research: 'Araştırma Bildirgesi', trade: 'Serbest Hatlar Yasası', colonies: 'Koloni Hakları Sözleşmesi', fund: 'Ortak Kriz Fonu', frontier: 'Silahsız Sınır Yasası',
};
const NTH = ['', 'birinci', 'ikinci', 'üçüncü', 'dördüncü', 'beşinci', 'altıncı', 'yedinci', 'sekizinci', 'dokuzuncu', 'onuncu'];
const nth = (n: number): string => NTH[n] ?? `${n}.`;
const cap = (s: string): string => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
const num = (n: number): string => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const dead = (n: number): string => (n < 0.1 ? 'milyonlarca' : n < 1 ? `${Math.round(n * 1000)} milyon` : `${num(n)} milyar`);

/** A name that can take suffixes. */
class Name {
  constructor(
    readonly piece: Piece,
    private readonly word: string,
    private readonly owned = false,
  ) {}
  is(c: Case): Text {
    return this.word ? [this.piece, suffix(this.word, c, this.owned)] : [this.piece];
  }
  get gen() { return this.is('gen'); }
  get dat() { return this.is('dat'); }
  get acc() { return this.is('acc'); }
  get abl() { return this.is('abl'); }
  get loc() { return this.is('loc'); }
}
const civName = (c: Civ): Name => {
  const text = c.origin === 'blight' ? BLIGHT[c.root as BlightType] : c.root;
  return new Name({ k: 'civ', id: c.id, text }, text);
};
const formed = (root: string, form: string): string => {
  const g = form.slice(0, -1) as Gov;
  return FORMS[g] ? `${root} ${FORMS[g][+form.slice(-1)]}` : root;
};
const list = (xs: Piece[]): Text => xs.flatMap((x, i) => (i === 0 ? [x] : i === xs.length - 1 ? [' ve ', x] : [', ', x]));
const NONE = new Name('', '');

const tell = (e: Ev, src: Source): Told => {
  const p = e.p;
  const n = Number(p.n ?? 0);
  const years = Number(p.years ?? 0);
  const [a, b, c3] = [0, 1, 2].map((k) => (e.civs[k] !== undefined ? civName(src.civ(e.civs[k]!)) : NONE)) as [Name, Name, Name];
  const [A, B] = [a.piece, b.piece];
  const full = (k: number): Name => {
    const text = formed(src.civ(e.civs[k]!).root, e.forms[k]!);
    return new Name({ k: 'civ', id: e.civs[k]!, text }, text, true);
  };
  const star = e.sys >= 0 ? src.star(e.sys) : '';
  const s = e.sys >= 0 ? new Name({ k: 'sys', id: e.sys, text: star }, star) : new Name('derin uzay', '');
  const S = s.piece;
  const person = (x: string | number | undefined): Name => new Name(String(x ?? ''), String(x ?? ''));
  const way = (x: string | number | undefined): Name => new Name({ k: 'faith', id: src.faith(String(x)), text: `${x} Yolu` }, `${x} Yolu`, true);
  const byYou = e.because.some((x) => src.log[x]?.kind === 'act');
  switch (e.kind) {
    case 'arise': {
      const c = src.civ(e.civs[0]!);
      if (c.origin === 'successor') return { title: t`${b.gen} yıkıntılarından ${A} doğdu`, body: t`${n} sistemlik ${full(0).gen} başkenti ${S}.` };
      if (p.late) return { title: t`${A} yıldızlara ulaştı`, body: byYou ? t`${person(p.ruler).piece}, ${s.loc} ${full(0).acc} kurdu. Kimin yardım ettiğini orada kimse bilmiyor.` : t`${s.loc} kimsenin fark etmediği bir halk ilk katlama gemisini yaptı ve ${full(0).acc} kurdu.` };
      return { title: t`${A} yıldızlara açıldı`, body: t`${person(p.ruler).piece}, ${s.loc} ${full(0).acc} kurdu.` };
    }
    case 'spread':
      if (p.again) return { title: t`${A}, ${s.dat} yeniden yerleşti`, body: t`Yıkımdan bu yana orada yanan ilk ışıklar.` };
      if (n === 2) return { title: t`${A} ilk kolonisini kurdu`, body: t`Yerleşimciler ${s.dat} indi.` };
      return n % 10 === 0 ? { title: t`${A} artık ${n} sisteme yayılıyor`, body: t`Sonuncusu ${S}.` } : { title: t`${A}, ${s.dat} yerleşti`, body: [] };
    case 'contact':
      return { title: t`${A} ile ${B} karşılaştı`, body: t`Gemileri ${S} yakınlarında birbirini buldu.` };
    case 'ally':
      return { title: t`${A} ile ${B} ittifak kurdu`, body: p.foe ? t`İkisi de ${c3.abl} korkuyor, birbirlerine duydukları güvensizlikten daha çok.` : t`Biri yardım isterse öteki gelecek.` };
    case 'unally':
      return { title: t`${A} ile ${B} yollarını ayırdı`, body: t`İttifakları ${Math.max(1, years)} yıl sürdü.` };
    case 'incident':
      switch (p.what) {
        case 'spies':
          return { title: t`${B}, ${a.gen} casuslarını yakaladı`, body: t`Çaldıklarının bir kısmı çoktan yerine ulaşmış.` };
        case 'clash':
          return { title: t`${A} ile ${B}, ${s.loc} birbirine ateş açtı`, body: t`İki taraf da ilk kurşunu ötekinin sıktığını söylüyor.` };
        case 'traders':
          return { title: t`${A}, ${b.gen} yük gemilerine el koydu`, body: t`Mürettebat evine gönderildi, yük gönderilmedi.` };
        case 'sabotage':
          return { title: t`${s.loc} patlamalar: izler ${a.dat} çıkıyor`, body: t`${b.gen} tersaneleri yıllarca toparlanamayacak.` };
        case 'insult':
          return { title: t`${A}, ${b.gen} elçilerini aşağıladı`, body: t`Bu hikâye ${s.loc} bir kuşak boyunca anlatıldı.` };
        case 'refugees':
          return { title: t`${A} mültecileri ${b.dat} sürdü`, body: t`Tıklım tıklım gemiler aylarca ${s.dat} yanaştı.` };
        default:
          return { title: t`${A}, ${b.gen} lideri ${person(p.ruler).acc} öldürttü`, body: t`Zehir ${s.loc} bulundu, geri giden iz de.` };
      }
    case 'war': {
      const why = p.why;
      // Adını başkentinden alan bir devlet için "Lette ile Lette yüzünden" gibi cümleler çıkmasın.
      const same = e.civs.slice(0, 2).some((x) => src.civ(x).root === star);
      const helpers = (x: string | number | undefined): Piece[] => String(x ?? '').split(',').filter(Boolean).map((y) => civName(src.civ(+y)).piece);
      const ha = helpers(p.helpA);
      const hb = helpers(p.helpB);
      const r = Number(p.ratio);
      const title =
        why === 'throne' ? t`${A}, ${b.gen} üzerine yürüdü`
        : why === 'independence' ? t`${A}, ${b.acc} bırakmaya yanaşmıyor`
        : why === 'hegemon' && ha.length ? t`Bir koalisyon ${b.dat} karşı ayaklandı`
        : p.great ? t`${A} ile ${B} galaksiyi savaşa sürükledi`
        : why === 'reclaim' ? t`${A}, ${s.acc} geri almak için savaşa girdi`
        : why === 'faith' ? t`${A}, ${b.dat} kutsal savaş ilan etti`
        : why === 'revenge' ? t`${A} son barışı bozmak için ${b.dat} saldırdı`
        : why === 'riches' ? same ? t`${A} zenginliği için ${b.dat} saldırdı` : t`${A}, ${s.gen} zenginliği için ${b.dat} saldırdı`
        : why === 'border' ? same ? t`${A} ile ${B} sınır yüzünden savaşa girdi` : t`${A} ile ${B}, ${S} yüzünden savaşa girdi`
        : t`${A}, ${b.dat} saldırdı`;
      const reason =
        why === 'reclaim' ? t`Oradakiler kendilerini hep ona ait saydı. `
        : why === 'incident' ? t`Son kışkırtma bardağı taşırdı. `
        : why === 'hegemon' ? t`Henüz seçme şansları varken savaşmayı yeğliyorlar. `
        : why === 'throne' ? t`İkisi de asıl devletin kendisi olduğunu söylüyor. `
        : why === 'faith' ? t`Sınır, iki ayrı hakikatin arasından geçiyor. `
        : [];
      const odds = r >= 1.6 ? t`${a.gen} donanması karşısındakinin ${num(r)} katı. ` : r <= 0.7 && r > 0 ? t`${a.gen} donanması daha zayıf, yine de gidiyor. ` : [];
      const allies = [...(ha.length ? t`${list(ha)}, ${a.dat} katıldı. ` : []), ...(hb.length ? t`${list(hb)}, ${b.gen} yanında durdu. ` : [])];
      const again = n > 1 && why !== 'throne' ? t`Bu, aralarındaki ${nth(n)} savaş.` : [];
      return { title, body: [...reason, ...odds, ...allies, ...again] };
    }
    case 'take':
      return { title: p.freed ? t`${A}, ${b.acc} ${s.abl} çıkardı` : t`${A}, ${s.acc} işgal etti`, body: p.freed ? [] : t`Burası o güne kadar ${b.gen} elindeydi.` };
    case 'capital':
      return { title: t`${b.gen} başkenti ${S} düştü`, body: t`Şehre ${a.gen} bayrağı çekildi.` };
    case 'peace': {
      const cost = t`${years} yıl savaş, ${dead(Number(p.dead))} ölü.`;
      const rebel = p.why === 'independence' || p.why === 'throne';
      if (!p.won) return rebel ? { title: t`${A} ile ${B} iki ayrı devlet olduklarını kabul etti`, body: cost } : { title: t`${A} ile ${B} bitkin düşüp barıştı`, body: t`${cost} Hiçbir sınır yerinden oynamadı.` };
      if (rebel && src.civ(e.civs[0]!).parent === e.civs[1]) return { title: t`${A}, ${b.abl} bağımsızlığını kazandı`, body: cost };
      return n ? { title: t`${A}, ${b.abl} ${n} sistem aldı`, body: cost } : { title: t`${A}, ${b.acc} yendi ama hiçbir şey kazanmadı`, body: cost };
    }
    case 'annex':
      return { title: t`${A}, ${b.acc} yuttu`, body: t`${B} ${Number(p.life)} yıl yaşamıştı. Son savaş bunun ${years} yılını aldı.` };
    case 'reunify':
      return { title: t`${A} yeniden bütünleşti`, body: t`Ayrılıkçı ${B} devleti ${years} yıllık savaşın sonunda ortadan kalktı.` };
    case 'secede':
      return { title: t`${A}, ${b.abl} koptu`, body: t`${n === 1 ? t`${S}` : t`${S} çevresindeki ${n} sistem`} ${full(0).acc} ilan etti.` };
    case 'restore':
      return { title: t`${A} geri döndü`, body: t`Yıkılışından ${Number(p.gap) > 1 ? `${p.gap} yıl` : 'daha bir yıl geçmeden'} ${Number(p.gap) > 1 ? 'sonra ' : ''}${n} sistem eski bayrağın altında ${b.dat} başkaldırdı.` };
    case 'defect':
      return { title: t`${n} sistem ${b.acc} bırakıp ${a.dat} geçti`, body: t`${s.loc} yaşayanlar kendilerini zaten başka bir yere ait görmemişti.` };
    case 'civil':
      return { title: t`İç savaş ${b.acc} ikiye böldü`, body: t`${S} yeni lideri tanımadı. ${n} sistem ${A} bayrağı altında toplandı.` };
    case 'shatter':
      return { title: t`${A} dağıldı`, body: t`${years} yılın ardından ${Number(p.size)} sistemlik devlet ${n} parçaya ayrıldı. Bazı dünyalardan bir daha ses çıkmadı.` };
    case 'revolt': {
      const root = src.civ(e.civs[0]!).root;
      const to = formed(root, String(p.to));
      return { title: t`${a.loc} devrim`, body: t`${formed(root, String(p.from))} artık ${to}.` };
    }
    case 'ruler': {
      const old = person(p.old);
      const how =
        p.how === 'founder' ? t`Devletin ilk lideri.`
        : p.how === 'term' ? t`${old.piece} ${years} yılın ardından görevi bıraktı.`
        : p.how === 'killed' ? t`${old.piece} iktidarının ${Math.max(1, years)}. yılında öldürüldü.`
        : p.how === 'coup' ? t`Devrim ${old.acc} devirdi.`
        : t`${old.piece} ${years} yıllık iktidarın ardından öldü.`;
      return { title: t`${a.gen} başına ${String(p.name)} geçti`, body: how };
    }
    case 'succession':
      return { title: t`${A} varis üzerinde anlaşamıyor`, body: t`${String(p.old)} öldü. Sarayın yarısı ${person(p.name).dat} boyun eğmiyor.` };
    case 'golden':
      return { title: t`${A} altın çağına girdi`, body: t`${person(p.ruler).gen} yönetiminde hazine dolu, sokaklar sakin.` };
    case 'goldenEnd':
      return { title: t`${a.gen} altın çağı sona erdi`, body: [] };
    case 'workStart':
      return { title: t`${A}, ${s.loc} ${WORK[p.type as WorkType]} inşasına başladı`, body: t`${String(p.ruler)} bittiğini göremeyecek.` };
    case 'work':
      return { title: t`${A}, ${s.loc} ${WORK[p.type as WorkType]} inşasını bitirdi`, body: t`${WORK_DOES[p.type as WorkType]}` };
    case 'workLost':
      return { title: t`${s.loc} ${WORK[p.type as WorkType]} yok oldu`, body: t`${Math.max(1, Number(p.age))} yıldır ayaktaydı.` };
    case 'prophet':
      return { title: t`${s.loc} bir peygamber konuştu`, body: t`İnsanlar ${way(p.faith).acc} izlemeye başladı.` };
    case 'adopt':
      return { title: t`${A}, ${way(p.faith).acc} benimsedi`, body: p.old ? t`${way(p.old).piece} saraydaki yerini yitirdi.` : t`Halkının çoğu bunu çoktan yapmıştı.` };
    case 'schism':
      return { title: t`${way(p.old).piece} ikiye ayrıldı`, body: t`${String(p.faith)}, ${s.loc} ötekilerin asıl anlamı unuttuğunu öğretiyor.` };
    case 'plague':
      return { title: t`${s.loc} ${String(p.name)} salgını patlak verdi`, body: t`Kalkan her yük gemisi onu biraz daha uzağa taşıyor.` };
    case 'plagueEnd':
      return { title: t`${String(p.name)} salgını söndü`, body: t`${years} yıl, ${dead(Number(p.dead))} ölü.` };
    case 'dig':
      return {
        title: t`${A}, ${s.loc} kadimlerden kalma bir mahzen açtı`,
        body: p.what === 'codex' ? t`İçinde bir kütüphane var. Okumak bir kuşak sürdü, sonrasında her şey değişti.` : p.what === 'map' ? t`İçinde haritalar ve bulmaya değer şeylerin yol tarifi var.` : p.what === 'arsenal' ? t`İçinde silahlar var, hâlâ dolu.` : t`İçeride bir şey hâlâ çalışıyor.`,
      };
    case 'awaken':
      return { title: t`${s.loc} uyuyanlar uyandı`, body: t`${A} herkesten önce buradaydı ve dünyalarını geri istiyor.` };
    case 'concord':
      return { title: t`${n} güç ${Number(p.nth) > 1 ? cap(nth(Number(p.nth))) + ' ' : ''}Mutabakat'ı kurdu`, body: t`${s.loc} buluşmaya ve ateş etmeden önce konuşmaya söz verdiler.` };
    case 'resolution':
      return { title: t`Mutabakat ${RESOLUTION[String(p.what)] ?? ''} için ${p.pass ? 'evet' : 'hayır'} dedi`, body: t`${Number(p.yes)} kabul, ${Number(p.no)} ret.` };
    case 'concordEnd':
      return { title: t`Mutabakat çöktü`, body: t`Üyelerini ${years} yıl boyunca masada tutmuştu.` };
    case 'blight': {
      const host = e.civs[1] !== undefined;
      if (p.type === 'machine') return { title: host ? t`${b.gen} makineleri söz dinlemeyi bıraktı` : t`${s.loc} eski makineler uyandı`, body: t`${s.abl} başlayarak dünyaları kendileri için almaya koyuldular.` };
      if (p.type === 'breach') return { title: t`${s.loc} uzay yırtıldı`, body: t`İçinden geçen, ardında canlı bırakmıyor.` };
      return { title: t`Sürü karanlıktan geldi`, body: t`İlk susan yer ${S} oldu.` };
    }
    case 'blightFall':
      return { title: p.capital ? t`${B} başkenti ${s.acc} ${a.dat} kaptırdı` : t`${S}, ${a.dat} yenik düştü`, body: p.capital ? [] : t`Burası ${b.gen} elindeydi.` };
    case 'blightEnd':
      return {
        title: p.type === 'machine' ? t`Son makine de sustu` : p.type === 'breach' ? t`Yarık kapandı` : t`Sürü yenildi`,
        body: t`En geniş hâlinde ${Number(p.peak)} sistemi tutuyordu. Bitmesi ${years} yıl sürdü.`,
      };
    case 'crash':
      return { title: t`${a.loc} piyasalar çöktü`, body: t`Onunla ticaret yapanlar nefesini tuttu.` };
    case 'hegemon':
      return { title: t`${A} herkesin üstüne çıktı`, body: t`Bütün gücün yüzde ${possess(Number(p.share))} onda, ${n} sisteme yayılmış durumda. Ötekiler kendi aralarında konuşmaya başladı.` };
    case 'union':
      return { title: t`${B} antlaşmayla ${a.dat} katıldı`, body: t`Uzun bir ittifak, ${n} sistemin daha tek bayrak altına girmesiyle sona erdi.` };
    case 'first':
      return { title: t`${A}, ${TECH[Number(p.level)] ?? `${nth(Number(p.level))} eşiği`} başardı`, body: t`Bunu daha önce kimse yapamamıştı.` };
    case 'fall':
      return { title: t`${A} artık yok`, body: t`${years} yıl var oldu.` };
    case 'act':
      switch (p.act as ActType) {
        case 'golden': return { title: t`${a.dat} bir altın çağ bağışladın`, body: t`Bereket, şans ve iyi öğütler, hepsi bir arada.` };
        case 'tech': return { title: t`${a.dat} bir sır fısıldadın`, body: t`Mühendisleri cevapla uyandı, nereden geldiğini bilmiyorlar.` };
        case 'peace': return { title: t`${a.gen} savaşlarını bitirdin`, body: t`Aynı sabah bütün silahlar tutukluk yaptı.` };
        case 'feud': return { title: t`${A} ile ${b.acc} birbirine düşürdün`, body: t`Tek bir sahte mektup yetti.` };
        case 'revolt': return { title: t`${a.loc} isyan çıkardın`, body: t`Birinin yüksek sesle söylemesi yeterliydi.` };
        case 'nova': return { title: t`${s.gen} yıldızını parlattın`, body: t`Orada yaşayanların çoğu artık yok.` };
        case 'death': return { title: t`${a.gen} lideri ${person(p.ruler).gen} hayatına son verdin`, body: t`Ölüm nedeni hiç bulunamadı.` };
        case 'seed': return { title: t`${s.loc} yaşayanlara yıldızları verdin`, body: t`Kendi başlarına bulmalarına daha bin yıl vardı.` };
        case 'awaken': return { title: t`${s.loc} mahzeni açtın`, body: t`Mühürlenmesinin bir nedeni vardı.` };
        case 'blight': return { title: t`${s.abl} içeri bir şey aldın`, body: [] };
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
    case 'settling': return 'Yerleşme Çağı';
    case 'balance': return pick(['Çok Tahtlar Çağı', 'Uzun Denge', 'Eşit Yıllar', 'Komşular Çağı']);
    case 'rivalry': return pick([`${a} – ${b} Çekişmesi`, `${a} ile ${b} Karşı Karşıya`]);
    case 'hegemony': return pick([`${a} Üstünlüğü`, `${a} Gölgesinde`]);
    case 'war': return pick(['Yanan Yıllar', 'Donanmalar Çağı', 'Kızıl Yüzyıl', 'Barışsız Yıllar', 'İkinci Ateş', 'Huzursuz Çağ']);
    case 'dark': return pick(['Sönüş', 'Sessiz Yıllar', 'Uzun Karanlık', 'Yoksul Yüzyıllar']);
    case 'concord': return pick(['Mutabakat Çağı', 'Konuşma Yılları', 'İkinci Barış', 'Sessiz Yüzyıl']);
    case 'splinter': return pick(['Parçalanma Çağı', 'Bin Bayrak', 'Kırık Harita']);
    case 'blight': return a === 'swarm' ? 'Sürü Yılları' : a === 'machine' ? 'Makine Savaşı' : 'Yarık Yılları';
  }
};

export const tr: Tongue = {
  code: 'tr',
  locale: 'tr-TR',
  event,
  era,
  root: (c) => (c.origin === 'blight' ? BLIGHT[c.root as BlightType] : c.root),
  full: (c) => (c.origin === 'blight' ? BLIGHT[c.root as BlightType] : formed(c.root, c.gov + c.form)),
  faith: (name) => `${name} Yolu`,
  work: (w) => WORK[w],
  workDoes: (w) => WORK_DOES[w],
  trait: (x) => TRAIT[x],
  years: (n) => `${n} yıl`,
  systems: (n) => `${n} sistem`,
  people: (b) => (b < 1 ? `${Math.round(b * 1000)} milyon` : `${b.toLocaleString('tr-TR', { maximumFractionDigits: b < 10 ? 1 : 0 })} milyar`),
  lore: loreTr,
  ui: {
    title: 'Universe Timeline',
    tagline: 'Kendi tarihini yazan bir galaksi',
    chronicle: 'Kronik', powers: 'Güçler', timelines: 'Zaman çizgileri', dossier: 'Ayrıntı',
    map: 'Harita', core: 'Gövde', chart: 'Duvar haritası',
    mapHint: 'Bugüne yukarıdan bak', coreHint: 'Bütün tarihi yandan gör',
    rule: 'Yönetim', faithView: 'İnanç', wealth: 'Zenginlik', unrest: 'Huzursuzluk',
    play: 'Oynat', pause: 'Duraklat', speed: 'Hız', perSecond: (n) => `Saniyede ${n} yıl`,
    slower: 'Yavaşlat', faster: 'Hızlandır',
    toNow: 'En son yıla git', latest: 'En son', year: 'Yıl',
    follow: 'Olayları izle', followHint: 'Kamera, tarihin yaşandığı yere gider',
    major: 'Dönüm noktaları', all: 'Hepsi', about: 'Yalnızca bu uygarlık', earlier: 'Önceki yılları göster',
    because: 'Nedeni', ledTo: 'Yol açtıkları', nothingYet: 'Bilinen kadarıyla henüz hiçbir şey.', noCause: 'Kayıtlara geçmiş bir nedeni yok.',
    thread: 'Buraya nasıl gelindi', showThread: 'Nedenlerin izini sür', closeThread: 'İzi kapat',
    goTo: 'Bu yıla git', close: 'Kapat', back: 'Geri',
    founded: 'Kuruluş', ended: 'Yıkılış', capital: 'Başkent', ruler: 'Lider', since: 'başlangıç', size: 'Sistem', people: 'Nüfus', fleet: 'Donanma', tech: 'Teknoloji',
    stability: 'İstikrar', vigor: 'Ortak amaç', shareOfPower: 'Güçteki payı', faith: 'İnanç', none: 'Yok', war: 'Savaştığı', allies: 'Müttefikleri', relations: 'İlişkiler', rulers: 'Liderler', peak: 'En geniş hâli',
    vigorHint: 'Kuruluşta tamdır; büyüklük, rahatlık ve zaman onu aşındırır. Azaldığında devletler parçalanır.',
    owner: 'Sahibi', unclaimed: 'Sahipsiz', feelsLike: 'Halk kendini buraya ait görüyor', habitability: 'Yaşanabilirlik', riches: 'Zenginlik', development: 'Gelişmişlik', unrestLabel: 'Huzursuzluk', heldBy: 'İşgal eden', site: 'Kadimlerin mahzeni, açılmadı', siteOpen: 'Kadimlerin mahzeni, açıldı', ruined: 'Yıkıntı', sick: 'Salgın', history: 'Burayı kimler yönetti',
    star: ['Mavi dev', 'Mavi-beyaz yıldız', 'Beyaz yıldız', 'Sarı-beyaz yıldız', 'Sarı yıldız', 'Turuncu yıldız', 'Kızıl cüce'],
    gone: 'Artık yok',
    intervene: 'Müdahale et', interveneNow: 'Hemen gerçekleşecek.', interveneFork: (y) => `Tarih ${yearLoc(y)} ikiye ayrılacak. Şu an içinde olduğun zaman çizgisi saklanacak.`,
    acts: {
      golden: ['Altın çağ bağışla', 'Kırk yıl huzur, para ve özgüven.'],
      tech: ['Bir sır fısılda', 'Kimsenin açıklayamadığı bir teknoloji sıçraması.'],
      peace: ['Savaşlarını bitir', 'Girdiği bütün savaşlar bugün durur, sınırlar eski hâline döner.'],
      feud: ['Nifak sok', 'Onu en olası düşmanıyla birbirine düşür.'],
      revolt: ['İsyan çıkar', 'Mutsuz bir eyalet kopar.'],
      nova: ['Yıldızı parlat', 'Burada yaşayanların çoğu ölür, komşular da zarar görür.'],
      death: ['Liderini öldür', 'Sırada kim varsa kabul görmeyebilir.'],
      seed: ['Yıldızları ver', 'Bu dünyanın halkı yeni bir güç olur.'],
      awaken: ['Mahzeni aç', 'İçeride ne varsa uyandır.'],
      blight: ['İçeri bir şey al', 'Buradan bir felaket başlat.'],
    },
    cannot: {
      golden: 'Zaten bir altın çağ yaşıyor.', tech: '', peace: 'Savaşta değil.', feud: 'Kavga edecek kimsesi yok.', revolt: 'Bölünemeyecek kadar küçük.',
      nova: 'Burada kimse yaşamıyor.', death: '', seed: 'Burayı zaten biri yönetiyor.', awaken: '', blight: 'Aynı anda tek felaket olur.',
    },
    original: 'Asıl çizgi', whatIf: (y) => `Ya öyle olmasaydı, ${y}`, forkedFrom: (n, y) => `${yearLoc(y)} ayrıldı: ${n}`, current: 'Buradasın', switchTo: 'Oraya git', remove: 'Sil', removed: 'Zaman çizgisi silindi',
    noForks: 'Herhangi bir yıla dön, bir uygarlık ya da yıldız seç ve müdahale et. Tarih orada ikiye ayrılır, sonucu karşılaştırabilirsin.',
    compareTitle: (y) => `${y} yılına gelindiğinde`, traced: (n) => `Sonraki ${n.toLocaleString('tr-TR')} olayın izi doğrudan buna çıkıyor.`, differ: (n) => `Asıl çizgide hiç yaşanmamış ${n.toLocaleString('tr-TR')} olay yaşandı.`, tracedNone: 'Şimdiye kadar bir sonucu olmadı.',
    strongest: 'En güçlü', onlyHere: 'Yalnızca burada var', onlyThere: 'Yalnızca orada var',
    newGalaxy: 'Yeni galaksi', seed: 'Tohum', seedHint: 'Aynı tohum her zaman aynı hikâyeyi anlatır.', random: 'Benim için seç', stars: 'Yıldız', civs: 'İlk uygarlıklar', mood: 'Mizaç',
    moods: { calm: 'Sakin', balanced: 'Dengeli', volatile: 'Çalkantılı', chaos: 'Kaos' },
    begin: 'Başlat', beginNote: 'Şu anki zaman çizgilerin bağlantıda saklı kalır, yeni galaksiye geçmez.',
    share: 'Paylaş', shared: 'Bağlantı kopyalandı. Açan herkes tam olarak bu tarihi görür.', shareFail: 'Kopyalanamadı. Bağlantı adres çubuğunda.',
    save: 'Dosyaya kaydet', open: 'Dosya aç', saved: 'Kaydedildi', badFile: 'Bu bir zaman çizgisi dosyası değil.', oldFile: 'Bu dosya 1. sürümden kalma. Simülasyonu artık yok, ama tohumu kullanıldı.',
    menu: 'Menü', language: 'English', languageHint: 'İngilizceye geç', help: 'Nasıl çalışır',
    posterTitle: 'Galaksiyi Kim Yönetti', posterSub: (seed) => `Bütün uygarlıkların birbirine göre gücü. Tohum: ${seed}.`, posterSave: 'Görsel olarak indir', posterHint: 'Her bant bir uygarlık. Genişliği, o yıl bütün güçteki payı.',
    skip: 'Bugüne atla', opening: 'Tarih yazılıyor',
    copyText: 'Kroniği kopyala', copiedText: 'Kronik kopyalandı',
    noGl: 'Bu tarayıcı galaksiyi 3D çizemiyor. Güç şeridi ve kronik her zamanki gibi çalışıyor.',
    helpItems: [
      ['Yakınlaşma', 'Bir yıldıza doğru kaydır, sisteminin içine düşersin. Orada her gezegen, halkının ne kadar geliştiğini gösterir. Uzaklaşırsan galaksi pek çoğundan biri olur. İçine girmek için çift tıkla.'],
      ['Gövde', 'Her yıldız bir karo. Geçmişi, yıl yıl, onu yönetenlerin renginde altında asılı duruyor. Döndürmek için sürükle, yaklaşmak için kaydır.'],
      ['Güç şeridi', 'Zamanda gezinmek için alttaki renkli bantlar boyunca sürükle. Bir bandın genişliği, o uygarlığın bütün güçteki payı.'],
      ['Nedenler', 'Her olay kendisine neyin yol açtığını bilir. Birini seç ve izini sür: iplik galaksinin içinden, yerden yere ve yıldan yıla geçer.'],
      ['Ya öyle olmasaydı', 'Herhangi bir yıla dön ve müdahale et. Tarih orada ikiye ayrılır. Zarlar iki çizgide de aynıdır, yani ne farklıysa senin yüzünden farklıdır.'],
    ],
    keys: [['Boşluk', 'Oynat ya da duraklat'], ['← →', 'On yıl geri ya da ileri'], ['Shift ← →', 'Bir yıl'], ['1 – 4', 'Hız'], ['M', 'Harita ya da gövde'], ['U', 'Evren'], ['Enter', 'Seçili yıldıza gir'], ['F', 'Olayları izle'], ['Esc', 'Kapat ya da bir adım geri']],
    scrub: 'Zaman', bandHint: 'Zamanda gezinmek için sürükle',
    level: 'Düzey', atWarNow: 'savaşta', peaceNow: 'barışta', noWars: 'Kimseyle. Şimdilik.', noAllies: 'Yok',
    concordNow: 'Mutabakat', livePowers: (n) => `${n} güç`, warsNow: (n) => (n ? `${n} savaş sürüyor` : 'savaş yok'),
    reset: 'Bütün galaksi',
  },
};
