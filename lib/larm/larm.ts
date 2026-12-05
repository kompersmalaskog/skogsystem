// LARMLOGIKEN för körvyn och skotarläget — ren och testbar. Typen avgör vad som larmar (lib/larm/grupper), ingen inställning per markering.
//
//   Röd (Fara)          larmar alltid och har INGEN "✓ Sett" (Martin 2026-10-22): varken i kortet eller i raden nertill. En fara tystnar aldrig — en knapp som inte gör något synligt
//                       lär föraren att Sett inte fungerar. Kortet försvinner först när man passerat/lämnat. En gammal kvittens på en Röd (sparad före 2026-10-22) läses men har ingen
//                       verkan: Röd behandlas som okvitterad, ligger alltid överst och sjunker aldrig.
//   Grön, Brun, Blå     larmar tills FÖRAREN kvitterat (samma innehåll). Efter det: inget ljud, inget kort, bara ring i gruppens färg när man är nära.
//   Lila, Mörk          larmar aldrig.
//   EN VARNING PER HINDER (Martin 2026-11-16, gäller före raderna nedan): allt utom Fara varnar EN gång. Har föraren tryckt Sett, eller har kortet visats
//                       och han kört därifrån (lib/larm/visat), larmar hindret inte igen. En förbjuden yta som redan är varnad ger vid nästa inkörning
//                       inget kort och inget ljud, bara den lilla raden "Du är i Hänsyn 6". Ej framkomlig är Fara och larmar alltid.
//   Förbjudna ytor      (Hänsyn, Nyckelbiotop, Fornlämning, Ej framkomlig) larmar ALLTID vid inkörning, även kvitterade —
//                       UTOM när maskinen står på en planerad väg (basväg/stickväg) genom ytan: då inget kort och inget ljud, bara raden "Passage genom Hänsyn 6"
//                       (lib/larm/passage). Av vägen men kvar i ytan → det riktiga larmet. Röd fara (Ej framkomlig) larmar alltid, väg eller inte.
//
//   Inom 40 m: symbolen och ringen lyser i gruppens färg, kort överst med namn och meter, ETT ljud.
//   Inom 15 m, bara Röd: kortet pulserar och ett andra, tydligare ljud.
//   Ingen knapp i kortet. Kortet försvinner av sig självt när man passerat eller lämnat ytan.
//   Ljudet och kortet kommer en gång per närmande. Lämnar man radien (+ marginal) och kommer tillbaka larmar det igen.
//
//   FLERA LARM SAMTIDIGT: ALLTID ETT stort kort — det viktigaste (förbjuden yta, sedan Röd, sedan övrigt; inom samma nivå närmast först).
//   Under det, i samma kort, en liten rad: ett till larm = "+ <Namn> · <kommentar>  <meter> m", två eller fler = "+N till". Aldrig flera stora kort.
//   Passerat/lämnat → nästa flyttar upp. "Sett" gäller det stora (aldrig en Röd): det sjunker till den lilla raden och nästa som inte kvitterats under den här
//   passagen flyttar upp.
//   Det stora larmets objekt PULSERAR på kartan (lib/larm/pulsKarta); objektet i "+"-raden lyser i sin färg utan att pulsera.
//
//   FARA-YTOR (brant, ej framkomlig; Martin 2026-12-01 — Giant fick ~40 kort på en brant yta när GPS:en gick in och ut över kanten): kortet och ljudet kommer EN gång vid
//                       inkörning. Sedan inte igen för samma yta förrän maskinen varit ute ur den minst 30 min (`FARAYTA_UTE_MS`). Medan maskinen är inne ligger en fast röd kant
//                       (`faraYtaInne`). Gäller bara ytor — ledningar, linjer och punktfaror (kalla symbol/linje) larmar som förut, alltid.
//
// Kvittensen gäller bara den förare som kvitterat (`forareId`). En annan förare får fullt larm.

import { FARG_VIKTIGT, GRUPPER, arTystSymbol, larmRegelFor, type FargGrupp, type LarmRegel } from './grupper';

export const NARA_M = 40;
export const MYCKET_NARA_M = 15;
/** Lämnar radien först vid radie + marginal, så GPS-brus vid kanten inte ger ett nytt ljud. */
export const HYSTERES_NARA_M = 10;
export const HYSTERES_MYCKET_NARA_M = 5;

export type LarmKalla = 'symbol' | 'linje' | 'yta';
export type Steg = 'ute' | 'nara' | 'mycket_nara';

export interface LarmObjekt {
  /** Markeringens id (Vidas geometri: `vida:<lager>:<index>`). Kvittensen är knuten till det. */
  id: string;
  kalla: LarmKalla;
  grupp: FargGrupp;
  namn: string;
  /** Hash av typ + kommentar. Ändras innehållet gäller en gammal kvittens inte längre. */
  hash: string;
  /** Yta man inte får köra in i: larmar alltid vid inkörning. */
  forbjuden?: boolean;
  /** Symbol/linje: avstånd i meter (till närmaste punkt). Ytor: null. */
  avstandM: number | null;
  /** Yta: positionen ligger inne i ytan. */
  inne?: boolean;
  /** Yta: avstånd till närmaste KANT utifrån (0 när positionen är inne). Sätts bara för en yta med Viktigt-rad (och bara när maskinen är i närheten): den larmar då vid närmande som en symbol, innan maskinen kör in. */
  kantM?: number | null;
  bearing?: number | null;
  kommentar?: string | null;
  /** Viktigt-raden (en rad, ur kartkommentar.viktigt): larmar vid närmande oavsett typ (Martin 2026-12-04) och visas överst i larmet. Bara för markeringar med en egen plats — aldrig hela traktdelen/området. */
  viktigt?: string | null;
  /** ALLA kommentarer på objektet, den senaste först (kommentar = första). Visas i larmkortet: den senaste, och "fler kommentarer" kan tryckas fram. */
  kommentarLista?: readonly string[];
  typ?: string;
  /** Förarens egna prickar (pillräknaren) och symboler han själv just satt: larmar aldrig. */
  undantagen?: boolean;
  /** Vidas tilläggsyta: brickan ur lib/ytaNamn ("Hänsyn 6") — samma namn som kartans etikett och instruktionskortet. Används i passageraden. */
  bricka?: string;
}

export interface Kvittens { hash: string; forareId: string; tid?: string }
export type KvittensKarta = ReadonlyMap<string, Kvittens>;

export interface LarmState {
  steg: Readonly<Record<string, Steg>>;
  /** Kvitterat under den här passagen (Röd och förbjudna ytor tystas inte, men raden ska ändå försvinna). Nollas när man lämnat. */
  sett: Readonly<Record<string, true>>;
}
export const TOMT_LARM: LarmState = { steg: {}, sett: {} };

/** Så länge ute ur en fara-yta innan nästa inkörning får visa kortet igen. */
export const FARAYTA_UTE_MS = 30 * 60 * 1000;
/** Per fara-yta: senast maskinen var inne (ms) och om kortet för det här besöket fortfarande får stå (ett sammanhängande besök). Hålls av anroparen mellan stegen. */
export type FaraYtaMinne = Readonly<Record<string, { senast: number; kortKvar: boolean }>>;
/** En fara-yta: Röd yta (Brant, Ej framkomlig). Ledningar och punktfaror är inga ytor. */
export const arFaraYta = (o: Pick<LarmObjekt, 'grupp' | 'kalla' | 'undantagen'>): boolean => o.kalla === 'yta' && o.grupp === 'fara' && !o.undantagen;

export interface LarmKort {
  id: string;
  kalla: LarmKalla;
  /** Symboltyp / linjetyp / yttyp / Vidas lager — ikonen i kortet hämtas ur symbolkällan med den (lib/symboler). */
  typ?: string;
  grupp: FargGrupp;
  farg: string;
  namn: string;
  /** Underrad: ytans "Du är inne i ytan …" eller markeringens kommentar. */
  text: string | null;
  /** Den senaste kommentaren (alltid, också på ytor — `text` på en yta är "Du är inne i ytan"). Visas i kortet, före målbilden. */
  kommentar: string | null;
  /** Viktigt-raden: visas ÖVERST i kortet, tydligt, före kommentaren. Null = ingen. */
  viktigt?: string | null;
  /** Alla kommentarer, den senaste först (index 0 = `kommentar`). Fler än en: "fler kommentarer" kan tryckas fram. */
  kommentarer: readonly string[];
  /** Meter som räknas ner live. Null för ytor. */
  avstandM: number | null;
  bearing: number | null;
  /** Inom 15 m (bara Röd): kortet pulserar. */
  pulserar: boolean;
  forbjuden: boolean;
  /** Föraren har inte kvitterat just det här innehållet än: första gången visar kortet den lilla målbilden. */
  okvitterad: boolean;
}

/** Det som står i den lilla raden under det stora kortet (nästa larm). */
export interface LarmNasta {
  id: string;
  kalla: LarmKalla;
  typ?: string;
  grupp: FargGrupp;
  farg: string;
  namn: string;
  /** Markeringens kommentar (symbol/linje) eller "inne i ytan" (yta). */
  text: string | null;
  /** Den senaste kommentaren, också på ytor. */
  kommentar: string | null;
  /** Viktigt-raden (står före kommentaren i den lilla raden). */
  viktigt?: string | null;
  /** Meter. Null för ytor. */
  avstandM: number | null;
}

/** Ringens roll: `stor` = det stora kortets objekt (pulserar), `nasta` = objektet i "+"-raden (lyser, pulserar inte), `ovrig` = övriga inom 40 m (som förut). */
export type RingRoll = 'stor' | 'nasta' | 'ovrig';
export interface LarmRing { id: string; kalla: LarmKalla; grupp: FargGrupp; farg: string; steg: Steg; kvitterad: boolean; roll: RingRoll }
export type LarmLjud = 'nara' | 'mycket_nara';

/** Den lilla raden "Passage genom Hänsyn 6": maskinen står på en planerad väg inne i en förbjuden yta. Inget kort, inget ljud. */
export interface LarmPassage {
  id: string; namn: string; grupp: FargGrupp; farg: string;
  /** Inte en passage på väg, utan en förbjuden yta föraren redan varnats för: samma lilla rad, texten "Du är i …". */
  sedd?: true;
}

export interface LarmUtfall {
  state: LarmState;
  kort: LarmKort | null;
  /** Resten av de larm som pågår, i rangordning (det första flyttar upp när det stora är passerat). Tom = inget under kortet. */
  fler: LarmNasta[];
  /** Den smala raden längst ner: "Sett <Namn>" — alltid för det STORA kortet. Null när ingen kvittering behövs. */
  settRad: { id: string; namn: string; farg: string } | null;
  ringar: LarmRing[];
  /** ETT ljud: det tydligaste som utlöstes i det här steget. */
  ljud: LarmLjud | null;
  /** Mönster för telefonens vibration (maskindatorn vibrerar inte — ljudet måste räcka ensamt). */
  vibration: number[] | null;
  /** Passage på planerad väg genom en förbjuden yta (den första): raden i stället för kortet. Null = ingen passage. */
  passage: LarmPassage | null;
  /** Minnet av fara-ytorna till nästa steg (bara när `nuMs` skickades in; annars tomt). */
  faraYta: FaraYtaMinne;
  /** Maskinen är inne i en fara-yta just nu (kortet har visats eller är dämpat): en fast röd kant ligger kvar så länge. */
  faraYtaInne: boolean;
}

/** Hash av typ + kommentar (djb2 → base36). */
export function innehallHash(m: { type?: string; comment?: string; viktigt?: string | null }): string {
  // Viktigt ingår bara när det finns: ett objekt utan Viktigt-rad behåller exakt sin gamla hash (gamla kvittenser gäller), en ny eller ändrad Viktigt-rad ger ett nytt larm.
  const s = `${m.type ?? ''}|${m.comment ?? ''}${m.viktigt ? `|viktigt:${m.viktigt}` : ''}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Har DEN HÄR föraren kvitterat just det här innehållet? Annan förare, annan hash eller ingen förare ger false. */
export function arKvitterad(o: Pick<LarmObjekt, 'id' | 'hash'>, kvitt: KvittensKarta, forareId: string | null): boolean {
  if (!forareId) return false;
  const k = kvitt.get(o.id);
  return !!k && k.forareId === forareId && k.hash === o.hash;
}

/**
 * Larmregeln med Viktigt inräknat: en markering med en Viktigt-rad larmar alltid vid närmande, också när typen annars aldrig gör det (Manuell fällning, Fäll utanför, Info, linjer och ytor utan grupp).
 * "Aldrig" blir "tills kvitterat" — samma regel som Natur/Kultur/Blött: EN varning per hinder, ingen Röd-nivå (Fara är redan alltid).
 */
export function effektivRegel(o: Pick<LarmObjekt, 'grupp' | 'typ' | 'kalla' | 'viktigt'>): LarmRegel {
  const regel = larmRegelFor(o);
  return regel === 'aldrig' && o.viktigt ? 'tills_kvitterat' : regel;
}

/** Färgen på kortet/ringen: gruppens egen — utom Info (mörk, syns inte på kartan) som får Viktigt-orange. */
export function larmFarg(o: Pick<LarmObjekt, 'grupp' | 'viktigt'>): string {
  return o.viktigt && o.grupp === 'info' ? FARG_VIKTIGT : GRUPPER[o.grupp].farg;
}

/** Larmar objektet (kort + ljud) givet kvitteringen? */
export function larmar(o: LarmObjekt, kvitterad: boolean): boolean {
  if (o.undantagen) return false;
  if (o.forbjuden) return true;
  const regel = effektivRegel(o);
  if (regel === 'aldrig') return false;
  if (regel === 'alltid') return true;
  return !kvitterad;
}

/** Visar objektet en ring i gruppens färg när man är nära? Alla larmgrupper, även kvitterade. */
export function harRing(o: LarmObjekt): boolean {
  return !o.undantagen && (o.forbjuden === true || effektivRegel(o) !== 'aldrig');
}

/**
 * Passage: en förbjuden yta (inte Röd fara) som maskinen är inne i medan den står på en planerad väg (`paVag`, lib/larm/passage). Ger raden i stället för kort och ljud.
 */
export function arPassage(o: LarmObjekt, paVag: boolean): boolean {
  return paVag && o.kalla === 'yta' && !!o.forbjuden && !!o.inne && !arFara(o) && !o.undantagen;
}

/** Är objektet en Röd (Fara)? En fara kvitteras aldrig: ingen Sett-rad, ingen kvittens som räknas, den tystnar inte. Ej framkomlig (Röd och förbjuden) är också en fara. */
export const arFara = (o: Pick<LarmObjekt, 'grupp'>): boolean => o.grupp === 'fara';

/** Får objektet en "Sett"-rad? Grön, Brun, Blå (och förbjudna ytor av de grupperna). Röd (Fara), Lila och Mörk: aldrig. */
export function harSettRad(o: LarmObjekt): boolean {
  return !arFara(o) && larmar({ ...o, undantagen: false }, false) && !o.undantagen;
}

/**
 * Är hindret inom larmradien just nu (med hysteresen)? Symbol/linje: avståndet. Yta: inne, eller — för en yta med Viktigt-rad — inom radien från kanten utifrån.
 * EN funktion för larmet, för kortets "kvar" och för diagnosen, så de aldrig kan säga olika.
 */
export function arNaraNu(o: Pick<LarmObjekt, 'kalla' | 'inne' | 'viktigt' | 'kantM' | 'avstandM'>, prev: Steg = 'nara'): boolean {
  if (o.kalla === 'yta') {
    if (o.inne) return true;
    return !!o.viktigt && o.kantM != null && Number.isFinite(o.kantM) && o.kantM <= (prev === 'ute' ? NARA_M : NARA_M + HYSTERES_NARA_M);
  }
  const d = o.avstandM;
  return d != null && Number.isFinite(d) && d <= (prev === 'ute' ? NARA_M : NARA_M + HYSTERES_NARA_M);
}

/** Avståndet som avgör vem som vinner det stora kortet: symbol/linje = avståndet, yta = 0 när man är inne, annars avståndet till kanten. */
export function rangAvstand(o: Pick<LarmObjekt, 'kalla' | 'inne' | 'kantM' | 'avstandM'>): number {
  if (o.kalla === 'yta') return o.inne ? 0 : (o.kantM != null && Number.isFinite(o.kantM) ? o.kantM : 0);
  return o.avstandM != null && Number.isFinite(o.avstandM) ? o.avstandM : 0;
}

function nastaSteg(o: LarmObjekt, prev: Steg): Steg {
  if (o.kalla === 'yta') return arNaraNu(o, prev) ? 'nara' : 'ute';
  const d = o.avstandM;
  if (d == null || !Number.isFinite(d)) return 'ute';
  const fara = o.grupp === 'fara';
  const nara = prev === 'ute' ? d <= NARA_M : d <= NARA_M + HYSTERES_NARA_M;
  if (!nara) return 'ute';
  if (fara && (prev === 'mycket_nara' ? d <= MYCKET_NARA_M + HYSTERES_MYCKET_NARA_M : d <= MYCKET_NARA_M)) return 'mycket_nara';
  return 'nara';
}

/** Lika avstånd (och för det som inte har Viktigt-rad): Röd före förbjuden yta före övrigt. */
function prio(o: LarmObjekt): number {
  if (o.grupp === 'fara' && !o.forbjuden) return 0;
  if (o.forbjuden) return 1;
  return 2;
}

/** Nivå i rangordningen: Röd och allt med en Viktigt-rad (nivå 0, de tävlar på avstånd), sedan förbjuden yta (1), sedan övrigt (2). */
function nivaRang(o: LarmObjekt): number {
  if ((o.grupp === 'fara' && !o.forbjuden) || o.viktigt) return 0;
  return o.forbjuden ? 1 : 2;
}

type Rangbar = { o: LarmObjekt; sett?: boolean; kvitterad?: boolean; steg?: Steg };

/** Röd inom 15 m ligger ALLTID överst. */
const arMycketNaraRod = (a: Rangbar) => a.steg === 'mycket_nara' && a.o.grupp === 'fara' && !a.o.forbjuden;

/** Allt som fått "Sett" i den här passagen får sjunka. En Röd får aldrig Sett och sjunker därför aldrig (en gammal kvittens på den räknas inte). */
const harSjunkit = (a: Rangbar) => !!a.sett;

/**
 * Rangordningen: Röd inom 15 m först (alltid), sedan det som kvitterats sist, därefter nivå och NÄRMAST först.
 * Martin 2026-12-05: "det NÄRMASTE får det stora kortet, resten +-raden — ett viktigt hinder får aldrig gömmas bakom ett som ligger längre bort".
 * Nivå 0 = Röd och allt med en Viktigt-rad: de tävlar på avstånd (en yta räknas från kanten, 0 när man är inne), så en Viktigt-yta på 30 m inte tar kortet från en Röd som ligger närmare
 * och en Röd på 30 m inte tar det från ett Viktigt-hinder på 5 m. Allt utan Viktigt-rad och utan Röd ligger kvar efter dem (förbjuden yta, sedan övrigt), som förut.
 */
export function rangordna<T extends Rangbar>(aktiva: readonly T[]): T[] {
  return [...aktiva].sort((a, b) =>
    Number(!arMycketNaraRod(a)) - Number(!arMycketNaraRod(b))
    || Number(harSjunkit(a) && !arMycketNaraRod(a)) - Number(harSjunkit(b) && !arMycketNaraRod(b))
    || nivaRang(a.o) - nivaRang(b.o)
    || rangAvstand(a.o) - rangAvstand(b.o)
    || prio(a.o) - prio(b.o));
}

function kortText(o: LarmObjekt): string | null {
  if (o.kalla !== 'yta') return o.kommentar || null;
  // Maskinen är inte inne än: ytan med Viktigt-rad larmar när den närmar sig kanten (kortet visar meter till kanten).
  if (!o.inne) return o.forbjuden ? 'Du närmar dig ytan, kör inte in' : 'Du närmar dig ytan';
  return o.forbjuden ? 'Du är inne i ytan, kör inte här' : 'Du är inne i ytan';
}

/** Meter till hindret på kortet: symbol/linje avståndet, yta bara medan maskinen är utanför (avståndet till kanten). Inne i ytan: inget tal. */
function kortAvstand(o: LarmObjekt): number | null {
  if (o.kalla === 'yta') return !o.inne && o.kantM != null && Number.isFinite(o.kantM) ? Math.round(o.kantM) : null;
  return Math.round(o.avstandM ?? 0);
}

const VIBRATION: Record<LarmLjud, number[]> = { nara: [30, 50, 30], mycket_nara: [80, 40, 80] };
const VIBRATION_YTA = [100, 50, 100];

/**
 * `visade` = objekt föraren redan varnats för EN gång (lib/larm/visat, per enhet): de räknas som kvitterade fast ingen tryckt Sett.
 * EN VARNING PER HINDER (Martin 2026-11-16: "annars blir medarbetarna sura … dom får trycka en massa gånger"): allt utom Fara varnar en gång.
 * En förbjuden yta som redan är varnad ger inget kort och inget ljud vid nästa inkörning, bara den lilla raden "Du är i Hänsyn 6". Fara larmar alltid.
 */
export function stegaLarm(inp: { objekt: readonly LarmObjekt[]; kvitt: KvittensKarta; forareId: string | null; state: LarmState; paVag?: boolean; visade?: ReadonlySet<string>; /** Klockan (ms) och fara-ytornas minne: slår på regeln "ett kort per inkörning" för fara-ytor. Utan `nuMs` gäller den inte. */ nuMs?: number; faraYta?: FaraYtaMinne }): LarmUtfall {
  const nyaSteg: Record<string, Steg> = {};
  const nyaSett: Record<string, true> = {};
  const ringar: LarmRing[] = [];
  const aktiva: { o: LarmObjekt; steg: Steg; kvitterad: boolean; sett: boolean }[] = [];
  let ljud: LarmLjud | null = null;
  let vibration: number[] | null = null;
  let passage: LarmPassage | null = null;
  // Fara-ytorna: en yta vi minns men inte är inne i just nu räknas som ute (kortet får inte stå kvar); minnet glöms först när den varit ute i 30 min.
  const nuMs = inp.nuMs;
  const faraYta: Record<string, { senast: number; kortKvar: boolean }> = {};
  let faraYtaInne = false;
  if (nuMs != null) for (const [id, r] of Object.entries(inp.faraYta ?? {})) if (nuMs - r.senast < FARAYTA_UTE_MS) faraYta[id] = { senast: r.senast, kortKvar: false };

  for (const o of inp.objekt) {
    if (o.undantagen) continue;
    // Passage på planerad väg: inget steg sparas (ytan räknas som "ute"), så kör maskinen av vägen kommer kortet och ljudet som vid en ny inkörning.
    if (arPassage(o, !!inp.paVag)) {
      passage = passage ?? { id: o.id, namn: o.bricka ?? o.namn, grupp: o.grupp, farg: larmFarg(o) };
      continue;
    }
    const prev = inp.state.steg[o.id] ?? 'ute';
    const steg = nastaSteg(o, prev);
    if (steg === 'ute') continue;                         // lämnat radien: steg och "sett" glöms, så nästa närmande larmar igen
    nyaSteg[o.id] = steg;
    // FARA-YTA: ett kort per inkörning. Nytt besök (aldrig inne, eller ute minst 30 min) och ett pågående sammanhängande besök visar kortet som vanligt;
    // en ny inkörning inom 30 min (GPS:en som hoppar över kanten) ger inget kort och inget ljud — bara den fasta kanten.
    if (nuMs != null && arFaraYta(o) && o.inne) {
      faraYtaInne = true;
      const r = inp.faraYta?.[o.id];
      const nyttBesok = !r || nuMs - r.senast >= FARAYTA_UTE_MS;
      if (nyttBesok || r.kortKvar) faraYta[o.id] = { senast: nuMs, kortKvar: true };
      else { faraYta[o.id] = { senast: nuMs, kortKvar: false }; continue; }
    }
    // En Röd kvitteras aldrig: en gammal kvittens i databasen (och ett "sett" i minnet) har ingen verkan på den.
    const fara = arFara(o);
    if (inp.state.sett[o.id] && !fara) nyaSett[o.id] = true;
    const kvitteradSjalv = !fara && arKvitterad(o, inp.kvitt, inp.forareId);
    const kvitterad = kvitteradSjalv || (!fara && !!inp.visade?.has(o.id));
    // Förbjuden yta som föraren redan varnats för: ingen ny varning, bara raden. (Sett i den här inkörningen räknas också — kortet ska inte stå kvar.)
    if (o.forbjuden && !fara && o.kalla === 'yta' && (kvitterad || inp.state.sett[o.id])) {
      // Utanför ytan (närmandet) är en redan varnad yta tyst; raden "Du är i …" gäller bara när maskinen är inne.
      if (o.inne) passage = passage ?? { id: o.id, namn: o.bricka ?? o.namn, grupp: o.grupp, farg: larmFarg(o), sedd: true };
      continue;
    }
    if (harRing(o) && o.kalla !== 'yta') ringar.push({ id: o.id, kalla: o.kalla, grupp: o.grupp, farg: larmFarg(o), steg, kvitterad, roll: 'ovrig' });
    if (!larmar(o, kvitterad)) continue;
    aktiva.push({ o, steg, kvitterad, sett: !fara && !!inp.state.sett[o.id] });
    // Ljud en gång per närmande: första gången objektet kommer in, och en gång till när Röd kommer inom 15 m.
    if (arTystSymbol(o) && !o.viktigt) continue;          // Info ("i"): kortet visas, men inget ljud och ingen vibration — utom med en Viktigt-rad, som ska höras
    if (prev === 'ute' && steg === 'nara') {
      if (ljud !== 'mycket_nara') ljud = 'nara';
      vibration = vibration ?? (o.kalla === 'yta' ? VIBRATION_YTA : VIBRATION.nara);
    }
    if (steg === 'mycket_nara' && prev !== 'mycket_nara') {
      ljud = 'mycket_nara';
      vibration = VIBRATION.mycket_nara;
    }
  }

  const rang = rangordna(aktiva);
  const vinnare = rang[0] ?? null;
  const ovriga = rang.slice(1);
  let kort: LarmKort | null = null;
  let settRad: LarmUtfall['settRad'] = null;
  if (vinnare) {
    const o = vinnare.o;
    kort = {
      id: o.id, kalla: o.kalla, typ: o.typ, grupp: o.grupp, farg: larmFarg(o), namn: o.namn,
      text: kortText(o),
      viktigt: o.viktigt || null,
      kommentar: o.kommentar || null,
      kommentarer: o.kommentarLista?.length ? o.kommentarLista : (o.kommentar ? [o.kommentar] : []),
      avstandM: kortAvstand(o),
      bearing: o.bearing ?? null,
      pulserar: vinnare.steg === 'mycket_nara',
      forbjuden: !!o.forbjuden,
      okvitterad: !vinnare.kvitterad && !vinnare.sett,
    };
  }
  // "✓ Sett <Namn>" gäller första OKVITTERADE i rangordningen som kan få Sett: det stora kortet, eller — när en Röd (utan Sett) ligger överst — första i +-raden. Röd hoppas över.
  const sett = rang.find((x) => harSettRad(x.o) && !x.kvitterad && !nyaSett[x.o.id]);
  if (sett) settRad = { id: sett.o.id, namn: sett.o.namn, farg: larmFarg(sett.o) };
  const fler: LarmNasta[] = ovriga.map(({ o }) => ({
    id: o.id, kalla: o.kalla, typ: o.typ, grupp: o.grupp, farg: larmFarg(o), namn: o.namn,
    text: o.kalla === 'yta' ? (o.inne ? 'inne i ytan' : 'intill ytan') : (o.kommentar || null),
    viktigt: o.viktigt || null,
    kommentar: o.kommentar || null,
    avstandM: kortAvstand(o),
  }));
  // Ringarnas roll: det stora kortets objekt pulserar; objektet i "+"-raden (bara när raden är en enda, namngiven) lyser utan puls; övriga som förut.
  const nastaId = fler.length === 1 ? fler[0].id : null;
  for (const r of ringar) r.roll = r.id === vinnare?.o.id ? 'stor' : r.id === nastaId ? 'nasta' : 'ovrig';
  return { state: { steg: nyaSteg, sett: nyaSett }, kort, fler, settRad, ringar, ljud, vibration, passage, faraYta, faraYtaInne };
}

/** Föraren tryckte "Sett": raden försvinner under den här passagen. Förbjudna ytor larmar ändå vidare. (Röd får aldrig Sett: `harSettRad` ger ingen rad, och stegaLarm bortser från ett sett på en Röd.) */
export function markeraSett(state: LarmState, id: string): LarmState {
  return { steg: state.steg, sett: { ...state.sett, [id]: true } };
}
