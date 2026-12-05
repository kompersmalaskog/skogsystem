// MARKÄGARE VILL … — markägarens tidskrav, REN logik för hela appen (Martin 2026-12-03).
//
// Datan är tabellen `markagare_tidskrav` (migration *_markagare_tidskrav.sql). En rad = ETT krav: vad + när.
// Den här filen säger vad ett krav BETYDER — fönstret, orden och läget (orange/rött) — så att Översikten, planeringsvyn,
// maskinkön och maskinvyn säger exakt samma sak om samma krav. Ingen vy räknar läget själv.
//
//   manad    "Gallring i februari"         fönster 1–28 feb, ska vara klart sista dagen
//   senast   "GROT senast 15 mars"          ska vara klart den dagen
//   tidigast "Slutavverkning tidigast 1 april"  får inte börja före den dagen (inget slut)
//
// LÄGET räknas, lagras aldrig (påbörjat/klart ändras när maskinerna kör, inte när någon trycker):
//   klar     kravet bockat av för hand, eller trakten har gjort det kravet gäller (fasSteg / grot_status)
//   rod      sista dagen har passerat och det är inte klart                         "Tiden gick ut 28 feb"
//   orange   inte påbörjat och det närmar sig (≤ NARA_DAGAR före dagen arbetet måste börja), eller planerarens
//            månad (objekt.ar/manad) ligger efter kravets sista dag                    "Inte påbörjat · 9 dagar kvar"
//   tyst     allt annat (pågår, långt kvar, tidigast-krav)
// Färgen bär aldrig ensam: texten säger alltid samma sak.

import { fasSteg } from '@/lib/objektVal';

/** Samma ord som objekt.typ (Martin 2026-12-03: "slutavverkning, gallring, GROT, energiklippning"). */
export type TidskravVad = 'slutavverkning' | 'gallring' | 'grot' | 'energiklippning';
export type NarTyp = 'manad' | 'senast' | 'tidigast';

/** En rad ur `markagare_tidskrav`, så som appen läser den. */
export interface Tidskrav {
  id: string;
  objekt_id: string | null;
  markagare: string | null;
  plats_text: string | null;
  lat: number | null;
  lng: number | null;
  vad: TidskravVad;
  nar_typ: NarTyp;
  /** 'YYYY-MM-DD'. manad = månadens första dag. */
  datum: string;
  anteckning: string | null;
  skapad_av: string | null;
  skapad_at: string;
  klar_at: string | null;
}

/** Det läget behöver veta om trakten (ur `objekt`). */
export interface TidskravTrakt {
  status?: string | null;
  fas?: unknown;
  typ?: string | null;
  grot_status?: string | null;
  /** Planerarens månad (helikoptern läser samma fält). */
  ar?: number | null;
  manad?: number | null;
}

export const VAD: readonly (readonly [TidskravVad, string])[] = [
  ['slutavverkning', 'Slutavverkning'], ['gallring', 'Gallring'], ['grot', 'GROT'], ['energiklippning', 'Energiklippning'],
];
export const VAD_TEXT: Record<TidskravVad, string> = Object.fromEntries(VAD) as Record<TidskravVad, string>;
/** Trakten säger vad: en slutavverkning är en slutavverkning. null = okänd typ (då väljer man själv). */
export function vadForTyp(typ: string | null | undefined): TidskravVad | null {
  const t = String(typ ?? '').trim().toLowerCase();
  return (VAD.find(([id]) => id === t)?.[0]) ?? null;
}
export const NAR: readonly (readonly [NarTyp, string])[] = [['manad', 'Under månad'], ['senast', 'Senast'], ['tidigast', 'Tidigast']];

/** Orange så här många dagar före dagen arbetet måste börja (månad: månadens första dag; senast: sista dagen). */
export const NARA_DAGAR = 14;

export const MANAD_LANG = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const MANAD_KORT = ['jan', 'feb', 'mars', 'apr', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const delar = (d: string) => { const m = ISO.exec(d); return m ? { ar: +m[1], man: +m[2], dag: +m[3] } : null; };
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (ar: number, man: number, dag: number) => `${ar}-${pad(man)}-${pad(dag)}`;
const sistaDag = (ar: number, man: number) => new Date(Date.UTC(ar, man, 0)).getUTCDate();
/** Dagar från a till b (b − a), båda 'YYYY-MM-DD'. */
export function dagarMellan(a: string, b: string): number {
  const x = delar(a); const y = delar(b); if (!x || !y) return NaN;
  return Math.round((Date.UTC(y.ar, y.man - 1, y.dag) - Date.UTC(x.ar, x.man - 1, x.dag)) / 86400000);
}

/** Ett giltigt datum i tabellens spann (samma CHECK som databasen). */
export function arRimligtDatum(d: string): boolean {
  const x = delar(d); if (!x) return false;
  if (x.ar < 2020 || x.ar > 2100 || x.man < 1 || x.man > 12 || x.dag < 1 || x.dag > sistaDag(x.ar, x.man)) return false;
  return true;
}

/** Fönstret kravet gäller: första och sista dagen (inklusive); null = öppet åt det hållet. */
export function fonster(t: Pick<Tidskrav, 'nar_typ' | 'datum'>): { fran: string | null; till: string | null } {
  const x = delar(t.datum); if (!x) return { fran: null, till: null };
  if (t.nar_typ === 'manad') return { fran: iso(x.ar, x.man, 1), till: iso(x.ar, x.man, sistaDag(x.ar, x.man)) };
  if (t.nar_typ === 'senast') return { fran: null, till: t.datum };
  return { fran: t.datum, till: null };
}

/** "15 mars", "15 mars 2028" när året inte är idags. */
export function datumText(d: string, idag: string): string {
  const x = delar(d); const i = delar(idag); if (!x) return d;
  return `${x.dag} ${MANAD_KORT[x.man - 1]}${i && i.ar === x.ar ? '' : ` ${x.ar}`}`;
}
function manadText(d: string, idag: string): string {
  const x = delar(d); const i = delar(idag); if (!x) return d;
  return `${MANAD_LANG[x.man - 1]}${i && i.ar === x.ar ? '' : ` ${x.ar}`}`;
}

/** När, i ord: "i februari", "senast 15 mars", "tidigast 1 apr". */
export function narText(t: Pick<Tidskrav, 'nar_typ' | 'datum'>, idag: string): string {
  if (t.nar_typ === 'manad') return `i ${manadText(t.datum, idag)}`;
  return `${t.nar_typ === 'senast' ? 'senast' : 'tidigast'} ${datumText(t.datum, idag)}`;
}

/** Hela kravet i en mening: "Gallring i februari", "GROT senast 15 mars". */
export function mening(t: Pick<Tidskrav, 'vad' | 'nar_typ' | 'datum'>, idag: string): string {
  return `${VAD_TEXT[t.vad]} ${narText(t, idag)}`;
}

/** Vems och var: trakten när den finns, annars det som skrevs in ("Sven Ek · Bjällerhult"). */
export function vemVar(t: Pick<Tidskrav, 'markagare' | 'plats_text'>, traktNamn: string | null): string {
  if (traktNamn) return traktNamn;
  return [t.markagare, t.plats_text].filter((s) => s && s.trim()).join(' · ') || 'Okänd markägare';
}

export type Paborjat = 'ej' | 'pagar' | 'klar';

/**
 * Har trakten gjort det kravet gäller? null = vet inte.
 *   slutavverkning/gallring → skördningen (fasSteg).
 *   GROT/energiklippning på en GROT- eller klippningstrakt → dess enda steg (skotningen/klippningen, fasSteg).
 *   GROT på en avverkningstrakt → klart när objekt.grot_status = 'skotat' (riset har inget "pågår" i datan).
 */
export function paborjat(vad: TidskravVad, o: TidskravTrakt | null | undefined): Paborjat | null {
  if (!o) return null;
  const steg = fasSteg(o);
  const st = String(o.status ?? '').trim().toLowerCase();
  const virkesTrakt = /slutavverk|gallring/i.test(String(o.typ ?? ''));
  if ((vad === 'grot' || vad === 'energiklippning') && virkesTrakt) return vad === 'grot' && o.grot_status === 'skotat' ? 'klar' : null;
  if (!steg) return st === 'pagaende' ? 'pagar' : null; // pågående utan känd fas
  const s = steg.find((x) => x.id === (vad === 'grot' || vad === 'energiklippning' ? 'skot' : 'skord'));
  if (!s) return null; // t.ex. ett gallringskrav på en GROT-trakt
  return s.lage === 'klar' ? 'klar' : s.lage === 'pagar' ? 'pagar' : 'ej';
}

export type TidskravTon = 'klar' | 'rod' | 'orange' | 'tyst';
export interface TidskravLage { ton: TidskravTon; text: string }

const dagarOrd = (n: number) => (n === 0 ? 'i dag' : n === 1 ? '1 dag kvar' : `${n} dagar kvar`);

/** Läget för ett krav idag. `o` = trakten (null när kravet inte är kopplat eller trakten inte gick att läsa). */
export function lage(t: Pick<Tidskrav, 'vad' | 'nar_typ' | 'datum' | 'klar_at'>, o: TidskravTrakt | null | undefined, idag: string): TidskravLage {
  const p = paborjat(t.vad, o);
  if (t.klar_at) return { ton: 'klar', text: 'Avbockat' };
  if (p === 'klar') return { ton: 'klar', text: 'Klart' };
  const { fran, till } = fonster(t);
  if (t.nar_typ === 'tidigast') {
    if (fran && dagarMellan(idag, fran) > 0) {
      return p === 'pagar' ? { ton: 'orange', text: `Påbörjat före ${datumText(fran, idag)}` } : { ton: 'tyst', text: `Får börja ${datumText(fran, idag)}` };
    }
    return { ton: 'tyst', text: p === 'pagar' ? 'Pågår' : 'Får börja nu' };
  }
  if (till && dagarMellan(till, idag) > 0) return { ton: 'rod', text: `${p === 'pagar' ? 'Pågår · ' : ''}Tiden gick ut ${datumText(till, idag)}` };
  if (p === 'pagar') return { ton: 'tyst', text: 'Pågår' };
  // Planerarens månad efter kravets sista dag: planen håller inte, oavsett hur långt bort det är.
  if (till && o && o.ar && o.manad) {
    const planSlut = iso(o.ar, o.manad, 1);
    if (dagarMellan(till, planSlut) > 0) return { ton: 'orange', text: `Planerad i ${manadText(planSlut, idag)} – för sent` };
  }
  const borja = t.nar_typ === 'manad' ? fran : till; // dagen arbetet senast måste vara igång
  const kvar = till ? dagarMellan(idag, till) : NaN;
  if (borja && dagarMellan(idag, borja) <= NARA_DAGAR) return { ton: 'orange', text: `${p === 'ej' ? 'Inte påbörjat · ' : ''}${dagarOrd(Math.max(0, kvar))}` };
  return { ton: 'tyst', text: p === 'ej' ? 'Inte påbörjat' : '' };
}

/** Är kravet fortfarande något att hålla koll på (inte klart, inte avbockat)? */
export const arOppet = (l: TidskravLage) => l.ton !== 'klar';

const TON_ORDNING: Record<TidskravTon, number> = { rod: 0, orange: 1, tyst: 2, klar: 3 };
/** Värsta tonen av flera (för en dag i kalendern eller menyns prick). */
export function varstaTon(toner: readonly TidskravTon[]): TidskravTon | null {
  return toner.length ? [...toner].sort((a, b) => TON_ORDNING[a] - TON_ORDNING[b])[0] : null;
}

// ---- Kalendern ------------------------------------------------------------------------------------------------------------

export interface ManadKrav { krav: Tidskrav; lage: TidskravLage; /** Dagen i månaden kravet står på; null = hela månaden. */ dag: number | null }

/** Kraven som hör till en månad: "under månad" för den månaden (hela månaden), och senast/tidigast på sin dag. Rött först, sedan dagen. */
export function manadensKrav(lista: readonly Tidskrav[], ar: number, man: number, trakt: (id: string) => TidskravTrakt | null, idag: string): ManadKrav[] {
  const ut: ManadKrav[] = [];
  for (const k of lista) {
    const x = delar(k.datum); if (!x || x.ar !== ar || x.man !== man) continue;
    ut.push({ krav: k, lage: lage(k, k.objekt_id ? trakt(k.objekt_id) : null, idag), dag: k.nar_typ === 'manad' ? null : x.dag });
  }
  return ut.sort((a, b) => TON_ORDNING[a.lage.ton] - TON_ORDNING[b.lage.ton] || (a.dag ?? 0) - (b.dag ?? 0) || a.krav.skapad_at.localeCompare(b.krav.skapad_at));
}

/** Veckorna i en månad, måndag först. null = dag i grannmånaden (tom ruta). */
export function manadsRutor(ar: number, man: number): (number | null)[][] {
  const forsta = (new Date(Date.UTC(ar, man - 1, 1)).getUTCDay() + 6) % 7; // 0 = måndag
  const dagar = sistaDag(ar, man);
  const rutor: (number | null)[] = [...Array(forsta).fill(null), ...Array.from({ length: dagar }, (_, i) => i + 1)];
  while (rutor.length % 7) rutor.push(null);
  const veckor: (number | null)[][] = [];
  for (let i = 0; i < rutor.length; i += 7) veckor.push(rutor.slice(i, i + 7));
  return veckor;
}

/** Månaden med det närmaste öppna kravet som är orange/rött, annars idags månad — kalendern öppnar där det finns något att se. */
export function startManad(lista: readonly Tidskrav[], trakt: (id: string) => TidskravTrakt | null, idag: string): { ar: number; man: number } {
  const i = delar(idag)!;
  const larm = lista.filter((k) => { const l = lage(k, k.objekt_id ? trakt(k.objekt_id) : null, idag); return l.ton === 'rod' || l.ton === 'orange'; })
    .map((k) => k.datum).sort();
  const forsta = larm.find((d) => d.slice(0, 7) >= idag.slice(0, 7)) ?? larm[larm.length - 1];
  const x = forsta ? delar(forsta) : null;
  return x ? { ar: x.ar, man: x.man } : { ar: i.ar, man: i.man };
}

// ---- Inmatningen ----------------------------------------------------------------------------------------------------------

/** Snabbvalen för "under månad": denna månad och fem till ("Dec", "Jan 2027" …). */
export function manadsVal(idag: string, antal = 6): { datum: string; text: string }[] {
  const i = delar(idag)!;
  return Array.from({ length: antal }, (_, n) => {
    const m0 = i.man - 1 + n; const ar = i.ar + Math.floor(m0 / 12); const man = (m0 % 12) + 1;
    const namn = MANAD_KORT[man - 1];
    return { datum: iso(ar, man, 1), text: `${namn[0].toUpperCase()}${namn.slice(1)}${ar === i.ar ? '' : ` ${ar}`}` };
  });
}

export interface NyttKrav {
  objekt_id: string | null;
  markagare: string | null;
  plats_text: string | null;
  vad: TidskravVad | null;
  nar_typ: NarTyp;
  datum: string | null;
  anteckning: string;
}

/** Vad som saknas innan Spara går att trycka (null = klart att spara). Samma regler som databasens CHECK. */
export function saknas(n: NyttKrav): string | null {
  if (!n.objekt_id && !(n.markagare && n.markagare.trim()) && !(n.plats_text && n.plats_text.trim())) return 'Välj trakt eller skriv markägarens namn';
  if (!n.vad) return 'Välj vad markägaren vill';
  if (!n.datum || !arRimligtDatum(n.datum)) return 'Välj när';
  if (n.nar_typ === 'manad' && !n.datum.endsWith('-01')) return 'Välj när';
  return null;
}

/** Raden som skrivs till databasen (skapad_av, skapad_at sätts av databasen). */
export function tillRad(n: NyttKrav) {
  const t = (s: string | null) => (s && s.trim() ? s.trim() : null);
  return {
    objekt_id: n.objekt_id,
    markagare: n.objekt_id ? null : t(n.markagare), // kopplad: databasen fyller i markägaren ur objektet
    plats_text: n.objekt_id ? null : t(n.plats_text),
    vad: n.vad,
    nar_typ: n.nar_typ,
    datum: n.datum,
    anteckning: t(n.anteckning),
  };
}

// ---- Sökningen ------------------------------------------------------------------------------------------------------------

export interface SokObjekt { id: string; namn: string; markagare?: string | null; vo_nummer?: string | null; status?: string | null; typ?: string | null }
export type SokTraff =
  | { typ: 'objekt'; id: string; titel: string; under: string | null; vad: TidskravVad | null }
  | { typ: 'markagare'; namn: string; plats: string | null; under: string };

const norm = (s: string) => s.toLocaleLowerCase('sv').normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * Trakter och tidigare inskrivna markägare som matchar det man skrivit. Alla ord ska träffa (namn, markägare, VO).
 * Avslutade trakter sist. Minst 2 tecken. Okopplade markägare från tidigare krav kommer med, så ett andra samtal med samma
 * markägare hamnar på samma namn.
 */
export function sok(q: string, objekt: readonly SokObjekt[], krav: readonly Tidskrav[], max = 8): SokTraff[] {
  const ord = norm(q).split(' ').filter(Boolean);
  if (norm(q).length < 2) return [];
  const traffar = (text: string) => { const n = norm(text); return ord.every((o) => n.includes(o)); };
  const obj = objekt
    .filter((o) => traffar(`${o.namn} ${o.markagare ?? ''} ${o.vo_nummer ?? ''}`))
    .sort((a, b) => Number(a.status === 'avslutat') - Number(b.status === 'avslutat') || a.namn.localeCompare(b.namn, 'sv'))
    .map((o): SokTraff => ({ typ: 'objekt', id: o.id, titel: o.namn, under: [o.markagare, o.status === 'avslutat' ? 'avslutad' : null].filter(Boolean).join(' · ') || null, vad: vadForTyp(o.typ) }));
  const sedda = new Set<string>();
  const mark: SokTraff[] = [];
  for (const k of krav) {
    if (k.objekt_id || !k.markagare) continue;
    const nyckel = norm(`${k.markagare}|${k.plats_text ?? ''}`);
    if (sedda.has(nyckel) || !traffar(`${k.markagare} ${k.plats_text ?? ''}`)) continue;
    sedda.add(nyckel);
    mark.push({ typ: 'markagare', namn: k.markagare, plats: k.plats_text, under: `${k.plats_text ? `${k.plats_text} · ` : ''}ingen trakt än` });
  }
  return [...obj, ...mark].slice(0, max);
}
