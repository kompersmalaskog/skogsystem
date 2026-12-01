import { FARG } from './design/tokens';
import { TJOCKLEK_FAKTOR, arStandardTjocklek, type SparTjocklek } from './korsparTjocklek';

// HYTTSPÅRENS RITSTIL — en källa för körvyns lager (egen/hist/andras) OCH planeringsvyns lager (planspar-*).
//
// Apple-Maps-look: färgad kärna + LJUS casing (vit) som lyfter linjen från busig bakgrund (raster, gränser, basvägar). Casing ~2,5 px bredare än linjen.
// Zoom-interpolerad bredd (Martin: 2 px @ z13, 4 px @ z15, 6 px @ z17) med floors vid låg/hög zoom så bredden aldrig extrapolerar till noll/negativt.
// ABSOLUTA rollfärger (Martin): skotare = turkos, skördare = lila — SAMMA i alla vyer, oberoende av vem som tittar.
//
// SKÖRDARENS LINJE (Martin 2026-10-08): jämn bredd ~3 px, full färg, ALLA dagar och i alla lager. Skotaren följer stråken — den måste vara lika tydlig
// vare sig man ser den som eget spår (skördar-körvyn), tidigare dagar, den andres spår (skotar-körvyn, där den förut tonades ned till 55 %) eller i
// planeringsvyn. Skotarens linje är OFÖRÄNDRAD (zoom-bredd, eget spår 0,95 / den andres 0,55).

export const HYTTSPAR_CASING_COLOR = '#ffffff';
export const HYTTSPAR_LINE_WIDTH: any = ['interpolate', ['linear'], ['zoom'], 11, 1.5, 13, 2, 15, 4, 17, 6, 19, 8];
export const HYTTSPAR_CASING_WIDTH: any = ['interpolate', ['linear'], ['zoom'], 11, 4, 13, 4.5, 15, 6.5, 17, 8.5, 19, 10.5];
// Historiken (tidigare dagars eget-spår i körvyn) något smalare + dämpad casing-opacitet.
export const HYTTSPAR_HIST_LINE_WIDTH: any = ['interpolate', ['linear'], ['zoom'], 11, 1, 13, 1.5, 15, 3, 17, 4.5, 19, 6];
export const HYTTSPAR_HIST_CASING_WIDTH: any = ['interpolate', ['linear'], ['zoom'], 11, 3, 13, 3.5, 15, 5, 17, 6.5, 19, 8];

// Skotaren turkos (Martin 2026-10-29): grönt krockade med granhögarna och hänsynsytornas gröna kant; turkos är ledig i kartans färgspråk.
export const ROLLFARG_SKOTARE = '#64d2ff';
export const ROLLFARG_SKORDARE = '#bf5af2';
export const rollFarg = (roll: 'skordare' | 'skotare' | null | undefined): string =>
  roll === 'skotare' ? ROLLFARG_SKOTARE : ROLLFARG_SKORDARE;

/** Skördarens linje: jämn bredd (px), full opacitet. Casing +2,5 px (samma som resten av appens hyttspår), ljus. */
export const SKORDARSPAR_LINJE_BREDD = 3;
export const SKORDARSPAR_LINJE_OPACITET = 1;
export const SKORDARSPAR_CASING_BREDD = 5.5;
export const SKORDARSPAR_CASING_OPACITET = 0.8;

export type SparRoll = 'skordare' | 'skotare';
/** egen = dagens eget spår (live) · hist = eget spår tidigare dagar · andras = den andra maskinens spår (körvy) · plan = planeringsvyns lager */
export type SparArt = 'egen' | 'hist' | 'andras' | 'plan';

export interface SparStil {
  farg: string;
  linjeBredd: any; linjeOpacitet: number;
  casingBredd: any; casingOpacitet: number;
}

/** Stilen för en rolls spår i ett lager. Skördare: samma jämna 3 px full färg överallt. Skotare: som förut. */
export function sparStil(roll: SparRoll, art: SparArt): SparStil {
  if (roll === 'skordare') {
    return {
      farg: ROLLFARG_SKORDARE,
      linjeBredd: SKORDARSPAR_LINJE_BREDD, linjeOpacitet: SKORDARSPAR_LINJE_OPACITET,
      casingBredd: SKORDARSPAR_CASING_BREDD, casingOpacitet: SKORDARSPAR_CASING_OPACITET,
    };
  }
  const farg = ROLLFARG_SKOTARE;
  switch (art) {
    case 'hist': return { farg, linjeBredd: HYTTSPAR_HIST_LINE_WIDTH, linjeOpacitet: 0.95, casingBredd: HYTTSPAR_HIST_CASING_WIDTH, casingOpacitet: 0.45 };
    case 'andras': return { farg, linjeBredd: HYTTSPAR_LINE_WIDTH, linjeOpacitet: 0.55, casingBredd: HYTTSPAR_CASING_WIDTH, casingOpacitet: 0.5 };
    case 'egen':
    case 'plan':
    default: return { farg, linjeBredd: HYTTSPAR_LINE_WIDTH, linjeOpacitet: 0.95, casingBredd: HYTTSPAR_CASING_WIDTH, casingOpacitet: 0.8 };
  }
}

// ── SPÅREN PÅ PLANERINGSKARTAN (Martin 2026-10-26 dämpade, 2026-10-27 för svaga → tydligare) ─────────────────────────────────────────────────────────
// Spåren är underlag, men de får inte bli grå och döda mot flygfotot: rollernas egna färger (ROLLFARG_*: skördare lila, skotare turkos), 3 px skördare och 2,5 px skotare,
// dagens spår med opacitet ~0,9, och en smal mörk kant under (som vägarna, VAG_KANT_FARG) så linjen bär mot både flygfoto och vit karta. Många passeringar blir ändå
// tätare, inte klumpigare, eftersom linjen är tunn. Äldre dagar bleknar med åldern (`alder`, dagar sedan spåret kördes, sätts på featuren av den som läser raderna) men
// golvet är högt (~0,45) så en vecka gammalt spår fortfarande syns. Lagerordningen är orörd: spår under vägar, linjer och symboler (lib/lagerOrdning).
// ROLLFARG_* är rollernas identitetsfärger överallt (Uppföljning, objektkartan, A4-rapporten) — spåret använder dem nu också. `SPAR_DAMPAD_FARG` (de dämpade nyanserna från
// 2026-10-26) används inte längre av kartan och finns kvar bara som referens i testet.
export const SPAR_DAMPAD_FARG: Readonly<Record<SparRoll, string>> = { skordare: '#b093c9', skotare: '#7fae8d' };
/** Efter så här många dagar har ett spår bleknat helt ner till sin lägsta opacitet. */
export const SPAR_BLEKNA_DAGAR = 14;
/** Den smala mörka kanten under spåret — samma som vägarnas (lib/kartstil VAG_KANT_FARG; testet håller dem lika). */
export const SPAR_KANT_FARG = 'rgba(0,0,0,0.9)';
/** Kanten sticker ut en pixel på vardera sidan om linjen. */
export const SPAR_KANT_EXTRA_PX = 2;

export interface DampatSpar {
  farg: string;
  /** Linjebredd i px: ett uttryck på zoom som är tunt på översiktsnivå och 3 (skördare) / 2,5 (skotare) när man arbetar nära. */
  bredd: any[];
  /** Ett tal, eller (för tidigare dagar) ett uttryck på featurens `alder`. */
  opacitet: number | any[];
  /** Den mörka kanten under linjen: färg, bredd (linjen + 2 px) och opacitet (som linjens, något svagare) — syns först när man zoomat in (SPAR_KANT_FRAN_ZOOM). */
  kantFarg: string;
  kantBredd: any[];
  kantOpacitet: any[];
}

/**
 * Tunna spår på översiktsnivå (Martin 2026-10-27: inne i trakten ska flygfotot synas i full skärpa). Spårens bredd är pixlar, inte meter — på översiktsnivå
 * betyder en fast bredd att många passeringar tillsammans täcker trakten och gråar ner fotot, så linjen tunnas ut med zoom och den mörka kanten (som gör
 * linjen läsbar mot ljus mark) kommer först när man är nära nog att se enskilda spår.
 */
export const SPAR_ZOOM_FRAN = 13;       // under så här: tunnast
export const SPAR_ZOOM_TILL = 17;       // från så här: full bredd
export const SPAR_KANT_FRAN_ZOOM = 15.5;   // under så här: ingen kant alls
export const SPAR_KANT_FULL_ZOOM = 17;     // från så här: full kant
const sparBredd = (full: number): any[] => ['interpolate', ['linear'], ['zoom'], SPAR_ZOOM_FRAN, 1, 15, Math.max(1, full - 0.5), SPAR_ZOOM_TILL, full];
/** Kantens bredd: linjens + 2 px, på samma zoomsteg. */
const sparKantBredd = (full: number): any[] => ['interpolate', ['linear'], ['zoom'], SPAR_ZOOM_FRAN, 1 + SPAR_KANT_EXTRA_PX, 15, Math.max(1, full - 0.5) + SPAR_KANT_EXTRA_PX, SPAR_ZOOM_TILL, full + SPAR_KANT_EXTRA_PX];
/** Opaciteten på kanten: 0 på översiktsnivå, sedan upp till `op` (tal eller uttryck på `alder`). */
const sparKantOp = (op: number | any[]): any[] => ['interpolate', ['linear'], ['zoom'], SPAR_KANT_FRAN_ZOOM, 0, SPAR_KANT_FULL_ZOOM, op];

/** Opaciteten för ett spår som är `idag` (alder 0) och bleknar till `aldst` efter SPAR_BLEKNA_DAGAR dagar. Utan `alder` på featuren räknas den som dagens. */
export function sparBlekning(idag: number, aldst: number): any[] {
  return ['interpolate', ['linear'], ['coalesce', ['to-number', ['get', 'alder']], 0], 0, idag, SPAR_BLEKNA_DAGAR, aldst];
}

/**
 * Stilen för en rolls spår i ett lager.
 *   skördare: 3 px, dagens 0,9 (planering/den andres 0,9 → 0,45 efter 14 dagar, historik 0,85 → 0,45)
 *   skotare : 2,5 px, samma värden
 * Eget spår idag (live) är alltid dagens värde. Kanten är linjen + 2 px i VAG_KANT_FARG med 80 % av linjens opacitet.
 */
/** Skördarens spår: bredd (px vid full zoom) och hur mycket av den vanliga styrkan de får. */
export const SKORDARSPAR_BREDD = 1.8;
export const SKORDARSPAR_STYRKA = 0.85;   // tunna men tydliga (bild H–K): bredden gör dem lugna, inte svagheten

export function dampatSpar(roll: SparRoll, art: SparArt): DampatSpar {
  const farg = roll === 'skordare' ? STRAK_FARG : ROLLFARG_SKOTARE;
  // Skördarens spår tunna och svagare (Martin 2026-11-06: "vi prova"): stråken syns för skotaren men tar inte över kartan.
  const sk = roll === 'skordare';
  const full = sk ? SKORDARSPAR_BREDD : 2.5;
  const f = sk ? SKORDARSPAR_STYRKA : 1;
  const ut = (opacitet: number | any[], kantOpacitet: number | any[]): DampatSpar => ({ farg, bredd: sparBredd(full), opacitet, kantFarg: SPAR_KANT_FARG, kantBredd: sparKantBredd(full), kantOpacitet: sparKantOp(kantOpacitet) });
  // Ingen blekning med åldern (Martin 2026-11-11: "spåren ska inte tonas ner"): ett gammalt spår är lika starkt som dagens. `aldst` ignoreras.
  const blek = (idag: number, _aldst: number) => ut(idag * f, idag * 0.8 * f);
  switch (art) {
    case 'hist': return blek(0.85, 0.45);
    case 'andras':
    case 'plan': return blek(0.9, 0.45);
    default: return ut(0.9 * f, 0.72 * f);
  }
}

// ── SKOTARLÄGET (Martin 2026-11-01): skotarens eget spår ser ut som skördarens — heldraget, samma bredd — skördarens lite svagare ──────────────
/** Skotarens streck i skotarläget: inget (heldraget, "så det ser ut som ett spår, samma på skördaren"). */
export const SKOTARSPAR_STRECK: readonly number[] | null = null;
/** Skotarens spårband i skotarläget: tydligt redan på översiktsnivå och bredare än vägarna (basvägen ~4–6 px) när man är nära. */
export const SKOTARSPAR_BAND_BREDD: readonly any[] = ['interpolate', ['linear'], ['zoom'], 13, 2, 15, 5, 17, 8, 19, 11];
export const SKOTARSPAR_BAND_KANT: readonly any[] = ['interpolate', ['linear'], ['zoom'], 13, 4, 15, 7, 17, 10, 19, 13];
/** Skördarens spår i skotarläget får så här mycket av sin vanliga opacitet. */
export const SKORDARSPAR_SVAGARE = 1;   // Martin 2026-11-11: lila lika starkt överallt — också i skotarläget

export interface SkotarlageSpar extends DampatSpar { streck: readonly number[] | null }

/**
 * Stilen i skotarläget: skotarens eget spår (idag och tidigare dagar) får skördarens bredd (3 px) och opacitet men behåller sin turkos och är heldraget;
 * skördarens spår (den andres) är som vanligt men svagare. Allt annat är `dampatSpar`.
 */
export function skotarlageSpar(roll: SparRoll, art: SparArt): SkotarlageSpar {
  if (roll === 'skotare' && (art === 'egen' || art === 'hist')) {
    // Ett BAND, inte en tråd (Martin 2026-11-01, Skälviken: "jag har ju kört där i 4 dagar"): skotaren kör på basvägen och stickvägarna, och
    // vägarna ligger över spåren (lib/lagerOrdning) — en linje lika smal som vägen försvann under den. Bandet är bredare än vägen så den
    // körda vägen ligger i turkos, och historiken bleknar inte (de senaste dagarnas skotning är det skotaren behöver se).
    return {
      farg: ROLLFARG_SKOTARE,
      bredd: SKOTARSPAR_BAND_BREDD as any[],
      opacitet: art === 'egen' ? 0.9 : 0.75,
      kantFarg: SPAR_KANT_FARG,
      kantBredd: SKOTARSPAR_BAND_KANT as any[],
      kantOpacitet: ['interpolate', ['linear'], ['zoom'], SPAR_KANT_FRAN_ZOOM, 0, SPAR_KANT_FULL_ZOOM, art === 'egen' ? 0.7 : 0.55],
      streck: SKOTARSPAR_STRECK,
    };
  }
  const s = dampatSpar(roll, art);
  if (roll === 'skordare' && art === 'andras') {
    const svag = (op: number | any[]): number | any[] => typeof op === 'number' ? op * SKORDARSPAR_SVAGARE : ['*', SKORDARSPAR_SVAGARE, op];
    // Kanten är ett zoom-uttryck: faktorn läggs i stoppen (MapLibre kräver zoom överst — ['*', k, zoom-uttryck] avvisas och lagret behöll förra värdet).
    const kz = s.kantOpacitet as any[];
    const kant = Array.isArray(kz) && kz[0] === 'interpolate' ? [...kz.slice(0, 3), ...kz.slice(3).map((v, i) => (i % 2 === 1 ? svag(v) : v))] : svag(kz as any);
    return { ...s, opacitet: svag(s.opacitet), kantOpacitet: kant as any[], streck: null };
  }
  return { ...s, streck: null };
}

// ── KÖRSPÅREN SOM SVAR (Martin 2026-11-04, lib/korsparKlart) ─────────────────────────────────────────────────────────────────────────────────────────
// En regel som ett barn förstår: LILA = där skördaren körde (alltid, tydligt, aldrig nedtonat), och en VIT MITTLINJE i stråket = skotaren på det här jobbet har
// kört här (som mittlinjen på en väg). Skotaren ritas inte som en egen linje på kartan — den kör i skördarens stråk, och blått betyder vatten.
// På ett GROT-jobb är det GROT-skotaren som ger mittlinjen; samma regel. Det som är kvar att skota visas av produktionshögarna, inte av linjerna.
// ROLLFARG_SKOTARE finns kvar i diagram och listor med teckenförklaring. dampatSpar/skotarlageSpar för skotaren används inte av kartan längre.
/**
 * KÖRSPÅREN SOM BAND I METER (Martin 2026-11-21): bredden följer verkligheten — maskinens bredd, ca 4 m — i stället för en fast pixelbredd.
 * Utzoomat är bandet en smal linje (golv), inzoomat är det exakt så brett som maskinen (px = meter × 2^zoom / (78 271,5 · cos lat)).
 * MapLibre interpolerar exponentiellt med bas 2 mellan två stopp som har samma förhållande (v22 = v15 · 2^7), vilket ger EXAKT den skalan.
 * Kring Småland (56–57,5°N) är cos lat 0,545–0,554 — vi räknar med 56,5° (fel under 2 %).
 */
export const BAND_LAT = 56.5;
export const BAND_BREDD_M = 4;        // skördarens och skotarens band: ungefär maskinens bredd
export const BAND_KANT_M = 7;         // den mjuka ytterkanten (hela bredden), svagare än bandet
export const BAND_KANT_SUDD_M = 4;    // hur mjuk den är (line-blur, i meter)
export const MITTLINJE_M = 0.8;       // den vita mittlinjen: en femtedel av bandet
export const BAND_FRAN_ZOOM = 15;     // från så här är bredden exakt meter; under är den en smal linje
const M_PER_PX_Z0 = 78_271.517;       // meter per pixel vid zoom 0 (512 px-rutor) på ekvatorn

/** px vid zoom `z` för `m` meter på latituden `lat`. */
export const meterTillPx = (m: number, z: number, lat: number = BAND_LAT): number => (m * 2 ** z) / (M_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180));

/** Linjebredd (px) som uttryck på zoom: golv `golvPx` utzoomat, exakt `m` meter från zoom 15. Stoppen stiger strikt — MapLibre kräver det. */
export function meterBredd(m: number, golvPx = 1): any[] {
  const p15 = Math.max(meterTillPx(m, BAND_FRAN_ZOOM), golvPx * 1.5);
  return ['interpolate', ['exponential', 2], ['zoom'], 11, golvPx, 13, Math.min(p15 * 0.9, Math.max(golvPx * 1.2, meterTillPx(m, 13))), BAND_FRAN_ZOOM, p15, 22, p15 * 2 ** (22 - BAND_FRAN_ZOOM)];
}

/** Skördarens band: lila, och lila lika starkt alla dagar (Martin 2026-11-11). */
export const STRAK_FARG = ROLLFARG_SKORDARE;
export const STRAK_KLAR_FARG = ROLLFARG_SKORDARE;
export const STRAK_KLAR_STYRKA = 1;
/** Skotaren där skördaren inte kört: eget ljust band (vitt) — samma bredd och mjukhet som skördarens. Ingen ny färg. */
export const UTE_FARG = FARG.text;
export const BAND_OPACITET = 0.9;
export const UTE_OPACITET = 0.85;
export const BAND_KANT_OPACITET = 0.45;
/** Filtret som avgör var bandet är skotarens egna: featurens `ute` (lib/korsparKlart delaUtanfor). */
export const UTE_FILTER: readonly any[] = ['==', ['get', 'ute'], true];
/** Mittlinjen: VIT, ca 1 m (Martin 2026-11-11), ritas där skotaren kört i skördarens band. */
export const MITTLINJE_FARG = FARG.text;
export const MITTLINJE_BREDD: readonly any[] = meterBredd(MITTLINJE_M, 0.6);
export const MITTLINJE_OPACITET = 1;
/** Filtret som avgör var mittlinjen ritas: bitar av skördarens band där skotaren varit (lib/korsparKlart delaKlart sätter `klar`). */
export const MITTLINJE_FILTER: readonly any[] = ['==', ['get', 'klar'], true];

export interface SparPaint { farg: any; bredd: any; opacitet: any; kantFarg: any; kantBredd: any; kantOpacitet: any; kantSudd: any; streck: readonly number[] | null }

const farger = (skordare: string, ute: string): any => ['case', UTE_FILTER, ute, skordare];

/**
 * Kartans stil för körspåren, EN för alla lager (körvyns egen/hist/andras och planeringens planspar-*): ett band i meter, lila för skördaren och
 * vitt där skotaren kört utanför skördarens stråk (featurens `ute`), med en mjuk svagare ytterkant (kanten = det som förut var den mörka casingen).
 * Dagens, tidigare dagars och den andres spår är lika starka — ingen nedtoning med ålder. `art` och `skotarlage` finns kvar i signaturen men ändrar inget.
 */
export function kartSpar(_art: SparArt = 'plan', _skotarlage = false, tjocklek?: SparTjocklek | null): SparPaint {
  // Standard (ingen tjocklek, eller Mellan på båda) är EXAKT de gamla uttrycken — planeringsvyn och övriga kartor skickar aldrig något tredje argument.
  const tj = arStandardTjocklek(tjocklek) ? null : tjocklek!;
  return {
    farg: farger(STRAK_FARG, UTE_FARG),
    bredd: tj ? bandPerRoll(BAND_BREDD_M, 1, tj) : meterBredd(BAND_BREDD_M, 1),
    opacitet: ['case', UTE_FILTER, UTE_OPACITET, BAND_OPACITET],
    kantFarg: farger(STRAK_FARG, UTE_FARG),
    kantBredd: tj ? bandPerRoll(BAND_KANT_M, 1.5, tj) : meterBredd(BAND_KANT_M, 1.5),
    kantOpacitet: BAND_KANT_OPACITET,
    kantSudd: tj ? bandPerRoll(BAND_KANT_SUDD_M, 0.5, tj) : meterBredd(BAND_KANT_SUDD_M, 0.5),
    streck: null,
  };
}

/**
 * Bandets bredd med förarens tjocklek per roll (lib/korsparTjocklek): skördarens band (lila) och skotarens band (`ute`) får var sin faktor.
 * `zoom` får bara stå överst, så de två breddernas stopp sätts ihop stopp för stopp med ett `case` på featurens `ute` i UTDATA — samma struktur som meterBredd.
 */
export function bandPerRoll(m: number, golvPx: number, tj: SparTjocklek): any[] {
  const a = meterBredd(m * TJOCKLEK_FAKTOR[tj.skordare], golvPx);
  const b = meterBredd(m * TJOCKLEK_FAKTOR[tj.skotare], golvPx);
  const ut: any[] = a.slice(0, 3);
  for (let i = 3; i < a.length; i += 2) ut.push(a[i], ['case', UTE_FILTER, b[i + 1], a[i + 1]]);
  return ut;
}

/** Den vita mittlinjen är skotarens spår: dess bredd följer skotarens tjocklek. Mellan = MITTLINJE_BREDD (som förut). */
export function mittBredd(tj?: SparTjocklek | null): any[] {
  if (!tj || tj.skotare === 'mellan') return MITTLINJE_BREDD as any[];
  // Golvet skalas med: mittlinjen är så smal att det vanliga golvet (0,6 px) annars ligger över den tunna bredden och valet inte syns.
  const f = TJOCKLEK_FAKTOR[tj.skotare];
  return meterBredd(MITTLINJE_M * f, 0.6 * f);
}
