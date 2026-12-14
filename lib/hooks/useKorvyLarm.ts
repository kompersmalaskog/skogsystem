// Körvyns och skotarlägets larm: matar lib/larm med sidans markeringar och Vidas geometri, spelar ljudet, håller förarens kvitteringar.
// Allt som avgör VAD som larmar ligger i lib/larm (rena funktioner med tester); den här hooken är bara kopplingen till sidan.
'use client';

import { markerNyckel } from '../kartkommentar';
import { vidaNycklar } from '../vidaNycklar';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GpsLive } from '../gpsLive';
import { useGpsEffekt } from './useGpsLive';
import { avstandTillLinjeM } from '../larm/geo';
import { avstandTillGeom } from './useMinikarta';
import { hamtaKvittens, medKvittens, sparaKvittens } from '../larm/kvittens';

import { arKvitterad, arNaraNu, larmar, markeraSett, stegaLarm, TOMT_LARM, type KvittensKarta, type LarmKort, type LarmNasta, type LarmObjekt, type LarmPassage, type LarmRing, type LarmState } from '../larm/larm';
import { arPlaneradVag, avstandTillPlaneradVagM, stegaPaVag } from '../larm/passage';
import { skaSpelaLjud, spelaLarmLjud, type SenastLjud } from '../larm/ljud';
import type { Puls } from '../larm/pulsKarta';
import { linjeObjekt, symbolObjekt, vidaObjekt, ytaObjekt } from '../larm/objekt';
import { larmarInte } from '../egenYtaLarm';
import { sammaMur, SAMMA_MUR_TYPER, type MurBit } from '../larm/sammaMur';
import { laggTill, vyNamn } from '../fart/fartLogg';
import { lasVisat, sparaVisat, visadeNu, VISAT_EFTER_MS, type VisatKarta } from '../larm/visat';
import { arFara, type FaraYtaMinne } from '../larm/larm';
import { appSyntesMatt, larmSynlighet, matLarmRitning, type MatDok, type SynlighetIn } from '../larm/synlighet';
import { laggSett, laggVisad, nyttVisatId, patchaVisad, skickaVisatKo, VISAT_DUBBLETT_MS } from '../larm/visatKo';
import { mt } from '../fart/matt';

type LL = { lat: number; lon: number };
type Geometri = { type: 'Point' | 'LineString' | 'Polygon' | 'MultiPolygon' | 'MultiLineString' | 'MultiPoint'; coordinates: any };

/** Risa-delsträckan på en basväg räknas som Blött: in vid 12 m, ut först vid 16 m (hysteres, som förut). */
export const RISA_IN_M = 12;
export const RISA_UT_M = 16;

export interface RingMedGeometri extends LarmRing { geometri: Geometri | null }

export interface KorvyLarmIn {
  aktiv: boolean;
  /** GPS-butiken (lib/gpsLive): positionen läses med `gps.pos()` när larmet räknas — vid varje fix, utan att sidan renderas om. */
  gps: GpsLive;
  markers: readonly any[];
  svgToLatLon: (x: number, y: number) => LL;
  /** Visningsnamn för en symboltyp ("Högstubbe"). */
  typNamn: (typ?: string) => string;
  /** Symboler föraren själv just satt i den här sessionen. */
  egna: ReadonlySet<string>;
  /** Vidas geometri (FeatureCollection) för objektet. */
  vida: { features?: any[] } | null;
  /** Senaste kommentaren med namn per objekt ("Daniel: Stolpe lutar"): nyckel ur lib/vidaNycklar för Vidas objekt, `marker:<id>` för egna markeringar. Visas i larmkortet och ingår i kvittensens hash. */
  kommentarer?: Readonly<Record<string, string>>;
  /** ALLA kommentarer per nyckel, den senaste först: larmkortet visar den senaste och låter föraren trycka fram resten. */
  kommentarLista?: Readonly<Record<string, readonly string[]>>;
  /** Viktigt-raden per nyckel (`viktigtPerNyckel`: `marker:<id>` för egna markeringar, lib/vidaNycklar för Vidas objekt). Ett objekt med en Viktigt-rad larmar vid närmande oavsett typ. */
  viktigt?: ReadonlyMap<string, string>;
  objektId: string | null;
  /** Den RIKTIGA inloggade föraren (kvitteringen skrivs under hens id; en simulerad förare kan inte spara). */
  forare: { id: string; namn: string | null } | null;
  db: { from: (tabell: string) => any };
  ljudCtx: () => AudioContext | null;
  /** Testläget (/maskin?som=): kvitteringen gäller bara i minnet, ingenting skrivs i databasen. */
  torr?: boolean;
  /** Maskinen som kör (enhetens maskin): sparas på varje visat larm, så uppföljningen kan visa maskinen också när föraren inte är inloggad som sig själv. */
  maskinId?: string | null;
  /** Minifönstrets läge just nu (sparas på varje visat larm: syntes det för föraren?). Utan den räknas kartan ligga i stora fönstret. */
  synlighet?: () => SynlighetIn;
  /** Dokumentet där larmet ritas (minifönstrets om kartan ligger där, annars huvudfönstrets): sidan mäter där efter ritningen om larmraden och ramen finns (larm_visat.app_syntes). */
  matDok?: () => MatDok | null;
}

export interface KorvyLarmUt {
  kort: LarmKort | null;
  /** Resten av larmen (det första flyttar upp när det stora är passerat): "+ Namn …" eller "+N till". */
  fler: LarmNasta[];
  /** Det stora larmets objekt — pulserar på kartan. Linjer: hela linjen (sidan klipper sträckan närmast maskinen, lib/larm/pulsKarta). */
  puls: Puls | null;
  settRad: { id: string; namn: string; farg: string } | null;
  ringar: RingMedGeometri[];
  /** Maskinen står på en planerad väg inne i en förbjuden yta: den lilla raden "Passage genom Hänsyn 6" (inget kort, inget ljud). Se lib/larm/passage. */
  passage: LarmPassage | null;
  /** Larmets senaste objektlista (avstånd, "inne", geometri) — minikartans varningar läser SAMMA lista som larmet. Ingen omrendering: läs vid behov. */
  larmNu: () => { objekt: ReadonlyMap<string, LarmObjekt>; geom: ReadonlyMap<string, Geometri> };
  /** Råa avståndet (m) till ett larmobjekt just nu — för kortets egen uppdatering (lib/larm/avstandSteg). */
  avstandNu: (id: string) => number | null;
  kvittera: () => void;
  /** Maskinen är inne i en fara-yta (brant, ej framkomlig): en fast röd kant ligger kvar så länge (kortet visas bara en gång per inkörning, lib/larm/larm). */
  faraYtaInne: boolean;
}

/** Hur länge efter att ett larm visats sidan mäter om raden och ramen ritades (React ska hinna committa) — innan kön skickas. */
export const MAT_EFTER_MS = 600;

const punkt = (ll: LL): [number, number] => [ll.lon, ll.lat];

/**
 * Larm till den tysta loggen (fart_logg, som GPS-händelserna): 'larm:visat' när ett kort kommer upp och 'larm:sett' när föraren trycker Sett.
 * Så går det att se i efterhand om ett kvitterat larm kom tillbaka (Stefan 2026-11-16: "jag har sett men det kom ändå"). Ett fel här får aldrig röra larmet.
 */
function loggaLarm(handelse: 'visat' | 'sett' | 'ritad', detalj: Record<string, string | number | null>): void {
  try { laggTill({ slag: 'anrop', namn: `larm:${handelse}`, ms: 0, vy: typeof window !== 'undefined' ? vyNamn(window.location?.pathname ?? '/') : '/', detalj }); } catch { /* */ }
}

/**
 * DIAGNOS (fart_logg 'larm:hinder'): för varje hinder med en Viktigt-rad inom 50 m (eller en yta maskinen är inne i) — vad larmet beslutade och varför. En rad per ändrat beslut, inte per GPS-fix.
 * beslut: 'kort' (det stora kortet), 'fler' (raden "+ Namn" under ett annat kort), 'tyst' (inget kort) med orsak: kvitterad | varnad (redan visat, EN varning per hinder) | undantagen | regel (larmar inte).
 * Så går det att läsa i efterhand varför ett Viktigt-larm inte kom (Martin 2026-12-04: "inget larmkort visas"), också i testläget.
 */
/** Avståndet i loggen: symbol/linje avståndet, yta avståndet till kanten (0 när maskinen är inne). */
function loggAvstand(o: LarmObjekt): number | null {
  const d = o.kalla === 'yta' ? (o.inne ? 0 : o.kantM) : o.avstandM;
  return d != null && Number.isFinite(d) ? Math.round(d) : null;
}

function loggaHinder(inp: KorvyLarmIn, objekt: readonly LarmObjekt[], r: ReturnType<typeof stegaLarm>, minne: Map<string, string>, kvitt: KvittensKarta, visade: ReadonlySet<string>): void {
  try {
    const nara = new Set<string>();
    for (const o of objekt) {
      if (!o.viktigt) continue;
      const nu = arNaraNu(o);
      if (!nu) { minne.delete(o.id); continue; }
      nara.add(o.id);
      const beslut = r.kort?.id === o.id ? 'kort' : r.fler.some((f) => f.id === o.id) ? 'fler'
        : o.undantagen ? 'tyst:undantagen' : visade.has(o.id) ? 'tyst:varnad' : arKvitterad(o, kvitt, inp.forare?.id ?? null) ? 'tyst:kvitterad' : !larmar(o, false) ? 'tyst:regel' : 'tyst:okand';
      if (minne.get(o.id) === beslut) continue;
      minne.set(o.id, beslut);
      laggTill({ slag: 'anrop', namn: 'larm:hinder', ms: 0, vy: typeof window !== 'undefined' ? vyNamn(window.location?.pathname ?? '/') : '/', detalj: { id: o.id, typ: o.typ ?? null, kalla: o.kalla, avstand: loggAvstand(o), lage: o.kalla === 'yta' ? (o.inne ? 'inne' : 'ute') : null, beslut, stor: r.kort?.id ?? null, torr: inp.torr ? 1 : 0 } });
    }
    for (const id of Array.from(minne.keys())) if (!nara.has(id)) minne.delete(id);
  } catch { /* diagnosen får aldrig röra larmet */ }
}

/** Nyckel för larmets synliga resultat (utan geometrin). Två lika nycklar = samma kort, samma ringar, samma passage. */
function larmUtNyckel(u: { kort: LarmKort | null; fler: LarmNasta[]; settRad: KorvyLarmUt['settRad']; puls: Puls | null; ringar: RingMedGeometri[]; passage: LarmPassage | null; faraYtaInne: boolean }): string {
  try {
    // Meterna på kortet ingår INTE: kortet räknar och visar dem själv (lib/larm/avstandSteg), så ett nytt avstånd väcker inte sidan.
    return JSON.stringify([u.kort ? { ...u.kort, avstandM: null } : null, u.fler.map((f) => ({ ...f, avstandM: null })), u.settRad, u.puls ? [u.puls.id, u.puls.farg] : null, u.ringar.map(({ geometri: _g, ...r }) => r), u.passage, u.faraYtaInne]);
  } catch { return String(Math.random()); }   // kan inte jämföras → räkna som ändrat
}

export function useKorvyLarm(inp: KorvyLarmIn): KorvyLarmUt {
  const [ut, setUt] = useState<{ kort: LarmKort | null; fler: LarmNasta[]; puls: Puls | null; settRad: KorvyLarmUt['settRad']; ringar: RingMedGeometri[]; passage: LarmPassage | null; faraYtaInne: boolean }>({ kort: null, fler: [], puls: null, settRad: null, ringar: [], passage: null, faraYtaInne: false });
  const senastLjudRef = useRef<SenastLjud | null>(null);
  const senastUtRef = useRef<{ nyckel: string; markers: readonly any[]; vida: unknown } | null>(null);
  // "Sett" ska ge nästa larm direkt, inte först vid nästa GPS-punkt.
  const [settVersion, setSettVersion] = useState(0);
  const stateRef = useRef<LarmState>(TOMT_LARM);
  const kvittRef = useRef<KvittensKarta>(new Map());
  const risaInneRef = useRef<Set<string>>(new Set());
  // På planerad väg (basväg/stickväg), med hysteres: på vid 7 m, av vid 11 m (lib/larm/passage).
  const paVagRef = useRef(false);
  const senastRef = useRef<{ objekt: Map<string, LarmObjekt>; geom: Map<string, Geometri> }>({ objekt: new Map(), geom: new Map() });
  // Stenmursbitar som hänger ihop är EN mur (lib/larm/sammaMur): ett Sett gäller hela kedjan.
  const kedjorRef = useRef<Map<string, string[]>>(new Map());
  const visatKortRef = useRef<string | null>(null);
  // FARA-YTOR: ett kort per inkörning (lib/larm/larm). Minnet följer objektet och föraren, inte GPS-tappet.
  const faraYtaRef = useRef<FaraYtaMinne>({});
  // "Larm visade": id på den senaste sparade visningen per markör (Sett hamnar på den) och när markören senast loggades (dubblettskydd).
  const visadIdRef = useRef<Map<string, string>>(new Map());
  const visadTidRef = useRef<Map<string, number>>(new Map());
  // EN VARNING PER HINDER (lib/larm/visat): hinder föraren redan varnats för, och korten som visas just nu (id → när de kom upp).
  const visatRef = useRef<VisatKarta>({});
  const uppeRef = useRef<Map<string, { hash: string; sedan: number; forbjuden: boolean }>>(new Map());
  const visatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // DIAGNOS: vad larmet beslutade om varje hinder med en Viktigt-rad som maskinen närmar sig (id → senaste loggade beslut), så loggen inte fylls av samma rad vid varje GPS-fix.
  const hinderLoggRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    uppeRef.current = new Map();
    faraYtaRef.current = {};
    visadIdRef.current = new Map();
    visadTidRef.current = new Map();
    visatRef.current = inp.objektId && inp.forare?.id && !inp.torr ? lasVisat(inp.objektId, inp.forare.id) : {};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inp.objektId, inp.forare?.id]);
  useEffect(() => () => { if (visatTimerRef.current) clearTimeout(visatTimerRef.current); }, []);
  /** Hindret (och resten av samma mur) räknas som varnat. Testläget minns bara i minnet. */
  const markeraVisat = useCallback((id: string) => {
    const i = inpRef.current;
    const ny = { ...visatRef.current };
    for (const x of kedjorRef.current.get(id) ?? [id]) { const o = senastRef.current.objekt.get(x); if (o && !arFara(o)) ny[x] = o.hash; }
    visatRef.current = ny;
    if (i.objektId && i.forare?.id && !i.torr) sparaVisat(i.objektId, i.forare.id, ny);
  }, []);
  const inpRef = useRef(inp);
  inpRef.current = inp;

  /** Sparar att ett larmkort visades (förare, maskin, objekt, markör, typ, avstånd, tid) — med eller utan Sett. Ett fel här rör aldrig larmet. */
  const lasMini = (i: KorvyLarmIn): SynlighetIn => { try { return i.synlighet?.() ?? { miniOppen: false, kartaIMini: false }; } catch { return { miniOppen: false, kartaIMini: false }; } };
  const sparaVisad = useCallback((kort: LarmKort, ko: LarmObjekt | undefined, nuMs: number) => {
    const i = inpRef.current;
    if (i.torr || !i.forare?.id || !i.objektId) return;
    const sist = visadTidRef.current.get(kort.id);
    if (sist != null && nuMs - sist < VISAT_DUBBLETT_MS) return;
    visadTidRef.current.set(kort.id, nuMs);
    try {
      const id = nyttVisatId();
      visadIdRef.current.set(kort.id, id);
      const synl = larmSynlighet(lasMini(i));
      laggVisad({
        id, objekt_id: i.objektId, marker_id: kort.id, forare_id: i.forare.id, forare_namn: i.forare.namn ?? null, maskin_id: i.maskinId ?? null,
        marker_type: ko?.typ ?? kort.typ ?? null, marker_name: kort.namn, grupp: kort.grupp,
        avstand_m: kort.avstandM != null ? Math.round(kort.avstandM) : null, okvitterad: kort.okvitterad, visad_at: new Date(nuMs).toISOString(),
        ...synl,
      });
      // Mät EFTER att sidan hunnit rita (Martin 2026-12-14): fanns larmraden och ramen i dokumentet där larmet ritas, och syns det dokumentet? Sedan skickas kön.
      setTimeout(() => {
        try {
          const matt = matLarmRitning(i.matDok?.() ?? null, synl.karta_i_mini);
          patchaVisad(id, { ...matt, app_syntes: appSyntesMatt(synl, matt) });
          loggaLarm('ritad', { id: kort.id, grupp: kort.grupp, i_mini: synl.karta_i_mini ? 1 : 0, dok_synligt: matt.dokument_synligt == null ? null : matt.dokument_synligt ? 1 : 0, rad: matt.rad_ritad == null ? null : matt.rad_ritad ? 1 : 0, ram: matt.ram_ritad == null ? null : matt.ram_ritad ? 1 : 0 });
        } catch { /* mätningen får aldrig röra larmet */ }
        void skickaVisatKo(i.db).catch(() => { /* kön ligger kvar */ });
      }, MAT_EFTER_MS);
    } catch { /* */ }
  }, []);

  // Kön med visade larm skickas när appen öppnas, när nätet kommer tillbaka och med jämna mellanrum (testläget skriver ingenting).
  useEffect(() => {
    if (inp.torr) return;
    const skicka = () => { void skickaVisatKo(inpRef.current.db).catch(() => { /* kön ligger kvar */ }); };
    skicka();
    const t = setInterval(skicka, 60_000);
    if (typeof window !== 'undefined') window.addEventListener('online', skicka);
    return () => { clearInterval(t); if (typeof window !== 'undefined') window.removeEventListener('online', skicka); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inp.torr]);

  // Förarens kvitteringar på objektet. Ett läsfel ger fullt larm (hellre för mycket än för lite).
  const [kvittVersion, setKvittVersion] = useState(0);
  useEffect(() => {
    kvittRef.current = new Map();
    if (!inp.objektId || !inp.forare?.id) { setKvittVersion((v) => v + 1); return; }
    let avbruten = false;
    hamtaKvittens(inp.db, inp.objektId, inp.forare.id).then(({ karta, fel }) => {
      if (avbruten) return;
      if (fel) console.error('[Körvy larm] kvittens, läsning:', fel);
      kvittRef.current = karta;
      setKvittVersion((v) => v + 1);
    });
    return () => { avbruten = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inp.objektId, inp.forare?.id]);

  useGpsEffekt(inp.gps, mt('larm', () => {
    const pos = inp.gps.pos();
    if (!inp.aktiv || !pos) {
      stateRef.current = TOMT_LARM;
      risaInneRef.current = new Set();
      paVagRef.current = false;
      senastUtRef.current = null;
      setUt((u) => (u.kort || u.settRad || u.ringar.length || u.puls || u.passage || u.faraYtaInne ? { kort: null, fler: [], puls: null, settRad: null, ringar: [], passage: null, faraYtaInne: false } : u));
      return;
    }
    const objekt: LarmObjekt[] = [];
    const geom = new Map<string, Geometri>();
    const risaNu = new Set<string>();
    const medLista = (o: LarmObjekt, nyckel: string | undefined): LarmObjekt => {
      const l = nyckel ? inp.kommentarLista?.[nyckel] : undefined;
      return l && l.length ? { ...o, kommentarLista: l } : o;
    };
    const vagar: LL[][] = [];
    const murar: MurBit[] = [];

    for (const m of inp.markers) {
      // Larmkortets kommentar: den senaste med namn ("Daniel: Stolpe lutar"); finns ingen ny kommentar gäller markeringens äldre kommentarfält.
      const kommentar: string | undefined = inp.kommentarer?.[markerNyckel(m.id)] ?? m.comment;
      const viktigt = inp.viktigt?.get(markerNyckel(m.id)) ?? null;
      if (m.isMarker && typeof m.x === 'number' && typeof m.y === 'number') {
        const ll = inp.svgToLatLon(m.x, m.y);
        const o = symbolObjekt({ id: m.id, type: m.type, comment: kommentar, viktigt, lat: ll.lat, lon: ll.lon }, inp.typNamn(m.type), pos, inp.egna.has(String(m.id)));
        objekt.push(medLista(o, markerNyckel(m.id)));
        geom.set(o.id, { type: 'Point', coordinates: punkt(ll) });
      } else if (m.isLine && m.path?.length > 1) {
        const ring = m.path.map((p: any) => inp.svgToLatLon(p.x, p.y));
        if (arPlaneradVag(m.lineType)) vagar.push(ring);
        const o = linjeObjekt({ id: m.id, lineType: m.lineType, comment: kommentar, viktigt, koordinater: ring }, pos);
        if (o) { objekt.push(medLista(o, markerNyckel(m.id))); geom.set(o.id, { type: 'LineString', coordinates: ring.map(punkt) }); if (SAMMA_MUR_TYPER.has(m.lineType)) murar.push({ id: o.id, typ: m.lineType, hash: o.hash, koordinater: ring }); }
        if (m.lineType === 'mainRoad' && m.risaPath?.length > 1) {
          const rp: LL[] = m.risaPath.map((p: any) => inp.svgToLatLon(p.x, p.y));
          const id = 'risa-' + m.id;
          const d = avstandTillLinjeM(pos, rp);
          const inne = d <= (risaInneRef.current.has(id) ? RISA_UT_M : RISA_IN_M);
          if (inne) risaNu.add(id);
          const y = ytaObjekt({ id, zoneType: 'wet', comment: '', ring: [] }, pos, inne);
          if (y) { objekt.push({ ...y, namn: 'Risa' }); geom.set(id, { type: 'LineString', coordinates: rp.map(punkt) }); }
        }
      } else if (m.isZone && m.path?.length > 2 && !larmarInte(m)) {   // "Larma inte" (lib/egenYtaLarm): ytan larmar inte
        const ring: LL[] = m.path.map((p: any) => inp.svgToLatLon(p.x, p.y));
        const o = ytaObjekt({ id: m.id, zoneType: m.zoneType, comment: kommentar, viktigt, ring }, pos);
        if (o) { objekt.push(medLista(o, markerNyckel(m.id))); geom.set(o.id, { type: 'Polygon', coordinates: [[...ring.map(punkt), punkt(ring[0])]] }); }
      }
    }
    risaInneRef.current = risaNu;

    const vidaFeatures = inp.vida?.features ?? [];
    const vidaNyckelLista = vidaNycklar(vidaFeatures);
    for (const o of vidaObjekt(inp.vida, pos, undefined, inp.kommentarer, inp.viktigt)) {
      const i = Number(o.id.split(':').pop());
      objekt.push(medLista(o, vidaNyckelLista[i] ?? undefined));
      const g = vidaFeatures[i]?.geometry;
      if (g) geom.set(o.id, g);
    }

    senastRef.current = { objekt: new Map(objekt.map((o) => [o.id, o])), geom };
    kedjorRef.current = murar.length > 1 ? sammaMur(murar) : new Map();
    paVagRef.current = stegaPaVag(paVagRef.current, avstandTillPlaneradVagM(pos, vagar));
    // Kort som stått uppe i VISAT_EFTER_MS, eller som maskinen kört ifrån, är varnade — FÖRE stegningen, så att de inte larmar en gång till i samma steg.
    const nuMs = Date.now();
    for (const [id, u] of Array.from(uppeRef.current)) {
      const o = objekt.find((x) => x.id === id);
      const kvar = !!o && arNaraNu(o);
      // En förbjuden yta står kvar som kort så länge maskinen är inne första gången; övriga hinder släpper efter en halv minut.
      if (!kvar || (!u.forbjuden && nuMs - u.sedan >= VISAT_EFTER_MS)) { markeraVisat(id); uppeRef.current.delete(id); }
    }
    const visadeFore = visadeNu(visatRef.current, objekt);
    const r = stegaLarm({ objekt, kvitt: kvittRef.current, forareId: inp.forare?.id ?? null, state: stateRef.current, paVag: paVagRef.current, visade: visadeFore, nuMs, faraYta: faraYtaRef.current });
    stateRef.current = r.state;
    faraYtaRef.current = r.faraYta;
    // TESTLÄGET (/maskin?som=): "en varning per hinder" och Uppfattat gäller bara medan maskinen är kvar i närheten. Lämnar den radien glöms de, så nästa närmande larmar igen —
    // annars blir varje upprepad provkörning tyst tills sidan laddas om (testläget minns bara i minnet, och kvittenser och visade larm skrivs aldrig). Riktig körning rörs inte.
    if (inp.torr) {
      let ny: VisatKarta | null = null;
      for (const id of Object.keys(visatRef.current)) if (!r.state.steg[id]) { ny = ny ?? { ...visatRef.current }; delete ny[id]; }
      if (ny) visatRef.current = ny;
      // Samma för Uppfattat: en kvittens (i minnet, eller läst ur databasen) gäller bara medan maskinen är kvar — annars tystar ett enda tryck hindret för resten av provsessionen.
      if (Array.from(kvittRef.current.keys()).some((id) => !r.state.steg[id])) kvittRef.current = new Map(Array.from(kvittRef.current).filter(([id]) => !!r.state.steg[id]));
    }
    loggaHinder(inp, objekt, r, hinderLoggRef.current, kvittRef.current, visadeFore);
    // Det stora kortet har nu visats: börja räkna. (Fara räknas aldrig — den larmar alltid.)
    if (r.kort && r.kort.okvitterad && r.kort.grupp !== 'fara' && !uppeRef.current.has(r.kort.id)) {
      const ko = objekt.find((x) => x.id === r.kort!.id);
      if (ko) uppeRef.current.set(ko.id, { hash: ko.hash, sedan: nuMs, forbjuden: !!ko.forbjuden });
      if (ko && !ko.forbjuden) {
        if (visatTimerRef.current) clearTimeout(visatTimerRef.current);
        visatTimerRef.current = setTimeout(() => setSettVersion((v) => v + 1), VISAT_EFTER_MS + 50);
      }
    }
    // Ett ljud per ny sak, men flera nya inom ~2 s ger bara ett (ett starkare får ersätta ett svagare).
    const nu = Date.now();
    if (r.ljud && skaSpelaLjud(r.ljud, nu, senastLjudRef.current)) {
      spelaLarmLjud(inp.ljudCtx(), r.ljud);
      senastLjudRef.current = { tid: nu, ljud: r.ljud };
      if (r.vibration && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(r.vibration);
    }
    if ((r.kort?.id ?? null) !== visatKortRef.current) {
      visatKortRef.current = r.kort?.id ?? null;
      if (r.kort) {
        const ko = senastRef.current.objekt.get(r.kort.id);
        loggaLarm('visat', { id: r.kort.id, typ: ko?.typ ?? null, grupp: ko?.grupp ?? null, okvitterad: r.kort.okvitterad ? 1 : 0, avstand: ko ? loggAvstand(ko) : null });
        sparaVisad(r.kort, ko, nuMs);
      }
    }
    const stor = r.kort ? geom.get(r.kort.id) : null;
    const nyUt = {
      kort: r.kort, fler: r.fler, settRad: r.settRad,
      puls: r.kort && stor ? { id: r.kort.id, farg: r.kort.farg, geometri: stor } : null,
      ringar: r.ringar.map((x) => ({ ...x, geometri: geom.get(x.id) ?? null })),
      passage: r.passage,
      faraYtaInne: r.faraYtaInne,
    };
    // En GPS-fix får bara väcka sidan när larmets SYNLIGA resultat ändrats (ett kort dyker upp/försvinner, avståndet på kortet, en ring, passagen). Utan larm i närheten är resultatet tomt
    // och identiskt fix efter fix → ingen rendering. Geometrin jämförs via markeringarna/Vidas data den kommer ur (ändras de räknas allt om).
    const nyckel = larmUtNyckel(nyUt);
    const sist = senastUtRef.current;
    if (sist && sist.nyckel === nyckel && sist.markers === inp.markers && sist.vida === inp.vida) return;
    senastUtRef.current = { nyckel, markers: inp.markers, vida: inp.vida };
    setUt(nyUt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [inp.aktiv, inp.markers, inp.vida, inp.kommentarer, inp.kommentarLista, inp.viktigt, inp.forare?.id, kvittVersion, settVersion]);

  const kvittera = useCallback(() => {
    const i = inpRef.current;
    const rad = ut.settRad;
    if (!rad) return;
    const o = senastRef.current.objekt.get(rad.id);
    if (!o) return;
    const tid = new Date().toISOString();
    // Hela muren: biten föraren står vid och de bitar som hänger ihop med den (lib/larm/sammaMur). Annars bara det ena objektet.
    const kedja = (kedjorRef.current.get(rad.id) ?? [rad.id]).map((id) => senastRef.current.objekt.get(id)).filter((x): x is LarmObjekt => !!x);
    for (const x of kedja) stateRef.current = markeraSett(stateRef.current, x.id);
    markeraVisat(rad.id); uppeRef.current.delete(rad.id);
    setUt((u) => (u.settRad?.id === rad.id ? { ...u, settRad: null } : u));
    setSettVersion((v) => v + 1);
    loggaLarm('sett', { id: rad.id, typ: o.typ ?? null, grupp: o.grupp, bitar: kedja.length });
    const visadId = visadIdRef.current.get(rad.id);
    if (visadId && !i.torr) { try { laggSett(visadId, tid); void skickaVisatKo(i.db).catch(() => { /* kön ligger kvar */ }); } catch { /* */ } }
    if (!i.forare || !i.objektId) return;
    for (const x of kedja) kvittRef.current = medKvittens(kvittRef.current, x.id, { hash: x.hash, forareId: i.forare.id, tid });
    if (i.torr) return;   // testläget skriver inget i databasen
    for (const x of kedja) {
      void sparaKvittens(i.db, {
        objektId: i.objektId, markerId: x.id, forareId: i.forare.id, forareNamn: i.forare.namn,
        typ: x.typ ?? null, namn: x.namn, grupp: x.grupp, hash: x.hash,
      }).then((fel) => { if (fel) console.error('[Körvy larm] kvittens, sparning:', fel); });
    }
  }, [ut.settRad, markeraVisat]);

  const larmNu = useCallback(() => senastRef.current, []);
  // Det råa avståndet (m) till ett larmobjekt just nu, för kortets egen uppdatering. En yta har inget avstånd (kortet säger "Du är inne i ytan").
  const avstandNu = useCallback((id: string): number | null => {
    const pos = inpRef.current.gps.pos();
    const n = senastRef.current;
    const o = n.objekt.get(id);
    if (!pos || !o || (o.kalla === 'yta' && (o.inne || !o.viktigt))) return null;   // en yta har bara ett avstånd när den närmas utifrån (Viktigt-rad): till kanten
    const g = n.geom.get(id);
    const d = g ? avstandTillGeom(pos, g) : (o.avstandM ?? Infinity);
    return Number.isFinite(d) ? d : null;
  }, []);
  return { kort: ut.kort, fler: ut.fler, puls: ut.puls, settRad: ut.settRad, ringar: ut.ringar, passage: ut.passage, faraYtaInne: ut.faraYtaInne, kvittera, larmNu, avstandNu };
}

