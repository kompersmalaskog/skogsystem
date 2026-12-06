'use client';
// ── Översikt v2 (SLUTLIG) — kartan ÄR hela sidan ──────────────────────────────
// Skördare: nästa = förmannens kö (numrerad rutt 1→2). Skotare: automatiskt, roll-
// filtrerat. Förare landar på egen maskin, ser Nu + 1 + 2. Förman: hela flottan,
// tryck maskin = kön som rutt, tryck objekt = lägg i kö. Ringar = väntar. Zoom styr
// täthet. Inga flikar, inget filter, inga inställningar. Ljus förarkarta, mörka chip.
// Alla km = ORS-vägavstånd eller "–". Rör inte gamla /oversikt eller planeringen.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { avslutaObjekt } from '@/lib/avslutaObjekt';
import { useCurrentMedarbetare } from '@/lib/CurrentMedarbetareContext';
import { maskinVisningsnamn } from '@/lib/maskinNamn';
import { buildForarkartaStyle, FORARKARTA_ATTRIBUTION } from './forarkarta-stil';
import type { OversiktObjekt, Maskin, MaskinKoItem } from './oversikt-types';
import { STATUS_AKTIV, STATUS_AVSLUTADE } from './oversikt-types';
import { dagarSedan, type PlatsForslag } from '../maskinflytt/senastePlats';
import { hamtaMaskinPlatser } from '../maskinflytt/maskinPlatser';
import { paBackenKvar } from '@/lib/skotat';
import { hamtaSkordMapV2, type SkordAggV2 } from './skord-data';
import { beraknaForslag, arSkotare, maskinAktiv, tomtForslag, markeraOkanda, koNamn, arGrotKo, type MaskinForslag, type MaskinRad, type MaskinTyp, type KoPost } from './nasta-v2';
import { arbetsLage } from './lage';
import { koLaget } from './ko-regler';
import { barighetText, telHref } from './objekt-info';
import { LasFelBanner, LASFEL_KO, LASFEL_SKORD, LASFEL_POS, LASFEL_POS_DELVIS, LASFEL_GROT, KO_OKAND_TEXT, SKORD_OKAND_TEXT, POS_OKAND_TEXT, POS_NU_TEXT, TEL_OKAND_TEXT, grotDoltText } from './las-fel-banner';
import { TOMT_LAGE, VARNING_LADDAR, VARNING_LASFEL, lasVarningar, objektAttLasaForst, slaIhop, varningarAttLasa, varningFor, type VarningsLage, type VarningsSvar } from './markeringar-las';
import { medTidsgrans, TIDSGRANS_KARN, TIDSGRANS_SEKUNDAR } from './tidsgrans';
import { KO_LASFEL, KO_SPARFEL, flyttaKoVerifierat, laggIKoVerifierat, lasKo, skapaKoKedja, skrivOrdningVerifierat, taBortKoVerifierat, toastText, type KoSvar } from './ko-skriv';
import { arIos, forstaNamn, maskinOrd, rensaObjektnamn, smsHref, smsText, type MaskinOrd } from './sms';
import { hamtaGrotRaw } from '@/lib/grotvy/hamta';
import { byggGrotLista, grotKordaObjektIds, grotSnartAntal, grotVantandeObjektIds, medDimPatch, type GrotRad, type GrotRaw, type GrotSkrivning } from '@/lib/grotvy/lista';
import { arGrotUnderlagTillforlitligt, koRaderAttRensa, raderaKoRader } from '@/lib/grotvy/ko';
import { avstandText } from '@/lib/grotvy/format';
import { bradskandeFor, type Bradskande } from '@/lib/grotvy/kartprick';
import { narmasteVag } from '@/lib/grotvy/avstand';
import { sparaFalt } from '@/lib/redigering/objektRouter';
import GrotListaArk, { ARK_ANDEL, type ArkLage } from './GrotLista';
import GrotObjektArk, { type ArkKo, type ArkSkotare } from './GrotObjektArk';
import { useGrotVagAvstand } from './grot-avstand';
import { KNAPP, KNAPP_LITEN, SheetBas, Grabber, VarningLista, SvgRing } from './ark-delar';
import { MinPlan } from './MinPlan';
import { MaskinerRad, MaskinKort } from './MaskinerLista';
import { maskinKort, maskinRader, maskinStatus, sammanfattning, skyltText, type MaskinIn } from './maskinLage';
import { kortNamn, kortaNamn } from './kortNamn';
import { trakterGrupper } from './trakterLista';
import { TrakterPanel, KartMeny, KartMenyKnapp, TRAKTER_SIDOKOLUMN_FRAN_PX } from './TrakterPanel';
import { TidskravInmatning, TidskravPanel, TidskravSektion, TidskravKravArk } from './Tidskrav';
import { LovatSida } from './LovatSida';
import { OverblickSida } from './OverblickSida';
import { byggOverblick } from '@/lib/overblick/vy';
import { lasFramsteg } from '@/lib/overblick/las';
import { lage as tidskravLage, startManad as tidskravStart, type Tidskrav, type TidskravTrakt } from '@/lib/tidskrav/tidskrav';
import { lasTidskrav, skapaTidskrav, bockaTidskrav, kopplaTidskrav, taBortTidskrav, andraTidskrav } from '@/lib/tidskrav/data';
import { tidskravDokument } from '@/lib/tidskrav/a4';
import { grotDokument, RIS_TITEL } from '@/lib/grotvy/a4';
import { GrotSida } from './GrotSida';
import PdfForhandsvisning from '@/app/helikopter/_components/PdfForhandsvisning';
import { analysAllaOrd, analysKortOrd, analysRader, lasTraktAnalys } from './traktanalys';
import { listRad } from '@/lib/traktAnalys/markning';
import { FARG, TYP, AVSTAND, RADIE, FONT, TNUM, INAKTIV, designCss, KNAPP as TOKEN_KNAPP, KOLUMN } from '@/lib/design/tokens';
import { navigeringsMal, navigeringsUrl, type NavObjekt } from '@/lib/navigera';

declare global { interface Window { maplibregl: any } }

const CHIP_BG = 'rgba(28,28,30,0.94)';
const GRAY_LINE = 'rgba(72,72,74,0.95)';
const LIT_LINE = FARG.kort;
const GRAY_DOT = FARG.text3;
const THRESHOLD_ZOOM = 11; // < detta = översikt (bara maskiner + pågående + ringar); ≥ = allt
const TOAST_MS = 4000;      // hur länge toasten (en kö-sparning som felade efter att arket stängts) står kvar

const fmt = (n: number) => Math.round(n).toLocaleString('sv-SE');
function kortDatum(d: string | null): string {
  if (!d) return '';
  return new Date(d.length <= 10 ? `${d}T00:00:00` : d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
}
function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, r = (x: number) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
async function fetchAllRows<T>(query: () => any): Promise<T[]> {
  const PAGE = 1000; const all: T[] = []; let offset = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data, error } = await query().range(offset, offset + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
    offset += PAGE;
  }
  return all;
}
/** Telefonnumren till Ring-knappen: medarbetare med en maskin. */
const lasTelefoner = () => supabase.from('medarbetare').select('maskin_id, telefon, roll, namn').not('maskin_id', 'is', null);
/** ORS-vägavstånd via /api/routing. Bara source cache/ors räknas; annars null → "–". Aldrig fågelväg. */
async function vagKm(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<number | null> {
  try {
    const r = await fetch(`/api/routing?fromLat=${from.lat}&fromLng=${from.lng}&toLat=${to.lat}&toLng=${to.lng}`);
    const j = await r.json();
    return (typeof j.km === 'number' && (j.source === 'cache' || j.source === 'ors')) ? j.km : null;
  } catch { return null; }
}
export type Rutt = { km: number | null; geom: [number, number][] | null };
/** Vägrutt (km + ORS-geometri) via /api/routing?withGeometry=1. km knyts till geometrin: finns ingen
 *  geometri (ORS-miss/fallback) → km null OCH geom null, så kartans siffra och linje ALLTID stämmer. */
async function vagRutt(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<Rutt> {
  try {
    const r = await fetch(`/api/routing?fromLat=${from.lat}&fromLng=${from.lng}&toLat=${to.lat}&toLng=${to.lng}&withGeometry=1`);
    const j = await r.json();
    const geom: [number, number][] | null = Array.isArray(j.geometry) ? j.geometry : null;
    if (!geom) console.warn(`[oversikt-v2] ingen väggeometri ${from.lat.toFixed(3)},${from.lng.toFixed(3)}→${to.lat.toFixed(3)},${to.lng.toFixed(3)}: ${j.orsError ?? j.source}`); // skäl i konsolen
    return { km: geom && typeof j.km === 'number' ? j.km : null, geom };
  } catch { return { km: null, geom: null }; }
}

const harMaskin = (o: OversiktObjekt) => !!((o as any).skordare_maskin_id || (o as any).skotare_maskin_id);

// Prick/ring per objekt. form:'ring' = väntar (planerad OCH otilldelad). 'fill' = fylld.
// utzoom = visas även utzoomad. Utzoomat göms BARA avslutade → allt annat (pågår/planerad/kö/ring) = true.
// namnbar = får namn-etikett vid inzoomning (pågår/planerad/väntar). Avslutade aldrig.
// halo = vit ytterkant + mörk kontur för att lyfta från ljus topografi (ej avslutade).
// etikett = GROT-läget, trakt MED markägarens datum (lib/grotvy/kartprick): en liten skylt bredvid pricken som syns på
// ALLA zoomnivåer (namnet först från z11) och en kraftigare vit halo. Utan etikett är pricken som förut.
interface DotDesc { form: 'ring' | 'fill'; color: string; opacity: number; size: number; utzoom: boolean; namnbar: boolean; halo: boolean; etikett?: { text: string; farg: string } }
// iKo = objektet ligger i någon maskins maskin_ko → räknas som tilldelat (grå prick, aldrig ring).
// grot = trakten väntar på GROT (lib/grotvy): 'vantar' = en avslutad trakt som ändå ska besökas behåller sin bleka
// prick (fast opacitet, ingen 180-dagarsgräns); 'oppen' = GROT-arket är öppet → pricken syns på alla zoomnivåer
// och i GROT-färg, så man ser vilka trakter listan handlar om och kan flyga dit.
const GROT_PRICK: DotDesc = { form: 'fill', color: FARG.diagram2, opacity: 1, size: 16, utzoom: true, namnbar: true, halo: true };
// Brådskande GROT-prick: större (20 px), MÖRKARE orange än GROT_PRICK, röd när markägarens datum har passerat. Orange-nyansen är
// en egen konstant (ingen token): Martins beställning 2026-10-04 — byt här om nyansen ska justeras. Etikettens text är token-färg.
const GROT_BRADSKANDE = FARG.orangeMork; // brådskande GROT: ett steg allvarligare än orange (token, inte en egen nyans)
function bradskandePrick(b: Bradskande): DotDesc {
  const forsenad = b.typ === 'forsenad';
  return { form: 'fill', color: forsenad ? FARG.rod : GROT_BRADSKANDE, opacity: 1, size: 20, utzoom: true, namnbar: true, halo: true, etikett: { text: b.text, farg: forsenad ? FARG.rod : FARG.orange } };
}
function dotDesc(o: OversiktObjekt, iKo: boolean, grot: false | 'vantar' | 'oppen' = false): DotDesc | null {
  if (STATUS_AKTIV.includes(o.status)) return { form: 'fill', color: FARG.gron, opacity: 1, size: 18, utzoom: true, namnbar: true, halo: true }; // pågår = grön
  if (o.status === 'planerad') {
    return (harMaskin(o) || iKo)
      ? { form: 'fill', color: GRAY_DOT, opacity: 0.95, size: 16, utzoom: true, namnbar: true, halo: true }  // tilldelad (maskin el. kö) = grå, syns även utzoomat
      : { form: 'ring', color: GRAY_DOT, opacity: 1, size: 18, utzoom: true, namnbar: true, halo: true };  // väntar = ihålig ring
  }
  if (o.status === 'oplanerad') {
    // Ingen har klarplanerat den än — syns på kartan (aldrig borta), men som blek ring: inte "klar att köra".
    return { form: 'ring', color: GRAY_DOT, opacity: 0.5, size: 16, utzoom: false, namnbar: true, halo: false };
  }
  if (STATUS_AVSLUTADE.includes(o.status)) {
    if (grot === 'oppen') return GROT_PRICK;
    if (grot) return { form: 'fill', color: GRAY_DOT, opacity: 0.42, size: 13, utzoom: false, namnbar: false, halo: false }; // GROT väntar: samma bleka prick, bleknar inte bort
    const d = (o as any).avslutad_timestamp || o.faktisk_slut || null;
    if (!d) return null;
    const age = dagarSedan(d);
    if (age > 180) return null;
    return { form: 'fill', color: GRAY_DOT, opacity: Math.max(0.1, 0.42 - (age / 180) * 0.32), size: 13, utzoom: false, namnbar: false, halo: false }; // avslutad, bleknar — orörd
  }
  return null;
}

const nastaAv = (f: MaskinForslag) => f.ko[0]?.objekt ?? null;
// En rad i '+ Lägg till objekt'-väljaren. koMaskinNamn = maskin av SAMMA roll som redan har objektet i kön (spärr: raden går
// inte att välja). koInfo = maskin av ANNAN roll som har det i kön (bara info — en skotare får lägga det en skördare har i
// kön, och tvärtom).
type LaggKand = { id: string; namn: string; atgard: string; m3: number | null; lat: number; lng: number; koMaskinNamn: string | null; koInfo: string | null };
// Routing-ORIGO: står maskinen på ett känt objekt → rutta från OBJEKTETS koordinat (stabil, nära väg),
// inte stam-GPS:en mitt i beståndet. Markören står kvar på f.koordinat. Fallback: positionen.
function ruttStart(f: MaskinForslag): { lat: number; lng: number } | null {
  const o = f.nuObjekt;
  if (o && o.lat != null && o.lng != null) return { lat: o.lat, lng: o.lng };
  return f.koordinat ?? null;
}
// Utgångspunkt för avstånden i '+ Lägg till objekt'. Maskinens läge — och saknar maskinen position (t.ex. en skotare som aldrig
// skickar filer) räknas avstånden från det FÖRSTA köobjektet. Finns inte ens det: ingen utgångspunkt, raderna visar '–'.
function laggStart(f: MaskinForslag): { lat: number; lng: number } | null {
  const lage = ruttStart(f); if (lage) return lage;
  const forsta = f.ko.find((p) => p.kalla === 'ko' && p.objekt.lat != null && p.objekt.lng != null);
  return forsta ? { lat: forsta.objekt.lat!, lng: forsta.objekt.lng! } : null;
}

export default function OversiktV2Page() {
  const { medarbetare, loading: rollLaddar } = useCurrentMedarbetare();

  const [objekt, setObjekt] = useState<OversiktObjekt[]>([]);
  const [maskiner, setMaskiner] = useState<Maskin[]>([]);
  const [maskinKo, setMaskinKo] = useState<MaskinKoItem[]>([]);
  // Faror och hänsyn per objekt (markeringar-las.ts): läst (ok, kan vara tomt = "ingen"), misslyckat (fel) eller ännu inte läst. Ett objekt som
  // inte finns i ok är OKÄNT — aldrig "ingen". Läsningen sker EFTER kärndatan (bitvis, bara icke-avslutade); avslutade objekt och de som
  // felade läses när ett ark öppnas för dem (effekten vid objektValt/valt).
  const [varningar, setVarningar] = useState<VarningsLage>(TOMT_LAGE);
  const varningarRef = useRef(varningar); varningarRef.current = varningar;
  const varningsLasning = useRef({ generation: 0, pagar: new Set<string>(), lastOk: new Map<string, number>() }); // lastOk: när objektets faror senast lästes UTAN fel
  const sidaLevande = useRef(true);
  useEffect(() => { sidaLevande.current = true; return () => { sidaLevande.current = false; }; }, []);
  const varningFran = useCallback((objektId: string): VarningsSvar => varningFor(varningar, objektId), [varningar]);
  // Toast längst ner på kartan: en kö-sparning som felade EFTER att arket den startade i hade stängts (meddelandet i arket har då ingenstans att stå).
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visaToast = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => { toastTimer.current = null; setToast(null); }, TOAST_MS);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  const visaSenFel = useCallback((fel: string) => visaToast(toastText(fel)), [visaToast]);
  const [skord, setSkord] = useState<Record<string, SkordAggV2>>({});
  const [positions, setPositions] = useState<Map<string, PlatsForslag>>(new Map());
  const [platserKlar, setPlatserKlar] = useState(false); // positionerna är lästa (eller läsningen misslyckades) — förrän dess vet vi inte vilka maskiner som saknar position
  const [telByMaskin, setTelByMaskin] = useState<Record<string, string>>({});
  const [forarNamnByMaskin, setForarNamnByMaskin] = useState<Record<string, string>>({}); // "Ring Stefan" — förnamnet hos den som har telefonen
  const [ruttVersion, setRuttVersion] = useState(0); // bumpas när rutt-cachen fyllts → rita om km/linjer
  const [highlightObjekt, setHighlightObjekt] = useState<string | null>(null); // prick som markeras under fingret i '+ Lägg till objekt'
  // GROT (lib/grotvy): råa rader → lista (grotLista) → objekt.id-mängden som släpper in avslutade trakter i kön.
  const [grotRaw, setGrotRaw] = useState<GrotRaw | null>(null);
  const [grotKlar, setGrotKlar] = useState<'laddar' | 'klar' | 'fel'>('laddar');
  // Läsfel som INTE stoppar kartan (objekt + maskiner lästes): kön, virke på backen, var maskinerna står, GROT och telefonnummer. Ett läsfel är
  // aldrig "tomt" — bannern överst säger det, och maskin-/objekt-arken säger det där en tom kö, en tom förslagslista eller en maskin utan plats
  // annars hade stått.
  const [lasFel, setLasFel] = useState({ ko: false, skord: false, pos: false, posDelvis: false, grot: false, tel: false });
  const sattLasFel = useCallback((kalla: 'ko' | 'skord' | 'pos' | 'posDelvis' | 'grot' | 'tel', fel: boolean) => setLasFel((x) => (x[kalla] === fel ? x : { ...x, [kalla]: fel })), []);
  const maskinIdsRef = useRef<string[]>([]); // maskinerna fetchAll läste — "Försök igen" på positionerna läser om för samma
  const [grotOppen, setGrotOppen] = useState(false);          // GROT-arket (listan eller ett objekt) är öppet
  const [grotValt, setGrotValt] = useState<string | null>(null); // dim_objekt.objekt_id för raden som är vald i listan

  const [laddar, setLaddar] = useState(true);
  const [fel, setFel] = useState(false);
  const [selMaskin, setSelMaskin] = useState<string | null>(null);
  const [selObjekt, setSelObjekt] = useState<string | null>(null); // förman tryckte på en prick
  // Översiktskartan, enklare (2026-12-06): den hopfällda raden "Maskiner · …" längst ner och kortet för maskinens trakt.
  const [listaOppen, setListaOppen] = useState(false);
  const [kortMaskin, setKortMaskin] = useState<string | null>(null);
  const maskinTryckRef = useRef<(id: string) => void>(() => {});
  const minPos = useMinPosition(!!(selMaskin || selObjekt || kortMaskin)); // din position för km i Kör dit — frågas först när ett ark öppnas
  const [zoomNiva, setZoomNiva] = useState(9);
  const [koPreview, setKoPreview] = useState<OversiktObjekt[] | null>(null); // live drag-ordning för vald maskin

  // Klient-cache av vägrutt (km + geometri) per koordinatpar. Under drag läses BARA härifrån
  // (inga routing-anrop mitt i ett drag); vagRuttCached fyller den, legKm/legGeom slår upp synkront.
  const ruttCacheRef = useRef<Map<string, Rutt>>(new Map());
  const cacheKey = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => `${a.lat.toFixed(3)},${a.lng.toFixed(3)};${b.lat.toFixed(3)},${b.lng.toFixed(3)}`;
  const vagRuttCached = useCallback(async (from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<Rutt> => {
    const k = cacheKey(from, to); const c = ruttCacheRef.current;
    const have = c.get(k); if (have && have.geom) return have; // bara geometri-träff är en riktig träff
    const rutt = await vagRutt(from, to); c.set(k, rutt); return rutt;
  }, []);
  const legKmCache = useCallback((from: { lat: number; lng: number } | null, to: { lat: number; lng: number } | null): number | null => (from && to ? ruttCacheRef.current.get(cacheKey(from, to))?.km ?? null : null), []);
  const legGeomCache = useCallback((from: { lat: number; lng: number } | null, to: { lat: number; lng: number } | null): [number, number][] | null => (from && to ? ruttCacheRef.current.get(cacheKey(from, to))?.geom ?? null : null), []);

  // Kön läses om (efter GROT-städningen och vid "Försök igen"). Ett fel är ALDRIG en tom kö: skärmen behåller det den hade och bannern säger det.
  // "GROT klart" i objekt-arket: samma avslut som planeringens Avsluta-knapp (status + ur alla köer). Objektet visas avslutat direkt.
  const avslutaGrot = useCallback(async (objektId: string): Promise<string | null> => {
    const r = await avslutaObjekt(supabase, { objektId });
    if (!r.ok) return 'Kunde inte avsluta trakten. Försök igen.';
    setObjekt((prev) => prev.map((x) => (x.id === objektId ? { ...x, status: 'avslutat' } : x)));
    setMaskinKo((prev) => prev.filter((k) => k.objekt_id !== objektId));
    return null;
  }, []);
  const refetchKo = useCallback(async () => {
    try {
      const svar = await supabase.from('maskin_ko').select('*').order('ordning');
      if (svar.error || !Array.isArray(svar.data)) { console.error('[Översikt v2] kö: omläsningen av maskin_ko gick inte', svar.error ?? 'svaret var inte en lista'); sattLasFel('ko', true); return; }
      setMaskinKo(svar.data as MaskinKoItem[]); sattLasFel('ko', false);
    } catch (e) { console.error('[Översikt v2] kö: omläsningen av maskin_ko kastade', e); sattLasFel('ko', true); }
  }, [sattLasFel]);

  // Virke på backen läses om ("Försök igen"): utan det räknas inga skotarförslag och "Lägg till objekt" kan inte visa något.
  const laddaSkord = useCallback(async () => {
    try { setSkord(await hamtaSkordMapV2()); sattLasFel('skord', false); }
    catch (e) { console.error('[Översikt v2] skörd: omläsningen av virke på backen gick inte', e); sattLasFel('skord', true); }
  }, [sattLasFel]);

  // Var maskinerna står. hamtaSenastePlatser RETURNERAR { fel } när uppslaget inte kunde göras alls (och kastar vid nätverksfel) — ett fel är
  // aldrig "ingen position": bannern säger det, listan "Utanför kartan" säger "position ej läst" och förslagen (räknade utan närhet) tas bort.
  const tillampaPlatser = useCallback((res: PromiseSettledResult<{ platser: Map<string, PlatsForslag>; fel: string | null; delvisFel: string | null }>) => {
    if (res.status === 'fulfilled' && !res.value.fel) {
      setPositions(res.value.platser); sattLasFel('pos', false);
      // Delfel: en källa felade men inte alla — positionerna är lästa, men en maskin kan stå på en äldre plats än den borde. Bannern säger det.
      if (res.value.delvisFel) console.error('[Översikt v2] position: delfel', res.value.delvisFel);
      sattLasFel('posDelvis', !!res.value.delvisFel);
    } else { console.error('[Översikt v2] position: läsningen gick inte', res.status === 'fulfilled' ? res.value.fel : res.reason); sattLasFel('pos', true); sattLasFel('posDelvis', false); }
    setPlatserKlar(true); // även vid fel: då vet vi inte var någon står, och maskinerna listas som "position ej läst" (och går att öppna)
  }, [sattLasFel]);
  const laddaPlatser = useCallback(async () => { tillampaPlatser((await Promise.allSettled([hamtaMaskinPlatser(maskinIdsRef.current)]))[0]); }, [tillampaPlatser]);

  // GROT-listan. Misslyckas läsningen: ingen chip, GROT-trakter syns inte i kön, ingen kö-rensning — och bannern säger det.
  const tillampaGrot = useCallback((res: PromiseSettledResult<GrotRaw>) => {
    if (res.status === 'fulfilled') { setGrotRaw(res.value); setGrotKlar('klar'); sattLasFel('grot', false); }
    else { console.error('[Översikt v2] kunde inte läsa GROT', res.reason); setGrotKlar('fel'); sattLasFel('grot', true); }
  }, [sattLasFel]);
  const laddaGrot = useCallback(async () => { setGrotKlar('laddar'); tillampaGrot((await Promise.allSettled([hamtaGrotRaw(supabase)]))[0]); }, [tillampaGrot]);

  // Telefonnummer till Ring-knappen (bara förman ser den). Ett läsfel är inte "inget nummer".
  const tillampaTel = useCallback((res: PromiseSettledResult<{ data: any; error: any }>) => {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value.data)) {
      console.error('[Översikt v2] telefon: läsningen gick inte', res.status === 'fulfilled' ? (res.value.error ?? 'svaret var inte en lista') : res.reason);
      sattLasFel('tel', true); return;
    }
    const t: Record<string, string> = {}; const n: Record<string, string> = {};
    for (const r of res.value.data as { maskin_id: string; telefon: string | null; namn?: string | null }[]) {
      if (r.maskin_id && r.telefon && !t[r.maskin_id]) { t[r.maskin_id] = r.telefon; const fn = r.namn?.trim().split(/\s+/)[0]; if (fn) n[r.maskin_id] = fn; }
    }
    setTelByMaskin(t); setForarNamnByMaskin(n); sattLasFel('tel', false);
  }, [sattLasFel]);
  const laddaTel = useCallback(async () => { tillampaTel((await Promise.allSettled([lasTelefoner()]))[0]); }, [tillampaTel]);

  // Läser faror/hänsyn för objekten och lägger in resultatet. Aldrig två samtidiga läsningar av samma objekt, och ett resultat som kommer
  // efter en ny sidläsning ("Försök igen") kastas (generation). lasVarningar kastar aldrig — varje objekt hamnar i ok eller fel.
  const laddaVarningar = useCallback(async (ids: string[]) => {
    const st = varningsLasning.current;
    const att = ids.filter((id) => !st.pagar.has(id));
    if (att.length === 0) return;
    att.forEach((id) => st.pagar.add(id));
    const gen = st.generation;
    try {
      const res = await lasVarningar(supabase, att);
      if (sidaLevande.current && gen === st.generation) {
        setVarningar((v) => slaIhop(v, res));
        const nu = Date.now(); Object.keys(res.ok).forEach((id) => st.lastOk.set(id, nu));
      }
    } catch (e) {
      console.error('[Översikt v2] markeringar: oväntat fel', e);
      if (sidaLevande.current && gen === st.generation) setVarningar((v) => slaIhop(v, { ok: {}, fel: att }));
    } finally {
      if (gen === st.generation) att.forEach((id) => st.pagar.delete(id));
    }
  }, []);

  const fetchAll = useCallback(async () => {
    setFel(false); setLaddar(true); setGrotKlar('laddar'); setPlatserKlar(false);
    // Ny läsning: inget gammalt "läst" får överleva, och en läsning som pågår från förra omgången kastas när den kommer (generation)
    varningsLasning.current.generation += 1; varningsLasning.current.pagar.clear(); setVarningar(TOMT_LAGE);
    let objRows: OversiktObjekt[]; let maskinRows: Maskin[];
    try {
      // Varje läsning har en tidsgräns: ett anrop som aldrig får svar blir ett fel (felruta för objekt och maskiner, banner för kön) i stället för
      // "Laddar kartan…" för alltid. En kö som kastar eller inte svarar behandlas som ett köfel, inte som ett fel på hela sidan.
      const [obj, maskinerRes, koRes] = await Promise.all([
        medTidsgrans(fetchAllRows<OversiktObjekt>(() => supabase.from('objekt').select('*').order('namn').order('id')), TIDSGRANS_KARN),
        medTidsgrans(supabase.from('dim_maskin').select('*').order('modell'), TIDSGRANS_KARN),
        medTidsgrans(supabase.from('maskin_ko').select('*').order('ordning'), TIDSGRANS_KARN).catch((e) => ({ data: null, error: e })),
      ]);
      // ALLA läsningar kontrolleras: ett fel (eller ett svar som inte är en lista) är ett fel, aldrig en tom lista. Objekt och maskiner är
      // kärndatan — utan dem finns ingen karta, så de går till felrutan. KÖN är inte det: kartan står kvar och bannern överst säger att
      // den inte lästes (en kö som "lästes tom" när läsningen i själva verket felade vore falsk trygghet).
      if (maskinerRes.error) throw maskinerRes.error;
      if (!Array.isArray(maskinerRes.data)) throw new Error('läsningen gav inget svar');
      const koOk = !koRes.error && Array.isArray(koRes.data);
      if (!koOk) console.error('[Översikt v2] kö: läsningen av maskin_ko gick inte', koRes.error ?? 'svaret var inte en lista');
      objRows = obj; maskinRows = maskinerRes.data as Maskin[];
      if (!objRows.length || !maskinRows.length) throw new Error('tom kärndata');
      setObjekt(objRows); setMaskiner(maskinRows);
      setMaskinKo(koOk ? (koRes.data as MaskinKoItem[]) : []); sattLasFel('ko', !koOk);
    } catch (e) {
      console.error('[Översikt v2] kunde inte läsa kärndata', e);
      setFel(true); setLaddar(false); return;
    }
    setLaddar(false);
    void laddaVarningar(objektAttLasaForst(objRows)); // faror/hänsyn: bara icke-avslutade först, i bitar; resten läses när ett ark öppnas
    const ids = Array.from(new Set(maskinRows.map((m) => m.maskin_id).filter(Boolean))) as string[];
    maskinIdsRef.current = ids;
    // Tidsgräns på varje: en läsning som hänger får inte hålla tillbaka de andra (de tillämpas först när alla är klara, så att inget blinkar "inget planerat")
    const [platserRes, skordRes, telRes, grotRes] = await Promise.allSettled([
      medTidsgrans(hamtaMaskinPlatser(ids), TIDSGRANS_SEKUNDAR), medTidsgrans(hamtaSkordMapV2(), TIDSGRANS_SEKUNDAR),
      medTidsgrans(lasTelefoner(), TIDSGRANS_SEKUNDAR), medTidsgrans(hamtaGrotRaw(supabase), TIDSGRANS_SEKUNDAR),
    ]);
    // Var och en tillämpas för sig: ett fel i en läsning lämnar de andra orörda och tänder sin egen banner-rad.
    tillampaPlatser(platserRes);
    tillampaGrot(grotRes);
    if (skordRes.status === 'fulfilled') { setSkord(skordRes.value); sattLasFel('skord', false); }
    else { console.error('[Översikt v2] skörd: läsningen av virke på backen gick inte', skordRes.reason); sattLasFel('skord', true); }
    tillampaTel(telRes);
  }, [laddaVarningar, sattLasFel, tillampaPlatser, tillampaGrot, tillampaTel]);
  useEffect(() => { fetchAll(); }, [fetchAll]);

  const maskinKoIds = useMemo(() => new Set(maskinKo.map((k) => k.maskin_id)), [maskinKo]);
  const koObjektIds = useMemo(() => new Set(maskinKo.map((k) => k.objekt_id)), [maskinKo]); // objekt som ligger i någon kö = tilldelade
  const todayISO = useMemo(() => new Date().toLocaleDateString('sv-SE'), []);
  const aktivaMaskiner = useMemo(
    () => maskiner.filter((m) => maskinAktiv(m as MaskinRad, todayISO) && (positions.get(m.maskin_id)?.koordinat != null || maskinKoIds.has(m.maskin_id))),
    [maskiner, positions, maskinKoIds, todayISO],
  );

  // GROT-listan (lib/grotvy) — EN lista för chippen, arket och kön. "Står här" kräver lägen + aktiva skotare.
  const grotSkotare = useMemo<ArkSkotare[]>(() => aktivaMaskiner.filter((m) => arSkotare(m as MaskinRad)).map((m) => ({
    id: m.maskin_id, namn: maskinVisningsnamn(m) || m.maskin_id, roll: ((m as any).skotar_roll as string | null) ?? null, koordinat: positions.get(m.maskin_id)?.koordinat ?? null,
  })), [aktivaMaskiner, positions]);
  const grotLista = useMemo(() => grotRaw ? byggGrotLista(grotRaw, { idag: todayISO, platser: positions, skotare: grotSkotare.map((s) => ({ id: s.id, namn: s.namn })) }) : null, [grotRaw, todayISO, positions, grotSkotare]);
  const grotIds = useMemo(() => grotLista ? grotVantandeObjektIds(grotLista) : new Set<string>(), [grotLista]); // objekt.id som släpps in i kön trots avslutad status
  const grotSnart = useMemo(() => grotLista ? grotSnartAntal(grotLista) : 0, [grotLista]); // markägarens datum inom 7 dagar (eller förbi) — chippen blir orange

  const forslag = useMemo(() => {
    const ut = aktivaMaskiner.length
      ? beraknaForslag({ maskiner: aktivaMaskiner as MaskinRad[], objekt, maskinKo, skord, positions, avstandKm: (a, b) => haversineKm(a, b), grotObjektIds: grotIds })
      : new Map<string, MaskinForslag>();
    // En aktiv maskin utan position OCH utan kö (t.ex. en skotare som aldrig skickar filer) ritas inte och räknas inte med i
    // beräkningen — men den ska gå att öppna och lägga i kö för. Den läggs till EFTER beräkningen (ett tomt förslag), så ingen
    // annan maskins förslag påverkas. Så fort den får en kö räknas den som vilken maskin som helst.
    for (const m of maskiner) if (maskinAktiv(m as MaskinRad, todayISO) && !ut.has(m.maskin_id)) ut.set(m.maskin_id, tomtForslag(m as MaskinRad));
    return markeraOkanda(ut, lasFel); // ett läsfel är aldrig "inget planerat": maskinen markeras okänd, kartan står kvar
  }, [aktivaMaskiner, objekt, maskinKo, skord, positions, grotIds, maskiner, todayISO, lasFel]);

  // Vägrutt (km + geometri) hämtas BARA för vald maskins fasta kö-ordning. Etiketten visar inga km
  // (behöver inga anrop för hela flottan). Beror på [selMaskin, forslag] — inte koPreview → inga
  // anrop under drag; en ny ordning hämtas vid släpp (forslag uppdateras då). Fyller rutt-cachen.
  useEffect(() => {
    if (!selMaskin) return;
    const f = forslag.get(selMaskin); if (!f || !f.ko.length) return; // en maskin utan position har ingen första sträcka (ruttStart null) men sträckorna mellan köobjekten räknas
    let cancelled = false;
    (async () => {
      const punkter = [ruttStart(f), ...f.ko.map((p) => (p.objekt.lat != null && p.objekt.lng != null ? { lat: p.objekt.lat, lng: p.objekt.lng } : null))];
      for (let i = 1; i < punkter.length; i++) { const a = punkter[i - 1], b = punkter[i]; if (a && b) await vagRuttCached(a, b); }
      if (!cancelled) setRuttVersion((v) => v + 1);
    })();
    return () => { cancelled = true; };
  }, [selMaskin, forslag, vagRuttCached]);

  // Rollen → vad vyn tillåter (lage.ts). FAIL-CLOSED: bara admin kan redigera. Förare är i läsläge på ALLA maskiner och
  // objekt — inte bara på sin egen. En förare utan giltig maskin, och en okänd/saknad roll, får kartan och inget mer (inga ark,
  // inga knappar). Förut räknades varje "inte förare på sin egen maskin" som förman, så en förare som tryckte på en annan
  // maskin (eller saknade maskin_id) fick förmannens kö-knappar.
  const lage = useMemo(() => arbetsLage({ roll: medarbetare?.roll, rollLaddar, maskinId: medarbetare?.maskin_id, maskiner: laddar ? null : (maskiner as MaskinRad[]), idag: todayISO }),
    [medarbetare, rollLaddar, laddar, maskiner, todayISO]);
  const kanRedigera = lage.typ === 'forman';                           // kö-knappar, GROT-chip och -redigering, städning av GROT-kön
  const kanOppnaArk = lage.typ === 'forman' || lage.typ === 'forare';  // maskin- och objekt-ark
  const egenMaskinId = lage.typ === 'forare' ? lage.maskinId : null;
  // MIN PLAN (Martin 2026-11-05, val B): en förare med maskin möter sin plan — inte kartan. "Se alla maskiner på kartan" visar kartan
  // (alla ser alla maskiner). Förmannen ser kartan som förut och kan öppna en förares plan ur maskin-arket ("Visa som förarens plan").
  const [visaKarta, setVisaKarta] = useState(false);
  const [planFor, setPlanFor] = useState<string | null>(null);
  const planMaskinId = planFor ?? (egenMaskinId && !visaKarta ? egenMaskinId : null);
  const fornamn = useMemo(() => forstaNamn(medarbetare?.namn), [medarbetare?.namn]); // sms till markägaren skrivs i den inloggades namn
  const kanOppnaArkRef = useRef(kanOppnaArk); kanOppnaArkRef.current = kanOppnaArk; // marker- och prick-lyssnarna sätts en gång vid skapandet
  const didAutoSelect = useRef(false);
  // Djuplänk ?objekt=<objekt.id> (för länkar från andra vyer): kartan centreras på objektet och dess ark öppnas.
  // `klar` = länken är hanterad (eller visade sig ogiltig). Medan den väntar rör varken auto-inpassningen eller
  // förarens auto-val kameran/urvalet. Läses ur window.location.search i en effekt — inte useSearchParams, som
  // kräver en Suspense-gräns runt hela sidan.
  const djupLankRef = useRef<{ id: string | null; klar: boolean }>({ id: null, klar: true });
  const [djupLankKlar, setDjupLankKlar] = useState(false); // bumpas när en ogiltig länk släpper kameran → auto-inpassningen får köra
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('objekt');
    if (id) djupLankRef.current = { id, klar: false };
  }, []);
  // Tillbaka från Planeringen ("‹ Översikt"): ?plan=<maskin>&trakt=<objekt> öppnar samma plan på samma trakt. Parametrarna tas bort direkt.
  const [startTrakt, setStartTrakt] = useState<string | null>(null);
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      const plan = u.searchParams.get('plan'); const trakt = u.searchParams.get('trakt');
      if (!plan) return;
      setPlanFor(plan); setStartTrakt(trakt);
      u.searchParams.delete('plan'); u.searchParams.delete('trakt');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch { /* */ }
  }, []);
  useEffect(() => {
    if (didAutoSelect.current || rollLaddar || laddar) return;
    if (djupLankRef.current.id) { didAutoSelect.current = true; return; } // djuplänken äger urvalet
    if (lage.typ === 'forare') { if (platserKlar && forslag.has(lage.maskinId)) { setSelMaskin(lage.maskinId); didAutoSelect.current = true; } } // förarens egen maskin (väntar in positionerna, så arket öppnas en gång med rätt innehåll)
    else if (lage.typ !== 'laddar') didAutoSelect.current = true; // förman — och en förare utan giltig maskin, som inte får något ark alls
  }, [lage, platserKlar, forslag, rollLaddar, laddar]);

  // Ett ark i taget: väljs en maskin eller ett vanligt objekt stängs GROT-arket. (Öppnas GROT nollas urvalet i oppnaGrot.)
  useEffect(() => { if (selMaskin || selObjekt) { setGrotOppen(false); setGrotValt(null); } }, [selMaskin, selObjekt]);

  // Kvarlevor efter GROT: GROT-köraden tas bort automatiskt när körd-regeln slår (grot_hamtad satt eller länkat risjobb
  // klart) — samma regel som listan (lib/grotvy/lista arKord). Bara kö-rader på AVSLUTADE trakter där GROT är körd; en
  // avslutad trakt som aldrig var GROT rörs inte. En gång per laddning, bara för förman (aldrig förare eller okänd roll), och
  // bara på ett underlag som går att lita på (en tyst tom läsning får inte tolkas som "allt är körda"). Raderingen bekräftas
  // med samma predikat.
  const grotStadat = useRef(false);
  useEffect(() => {
    if (grotKlar === 'laddar') { grotStadat.current = false; return; }
    if (laddar || fel || rollLaddar || !kanRedigera || grotStadat.current) return;
    grotStadat.current = true;
    if (grotKlar !== 'klar' || !grotRaw || !arGrotUnderlagTillforlitligt(grotRaw)) return;
    const ids = koRaderAttRensa(maskinKo, objekt, grotKordaObjektIds(grotRaw));
    if (!ids.length) return;
    (async () => {
      const r = await raderaKoRader(supabase, ids);
      console.info(`[Översikt v2] GROT-kö: ${r.ok ? 'rensade' : 'kunde INTE rensa'} ${ids.length} kö-rad(er) där GROT är körd`, r.ok ? ids : r.message);
      await refetchKo();
    })();
  }, [grotKlar, grotRaw, laddar, fel, rollLaddar, kanRedigera, maskinKo, objekt, refetchKo]);

  // ══ KARTA ══
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapStyleLoaded, setMapStyleLoaded] = useState(false);
  const machMarkersRef = useRef<Map<string, { marker: any; container: HTMLDivElement; square: HTMLDivElement; label: HTMLDivElement; sub: HTMLDivElement }>>(new Map());
  // grot = pricken hör till GROT-listan (GROT-arket är öppet): den behåller full styrka medan övriga prickar dämpas.
  // label = skylten bredvid pricken: [datum] [namn]. datum (brådskande GROT-trakt) syns på alla zoomnivåer, namnet först från z11.
  const dotsRef = useRef<Map<string, { marker: any; el: HTMLDivElement; circle: HTMLDivElement; label: HTMLDivElement; datum: HTMLSpanElement; namn: HTMLSpanElement; ring: HTMLDivElement; fynd: HTMLSpanElement; fyndOrd: string | null; desc: DotDesc; grot: boolean }>>(new Map());
  const ordnaRef = useRef(false); // true medan "Ändra ordning" är öppet → kartan rör sig inte av sig själv
  const stopMarkersRef = useRef<any[]>([]); // numrerade rutt-cirklar + on-map-etiketter
  const stopChipsRef = useRef<HTMLDivElement[]>([]); // planens namnskyltar — göms när de krockar (siffran står kvar)
  const layoutStopChips = useCallback(() => {
    const synliga: DOMRect[] = [];
    for (const chip of stopChipsRef.current) {
      chip.style.visibility = 'visible';
      const r = chip.getBoundingClientRect();
      const krock = synliga.some((v) => r.left < v.right + 4 && r.right + 4 > v.left && r.top < v.bottom + 2 && r.bottom + 2 > v.top);
      if (krock) chip.style.visibility = 'hidden'; else synliga.push(r);
    }
  }, []);
  const clusterMarkersRef = useRef<any[]>([]); // ihopslagna maskin-markörer ("N maskiner")
  const highlightMarkerRef = useRef<any>(null); // prick under fingret i '+ Lägg till objekt'-väljaren
  const didFitRef = useRef(false);
  const forslagRef = useRef(forslag); forslagRef.current = forslag;
  const grotOppenRef = useRef(grotOppen); grotOppenRef.current = grotOppen; // GROT-arket öppet → bara skotare + GROT-prickar syns (layoutMachines, restyleSelection)
  const selRef = useRef(selMaskin); selRef.current = selMaskin;
  const zoomRef = useRef(zoomNiva); zoomRef.current = zoomNiva;
  const koPreviewRef = useRef(koPreview); koPreviewRef.current = koPreview;
  // Vald maskins kö-objekt — live-preview under drag, annars ur forslag.
  const valdKoObjekt = useCallback((mid: string | null): OversiktObjekt[] => {
    if (!mid) return [];
    if (koPreviewRef.current) return koPreviewRef.current;
    return (forslagRef.current.get(mid)?.ko ?? []).map((p) => p.objekt);
  }, []);

  useEffect(() => {
    if (!document.getElementById('maplibre-css-oversiktv2')) {
      const link = document.createElement('link'); link.id = 'maplibre-css-oversiktv2'; link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'; document.head.appendChild(link);
    }
    if (!window.maplibregl) {
      const s = document.createElement('script'); s.id = 'maplibre-js-oversiktv2';
      s.src = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js'; s.onload = () => setMapReady(true); document.head.appendChild(s);
    } else setMapReady(true);
  }, []);


  const layoutLabels = useCallback(() => {
    const map = mapRef.current; if (!map) return;
    const items: { label: HTMLDivElement; x: number; y: number }[] = [];
    machMarkersRef.current.forEach((mm, mid) => {
      if (mm.label.style.display === 'none') return; // ihopslagen/dold maskin — hoppa över
      const f = forslagRef.current.get(mid); if (!f?.koordinat) return;
      const p = map.project([f.koordinat.lng, f.koordinat.lat]); items.push({ label: mm.label, x: p.x, y: p.y });
    });
    items.sort((a, b) => a.y - b.y);
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const LW = 200, LH = 28, GAP = 6, LEFT = 16;
    for (const it of items) {
      const left = it.x + LEFT; let top = it.y - LH / 2; let guard = 0;
      while (guard++ < 24) { const hit = placed.find((r) => !(left > r.x2 || left + LW < r.x1 || top > r.y2 || top + LH < r.y1)); if (!hit) break; top = hit.y2 + GAP; }
      it.label.style.transform = `translateY(${Math.round(top - (it.y - LH / 2))}px)`;
      placed.push({ x1: left, y1: top, x2: left + LW, y2: top + LH });
    }
    // Objekt-skyltar (datum + namn) placeras EFTER maskin-etiketterna (som därmed vinner en kollision → en prick-skylt
    // hamnar aldrig ovanpå en maskinetikett). Bara synliga skyltar, de-överlappas vertikalt mot varandra. Brådskande
    // datumskyltar (GROT-läget) placeras FÖRST bland prickarna: de är det man ska hitta och står kvar vid sin prick,
    // medan övriga namn viker undan.
    const DH = 18, DGAP = 4, EDGE = 4; // DH = reservhöjd om skylten inte kan mätas; skyltens topp ligger 9 px över prickens mitt (restyleSelection: top -9px)
    const kartBredd = map.getContainer().clientWidth;
    const dotItems: { label: HTMLDivElement; x: number; y: number; w: number; h: number; dx: number; brad: boolean }[] = [];
    dotsRef.current.forEach((d) => {
      if (d.label.style.display === 'none') return;
      const p = map.project(d.marker.getLngLat());
      dotItems.push({ label: d.label, x: p.x, y: p.y, w: d.label.offsetWidth || 90, h: d.label.offsetHeight || DH, dx: Math.round(d.desc.size / 2) + 4, brad: !!d.desc.etikett }); // dx = samma left som restyleSelection ger skylten; w/h = skyltens verkliga mått
    });
    dotItems.sort((a, b) => (a.brad === b.brad ? a.y - b.y : a.brad ? -1 : 1));
    for (const it of dotItems) {
      // Skylten står till höger om pricken. Skulle den gå utanför kartans högerkant står den till vänster i stället — annars klipps
      // datumet av skärmkanten (fit-bounds lägger östligaste trakten exakt vid sidopaddingen, så det händer direkt vid öppning).
      // En brådskande skylt får dessutom pröva vänster sida INNAN den staplas nedåt: en maskin som står på trakten har sin etikett
      // till höger om sig, och datumet ska stå kvar vid sin prick i stället för att hamna bredvid en annan.
      const hoger = it.x + it.dx, vanster = it.x - it.dx - it.w;
      let sidor = [hoger, vanster].filter((l, i) => (i === 0 ? l + it.w <= kartBredd - EDGE : l >= EDGE));
      if (!sidor.length) sidor = [hoger];
      if (!it.brad) sidor = sidor.slice(0, 1); // vanliga namn: som förut (vänster bara när höger går utanför kanten)
      const natTop = it.y - 9;
      const traff = (l: number, t: number) => placed.find((r) => !(l > r.x2 || l + it.w < r.x1 || t > r.y2 || t + it.h < r.y1));
      const friSida = sidor.find((l) => !traff(l, natTop));
      const left = friSida ?? sidor[0]; let top = natTop; let guard = 0;
      if (friSida === undefined) { // ingen sida är fri på prickens höjd → stapla nedåt på förstahandssidan (som maskin-etiketterna)
        for (let hit = traff(left, top); hit && guard++ < 20; hit = traff(left, top)) top = hit.y2 + DGAP;
      }
      it.label.style.transform = left === hoger ? `translateY(${Math.round(top - natTop)}px)` : `translate(${Math.round(left - hoger)}px, ${Math.round(top - natTop)}px)`;
      placed.push({ x1: left, y1: top, x2: left + it.w, y2: top + it.h });
    }
  }, []);

  // Maskin-markörernas synlighet + skärm-klustring. Körs på move/zoom (positionerna ändras i
  // skärmrummet) + vid urval. Vald maskin klustras aldrig och får full etikett. Utan vald maskin:
  // etiketten krymper under z11 (bara namn), och markörer närmare än ~40 px slås ihop till "N".
  const layoutMachines = useCallback(() => {
    const map = mapRef.current; if (!map) return;
    clusterMarkersRef.current.forEach((m) => m.remove()); clusterMarkersRef.current = [];
    const S = selRef.current; const z = map.getZoom();
    // GROT-arket öppet (och ingen maskin vald): skördarna göms helt — bara skotare + GROT-prickar syns. De lämnar också
    // `entries`, så en skotare aldrig slås ihop med en dold skördare till ett "N maskiner"-kluster. Stängs arket kör
    // layoutMachines igen (effekt på grotOppen) och den vanliga vägen nedan visar dem på nytt.
    const goms = grotOppenRef.current && !S;
    type E = { mid: string; mm: { square: HTMLDivElement; label: HTMLDivElement; sub: HTMLDivElement }; f: MaskinForslag; x: number; y: number };
    const entries: E[] = [];
    machMarkersRef.current.forEach((mm, mid) => {
      const f = forslagRef.current.get(mid); if (!f?.koordinat) return;
      mm.container.style.zIndex = grotOppenRef.current ? '2' : ''; // GROT-läget: en maskin ligger ALLTID över de brådskande prickarna (z 1) — en skotare på en trakt döljs aldrig av dess datumprick
      if (goms && f.typ === 'skordare') { mm.square.style.display = 'none'; mm.label.style.display = 'none'; return; }
      const p = map.project([f.koordinat.lng, f.koordinat.lat]); entries.push({ mid, mm, f, x: p.x, y: p.y });
    });
    if (S) { // vald maskin: ingen klustring. Vald → full etikett; övriga → dold etikett (men syns dämpat).
      entries.forEach((e) => { e.mm.square.style.display = 'block'; const sel = e.mid === S; e.mm.label.style.display = sel ? 'flex' : 'none'; e.mm.sub.style.display = 'block'; });
      return;
    }
    // Ingen klustring (Martin 2026-12-06): den blå "2"-rutan sa ingenting. Varje maskin är sin skylt; skyltar som krockar staplas av layoutLabels.
    entries.forEach((e) => { e.mm.square.style.display = 'block'; e.mm.label.style.display = 'flex'; e.mm.sub.style.display = 'none'; });
  }, []);

  useEffect(() => {
    if (!mapReady || !mapContainerRef.current || mapRef.current) return;
    const map = new window.maplibregl.Map({
      container: mapContainerRef.current, style: buildForarkartaStyle(),
      center: [14.72, 56.50], zoom: 9, maxPitch: 0, dragRotate: false, attributionControl: false,
    });
    mapRef.current = map;
    try { map.touchZoomRotate.disableRotation(); } catch { /* äldre */ }
    map.addControl(new window.maplibregl.AttributionControl({ customAttribution: FORARKARTA_ATTRIBUTION, compact: false }), 'top-right'); // text, ingen knapp (den kompakta ⓘ-knappen vid högerkanten sa ingenting)
    map.on('load', () => {
      map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'clr'], 'line-width': ['get', 'w'], 'line-dasharray': [2, 2], 'line-opacity': ['get', 'op'] } });
      setMapStyleLoaded(true);
    });
    map.on('move', () => { layoutMachines(); layoutLabels(); layoutStopChips(); }); map.on('zoom', () => { layoutMachines(); layoutLabels(); layoutStopChips(); setZoomNiva(map.getZoom()); });
    map.on('click', () => { setSelMaskin(null); setSelObjekt(null); setGrotOppen(false); setGrotValt(null); setListaOppen(false); setKortMaskin(null); }); // tryck på kartan stänger alla ark, även GROT
    return () => {
      machMarkersRef.current.forEach((m) => m.marker.remove()); machMarkersRef.current.clear();
      dotsRef.current.forEach((d) => d.marker.remove()); dotsRef.current.clear();
      stopMarkersRef.current.forEach((m) => m.remove()); stopMarkersRef.current = [];
      clusterMarkersRef.current.forEach((m) => m.remove()); clusterMarkersRef.current = [];
      if (highlightMarkerRef.current) { highlightMarkerRef.current.remove(); highlightMarkerRef.current = null; }
      map.remove(); mapRef.current = null; setMapStyleLoaded(false);
    };
  }, [mapReady, layoutLabels, layoutMachines, layoutStopChips]);

  // Rutt-linjer ritas ENBART för vald maskin (hela kön nu→1→2→…). Översiktsläget har
  // inga linjer alls — fem korsande rutter var brus.
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded) return;
    const src = map.getSource('routes'); if (!src) return;
    const features: any[] = [];
    const f = selMaskin ? forslag.get(selMaskin) : null;
    if (f) { // en maskin utan position får ingen sträcka till första objektet (start null → hoppas över nedan), men köobjekten binds ihop
      const koObj = koPreview ?? f.ko.map((p) => p.objekt); // live drag-ordning om aktiv
      const troligtSet = new Set(f.ko.filter((p) => p.troligt).map((p) => p.objekt.id)); // tentativ 2:a (förslag) → dämpad
      const pts: ({ lat: number; lng: number } | null)[] = [ruttStart(f), ...koObj.map((o) => (o.lat != null && o.lng != null ? { lat: o.lat, lng: o.lng } : null))];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i]; if (!a || !b) continue;
        const dimmed = troligtSet.has(koObj[i - 1]?.id); // kö + förslagets 1:a fasta; tentativ 2:a dämpad
        const geom = legGeomCache(a, b);
        if (geom && geom.length > 1) {
          features.push({ type: 'Feature', properties: { clr: LIT_LINE, op: dimmed ? 0.5 : 1, w: dimmed ? 2 : 3 }, geometry: { type: 'LineString', coordinates: geom } }); // väggeometri ur ORS
        } else {
          features.push({ type: 'Feature', properties: { clr: FARG.text2, op: 0.5, w: 1.5 }, geometry: { type: 'LineString', coordinates: [[a.lng, a.lat], [b.lng, b.lat]] } }); // geometri saknas → tunn rak grå, aldrig påhittad väg
        }
      }
    }
    try { src.setData({ type: 'FeatureCollection', features }); } catch { /* race */ }
  }, [forslag, mapStyleLoaded, selMaskin, koPreview, ruttVersion, legGeomCache]);

  // GROT-trakter utan prick bland objekt-raderna (ingen objekt-rad, eller objekt-raden saknar koordinat men dim_objekt
  // har) ritas bara medan GROT-arket är öppet, så man kan flyga dit. De får syntetiska nycklar 'grot:<dim-id>' i dotsRef.
  const grotUtanPrick = useMemo(() => (grotOppen && grotLista ? grotLista.alla.filter((r) => r.koordinat && (!r.objekt || r.objekt.lat == null || r.objekt.lng == null)) : []), [grotOppen, grotLista]);
  const grotPerObjektId = useMemo(() => new Map<string, GrotRad>((grotLista?.alla ?? []).filter((r) => r.objekt).map((r): [string, GrotRad] => [r.objekt!.id, r])), [grotLista]);
  const oppnaGrotRad = useCallback((dimId: string) => { setSelMaskin(null); setSelObjekt(null); setGrotOppen(true); setGrotValt(dimId); }, []);
  // Prick-klick via ref: DOM-lyssnaren sätts en gång vid skapandet, men beteendet beror på om GROT-arket är öppet.
  const prickKlickRef = useRef<(id: string) => void>(() => {});
  prickKlickRef.current = (id: string) => {
    if (!kanOppnaArkRef.current) return;                                                // förare utan giltig maskin / okänd roll: kartan är bara en karta
    if (id.indexOf('grot:') === 0) { oppnaGrotRad(id.slice(5)); return; }              // GROT-trakt utan objekt-prick
    const grotRad = grotOppen ? grotPerObjektId.get(id) : undefined;
    if (grotRad) { oppnaGrotRad(grotRad.id); return; }                                   // GROT-arket öppet: pricken öppnar GROT-objektet
    if (!selRef.current) setSelObjekt((p) => (p === id ? null : id));                    // som förut
  };

  // Objekt-prickar/ringar
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded) return;
    const want = new Map<string, { desc: DotDesc; lat: number; lng: number; namn: string; grot: boolean; fynd: string | null }>();
    for (const o of objekt) {
      if (o.lat == null || o.lng == null) continue;
      const grotRad = grotOppen ? grotPerObjektId.get(o.id) : undefined;
      const br = grotRad ? bradskandeFor(grotRad, todayISO) : null; // GROT-läget + markägarens datum → brådskande prick (går före statusens stil)
      const d = br ? bradskandePrick(br) : dotDesc(o, koObjektIds.has(o.id), grotIds.has(o.id) ? (grotOppen ? 'oppen' : 'vantar') : false);
      // Något att kolla på trakten (orange ring) syns ALLTID, också utzoomat och oplanerat (Martin 2026-11-06: "när det är något man
      // måste kolla ska den inte alltid synas då"). Prod 2026-11-06: 4 öppna trakter, så kartan blir inte rörig. Avslutade rörs inte.
      const fynd = o.status === 'avslutat' ? null : analysKortOrd(lasTraktAnalys(o));
      if (d) want.set(o.id, { desc: fynd ? { ...d, utzoom: true } : d, lat: o.lat, lng: o.lng, namn: grotRad?.namn || o.namn, grot: grotPerObjektId.has(o.id), fynd }); // GROT-läge: samma namn som i listan
    }
    grotUtanPrick.forEach((r) => { const br = bradskandeFor(r, todayISO); want.set(`grot:${r.id}`, { desc: br ? bradskandePrick(br) : GROT_PRICK, lat: r.koordinat!.lat, lng: r.koordinat!.lng, namn: r.namn, grot: true, fynd: null }); });
    dotsRef.current.forEach((d, id) => { if (!want.has(id)) { d.marker.remove(); dotsRef.current.delete(id); } });
    want.forEach((p, id) => {
      let entry = dotsRef.current.get(id);
      if (!entry) {
        const el = document.createElement('div'); el.style.cssText = 'position:relative;width:0;height:0;cursor:pointer';
        const circle = document.createElement('div'); circle.style.position = 'absolute';
        const label = document.createElement('div');
        label.style.cssText = `position:absolute;padding:2px 6px;background:${CHIP_BG};border-radius:6px;font-size:12px;font-weight:600;color:${FARG.text};white-space:nowrap;pointer-events:none;box-shadow:0 1px 5px rgba(0,0,0,0.3);display:none`;
        const datum = document.createElement('span'); datum.style.cssText = 'display:none;font-weight:700'; // brådskande: '5 okt' / 'försenad' (text + färg sätts nedan)
        const namn = document.createElement('span');
        // TRAKTANALYSEN (Martin 2026-11-06: en färg, en betydelse): något att tänka på = orange ring runt pricken; inzoomat står ordet efter namnet.
        const ring = document.createElement('div');
        ring.style.cssText = `position:absolute;left:-13px;top:-13px;width:26px;height:26px;border-radius:50%;border:2.5px solid ${FARG.orange};box-sizing:border-box;pointer-events:none;display:none`;
        const fynd = document.createElement('span'); fynd.style.cssText = `display:none;color:${FARG.orange}`;
        label.appendChild(datum); label.appendChild(namn); label.appendChild(fynd);
        el.appendChild(ring); el.appendChild(circle); el.appendChild(label);
        const marker = new window.maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(map);
        el.addEventListener('click', (e) => { e.stopPropagation(); prickKlickRef.current(id); });
        entry = { marker, el, circle, label, datum, namn, ring, fynd, fyndOrd: null, desc: p.desc, grot: p.grot };
        dotsRef.current.set(id, entry);
      }
      entry.desc = p.desc; entry.grot = p.grot; entry.namn.textContent = p.namn;
      entry.fyndOrd = p.fynd; entry.fynd.textContent = p.fynd ? ` · ${p.fynd}` : ''; entry.ring.style.display = p.fynd ? 'block' : 'none';
      entry.datum.textContent = p.desc.etikett?.text ?? ''; entry.datum.style.color = p.desc.etikett?.farg ?? '';
    });
    restyleSelection(); // skyltarnas läge läggs om av effekterna nedan (forslag-effekten kör layoutLabels vid varje ändring, och GROT-listan styr forslag via grotIds)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objekt, koObjektIds, grotIds, grotOppen, grotUtanPrick, grotPerObjektId, mapStyleLoaded, todayISO]);

  // GROT-arket öppnas (chippen) → kartan passar in EN gång över alla synliga skotare + alla GROT-prickar, med botten-padding =
  // arkets verkliga höjd (halvläget, ca 45 %) + luft, så allt syns ovanför arket. Samma regel som maskinval: rör sig aldrig
  // igen förrän användaren zoomar/panorerar eller trycker en rad (raden flyger själv, effekten nedan) — att arket dras till
  // helt läge, eller att en position kommer in efteråt, flyttar inte kameran. Ryms allt redan ovanför arket: ingen rörelse.
  // Nollas när arket stängs, så nästa öppning passar in på nytt. (MapLibres padding består efter fitBounds; det gör den
  // redan efter maskinval och radflygning, och varje inpassning här sätter sin egen padding explicit.)
  const fitGrotOppnaRef = useRef(false);
  useEffect(() => {
    if (!grotOppen) { fitGrotOppnaRef.current = false; return; }
    const map = mapRef.current; if (!map || !mapStyleLoaded || !grotLista || fitGrotOppnaRef.current) return;
    fitGrotOppnaRef.current = true;
    if (grotValt) return; // öppnat rakt på ett objekt → raden flyger själv, ingen översiktsinpassning
    const pts: [number, number][] = [];
    forslag.forEach((f) => { if (f.typ === 'skotare' && f.koordinat) pts.push([f.koordinat.lng, f.koordinat.lat]); });
    grotLista.alla.forEach((r) => { if (r.koordinat) pts.push([r.koordinat.lng, r.koordinat.lat]); });
    if (!pts.length) return;
    const C = map.getContainer(); const W = C.clientWidth, H = C.clientHeight;
    const ark = C.parentElement?.querySelector('[role="dialog"]') as HTMLElement | null; // listarket är redan monterat i samma commit
    const padT = 80, padSide = 40, padBot = (ark?.offsetHeight ?? Math.round(H * ARK_ANDEL.halv)) + AVSTAND.l; // botten = arkets verkliga höjd + luft
    const padding = { top: padT, bottom: padBot, left: padSide, right: padSide };
    if (pts.every((p) => { const s = map.project(p); return s.x >= padSide && s.x <= W - padSide && s.y >= padT && s.y <= H - padBot; })) return; // ryms redan ovanför arket → rör inte kameran
    if (pts.length === 1) map.easeTo({ center: pts[0], zoom: Math.max(map.getZoom(), 12), padding, duration: 500 });
    else { const b = new window.maplibregl.LngLatBounds(); pts.forEach((p) => b.extend(p)); map.fitBounds(b, { padding, maxZoom: 13, duration: 500 }); }
  }, [grotOppen, grotLista, forslag, mapStyleLoaded, grotValt]);

  // Tryck på en GROT-rad → kartan flyger till trakten EN gång (samma regel som vid maskinval: ryms den redan ovanför
  // arket rörs inget; annars centreras den ovanför arket, minst zoom 12). Tillbaka till listan nollar låset, så nästa
  // rad flyger igen. Den valda trakten får en pulserande ring.
  const fitGrotRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded) return;
    if (!grotValt) { fitGrotRef.current = null; return; }
    if (fitGrotRef.current === grotValt) return;
    const rad = grotLista?.alla.find((r) => r.id === grotValt); if (!rad?.koordinat) return;
    fitGrotRef.current = grotValt;
    const pt: [number, number] = [rad.koordinat.lng, rad.koordinat.lat];
    const C = map.getContainer(); const W = C.clientWidth, H = C.clientHeight;
    const ark = C.parentElement?.querySelector('[role="dialog"]') as HTMLElement | null; // objekt-arket är redan monterat i samma commit
    const padT = 80, padSide = 40, padBot = Math.max(Math.round(H * 0.3), (ark?.offsetHeight ?? Math.round(H * 0.5)) + AVSTAND.l); // botten = arkets verkliga höjd
    const sp = map.project(pt);
    if (sp.x >= padSide && sp.x <= W - padSide && sp.y >= padT && sp.y <= H - padBot - 18) return; // ryms redan ovanför arket (med plats för pulsringen, radie 17) → rör inte kameran
    map.easeTo({ center: pt, zoom: Math.max(map.getZoom(), 12), padding: { top: padT, bottom: padBot, left: padSide, right: padSide }, duration: 500 }); // mitt i området ovanför arket
  }, [grotValt, grotLista, mapStyleLoaded]);
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded || !grotValt) return;
    const rad = grotLista?.alla.find((r) => r.id === grotValt); if (!rad?.koordinat) return;
    const el = document.createElement('div'); el.className = 'puls';
    el.style.cssText = `width:34px;height:34px;border-radius:50%;background:rgba(240,178,76,0.3);border:3px solid ${FARG.diagram2};box-shadow:0 0 0 2px #fff,0 2px 10px rgba(0,0,0,0.45);pointer-events:none`;
    const marker = new window.maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([rad.koordinat.lng, rad.koordinat.lat]).addTo(map);
    return () => { try { marker.remove(); } catch { /* kartan är redan borttagen vid unmount */ } };
  }, [grotValt, grotLista, mapStyleLoaded]);

  // Maskin-markörer + etikett (nu → 1:a · km)
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded) return;
    const want = new Set<string>(); forslag.forEach((f, mid) => { if (f.koordinat) want.add(mid); });
    machMarkersRef.current.forEach((mm, mid) => { if (!want.has(mid)) { mm.marker.remove(); machMarkersRef.current.delete(mid); } });
    forslag.forEach((f, mid) => {
      if (!f.koordinat) return;
      const namn = maskinVisningsnamn(maskiner.find((m) => m.maskin_id === mid)) || mid;
      let entry = machMarkersRef.current.get(mid);
      if (!entry) {
        const container = document.createElement('div'); container.style.cssText = 'position:relative;width:0;height:0';
        const square = document.createElement('div');
        // Maskinen är en VIT SKYLT med namnet (Martin 2026-12-06) och en liten prick där den står. Gammal position: grå skylt med datumet.
        square.style.cssText = `position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;background:${FARG.text};border:2px solid ${FARG.bg};box-sizing:border-box;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,0.4)`;
        const label = document.createElement('div');
        label.style.cssText = `position:absolute;left:12px;top:-15px;display:flex;flex-direction:row;align-items:center;min-height:30px;padding:0 12px;background:${FARG.text};border-radius:15px;cursor:pointer;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.35)`;
        label.setAttribute('data-maskin-skylt', mid);
        const name = document.createElement('div'); name.style.cssText = `font-size:14px;font-weight:600;color:${FARG.bg}`; name.textContent = namn;
        const sub = document.createElement('div'); sub.style.cssText = 'display:none';
        label.appendChild(name); label.appendChild(sub);
        const onClick = (e: Event) => { e.stopPropagation(); maskinTryckRef.current(mid); }; // ref: lyssnaren sätts en gång, rollen och datan kan komma efteråt
        square.addEventListener('click', onClick); label.addEventListener('click', onClick);
        container.appendChild(square); container.appendChild(label);
        const marker = new window.maplibregl.Marker({ element: container, anchor: 'center' }).setLngLat([f.koordinat.lng, f.koordinat.lat]).addTo(map);
        entry = { marker, container, square, label, sub }; machMarkersRef.current.set(mid, entry);
      } else entry.marker.setLngLat([f.koordinat.lng, f.koordinat.lat]);
      // En maskin ser ut som en maskin: rollfärgen (skördare lila, skotare turkos — lib/sparStil). En position äldre än en timme ser
      // ALDRIG färsk ut: grå ruta och tiden efter namnet ("Wisent · igår"), samma regel och text som Planeringens maskinprickar (lib/maskinerNu).
      // En position äldre än en timme ser ALDRIG färsk ut: grå skylt och tiden efter namnet ("810E · 26 nov") — samma regel som listan (maskinLage).
      const st = maskinStatus({ tidpunkt: positions.get(mid)?.tidpunkt ?? null, harPosition: true }, new Date());
      const farsk = st.status === 'kor';
      (entry.label.firstChild as HTMLDivElement).textContent = skyltText(namn, st.status, st.nar);
      entry.label.style.background = farsk ? FARG.text : FARG.text2;
      entry.square.style.background = farsk ? FARG.text : FARG.text2;
      entry.sub.textContent = ''; // "→ nästa" står i kortet, inte på kartan
    });
    restyleSelection(); layoutLabels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forslag, maskiner, positions, mapStyleLoaded, layoutLabels]);

  // Auto-fit en gång (flott-översikt). Hoppas över om en maskin redan är vald → urvals-fit äger kameran (förarläge).
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded || didFitRef.current) return;
    if (djupLankRef.current.id && !djupLankRef.current.klar) return; // djuplänk väntar → den äger kameran (hanteras i effekten nedan)
    if (selRef.current) { didFitRef.current = true; return; }
    if (!platserKlar) return; // var maskinerna står är inte läst än — vänta, annars passar kartan in sig på fel saker
    // Kartan börjar inzoomad på maskinerna som hörts av i dag och trakterna de står på (Martin 2026-12-06: "inte hela länet").
    // En maskin som inte hörts av på länge drar aldrig ut kartan; hörs ingen av i dag gäller alla maskiner och deras nästa trakt.
    const nu = new Date();
    const pts: [number, number][] = [];
    forslag.forEach((f) => {
      if (!f.koordinat) return;
      const st = maskinStatus({ tidpunkt: positions.get(f.maskinId)?.tidpunkt ?? null, harPosition: true }, nu).status;
      if (st !== 'kor' && st !== 'idag') return;
      pts.push([f.koordinat.lng, f.koordinat.lat]);
      const o = f.nuObjekt; if (o && o.lat != null && o.lng != null) pts.push([o.lng, o.lat]);
    });
    if (!pts.length) forslag.forEach((f) => { if (f.koordinat) pts.push([f.koordinat.lng, f.koordinat.lat]); const n = nastaAv(f); if (n && n.lat != null && n.lng != null) pts.push([n.lng, n.lat]); });
    if (!pts.length) return; didFitRef.current = true;
    if (pts.length === 1) map.easeTo({ center: pts[0], zoom: 13, duration: 500 });
    else { const b = new window.maplibregl.LngLatBounds(); pts.forEach((p) => b.extend(p)); map.fitBounds(b, { padding: { top: 70, left: 50, right: 140, bottom: 110 }, maxZoom: 14, duration: 500 }); }
  }, [forslag, mapStyleLoaded, djupLankKlar, platserKlar, positions]);

  // Djuplänk → centrera + öppna objekt-arket. Körs en gång, när kartan och objekten är redo. Okänt objekt eller
  // objekt utan koordinat → länken släpps och vanliga översikten (auto-inpassning) tar över.
  useEffect(() => {
    const dl = djupLankRef.current; const map = mapRef.current;
    if (!dl.id || dl.klar || !map || !mapStyleLoaded || laddar || rollLaddar) return; // väntar in rollen: ett ark får inte öppnas åt någon som saknar rätt till det
    dl.klar = true;
    if (!kanOppnaArk) { setDjupLankKlar(true); return; } // förare utan giltig maskin / okänd roll: länken öppnar inget ark — kartan får sin vanliga inpassning
    const o = objekt.find((x) => x.id === dl.id);
    if (!o || o.lat == null || o.lng == null) { setDjupLankKlar(true); return; }
    didFitRef.current = true; // klart — ingen flott-inpassning över det här
    const H = map.getContainer().clientHeight;
    map.easeTo({ center: [o.lng, o.lat], zoom: 14, offset: [0, -Math.round(H * 0.18)], duration: 500 }); // förskjuten uppåt: prickens plats ligger ovanför arket
    setSelObjekt(o.id);
  }, [objekt, mapStyleLoaded, laddar, rollLaddar, kanOppnaArk]);

  // Zoom-/urvals-styrd synlighet. Prick: visas om inzoomad ELLER utzoom-flagga. Namn-etikett:
  // bara utan vald maskin (då sköter rutt-chips namnen), bara namnbara (ej avslutade), bara ≥ tröskel.
  const syncDotVisibility = useCallback(() => {
    const map = mapRef.current; if (!map) return;
    const z = map.getZoom(); const S = selRef.current;
    const grot = grotOppenRef.current; // GROT-arket öppet: övriga prickar är dämpade (restyleSelection) och får ingen namn-etikett som kan skjuta undan en GROT-etikett
    dotsRef.current.forEach((d) => {
      const dotVisible = z >= THRESHOLD_ZOOM || d.desc.utzoom;
      d.el.style.display = dotVisible ? 'block' : 'none';
      const namnSyns = dotVisible && !S && d.desc.namnbar && z >= THRESHOLD_ZOOM && !(grot && !d.grot);
      const datumSyns = dotVisible && grot && !!d.desc.etikett; // brådskande datumskylt: ALLA zoomnivåer — prickar slås aldrig ihop till kluster, så skylten är aldrig borta
      d.namn.style.display = namnSyns ? 'inline' : 'none';
      d.fynd.style.display = namnSyns && d.fyndOrd ? 'inline' : 'none';
      d.datum.style.display = datumSyns ? 'inline' : 'none';
      d.datum.style.marginRight = namnSyns ? '6px' : '0'; // luft mellan datum och namn; skylten med bara datum får ingen tom kant
      d.label.style.display = (namnSyns || datumSyns) ? 'block' : 'none';
    });
  }, []);
  useEffect(() => { syncDotVisibility(); layoutLabels(); }, [zoomNiva, syncDotVisibility, layoutLabels]);


  const restyleSelection = useCallback(() => {
    const map = mapRef.current; if (!map) return;
    const S = selRef.current;
    const koObj = valdKoObjekt(S); // live preview under drag, annars ur forslag
    const forslagKo = S ? (forslagRef.current.get(S)?.ko ?? []) : [];
    const troligtSet = new Set(forslagKo.filter((p) => p.troligt).map((p) => p.objekt.id)); // tentativ 2:a dämpas, även under drag
    const koIds = new Set<string>(koObj.map((o) => o.id));

    machMarkersRef.current.forEach((mm, mid) => {
      const sel = mid === S;
      mm.square.style.width = sel ? '16px' : '12px'; mm.square.style.height = sel ? '16px' : '12px';
      mm.square.style.left = sel ? '-8px' : '-6px'; mm.square.style.top = sel ? '-8px' : '-6px';
      mm.label.style.opacity = (!S || sel) ? '1' : '0.28';
      mm.square.style.opacity = (!S || sel) ? '1' : '0.28';
      mm.square.style.boxShadow = sel ? `0 0 0 4px rgba(255,255,255,0.35), 0 1px 4px rgba(0,0,0,0.4)` : '0 1px 4px rgba(0,0,0,0.4)'; // vald = vit ring (blått är bara navigering)
    }); // etikett-/klustersynlighet ägs av layoutMachines (anropas sist)
    dotsRef.current.forEach((d, id) => {
      const desc = d.desc;
      // Dämpad = en maskin är vald och pricken ligger inte i dess kö, ELLER GROT-arket är öppet och pricken inte hör till GROT-listan.
      const dampad = (S && !koIds.has(id)) || (grotOppenRef.current && !d.grot);
      const op = dampad ? 0.1 : desc.opacity;
      const px = desc.size;
      const base = `position:absolute;box-sizing:border-box;left:${-px / 2}px;top:${-px / 2}px;width:${px}px;height:${px}px;border-radius:50%;`;
      // Halo = 1,5 px vit ytterkant + mjuk skugga så prickarna lyfter från ljus topografi. Avslutade orörda.
      const halo = desc.halo ? `0 0 0 1.5px rgba(255,255,255,0.95), 0 1px 3px rgba(0,0,0,0.35)` : `0 0 0 1px rgba(0,0,0,0.25)`;
      if (desc.form === 'ring') d.circle.style.cssText = base + `background:transparent;border:3px solid ${LIT_LINE};opacity:${op};box-shadow:${halo}`; // ihålig ring: 18 px, 3 px mörk kontur, vit halo
      else d.circle.style.cssText = base + `background:${desc.color};opacity:${op};box-shadow:${halo}`;
      if (desc.etikett) d.circle.style.boxShadow = '0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,0.45)'; // brådskande GROT-prick: kraftigare vit halo (2 px)
      d.label.style.left = `${Math.round(px / 2) + 4}px`; d.label.style.top = '-9px'; d.label.style.opacity = String(op);
      d.el.style.zIndex = desc.etikett ? '1' : ''; // brådskande prick + skylt över övriga prickar (annars skymmer senare prickar datumet)
      d.label.style.pointerEvents = desc.etikett ? 'auto' : 'none'; d.label.style.cursor = desc.etikett ? 'pointer' : ''; // datumskylten är en del av pricken: tryck öppnar raden (annars träffar trycket kartan och stänger arket)
    });
    syncDotVisibility();
    if (map.getLayer('routes')) map.getSource('routes'); // paint är data-driven (uppdateras i rutt-effekten)

    stopMarkersRef.current.forEach((m) => m.remove()); stopMarkersRef.current = []; stopChipsRef.current = [];
    if (S) {
      // Planen på kartan (Martin 2026-11-06): en grön prick med siffran (samma siffra som i arkets plan) och det KORTA namnet bredvid.
      // Inga km-skyltar på linjen — km står i arket. Krockar två namn göms det senare (layoutStopChips), siffran står alltid kvar.
      const korta = kortaNamn(koObj.map((o) => o.namn));
      koObj.forEach((o, i) => {
        if (o.lat == null || o.lng == null) return;
        const troligt = troligtSet.has(o.id);
        // Traktanalysen syns också i planen (Martin 2026-11-06: "jag ser det inte på trakten från jag trycker på wisenten"):
        // samma signal som översiktskartan — orange ring runt siffran och ordet efter namnet. Hela listan står i arket.
        const fyndOrd = analysKortOrd(lasTraktAnalys(o));
        const circ = document.createElement('div');
        circ.style.cssText = `width:26px;height:26px;border-radius:50%;background:${FARG.gron};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:${FARG.bg};opacity:${troligt ? 0.6 : 1};pointer-events:none;box-shadow:0 0 0 2px ${FARG.text}${fyndOrd ? `,0 0 0 5px ${FARG.orange}` : ''},0 1px 4px rgba(0,0,0,0.4)`;
        circ.textContent = String(i + 1);
        stopMarkersRef.current.push(new window.maplibregl.Marker({ element: circ, anchor: 'center' }).setLngLat([o.lng, o.lat]).addTo(map));
        const nameChip = document.createElement('div');
        nameChip.style.cssText = `padding:3px 8px;background:${CHIP_BG};border-radius:8px;font-size:12px;font-weight:600;color:${FARG.text};white-space:nowrap;pointer-events:none;opacity:${troligt ? 0.8 : 1};box-shadow:0 2px 8px rgba(0,0,0,0.35)`;
        nameChip.textContent = `${korta[i]}${arGrotKo(o) ? ' · GROT' : ''}`; // GROT-trakter märks
        if (fyndOrd) { const f = document.createElement('span'); f.style.color = FARG.orange; f.textContent = ` · ${fyndOrd}`; nameChip.appendChild(f); }
        stopMarkersRef.current.push(new window.maplibregl.Marker({ element: nameChip, anchor: 'left', offset: [18, 0] }).setLngLat([o.lng, o.lat]).addTo(map));
        stopChipsRef.current.push(nameChip);
      });
      requestAnimationFrame(() => layoutStopChips());
    }
    layoutMachines(); // klustring + etikettsynlighet speglar urvalet
  }, []);

  // grotOppen: öppnas/stängs GROT-arket ska skördarna gömmas/visas och prickarna dämpas/återställas direkt (restyleSelection
  // kör layoutMachines + prickarnas stil). Stängs arket kommer allt tillbaka.
  useEffect(() => {
    restyleSelection(); layoutLabels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selMaskin, ruttVersion, forslag, restyleSelection, layoutLabels, grotOppen]);

  // Tryck på maskin → passa in maskin + alla kö-objekt EN gång (padding så allt ligger ovanför arket).
  // Rör sig aldrig igen förrän användaren zoomar/panorerar eller väljer annan maskin. Ryms allt redan: ingen rörelse.
  const fitSelRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded) return;
    if (!selMaskin) { fitSelRef.current = null; return; }
    if (fitSelRef.current === selMaskin || ordnaRef.current) return; // redan inpassad, el. redigering äger kameran
    const f = forslag.get(selMaskin); if (!f) return;
    const pts: [number, number][] = [];
    if (f.koordinat) pts.push([f.koordinat.lng, f.koordinat.lat]); // markören (stammen)
    f.ko.forEach((p) => { if (p.objekt.lat != null && p.objekt.lng != null) pts.push([p.objekt.lng, p.objekt.lat]); });
    if (!pts.length) return;
    fitSelRef.current = selMaskin;
    const C = map.getContainer(); const W = C.clientWidth, H = C.clientHeight;
    const padT = 80, padSide = 40, padBot = Math.round(H * 0.42); // botten = arkets höjd (route ovanför)
    const inside = pts.every((p) => { const s = map.project(p); return s.x >= padSide && s.x <= W - padSide && s.y >= padT && s.y <= H - padBot; });
    if (inside) return; // ryms redan ovanför arket → rör inte kameran
    if (pts.length === 1) map.easeTo({ center: pts[0], zoom: Math.max(map.getZoom(), 12), duration: 500 });
    else { const b = new window.maplibregl.LngLatBounds(); pts.forEach((p) => b.extend(p)); map.fitBounds(b, { padding: { top: padT, left: padSide, right: padSide, bottom: padBot }, maxZoom: 14, duration: 500 }); }
  }, [selMaskin, forslag, mapStyleLoaded]);

  // ── kö-skrivningar (v2:s egna; rör aldrig OversiktMaskiner) ──
  // VERIFIERADE (ko-skriv.ts): kön läses färskt, skrivs, och läses tillbaka — det som avgör är vad som ligger i databasen, inte
  // om anropet svarade. Svaret är null när det landade, annars ett meddelande som arket visar ("Kunde inte spara — försök
  // igen"); tekniken går till konsolen. Kön på skärmen byts ALLTID mot det som faktiskt ligger i databasen — lyckat eller inte —
  // och kan inte kön läsas lämnas skärmen orörd. En skrivning i taget (koKor): två tryck i rad läser aldrig samma kö.
  const koKor = useRef(skapaKoKedja()).current;
  const koSkriv = useCallback(async (op: () => Promise<KoSvar>): Promise<string | null> => {
    try {
      const r = await koKor(op);
      if (r.ko) setMaskinKo(r.ko);
      return r.ok ? null : r.meddelande;
    } catch (e) {
      console.error('[Översikt v2] köskrivningen kastade', e);
      const ko = await lasKo(supabase);
      if (ko) setMaskinKo(ko);
      return ko ? KO_SPARFEL : KO_LASFEL;
    }
  }, [koKor]);
  const laggIKo = useCallback((maskinId: string, objektId: string) => koSkriv(() => laggIKoVerifierat(supabase, maskinId, objektId)), [koSkriv]);
  const flyttaKo = useCallback((koId: string, tillMaskin: string) => koSkriv(() => flyttaKoVerifierat(supabase, koId, tillMaskin)), [koSkriv]);
  const taBortKo = useCallback((koId: string) => koSkriv(() => taBortKoVerifierat(supabase, koId)), [koSkriv]);
  // Varje släpp sparar: skriv om ordning (0..n). De synliga i ny ordning först, dolda
  // (avslutade/nu) läggs efter så gamla vyns kö inte tappar rader. Ingen Spara-knapp.
  const skrivOrdning = useCallback(async (maskinId: string, orderedVisibleKoIds: string[]) => {
    const fel = await koSkriv(() => skrivOrdningVerifierat(supabase, maskinId, orderedVisibleKoIds));
    if (fel) setKoPreview(null); // kartans förhandsvisning tillbaka till kön som ligger i databasen (dra-listan ritas om i arket)
    return fel;
  }, [koSkriv]);

  // Live-preview under drag: koId-ordning → objekt → koPreview (kartan ritar om direkt, ingen skrivning).
  const hanteraOrderChange = useCallback((koIds: string[]) => {
    const koObjs = koIds.map((koId) => { const k = maskinKo.find((x) => x.id === koId); return k ? objekt.find((o) => o.id === k.objekt_id) ?? null : null; }).filter((o): o is OversiktObjekt => !!o);
    const S = selRef.current; // behåll förslagen efter kön på kartans rutt under drag
    const forslagObjs = S ? (forslagRef.current.get(S)?.ko ?? []).filter((p) => p.kalla === 'forslag').map((p) => p.objekt) : [];
    setKoPreview([...koObjs, ...forslagObjs]);
  }, [maskinKo, objekt]);
  // Redigeringsläge på/av: sätt preview, förhämta par-ben till km-cachen, krymp arket-fit på kartan.
  const hanteraOrdnaLage = useCallback((active: boolean) => {
    const map = mapRef.current;
    const f = selMaskin ? forslag.get(selMaskin) : null;
    if (!active || !f) { ordnaRef.current = false; setKoPreview(null); return; }
    ordnaRef.current = true; // hädanefter rör kartan sig inte av sig själv förrän Klar
    const koObj = f.ko.map((p) => p.objekt);
    setKoPreview(koObj);
    const start = ruttStart(f); // null för en maskin utan position — då är det bara köobjekten som ritas och förhämtas
    const punkter = [...(start ? [start] : []), ...koObj.filter((o) => o.lat != null && o.lng != null).map((o) => ({ lat: o.lat!, lng: o.lng! }))];
    // Förhämta ALLA par-ben (väggeometri + km) så en ny drag-ordning kan rita riktig vägrutt direkt;
    // det som inte hunnit cachas ritas som rak grå tills släpp. Inga anrop sker sedan mitt i draget.
    (async () => { for (let i = 0; i < punkter.length; i++) for (let j = 0; j < punkter.length; j++) if (i !== j) await vagRuttCached(punkter[i], punkter[j]); setRuttVersion((v) => v + 1); })();
    if (map && punkter.length) {
      const b = new window.maplibregl.LngLatBounds(); punkter.forEach((p) => b.extend([p.lng, p.lat]));
      const h = mapContainerRef.current?.offsetHeight ?? 600;
      map.fitBounds(b, { padding: { top: 80, left: 50, right: 50, bottom: Math.round(h * 0.45) + 48 }, maxZoom: 14, duration: 500 });
    }
  }, [selMaskin, forslag, vagRuttCached]);
  useEffect(() => { ordnaRef.current = false; setKoPreview(null); setHighlightObjekt(null); }, [selMaskin]); // byte/stängning av maskin nollar preview + redigeringslås
  useEffect(() => { restyleSelection(); }, [koPreview, restyleSelection]); // rita om numren live

  // Highlight-prick för picker-raden under fingret. Panorerar in objektet BARA om det är dolt (bakom arket/utanför vyn).
  useEffect(() => {
    const map = mapRef.current; if (!map || !mapStyleLoaded) return;
    if (highlightMarkerRef.current) { highlightMarkerRef.current.remove(); highlightMarkerRef.current = null; }
    if (!highlightObjekt) return;
    const o = objekt.find((x) => x.id === highlightObjekt); if (!o || o.lat == null || o.lng == null) return;
    const el = document.createElement('div'); el.className = 'puls';
    el.style.cssText = `width:30px;height:30px;border-radius:50%;background:rgba(10,132,255,0.3);border:3px solid ${FARG.bla};box-shadow:0 0 0 2px #fff,0 2px 10px rgba(0,0,0,0.45);pointer-events:none`;
    highlightMarkerRef.current = new window.maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([o.lng, o.lat]).addTo(map);
    const C = map.getContainer(); const W = C.clientWidth, H = C.clientHeight; const s = map.project([o.lng, o.lat]);
    const doltBakomArk = s.x < 30 || s.x > W - 30 || s.y < 60 || s.y > H * 0.5; // synlig map-yta = ovanför ~halva skärmen (arket täcker nedre)
    if (doltBakomArk) map.easeTo({ center: [o.lng, o.lat], offset: [0, -Math.round(H * 0.22)], duration: 300 });
  }, [highlightObjekt, objekt, mapStyleLoaded]);

  // härlett
  // Maskiner utan position: ALLA aktiva, inte bara de som har en kö — en skotare som aldrig skickar filer (810E) ska gå att öppna och
  // lägga i kö för även när kön är tom. Listan görs först när positionerna är lästa, annars blinkar hela flottan som "ingen position".
  const utanPosition = useMemo(() => (platserKlar ? maskiner.filter((m) => maskinAktiv(m as MaskinRad, todayISO) && !positions.get(m.maskin_id)?.koordinat) : []), [platserKlar, maskiner, positions, todayISO]);
  const utanKoord = useMemo(() => objekt.filter((o) => (o.status === 'oplanerad' || o.status === 'planerad' || STATUS_AKTIV.includes(o.status)) && (o.lat == null || o.lng == null)).length, [objekt]);
  const valt = selMaskin ? forslag.get(selMaskin) ?? null : null;
  // Planen räknar sina sträckor med samma etapper som maskin-arket (selLegs) — därför är planens maskin också den valda.
  const planF = planMaskinId ? forslag.get(planMaskinId) ?? null : null;
  useEffect(() => { if (planMaskinId && planF && selMaskin !== planMaskinId) { setSelObjekt(null); setSelMaskin(planMaskinId); } }, [planMaskinId, planF, selMaskin]);
  const objektValt = selObjekt ? objekt.find((o) => o.id === selObjekt) ?? null : null;
  // Faror och hänsyn för det som visas i arken: det som inte lästs vid start (avslutade objekt som öppnas eller ligger i en kö), det som felade
  // och det som lästs för länge sedan (VARNING_FARSK_MS — planeringen kan ha lagt till faror medan sidan stått öppen) läses (om) när arket öppnas.
  // Hänger BARA på valet (vilket ark, vilka rader) — aldrig på resultatet, så ett läsfel ger ingen loop.
  const behovNyckel = useMemo(() => {
    const ids = new Set<string>();
    if (objektValt) ids.add(objektValt.id);
    if (valt) valt.ko.forEach((p) => ids.add(p.objekt.id));
    const kortTrakt = kortMaskin ? forslag.get(kortMaskin)?.nuObjekt : null;
    if (kortTrakt) ids.add(kortTrakt.id);
    return Array.from(ids).sort().join(',');
  }, [objektValt, valt, kortMaskin, forslag]);
  useEffect(() => {
    if (laddar || fel || !behovNyckel) return;
    const behov = varningarAttLasa(behovNyckel.split(','), varningarRef.current, varningsLasning.current.lastOk, Date.now());
    if (behov.length > 0) void laddaVarningar(behov);
  }, [behovNyckel, laddar, fel, laddaVarningar]);
  // Maskiner som objekt-arket kan lägga ett objekt i kö för: alla aktiva — inte bara de med position eller kö (810E måste gå att köa).
  const kobaraSkordare = useMemo(() => maskiner.filter((m) => maskinAktiv(m as MaskinRad, todayISO) && !arSkotare(m as MaskinRad)), [maskiner, todayISO]);
  const kobaraSkotare = useMemo(() => maskiner.filter((m) => maskinAktiv(m as MaskinRad, todayISO) && arSkotare(m as MaskinRad)), [maskiner, todayISO]);
  const maskinById = useMemo(() => new Map(maskiner.map((m) => [m.maskin_id, m] as const)), [maskiner]);
  const maskinRollAv = useCallback((id: string): MaskinTyp | null => { const mm = maskinById.get(id); return mm ? (arSkotare(mm as MaskinRad) ? 'skotare' : 'skordare') : null; }, [maskinById]);
  const maskinNamnAv = useCallback((id: string): string => maskinVisningsnamn(maskinById.get(id)) || id, [maskinById]);

  // MENYN nere till höger och TRAKTER-listan (Martin 2026-11-06: kartan så ren som möjligt — listorna väljs i en meny).
  const [menyOppen, setMenyOppen] = useState(false);
  const [trakterOppen, setTrakterOppen] = useState(false);
  const trakter = useMemo(() => trakterGrupper(objekt, forslag, maskinNamnAv, (o) => listRad(lasTraktAnalys(o))), [objekt, forslag, maskinNamnAv]);
  const valjTrakt = useCallback((id: string) => {
    const o = objekt.find((x) => x.id === id); const map = mapRef.current;
    setSelMaskin(null); setGrotOppen(false); setGrotValt(null); setSelObjekt(id);
    if (map && o && o.lat != null && o.lng != null) {
      const H = map.getContainer().clientHeight;
      map.easeTo({ center: [o.lng, o.lat], zoom: Math.max(map.getZoom(), 12), offset: [0, -Math.round(H * 0.18)], duration: 500 }); // ovanför arket
    }
    if (typeof window !== 'undefined' && window.innerWidth < TRAKTER_SIDOKOLUMN_FRAN_PX) setTrakterOppen(false); // telefon: kartan med trakten är nästa skärm
  }, [objekt]);

  // MARKÄGAREN VILL (Martin 2026-12-03): markägarens tidskrav — EN tabell för hela appen (lib/tidskrav). Läses en gång; varje skrivning
  // läser tillbaka raden och lägger den i listan (ingen gissad lista efter en skrivning som inte landat).
  const [tidskrav, setTidskrav] = useState<Tidskrav[]>([]);
  const [tidskravLas, setTidskravLas] = useState<'laddar' | 'ok' | 'saknas' | 'fel'>('laddar');
  const [tkOppen, setTkOppen] = useState(false);
  const [tkNytt, setTkNytt] = useState<{ forval: { id: string; namn: string; typ?: string | null } | null } | null>(null);
  const [tkValt, setTkValt] = useState<string | null>(null);
  const [tkStart, setTkStart] = useState<{ ar: number; man: number } | null>(null);
  const [tkA4, setTkA4] = useState(false);
  const [grotA4, setGrotA4] = useState(false); // GROT-listan på A4 (lib/grotvy/a4)
  const [grotSida, setGrotSida] = useState(false); // GROT som digitalt A4 (GrotSida)
  const [tkLista, setTkLista] = useState(false);
  // Trakten öppnad från Lovat markägarna för att välja maskin: pilen i traktens ark går tillbaka till listan, och arket rullar till Kön.
  const [tkFranLista, setTkFranLista] = useState(false);
  const laddaTidskrav = useCallback(async () => {
    setTidskravLas('laddar');
    const r = await lasTidskrav(supabase);
    if (r.typ === 'ok') { setTidskrav(r.krav); setTidskravLas('ok'); } else setTidskravLas(r.typ);
  }, []);
  useEffect(() => { void laddaTidskrav(); }, [laddaTidskrav]);
  // Pushen "Markägaren vill · Bondeskog" öppnar /oversikt?tidskrav=<id>: kalendern på kravets månad, och kravet (trakten eller dess ark).
  // Parametern tas bort ur adressen efteråt så att en omladdning inte öppnar igen. Ett krav som inte finns längre: bara kalendern.
  const tkFranPush = useRef(false);
  const objektById = useMemo(() => new Map(objekt.map((o) => [o.id, o] as const)), [objekt]);
  const tkTrakt = useCallback((id: string): TidskravTrakt | null => (objektById.get(id) as TidskravTrakt | undefined) ?? null, [objektById]);
  const tkNamn = useCallback((id: string): string | null => objektById.get(id)?.namn ?? null, [objektById]);
  const tkBehover = useMemo(() => tidskrav.filter((k) => { const t = tidskravLage(k, k.objekt_id ? tkTrakt(k.objekt_id) : null, todayISO).ton; return t === 'rod' || t === 'orange'; }).length, [tidskrav, tkTrakt, todayISO]);
  const tkSok = useMemo(() => objekt.map((o) => ({ id: o.id, namn: o.namn, markagare: (o as any).markagare ?? null, vo_nummer: o.vo_nummer ?? null, status: o.status, typ: o.typ ?? null })), [objekt]);
  const ersattKrav = (k: Tidskrav) => setTidskrav((l) => [...l.filter((x) => x.id !== k.id), k].sort((a, b) => a.datum.localeCompare(b.datum)));
  const sparaTidskrav = useCallback(async (rad: Record<string, unknown>): Promise<string | null> => {
    const svar = await skapaTidskrav(supabase, rad);
    if (!svar.ok) return svar.text;
    ersattKrav(svar.krav);
    setTkStart({ ar: Number(svar.krav.datum.slice(0, 4)), man: Number(svar.krav.datum.slice(5, 7)) }); // kalendern visar månaden det hamnade i
    return null;
  }, []);
  const tkValtKrav = tkValt ? tidskrav.find((k) => k.id === tkValt) ?? null : null;
  useEffect(() => {
    if (tkFranPush.current || tidskravLas !== 'ok' || laddar || typeof window === 'undefined') return;
    const u = new URL(window.location.href); const id = u.searchParams.get('tidskrav');
    if (!id) return;
    tkFranPush.current = true;
    u.searchParams.delete('tidskrav'); window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    const k = tidskrav.find((x) => x.id === id);
    setMenyOppen(false); setTrakterOppen(false); setTkOppen(true);
    if (k) { setTkStart({ ar: Number(k.datum.slice(0, 4)), man: Number(k.datum.slice(5, 7)) }); setTkValt(k.id); }
  }, [tidskravLas, laddar, tidskrav]);
  // ÖVERBLICK (Martin 2026-12-05): alla trakter som inte är körda, per kategori och månad eller per maskin, utan karta.
  // Skördat/skotat läses först när sidan öppnas (lasFramsteg); ett läsfel är null och sidan säger det. /oversikt?overblick=1 öppnar den.
  const [obOppen, setObOppen] = useState(false);
  const [obFramsteg, setObFramsteg] = useState<Map<string, { skordat: number; skotat: number }> | null | 'laddar'>('laddar');
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const u = new URL(window.location.href);
    if (u.searchParams.get('overblick') !== '1') return;
    u.searchParams.delete('overblick'); window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    setObOppen(true);
  }, []);
  useEffect(() => {
    if (!obOppen || laddar) return;
    let avbruten = false;
    setObFramsteg('laddar');
    void lasFramsteg(supabase, objekt.map((o) => ({ id: o.id, vo_nummer: o.vo_nummer ?? null, dim_objekt_id: (o as any).dim_objekt_id ?? null, status: o.status ?? null })))
      .then((m) => { if (!avbruten) setObFramsteg(m); });
    return () => { avbruten = true; };
  }, [obOppen, laddar, objekt]);
  const obVy = useMemo(() => {
    if (!obOppen || laddar || obFramsteg === 'laddar') return null;
    const nu = new Map<string, string>();
    forslag.forEach((f, id) => { if (f.nuObjekt) nu.set(id, f.nuObjekt.id); });
    return byggOverblick({
      objekt: objekt.map((o) => ({ id: o.id, namn: o.namn, typ: o.typ ?? null, status: o.status ?? null, ar: (o as any).ar ?? null, manad: (o as any).manad ?? null,
        volym: (o as any).volym ?? null, fas: (o as any).fas ?? null, egen_skotning: (o as any).egen_skotning ?? null })),
      ko: maskinKo.map((k) => ({ maskin_id: k.maskin_id, objekt_id: k.objekt_id, ordning: k.ordning })),
      maskiner: maskiner.filter((m) => maskinAktiv(m as MaskinRad, todayISO)).map((m) => ({ id: m.maskin_id, namn: maskinNamnAv(m.maskin_id), roll: maskinRollAv(m.maskin_id) })),
      nu, framsteg: obFramsteg, krav: tidskravLas === 'ok' ? tidskrav : [], idag: todayISO,
    });
  }, [obOppen, laddar, obFramsteg, objekt, maskinKo, maskiner, forslag, tidskrav, tidskravLas, todayISO, maskinNamnAv, maskinRollAv]);
  // Vem har trakten (A4:n och Lovat markägarna): KÖN själv — samma ord som traktens ark ("H8E -26 · 1:a i kön"), och "står här" när
  // maskinen står på trakten (Trakter-listans pågår-rad). Förut lästes Trakter-listans rad, som är tom för oplanerade trakter, så en
  // oplanerad trakt i H8E:s kö stod som "Ingen maskin" (Martin 2026-12-04, Hönshylte).
  const tkMaskin = useMemo(() => {
    const plats = new Map<string, string[]>();
    const perMaskin = new Map<string, typeof maskinKo>();
    for (const k of maskinKo) perMaskin.set(k.maskin_id, [...(perMaskin.get(k.maskin_id) ?? []), k]);
    perMaskin.forEach((rader, mid) => [...rader].sort((a, b) => a.ordning - b.ordning).forEach((k, i) =>
      plats.set(k.objekt_id, [...(plats.get(k.objekt_id) ?? []), `${maskinNamnAv(mid)} · ${ordningstal(i + 1)} i kön`])));
    const star = new Map(trakter.pagar.filter((r) => r.under && !r.underOrange).map((r) => [r.id, r.under as string]));
    return (id: string) => star.get(id) ?? (plats.get(id)?.sort((a, b) => a.localeCompare(b, 'sv')).join(' · ') || null);
  }, [maskinKo, trakter, maskinNamnAv]);
  const oppnaTidskrav = useCallback((k: Tidskrav) => {
    // Kopplat krav: trakten öppnas (kraven står i dess ark). Okopplat: kravets eget ark (där kopplas det till trakten).
    if (k.objekt_id && objektById.has(k.objekt_id)) { setTkValt(null); valjTrakt(k.objekt_id); } else setTkValt(k.id);
  }, [objektById, valjTrakt]);

  // '+ Lägg till objekt'-väljaren: kandidater för vald maskin (highlightObjekt-state deklareras ovan).
  const laggKandidater = useMemo<LaggKand[]>(() => {
    if (!valt || !selMaskin) return [];
    const m = maskiner.find((x) => x.maskin_id === selMaskin);
    const skotare = arSkotare(m as MaskinRad);
    const klarT = (m as any)?.klarar_typ ?? null; const roll = (m as any)?.skotar_roll ?? null;
    const start = laggStart(valt); const nuId = valt.nuObjekt?.id ?? null;
    const rows: LaggKand[] = [];
    for (const o of objekt) {
      if (o.lat == null || o.lng == null || o.id === nuId || STATUS_AVSLUTADE.includes(o.status)) continue;
      let m3: number | null = null;
      if (skotare) {
        if (!rollMatcharTyp(roll, o.typ)) continue;
        const agg = o.vo_nummer ? skord[o.vo_nummer] : undefined;
        const backen = agg && agg.skordat > 0 ? paBackenKvar(agg.skordat, agg.skotat, agg.egenSkotning) : 0;
        if (!backen || backen <= 0) continue; // bara objekt med virke på backen
        m3 = backen;
      } else {
        if (o.status !== 'planerad' || !klararObjekt(klarT, o.typ)) continue; // planerade som klarar_typ
        m3 = o.volym_planerad ?? (o.volym || null);
      }
      // Kö över roller: bara en maskin av SAMMA roll spärrar. En skördares objekt kan läggas i en skotares kö och tvärtom — då visas
      // "i kö för X" som info, raden går att välja.
      const kl = koLaget({ objektId: o.id, maskinId: selMaskin, roll: skotare ? 'skotare' : 'skordare', ko: maskinKo, rollAv: maskinRollAv, namnAv: maskinNamnAv });
      rows.push({ id: o.id, namn: o.namn, atgard: o.atgard || (o.typ === 'gallring' ? 'Gallring' : 'Slutavverkning'), m3, lat: o.lat, lng: o.lng, koMaskinNamn: kl.spar.length ? kl.spar.join(', ') : null, koInfo: kl.info.length ? kl.info.join(', ') : null });
    }
    const avst = (r: LaggKand) => start ? (legKmCache(start, { lat: r.lat, lng: r.lng }) ?? haversineKm(start, { lat: r.lat, lng: r.lng })) : Infinity; // väg om cachat, annars fågelväg
    return [...rows].sort((a, b) => avst(a) - avst(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valt, selMaskin, maskiner, objekt, skord, maskinKo, ruttVersion, maskinRollAv, maskinNamnAv]);
  const laggKmTill = useCallback((k: LaggKand): number | null => { const f = selMaskin ? forslag.get(selMaskin) : null; const start = f ? laggStart(f) : null; return start ? legKmCache(start, { lat: k.lat, lng: k.lng }) : null; }, [selMaskin, forslag, legKmCache]);
  const hanteraLaggLage = useCallback((active: boolean) => {
    if (!active) { setHighlightObjekt(null); return; }
    const f = selMaskin ? forslag.get(selMaskin) : null; const start = f ? laggStart(f) : null; if (!start) return;
    const mal = laggKandidater.slice(0, 40).map((k) => ({ lat: k.lat, lng: k.lng })); // förhämta vägavstånd (väg-km + omsortering)
    (async () => { let n = 0; for (const t of mal) { await vagRuttCached(start, t); if (++n % 8 === 0) setRuttVersion((v) => v + 1); } setRuttVersion((v) => v + 1); })(); // bumpa i klump, inte per anrop
  }, [selMaskin, forslag, laggKandidater, vagRuttCached]);
  const valjLaggObjekt = useCallback((objektId: string): Promise<string | null> => { setHighlightObjekt(null); return selMaskin ? laggIKo(selMaskin, objektId) : Promise.resolve(null); }, [selMaskin, laggIKo]);
  // Arkets km per ben (vald maskins fasta kö) ur rutt-cachen; miss → null ("–"). ruttVersion → uppdateras när ORS svarat.
  const selLegs = useMemo(() => {
    if (!valt) return [] as (number | null)[]; // en maskin utan position: första sträckan har ingen start (null → '–'), resten räknas
    const pts: ({ lat: number; lng: number } | null)[] = [ruttStart(valt), ...valt.ko.map((p) => (p.objekt.lat != null && p.objekt.lng != null ? { lat: p.objekt.lat, lng: p.objekt.lng } : null))];
    const out: (number | null)[] = [];
    for (let i = 1; i < pts.length; i++) out.push(legKmCache(pts[i - 1], pts[i]));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valt, ruttVersion, legKmCache]);

  // ── GROT-arket (chip → lista → objekt) ──
  const grotAvst = useGrotVagAvstand(grotLista, grotOppen); // vägavstånd mellan GROT-objekten hämtas först när arket öppnas
  const grotListRullRef = useRef(0); // listans rullningsläge — tillbaka-pilen från ett objekt landar där man var
  const grotListLageRef = useRef<ArkLage>('halv'); // listarkets läge (halv/full) — chippen öppnar alltid i halvläge, tillbaka-pilen återvänder till det man lämnade
  const grotRadPer = useMemo(() => new Map<string, GrotRad>((grotLista?.alla ?? []).map((r): [string, GrotRad] => [r.id, r])), [grotLista]);
  const grotNamnFor = useCallback((maskinId: string) => grotSkotare.find((s) => s.id === maskinId)?.namn
    || maskinVisningsnamn(maskiner.find((m) => m.maskin_id === maskinId)) || maskinId, [grotSkotare, maskiner]);
  const grotHogerText = (rad: GrotRad): string => {
    if (rad.staarHar) return `${grotNamnFor(rad.staarHar.maskinId)} står här`;
    const n = narmasteVag(rad.id, grotAvst.kandidater, grotAvst.km);
    return n ? avstandText(n.km, grotRadPer.get(n.annanId)?.namn) : '–';
  };
  const valtGrotRad = grotValt ? grotRadPer.get(grotValt) ?? null : null;
  const objektStatusPer = useMemo(() => new Map<string, string>(objekt.map((o): [string, string] => [o.id, o.status])), [objekt]);
  const koForGrotValt: ArkKo | null = useMemo(() => {
    const objektId = valtGrotRad?.objekt?.id;
    // "I kö" = i en SKOTARES kö. En gammal rad i en skördares kö är en kvarleva (v2 döljer den) och räknas inte.
    const post = objektId ? maskinKo.find((k) => k.objekt_id === objektId && grotSkotare.some((s) => s.id === k.maskin_id)) : undefined;
    if (!post) return null;
    // Platsen räknas bland raderna som SYNS i kön (avslutade göms, utom GROT-väntande) — annars blir "3:a" fel när en gammal rad ligger dold före.
    const syns = (k: MaskinKoItem) => { const st = objektStatusPer.get(k.objekt_id); return st != null && (!STATUS_AVSLUTADE.includes(st) || grotIds.has(k.objekt_id)); };
    const egna = maskinKo.filter((k) => k.maskin_id === post.maskin_id && syns(k)).sort((a, b) => a.ordning - b.ordning || (a.id < b.id ? -1 : 1));
    return { post, maskinNamn: grotNamnFor(post.maskin_id), plats: egna.findIndex((k) => k.id === post.id) + 1 };
  }, [valtGrotRad, maskinKo, grotSkotare, grotNamnFor, objektStatusPer, grotIds]);
  const oppnaGrot = () => { setSelMaskin(null); setSelObjekt(null); setGrotValt(null); grotListLageRef.current = 'halv'; setGrotOppen(true); };
  const stangGrot = useCallback(() => { setGrotOppen(false); setGrotValt(null); }, []);
  const tillbakaTillGrotLista = useCallback(() => setGrotValt(null), []);

  // GROT-köskrivningar: verifierade — kön läses tillbaka och raden ska finnas (eller vara borta), annars får användaren veta.
  const grotLasKo = useCallback(async (): Promise<MaskinKoItem[] | null> => {
    const { data, error } = await supabase.from('maskin_ko').select('id, maskin_id, objekt_id, ordning, created_at').order('ordning').order('id');
    return error ? null : ((data || []) as MaskinKoItem[]);
  }, []);
  const grotLaggIKo = useCallback(async (maskinId: string, objektId: string): Promise<string | null> => {
    const nu = await grotLasKo();
    if (!nu) return 'Kunde inte läsa kön. Försök igen.';
    if (!nu.some((k) => k.maskin_id === maskinId && k.objekt_id === objektId)) {
      const maxOrd = nu.filter((k) => k.maskin_id === maskinId).reduce((m, k) => Math.max(m, k.ordning), -1);
      const { error } = await supabase.from('maskin_ko').insert({ maskin_id: maskinId, objekt_id: objektId, ordning: maxOrd + 1 });
      if (error) return 'Kunde inte lägga i kön. Försök igen.';
    }
    const efter = await grotLasKo(); // insert utan fel bevisar inte att raden finns — läs tillbaka INNEHÅLLET
    if (!efter) return 'Kunde inte läsa kön efteråt. Ladda om sidan.';
    setMaskinKo(efter);
    return efter.some((k) => k.maskin_id === maskinId && k.objekt_id === objektId) ? null : 'Ändringen landade inte. Försök igen.';
  }, [grotLasKo]);
  const grotTaBortKo = useCallback(async (koId: string): Promise<string | null> => {
    const { error } = await supabase.from('maskin_ko').delete().eq('id', koId);
    if (error) return 'Kunde inte ta bort ur kön. Försök igen.';
    const efter = await grotLasKo();
    if (!efter) return 'Kunde inte läsa kön efteråt. Ladda om sidan.';
    setMaskinKo(efter);
    return efter.some((k) => k.id === koId) ? 'Ändringen landade inte. Försök igen.' : null;
  }, [grotLasKo]);

  // Markägarens datum (bortkört senast): direktspar, VERIFIERAT — sparaFalt läser tillbaka värdet på varje rad
  // och svarar ok först när det som står i databasen är det som skickades. Skrivs över hela VO-gruppen (samma regel som
  // redigeringsvyn); syskonen slås upp färskt, för grotRaw har bara de GROT-anpassade raderna. Landar det speglas patchen i
  // råraderna, så listan, chippen och arket räknar om utan ny hämtning. Returnerar null när det landade, annars ett fel.
  const grotSpara = useCallback(async (rad: GrotRad, patch: GrotSkrivning): Promise<string | null> => {
    const vo = (rad.voNummer ?? '').trim();
    let dimIds = [rad.id];
    if (vo) {
      const { data, error } = await supabase.from('dim_objekt').select('objekt_id').eq('vo_nummer', vo).order('objekt_id');
      if (error) { console.error('[Översikt v2] kunde inte läsa objektets VO-grupp', error.message); return 'Kunde inte spara. Försök igen.'; }
      const funna = ((data || []) as { objekt_id: string }[]).map((r) => r.objekt_id);
      if (funna.indexOf(rad.id) < 0) return 'Objektet finns inte längre. Ladda om sidan.';
      dimIds = funna;
    }
    const res = await sparaFalt({ dimObjektIds: dimIds, voNummer: vo || null }, patch);
    if (!res.ok) { console.error('[Översikt v2] GROT-sparningen landade inte', res.message); return 'Kunde inte spara. Försök igen.'; }
    setGrotRaw((prev) => (prev ? medDimPatch(prev, dimIds, patch) : prev));
    return null;
  }, []);

  // ── MASKINERNA (raden längst ner och kortet) — texten i maskinLage.ts ──
  const maskinIn = useMemo<MaskinIn[]>(() => {
    const ut: MaskinIn[] = [];
    forslag.forEach((f, mid) => ut.push({ id: mid, namn: maskinNamnAv(mid), typ: f.typ, tidpunkt: positions.get(mid)?.tidpunkt ?? null, harPosition: !!f.koordinat, trakt: f.nuObjekt?.namn ?? null }));
    return ut;
  }, [forslag, positions, maskinNamnAv]);
  const raderNu = useMemo(() => maskinRader(maskinIn, new Date()), [maskinIn]);
  const sammanf = useMemo(() => sammanfattning(raderNu), [raderNu]);
  maskinTryckRef.current = (mid: string) => {
    if (!kanOppnaArkRef.current) return;
    setSelObjekt(null); setSelMaskin(null); setGrotOppen(false); setGrotValt(null); setListaOppen(false); setTrakterOppen(false);
    setKortMaskin(mid);
    const f = forslag.get(mid); const map = mapRef.current;
    const pt = f?.nuObjekt?.lat != null && f.nuObjekt.lng != null ? { lat: f.nuObjekt.lat, lng: f.nuObjekt.lng } : f?.koordinat ?? null;
    const maskinPt = f?.koordinat ?? pt;
    if (map && maskinPt) {
      const H = map.getContainer().clientHeight;
      map.easeTo({ center: [maskinPt.lng, maskinPt.lat], zoom: Math.max(map.getZoom(), 14), offset: [0, -Math.round(H * 0.22)], duration: 500 }); // ovanför kortet
    }
  };
  const kortF = kortMaskin ? forslag.get(kortMaskin) ?? null : null;
  const kortVy = useMemo(() => {
    if (!kortMaskin || !kortF) return null;
    const mi = maskinIn.find((m) => m.id === kortMaskin); if (!mi) return null;
    const o = kortF.nuObjekt; const agg = o?.vo_nummer ? skord[o.vo_nummer] : undefined;
    const n = nastaAv(kortF);
    return maskinKort({ maskin: mi, volym: o?.volym ?? null, skord: agg ? { skordat: agg.skordat, skotat: agg.skotat, egenSkotning: agg.egenSkotning || !!(o as any)?.egen_skotning } : null, nasta: n && n.id !== o?.id ? koNamn(n) : null }, new Date());
  }, [kortMaskin, kortF, maskinIn, skord]);

  return (
    <div style={{ position: 'relative', height: 'calc(100vh - 56px - env(safe-area-inset-top))', width: '100%', background: FARG.bg, color: FARG.text, fontFamily: FONT, overflow: 'hidden', WebkitFontSmoothing: 'antialiased' }}>
      <style>{designCss}</style>
      <div ref={mapContainerRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Läsfel som inte stoppar kartan (kön, virke på backen, var maskinerna står, GROT): rader överst, var och en med "Försök igen" — under
          GROT-chippen när den finns. */}
      {!laddar && !fel && (lasFel.ko || lasFel.skord || lasFel.pos || lasFel.posDelvis || lasFel.grot) && (
        <LasFelBanner topp={AVSTAND.m} poster={[
          ...(lasFel.ko ? [{ id: 'ko', text: LASFEL_KO, onForsok: refetchKo }] : []),
          ...(lasFel.skord ? [{ id: 'skord', text: LASFEL_SKORD, onForsok: laddaSkord }] : []),
          ...(lasFel.pos ? [{ id: 'pos', text: LASFEL_POS, onForsok: laddaPlatser }] : []),
          ...(lasFel.posDelvis ? [{ id: 'posdelvis', text: LASFEL_POS_DELVIS, onForsok: laddaPlatser }] : []),
          ...(lasFel.grot ? [{ id: 'grot', text: LASFEL_GROT, onForsok: laddaGrot }] : []),
        ]} />
      )}

      {/* MENYN — EN knapp nere till höger; listorna (Trakter, GROT, Min plan) väljs här. Orange prick = något behöver dig. */}
      {!laddar && !fel && kanOppnaArk && !selMaskin && !selObjekt && !grotOppen && !menyOppen && !listaOppen && !kortMaskin && !(planF && planMaskinId) && (
        <KartMenyKnapp onClick={() => setMenyOppen(true)} prick={kanRedigera && (grotSnart > 0 || trakter.utanMaskin > 0 || tkBehover > 0)} />
      )}
      {menyOppen && (
        <KartMeny onStang={() => setMenyOppen(false)} rader={[
          { id: 'overblick', text: 'Överblick', under: 'Allt som är inlagt, per månad och maskin',
            onClick: () => { setMenyOppen(false); setTrakterOppen(false); setTkOppen(false); setObOppen(true); } },
          { id: 'trakter', text: `Trakter · ${trakter.antal}`, under: kanRedigera && trakter.utanMaskin > 0 ? `${trakter.utanMaskin} planerade utan maskin` : null, underOrange: true,
            onClick: () => { setMenyOppen(false); setSelMaskin(null); setTkOppen(false); setTrakterOppen(true); } },
          ...(kanRedigera && grotLista && grotLista.alla.length > 0 ? [{ id: 'grot', text: `GROT · ${grotLista.alla.length}`, under: grotSnart > 0 ? `${grotSnart} snart` : null, underOrange: true,
            onClick: () => { setMenyOppen(false); setTrakterOppen(false); setTkOppen(false); oppnaGrot(); } }] : []),
          ...(egenMaskinId ? [{ id: 'plan', text: 'Min plan', onClick: () => { setMenyOppen(false); setTrakterOppen(false); setTkOppen(false); setVisaKarta(false); } }] : []),
          // MARKÄGAREN VILL: kalendern (alla läser), och för admin genvägen under telefonsamtalet — rutan öppnas direkt.
          { id: 'tidskrav', text: tidskravLas === 'ok' ? `Markägaren vill · ${tidskrav.filter((k) => !k.klar_at).length}` : 'Markägaren vill',
            under: tkBehover > 0 ? `${tkBehover} behöver dig` : null, underOrange: true,
            onClick: () => { setMenyOppen(false); setTrakterOppen(false); setSelMaskin(null); setSelObjekt(null); setTkOppen(true); } },
          ...(kanRedigera && tidskravLas === 'ok' ? [{ id: 'tidskrav-ny', text: '+ Markägare vill …', onClick: () => { setMenyOppen(false); setTkNytt({ forval: null }); } }] : []),
        ]} />
      )}
      {trakterOppen && !laddar && !fel && (
        <TrakterPanel grupper={trakter} valt={selObjekt} onValj={valjTrakt} onStang={() => setTrakterOppen(false)} onOverblick={() => setObOppen(true)} />
      )}
      {tkOppen && !laddar && !fel && (
        <TidskravPanel krav={tidskrav} lasning={tidskravLas} trakt={tkTrakt} traktNamn={tkNamn} idag={todayISO} kanRedigera={kanRedigera}
          start={tkStart ?? tidskravStart(tidskrav, tkTrakt, todayISO)}
          onNytt={() => setTkNytt({ forval: null })} onOppnaKrav={(k) => { oppnaTidskrav(k); if (k.objekt_id && typeof window !== 'undefined' && window.innerWidth < TRAKTER_SIDOKOLUMN_FRAN_PX) setTkOppen(false); }}
          onStang={() => setTkOppen(false)} onForsok={laddaTidskrav} onLista={() => setTkLista(true)} />
      )}
      {obOppen && (
        <OverblickSida vy={obVy} onStang={() => setObOppen(false)}
          onOppnaTrakt={(id) => { setObOppen(false); valjTrakt(id); }} />
      )}
      {tkLista && tidskravLas === 'ok' && (
        <LovatSida underlag={{ krav: tidskrav, trakt: tkTrakt, traktNamn: tkNamn, maskin: tkMaskin, idag: todayISO }} objekt={tkSok} kanRedigera={kanRedigera}
          onAndra={async (k, p) => { const r = await andraTidskrav(supabase, k.id, p); if (!r.ok) return r.text; ersattKrav(r.krav); return null; }}
          onKoppla={async (k, id) => { const r = await kopplaTidskrav(supabase, k.id, id); if (!r.ok) return r.text; ersattKrav(r.krav); return null; }}
          onBocka={async (k) => { const r = await bockaTidskrav(supabase, k.id, true); if (!r.ok) return r.text; ersattKrav(r.krav); return null; }}
          onTaBort={async (k) => { const r = await taBortTidskrav(supabase, k.id); if (!r.ok) return r.text; setTidskrav((l) => l.filter((x) => x.id !== k.id)); return null; }}
          onOppnaTrakt={(id) => { setTkLista(false); valjTrakt(id); if (typeof window !== 'undefined' && window.innerWidth < TRAKTER_SIDOKOLUMN_FRAN_PX) setTkOppen(false); }}
          onMaskin={(id) => { setTkLista(false); setTkFranLista(true); valjTrakt(id); if (typeof window !== 'undefined' && window.innerWidth < TRAKTER_SIDOKOLUMN_FRAN_PX) setTkOppen(false); }}
          onA4={() => setTkA4(true)} onNytt={kanRedigera ? () => setTkNytt({ forval: null }) : null}
          onStang={() => setTkLista(false)} />
      )}
      {tkA4 && (
        <PdfForhandsvisning
          skapa={async () => {
            const { skapaArbetsmiljoPdf } = await import('@/lib/arbetsmiljo/pdf');
            return skapaArbetsmiljoPdf(tidskravDokument({ krav: tidskrav, trakt: tkTrakt, traktNamn: tkNamn, maskin: tkMaskin, idag: todayISO }));
          }}
          filnamn={`lovat-markagarna-${todayISO}`} titel="Lovat markägarna" onStang={() => setTkA4(false)} />
      )}
      {grotSida && grotLista && (
        <GrotSida lista={grotLista} idag={todayISO}
          onOppna={(r) => { setGrotSida(false); setGrotValt(r.id); }} onPdf={() => setGrotA4(true)} onStang={() => setGrotSida(false)} />
      )}
      {grotA4 && grotLista && (
        <PdfForhandsvisning
          skapa={async () => {
            const { skapaArbetsmiljoPdf } = await import('@/lib/arbetsmiljo/pdf');
            return skapaArbetsmiljoPdf(grotDokument(grotLista, todayISO));
          }}
          filnamn={`ris-kvar-${todayISO}`} titel={RIS_TITEL} onStang={() => setGrotA4(false)} />
      )}
      {tkNytt && (
        <TidskravInmatning objekt={tkSok} krav={tidskrav} forval={tkNytt.forval} idag={todayISO}
          onSpara={sparaTidskrav} onStang={() => setTkNytt(null)} />
      )}
      {tkValtKrav && (
        <TidskravKravArk k={tkValtKrav} traktNamn={tkValtKrav.objekt_id ? tkNamn(tkValtKrav.objekt_id) : null}
          trakt={tkValtKrav.objekt_id ? tkTrakt(tkValtKrav.objekt_id) : null} objekt={tkSok} idag={todayISO} kanRedigera={kanRedigera}
          onBocka={async (klar) => { const r = await bockaTidskrav(supabase, tkValtKrav.id, klar); if (!r.ok) return r.text; ersattKrav(r.krav); return null; }}
          onKoppla={async (id) => { const r = await kopplaTidskrav(supabase, tkValtKrav.id, id); if (!r.ok) return r.text; ersattKrav(r.krav); return null; }}
          onTaBort={async () => { const r = await taBortTidskrav(supabase, tkValtKrav.id); if (!r.ok) return r.text; setTidskrav((l) => l.filter((x) => x.id !== tkValtKrav.id)); return null; }}
          onOppnaTrakt={tkValtKrav.objekt_id === selObjekt ? null : (id) => { setTkValt(null); valjTrakt(id); if (typeof window !== 'undefined' && window.innerWidth < TRAKTER_SIDOKOLUMN_FRAN_PX) setTkOppen(false); }}
          onStang={() => setTkValt(null)} />
      )}

      {laddar && (
        <div style={{ position: 'absolute', inset: 0, background: FARG.bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.m, zIndex: 10 }}>
          <div className="puls" style={{ ...TYP.rubrik, color: FARG.text2 }}>Laddar kartan…</div>
          <div style={{ ...TYP.meta, color: FARG.text3 }}>Hämtar maskiner och objekt</div>
        </div>
      )}
      {fel && (
        <div style={{ position: 'absolute', inset: 0, background: FARG.bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.l, padding: `0 ${AVSTAND.xxl}px`, textAlign: 'center', zIndex: 10 }}>
          <div style={{ ...TYP.rubrik }}>Kunde inte läsa</div>
          <div style={{ ...TYP.meta, color: FARG.text2, maxWidth: 260, lineHeight: 1.5 }}>Kontrollera uppkopplingen och försök igen.</div>
          <button onClick={() => fetchAll()} style={{ minHeight: 48, padding: `0 ${AVSTAND.xl}px`, borderRadius: RADIE.knapp, border: 'none', cursor: 'pointer', fontFamily: 'inherit', ...TYP.listtitel, color: FARG.bg, background: FARG.text }}>Försök igen</button>
        </div>
      )}

      {/* MASKINERNA — EN hopfälld rad längst ner (Martin 2026-12-06): "Maskiner · 2 kör nu · 1 har inte hörts av". Tryck eller dra upp →
          en rad per maskin; ett tryck på en maskin flyger dit och öppnar kortet. Maskiner utan position står här ("Ingen position"). */}
      {!laddar && !fel && platserKlar && !selMaskin && !objektValt && !grotOppen && !menyOppen && !kortMaskin && !trakterOppen && !(planF && planMaskinId) && raderNu.length > 0 && (
        <MaskinerRad rader={raderNu} text={sammanf.text} orange={sammanf.orange} oppen={listaOppen}
          onOppna={() => setListaOppen(true)} onStang={() => setListaOppen(false)}
          onValj={(id) => maskinTryckRef.current(id)}
          trakter={kanOppnaArk ? { antal: trakter.antal, onOppna: () => { setListaOppen(false); setTrakterOppen(true); } } : null}
          utanPlats={utanKoord} />
      )}

      {/* KORTET — trakten maskinen står på, maskinen överst. "Kön och planen" öppnar maskin-arket (kö, Ändra ordning). */}
      {!laddar && !fel && kanOppnaArk && kortVy && kortMaskin && !selMaskin && !objektValt && !planF && (
        <MaskinKort vy={kortVy}
          faror={kortF?.nuObjekt ? varningFran(kortF.nuObjekt.id) : null}
          telefon={kanRedigera ? (telByMaskin[kortMaskin] ?? null) : null} forarNamn={forarNamnByMaskin[kortMaskin] ?? null}
          korDit={(kortF?.nuObjekt ?? (kortF ? nastaAv(kortF) : null)) ? <KorDit objekt={(kortF?.nuObjekt ?? nastaAv(kortF!)) as NavObjekt} fran={minPos} /> : null}
          onPlanering={kortF?.nuObjekt ? () => { window.location.href = `/planering?objekt=${encodeURIComponent(kortF.nuObjekt!.id)}`; } : null}
          onKo={() => { const id = kortMaskin; setKortMaskin(null); setSelMaskin(id); }}
          onStang={() => setKortMaskin(null)} />
      )}

      {/* MIN PLAN — förarens sida (och förmannens "Visa som förarens plan"). Ligger över kartan; kartan finns ett tryck bort. */}
      {!laddar && !fel && planF && planMaskinId && (
        <MinPlan key={planMaskinId} startTrakt={startTrakt} f={planF} namn={maskinNamnAv(planMaskinId)} legs={selMaskin === planMaskinId ? selLegs : []} varning={varningFran}
          korDit={(o) => <KorDit objekt={o} fran={minPos} />}
          posFel={lasFel.pos} forman={!!planFor && planFor !== egenMaskinId}
          onKarta={() => { const egen = !planFor || planFor === egenMaskinId; setPlanFor(null); setStartTrakt(null); if (egen) setVisaKarta(true); }} />
      )}

      {/* MASKIN-ARK — förman: kö-knappar. Förare: läsläge (inga skrivknappar) på ALLA maskiner; den egna märks "din maskin".
          Förare utan giltig maskin och okänd roll får inget ark. Raderna Nu/1/2… öppnar objekt-arket (med pil tillbaka hit). */}
      {!laddar && !fel && kanOppnaArk && valt && !objektValt && !planF && (
        <MaskinArk key={selMaskin!} f={valt} namn={maskinNamnAv(selMaskin!)}
          legs={selLegs} skord={skord} skordFel={lasFel.skord} onForsokSkord={laddaSkord} varning={varningFran} onSenFel={visaSenFel}
          posFel={lasFel.pos} grotFel={lasFel.grot} telFel={lasFel.tel} onForsokTel={laddaTel}
          telefon={kanRedigera ? (telByMaskin[selMaskin!] ?? null) : null} forarNamn={forarNamnByMaskin[selMaskin!] ?? null}
          forare={!kanRedigera} dinMaskin={selMaskin === egenMaskinId}
          onOppnaObjekt={setSelObjekt}
          onClose={() => setSelMaskin(null)}
          onReorder={(ids) => skrivOrdning(selMaskin!, ids)}
          onOrdnaLage={hanteraOrdnaLage}
          onOrderChange={hanteraOrderChange}
          koRader={maskinKo.filter((k) => k.maskin_id === selMaskin).sort((a, b) => a.ordning - b.ordning)}
          kandidater={laggKandidater} kmTill={laggKmTill} onValjObjekt={valjLaggObjekt} onHighlight={setHighlightObjekt} onLaggLage={hanteraLaggLage}
          onTaBort={taBortKo} fran={minPos}
          onVisaPlan={kanRedigera ? () => setPlanFor(selMaskin) : selMaskin === egenMaskinId ? () => setVisaKarta(false) : undefined}
        />
      )}

      {/* OBJEKT-ARK — tryck på en prick, eller på en rad i maskin-arket (då med pil tillbaka till maskinen). Samma ark för förare
          (läsläge: faror och hänsyn med planerarens kommentar, bärighet, Ring markägare) och förman (dessutom kö-knappar). */}
      {!laddar && !fel && kanOppnaArk && objektValt && !planF && (
        <ObjektArk key={objektValt.id} o={objektValt} skord={skord} koFel={lasFel.ko} warn={varningFran(objektValt.id)} onSenFel={visaSenFel}
          skordare={kobaraSkordare.map((m) => ({ id: m.maskin_id, namn: maskinNamnAv(m.maskin_id), koordinat: positions.get(m.maskin_id)?.koordinat ?? null, klararTyp: (m as any).klarar_typ ?? null }))}
          skotare={kobaraSkotare.map((m) => ({ id: m.maskin_id, namn: maskinNamnAv(m.maskin_id), skotarRoll: (m as any).skotar_roll ?? null }))}
          maskinNamn={maskinNamnAv} maskinRoll={maskinRollAv}
          maskinKo={maskinKo}
          forare={!kanRedigera}
          fornamn={fornamn} smsMaskin={maskinOrd(valt?.typ)}
          onLaggIKo={laggIKo} onFlytta={flyttaKo} onTaBort={taBortKo}
          onTillbaka={valt ? () => setSelObjekt(null) : tkFranLista ? () => { setSelObjekt(null); setTkFranLista(false); setTkLista(true); } : undefined}
          tillbakaText={valt ? 'Tillbaka till maskinen' : 'Tillbaka till Lovat markägarna'} koFokus={tkFranLista && !valt}
          fran={minPos} onGrotKlar={avslutaGrot}
          tidskrav={tidskravLas === 'ok' ? (
            <TidskravSektion krav={tidskrav.filter((k) => k.objekt_id === objektValt.id)} trakt={objektValt as TidskravTrakt} idag={todayISO} kanRedigera={kanRedigera}
              onNytt={() => setTkNytt({ forval: { id: objektValt.id, namn: objektValt.namn, typ: objektValt.typ ?? null } })} onOppna={(k) => setTkValt(k.id)} />
          ) : null}
          onClose={() => { setSelObjekt(null); setSelMaskin(null); setTkFranLista(false); }}
        />
      )}

      {/* GROT-ARK: listan (chip) → tryck på rad → kartan flyger dit och arket byter till objektet; pilen tillbaka → listan.
          Bara förman — arket innehåller kö-knappar och markägarens uppgifter, så det renderas aldrig för någon annan. */}
      {!laddar && !fel && kanRedigera && !valt && !objektValt && grotOppen && grotLista && grotLista.alla.length > 0 && (
        valtGrotRad ? (
          <GrotObjektArk key={valtGrotRad.id} rad={valtGrotRad} idag={todayISO} skotare={grotSkotare} ko={koForGrotValt} koFel={lasFel.ko}
            onLaggIKo={grotLaggIKo} onTaBortKo={grotTaBortKo} onSpara={kanRedigera ? (patch) => grotSpara(valtGrotRad, patch) : undefined} onSenFel={visaSenFel}
            onTillbaka={tillbakaTillGrotLista} onClose={stangGrot} />
        ) : (
          <GrotListaArk lista={grotLista} idag={todayISO} hogerText={grotHogerText} onOppna={(r) => setGrotValt(r.id)} onClose={stangGrot}
            startScroll={grotListRullRef.current} onScroll={(px) => { grotListRullRef.current = px; }}
            startLage={grotListLageRef.current} onLage={(l) => { grotListLageRef.current = l; }} onA4={() => setGrotSida(true)} />
        )
      )}

      {/* TOAST — en kö-sparning som felade efter att arket stängts. Längst ner på kartan, över arken, rör inga tryck; försvinner av sig själv. */}
      {toast && (
        <div role="alert" style={{ position: 'absolute', left: AVSTAND.l, right: AVSTAND.l, bottom: `calc(${AVSTAND.l}px + env(safe-area-inset-bottom))`, zIndex: 12, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ background: CHIP_BG, borderRadius: RADIE.kort, padding: `${AVSTAND.m}px ${AVSTAND.l}px`, boxShadow: '0 4px 16px rgba(0,0,0,0.35)', border: `1px solid ${FARG.orange}`, color: FARG.text, ...TYP.listtitel }}>{toast}</div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════ KÖR DIT ═══════════════════════════════════════
// Arkets ENDA primära knapp (Martin 2026-11-05: "Översikt → tryck på maskinen → Kör dit. Tre tryck."). Vart: lib/navigera
// (larmkoordinaten först, annars objektets punkt) — samma som bilknappen i Planering. Avståndet är ORS-väg från DIN position,
// som allt annat i Översikten; okänt = inget tal alls, aldrig fågelväg.
function KorDit({ objekt, fran, text = 'Kör dit', sekundar = false }: { objekt: NavObjekt | null; fran: { lat: number; lng: number } | null; text?: string; sekundar?: boolean }) {
  const mal = navigeringsMal(objekt);
  const [km, setKm] = useState<number | null>(null);
  const malNyckel = mal ? `${mal.lat},${mal.lng}` : ''; const franNyckel = fran ? `${fran.lat.toFixed(3)},${fran.lng.toFixed(3)}` : '';
  useEffect(() => {
    setKm(null);
    if (!mal || !fran) return;
    let avbruten = false;
    void vagKm(fran, mal).then((v) => { if (!avbruten) setKm(v); });
    return () => { avbruten = true; };
  }, [malNyckel, franNyckel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mal) return null;
  return (
    <a href={navigeringsUrl(mal.lat, mal.lng)} target="_blank" rel="noopener noreferrer" style={{ ...(sekundar ? TOKEN_KNAPP.sekundar : TOKEN_KNAPP.primar), textDecoration: 'none', ...TNUM }}>
      <SvgVag />{text}{km != null ? ` · ${Math.round(km)} km` : ''}
    </a>
  );
}

/** Din position (telefonens GPS), läst en gång när ett ark öppnas. Nekad eller okänd → null, och Kör dit visas utan km. */
function useMinPosition(aktiv: boolean): { lat: number; lng: number } | null {
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (!aktiv || pos || typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => { /* nekad: inga km */ }, { maximumAge: 300_000, timeout: 15_000 });
  }, [aktiv, pos]);
  return pos;
}

// ══════════════════════════════ MASKIN-ARK ═══════════════════════════════════
function aggFor(o: OversiktObjekt | null | undefined, skord: Record<string, SkordAggV2>): SkordAggV2 | undefined {
  return o?.vo_nummer ? skord[o.vo_nummer] : undefined;
}
const kmText = (km: number | null | undefined): string => (km != null ? `${Math.round(km)} km` : '–');
// Raden i maskin-arket säger BARA om det finns en fara (och hur många) — vad den är står i objekt-arket. "fara: Varning" sa ingenting.
// Hänsyn står inte på raden. Kunde farorna inte läsas står det, aldrig tyst.
const faraRad = (s: VarningsSvar): { text: string; color: string } | null =>
  s === 'fel' ? { text: 'faror ej lästa', color: FARG.orange }
    : s === 'laddar' ? null
    : s.faror.length ? { text: s.faror.length === 1 ? '1 fara på trakten' : `${s.faror.length} faror på trakten`, color: FARG.orange } : null;
function volFor(f: MaskinForslag, o: OversiktObjekt, agg: SkordAggV2 | undefined): number | null {
  if (f.typ === 'skotare') return agg && agg.skordat > 0 ? paBackenKvar(agg.skordat, agg.skotat, agg.egenSkotning) : null;
  return o.volym_planerad ?? (o.volym || null);
}

const SvgVag = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></svg>;


const HROW = 60; // px per rad i drag-listan
function ReorderLista({ rows, onDrop, onOrderChange, onTaBort }: { rows: { koId: string; namn: string; hoger: string }[]; onDrop: (order: string[]) => void; onOrderChange?: (order: string[]) => void; onTaBort?: (koId: string) => void }) {
  const nyckel = rows.map((r) => r.koId).join(',');
  const [order, setOrder] = useState<string[]>(() => rows.map((r) => r.koId));
  useEffect(() => { setOrder(rows.map((r) => r.koId)); }, [nyckel]); // eslint-disable-line react-hooks/exhaustive-deps
  const orderRef = useRef(order); orderRef.current = order;
  const [dragId, setDragId] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const [relY, setRelY] = useState(0);
  const contRef = useRef<HTMLDivElement>(null);
  const byId = new Map(rows.map((r) => [r.koId, r]));

  const move = (clientY: number) => {
    const id = dragRef.current; const cont = contRef.current; if (!id || !cont) return;
    const y = clientY - cont.getBoundingClientRect().top; setRelY(y);
    const cur = orderRef.current; const target = Math.max(0, Math.min(cur.length - 1, Math.floor(y / HROW)));
    const d = cur.indexOf(id);
    if (d >= 0 && d !== target) { const n = cur.filter((x) => x !== id); n.splice(target, 0, id); setOrder(n); onOrderChange?.(n); }
  };
  const start = (e: React.PointerEvent, koId: string) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); dragRef.current = koId; setDragId(koId); const cont = contRef.current; if (cont) setRelY(e.clientY - cont.getBoundingClientRect().top); };
  const end = () => { const id = dragRef.current; if (!id) return; dragRef.current = null; setDragId(null); onDrop(orderRef.current); };

  return (
    <div ref={contRef} style={{ position: 'relative', height: order.length * HROW, touchAction: 'none' }}>
      {order.map((koId, i) => {
        const r = byId.get(koId); if (!r) return null;
        const dragged = koId === dragId;
        const top = dragged ? Math.max(0, Math.min((order.length - 1) * HROW, relY - (HROW - 8) / 2)) : i * HROW;
        return (
          <div key={koId} style={{ position: 'absolute', left: 0, right: 0, top, height: HROW - 8, display: 'flex', alignItems: 'center', gap: AVSTAND.m, padding: `0 ${AVSTAND.s}px`, boxSizing: 'border-box', background: FARG.upphojt, borderRadius: RADIE.rad, boxShadow: dragged ? '0 8px 22px rgba(0,0,0,0.55)' : 'none', transform: dragged ? 'scale(1.03)' : 'none', zIndex: dragged ? 2 : 1, transition: dragged ? 'none' : 'top 180ms cubic-bezier(0.2,0,0,1)', ...TYP.text, ...TNUM }}>
            <div style={{ width: 20, color: FARG.text2, fontWeight: 600 }}>{i + 1}</div>
            <div style={{ flexGrow: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{r.namn}</div>
            {onTaBort && (
              <button onClick={() => onTaBort(koId)} aria-label={`Ta bort ${r.namn} ur kön`}
                style={{ minHeight: 44, padding: `0 ${AVSTAND.s}px`, border: 'none', background: 'none', color: FARG.rod, fontFamily: 'inherit', ...TYP.meta, cursor: 'pointer', whiteSpace: 'nowrap' }}>Ta bort</button>
            )}
            <div onPointerDown={(e) => start(e, koId)} onPointerMove={(e) => move(e.clientY)} onPointerUp={end} onPointerCancel={end}
              role="button" aria-label="Dra för att ändra ordning"
              style={{ width: 44, height: 44, minWidth: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none', color: FARG.text2, marginRight: -AVSTAND.s }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// En tryckbar rad i maskin-arket (Nu / 1 / 2 …): ett kort som i väljaren och drag-listan, minst 44 px högt — hela raden är träffytan.
const RAD_KORT: React.CSSProperties = { display: 'grid', columnGap: AVSTAND.m, rowGap: 2, alignItems: 'center', width: '100%', minHeight: 44, boxSizing: 'border-box', padding: AVSTAND.s, background: FARG.upphojt, color: FARG.text, border: 'none', borderRadius: RADIE.rad, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', ...TYP.text, ...TNUM };

// forare = LÄSLÄGE: inga skrivknappar (gäller förare på alla maskiner). dinMaskin = förarens egen maskin (märks i rubriken).
// Raderna Nu/1/2… öppnar objekt-arket via onOppnaObjekt.
function MaskinArk({ f, namn, legs, skord, skordFel, onForsokSkord, posFel, grotFel, telFel, onForsokTel, varning, telefon, forare, dinMaskin, onOppnaObjekt, onClose, onReorder, onOrdnaLage, onOrderChange, koRader, kandidater, kmTill, onValjObjekt, onHighlight, onLaggLage, onSenFel, onTaBort, fran, onVisaPlan, forarNamn = null }: {
  /** Förnamnet på den som har maskinens telefon — "Ring Stefan". Saknas: "Ring föraren". */
  forarNamn?: string | null;
  f: MaskinForslag; namn: string; legs: (number | null)[]; skord: Record<string, SkordAggV2>; varning: (objektId: string) => VarningsSvar;
  /** Virke på backen gick inte att läsa: förslag och kandidater i "Lägg till objekt" kan saknas — arket säger det i stället för "inget planerat". */
  skordFel: boolean; onForsokSkord: () => void;
  /** Var maskinerna står / GROT / telefonnumret gick inte att läsa: arket säger det i stället för "okänd plats", ett tyst saknat GROT-objekt i kön
   *  eller en tyst saknad Ring-knapp. */
  posFel: boolean; grotFel: boolean; telFel: boolean; onForsokTel: () => void;
  telefon: string | null; forare: boolean; dinMaskin: boolean; onOppnaObjekt: (objektId: string) => void; onClose: () => void;
  onReorder: (orderedKoIds: string[]) => Promise<string | null>; onOrdnaLage: (active: boolean) => void; onOrderChange: (koIds: string[]) => void; koRader: MaskinKoItem[];
  kandidater: LaggKand[]; kmTill: (k: LaggKand) => number | null; onValjObjekt: (objektId: string) => Promise<string | null>; onHighlight: (objektId: string | null) => void; onLaggLage: (active: boolean) => void;
  /** En sparning som felade efter att arket stängts — sidan visar en toast (meddelandet i arket har då ingenstans att stå). */
  onSenFel: (fel: string) => void;
  /** Ta bort en kö-rad (i "Ändra kön"). Verifierad skrivning: null = landade, annars ett meddelande. */
  onTaBort: (koId: string) => Promise<string | null>;
  /** Din position, för km i Kör dit. */
  fran: { lat: number; lng: number } | null;
  /** Öppnar planen för maskinen (förman: förarens plan; förare: sin egen plan igen). */
  onVisaPlan?: () => void;
}) {
  const [ordnaLage, setOrdnaLage] = useState(false);
  const [laggLage, setLaggLage] = useState(false);
  const [sok, setSok] = useState('');
  // Köskrivningarna är verifierade (ko-skriv.ts): svaret är null när det landade, annars ett meddelande. Det visas HÄR, överst i
  // arket, tills nästa åtgärd — aldrig tyst. Flera kan vara på väg (de körs en i taget); ett fel försvinner inte av att en senare lyckas.
  const [sparar, setSparar] = useState(0);
  const [koFel, setKoFel] = useState<string | null>(null);
  const [ordnaNyckel, setOrdnaNyckel] = useState(0); // bumpas efter ett misslyckat släpp → dra-listan ritas om från kön som ligger i databasen
  const iFlykt = useRef(0);
  const levande = useRef(true);
  useEffect(() => { levande.current = true; return () => { levande.current = false; }; }, []);
  const felRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (koFel) felRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [koFel]); // arket kan vara rullat — felet ska synas
  const sparaKo = async (skrivning: () => Promise<string | null>): Promise<string | null> => {
    if (iFlykt.current === 0) setKoFel(null);
    iFlykt.current += 1; setSparar(iFlykt.current);
    const fel = await skrivning();
    iFlykt.current -= 1;
    if (levande.current) { setSparar(iFlykt.current); if (fel) setKoFel(fel); } else if (fel) onSenFel(fel); // arket stängt före svaret: toast i stället
    return fel;
  };
  const nuAgg = aggFor(f.nuObjekt, skord);
  const nuKvar = f.nuObjekt && nuAgg && nuAgg.skordat > 0 ? paBackenKvar(nuAgg.skordat, nuAgg.skotat, nuAgg.egenSkotning) : null;
  const nasta = f.ko[0]?.objekt ?? null;
  const koPoster = f.ko.filter((p) => p.kalla === 'ko');          // kö: numrerad 1,2,…, ordningsbar
  const forslagPoster = f.ko.filter((p) => p.kalla === 'forslag'); // automatikens förslag: dämpad, ej ordningsbar
  const kanOrdna = koPoster.length > 0;                            // 'Ändra kön' gäller BARA kö-raderna (flytta och ta bort)
  // Faror och hänsyn för raderna: ett läsfel eller en pågående läsning står i bannern överst — en rad utan text får aldrig betyda "okänt".
  const koSvar = f.ko.map((p) => varning(p.objekt.id));
  const koVarning: 'fel' | 'laddar' | null = koSvar.some((s) => s === 'fel') ? 'fel' : koSvar.some((s) => s === 'laddar') ? 'laddar' : null;
  const koIdForObjekt = (objId: string) => koRader.find((k) => k.objekt_id === objId)?.id ?? null;
  // GROT-rad: virkesvolymen på backen hör inte till riset → bara km i högerkolumnen
  const hogerFor = (p: KoPost, i: number) => { const agg = aggFor(p.objekt, skord); const vol = arGrotKo(p.objekt) ? null : volFor(f, p.objekt, agg); const km = legs[i]; return [vol != null ? `${fmt(vol)} m³` : null, km != null ? `${Math.round(km)} km` : '–'].filter(Boolean).join(' · '); };
  const dragRader = koPoster.map((p, i) => ({ koId: koIdForObjekt(p.objekt.id) || '', namn: koNamn(p.objekt), hoger: hogerFor(p, i) })).filter((r) => r.koId); // kö-rader (= f.ko[0..koPoster.length])

  const toggleOrdna = () => { if (iFlykt.current === 0) setKoFel(null); setOrdnaLage((v) => { const nv = !v; onOrdnaLage(nv); return nv; }); };
  const oppnaLagg = () => { if (iFlykt.current === 0) setKoFel(null); setSok(''); setLaggLage(true); onLaggLage(true); };
  const stangLagg = () => { setLaggLage(false); onLaggLage(false); };
  const valj = (objektId: string) => { stangLagg(); void sparaKo(() => onValjObjekt(objektId)); };      // väljaren stängs direkt; resultatet visas i arket
  const slappOrdning = async (ids: string[]) => { const fel = await sparaKo(() => onReorder(ids)); if (fel && levande.current) setOrdnaNyckel((n) => n + 1); };
  const filtrerade = sok.trim() ? kandidater.filter((k) => k.namn.toLowerCase().includes(sok.trim().toLowerCase())) : kandidater;

  return (
    <div className="sheet-upp" style={{ ...SheetBas, ...((ordnaLage || laggLage) ? { maxHeight: '55vh', overflowY: 'auto' } : { boxSizing: 'border-box', maxHeight: '62%', overflowY: 'auto' }) }}>
      <Grabber onClose={onClose} />
      {laggLage ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ ...TYP.rubrik }}>Lägg till objekt</div>
            <button onClick={stangLagg} style={{ background: 'none', border: 'none', color: FARG.bla, ...TYP.text, cursor: 'pointer', padding: 0 }}>Avbryt</button>
          </div>
          {kandidater.length > 8 && (
            <input value={sok} onChange={(e) => setSok(e.target.value)} placeholder="Sök objekt…" style={{ ...TYP.text, padding: `0 ${AVSTAND.m}px`, height: 44, boxSizing: 'border-box', borderRadius: RADIE.rad, border: 'none', background: FARG.upphojt, color: FARG.text, outline: 'none' }} />
          )}
          {filtrerade.length === 0 ? (
            skordFel && f.typ === 'skotare' && kandidater.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m }}>
                <div role="alert" style={{ ...TYP.meta, color: FARG.orange, flex: 1 }}>Kunde inte läsa virke på backen — objekt att lägga till kan saknas.</div>
                <button onClick={onForsokSkord} style={{ ...KNAPP_LITEN, flexGrow: 0, flexShrink: 0, padding: `0 ${AVSTAND.m}px` }}>Försök igen</button>
              </div>
            ) : <div style={{ ...TYP.meta, color: FARG.text2 }}>Inga objekt att lägga till.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filtrerade.map((k) => {
                const iKo = !!k.koMaskinNamn; const km = kmTill(k);
                return (
                  <div key={k.id}
                    onPointerEnter={iKo ? undefined : () => onHighlight(k.id)}
                    onPointerLeave={iKo ? undefined : () => onHighlight(null)}
                    onClick={iKo ? undefined : () => valj(k.id)}
                    style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: AVSTAND.m, rowGap: 2, padding: `${AVSTAND.s}px`, borderRadius: RADIE.rad, background: FARG.upphojt, opacity: iKo ? 0.5 : 1, cursor: iKo ? 'default' : 'pointer', ...TYP.text, ...TNUM }}>
                    <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k.namn}</div>
                    <div style={{ color: FARG.text2, whiteSpace: 'nowrap' }}>{km != null ? `${Math.round(km)} km` : '–'}</div>
                    <div style={{ ...TYP.meta, color: FARG.text2, gridColumn: '1 / 3' }}>{k.atgard}{k.m3 != null ? ` · ${fmt(k.m3)} m³` : ''}{(k.koMaskinNamn || k.koInfo) ? ` · i kö för ${[k.koMaskinNamn, k.koInfo].filter(Boolean).join(', ')}` : ''}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (<>
      {/* SVARET I EN MENING (Martin 2026-11-06: "så ett barn förstår direkt"): "Giant skördar Bondeskog". Tryck = trakten. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
        {dinMaskin && <div style={{ ...TYP.micro, color: FARG.text2 }}>Din maskin</div>}
        {f.nuObjekt ? (
          <button onClick={() => onOppnaObjekt(f.nuObjekt!.id)} aria-label={`Öppna ${f.nuObjekt.namn}`}
            style={{ display: 'flex', alignItems: 'baseline', gap: AVSTAND.xs, minHeight: 44, padding: 0, border: 'none', background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', ...TYP.rubrik }}>
            <span style={{ minWidth: 0 }}>{namn} {f.typ === 'skotare' ? 'skotar' : 'skördar'} {kortNamn(f.nuObjekt.namn)}</span>
            <span style={{ color: FARG.text2 }}>›</span>
          </button>
        ) : (
          <div style={{ ...TYP.rubrik }}>{namn}</div>
        )}
        {f.nuObjekt && nuKvar != null && f.typ === 'skotare' && <div style={{ ...TYP.text, color: FARG.text2, ...TNUM }}>{fmt(nuKvar)} m³ kvar att skota</div>}
        {!f.nuObjekt && <div style={{ ...TYP.text, color: posFel ? FARG.orange : FARG.text2 }}>{posFel ? POS_NU_TEXT : 'Står inte på något objekt just nu'}</div>}
      </div>
      {sparar > 0 && <div role="status" style={{ ...TYP.meta, color: FARG.text2 }}>Sparar…</div>}
      {koFel && <div ref={felRef} role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{koFel}</div>}
      {koVarning === 'fel' && <div role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{VARNING_LASFEL}</div>}
      {koVarning === 'laddar' && <div style={{ ...TYP.meta, color: FARG.text2 }}>{VARNING_LADDAR}</div>}

      {(skordFel || posFel) && f.typ === 'skotare' && f.ko.length > 0 && forslagPoster.length === 0 && <div role="status" style={{ ...TYP.meta, color: FARG.orange }}>{skordFel ? SKORD_OKAND_TEXT : POS_OKAND_TEXT}</div>}
      {grotFel && f.typ === 'skotare' && f.ko.length > 0 && (f.doldaAvslutade ?? 0) > 0 && <div role="status" style={{ ...TYP.meta, color: FARG.orange }}>{grotDoltText(f.doldaAvslutade ?? 0)}</div>}

      {ordnaLage && kanOrdna ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ ...TYP.micro, color: FARG.text2 }}>Ändra ordning</div>
            <button onClick={toggleOrdna} style={{ ...TOKEN_KNAPP.lank }}>Klar</button>
          </div>
          <ReorderLista key={ordnaNyckel} rows={dragRader} onDrop={slappOrdning} onOrderChange={onOrderChange} onTaBort={(koId) => { void sparaKo(() => onTaBort(koId)); }} />
          <button onClick={oppnaLagg} style={{ ...KNAPP_LITEN }}>+ Lägg till objekt</button>
        </div>
      ) : (
        /* PLANEN SOM EN TUNNELBANEKARTA: en lodrät linje, en prick per trakt. Siffran på pricken är samma som på kartan. */
        <div style={{ display: 'flex', flexDirection: 'column', ...TYP.text, ...TNUM }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ ...TYP.micro, color: FARG.text2 }}>Planen</div>
            {!forare && kanOrdna && <button onClick={toggleOrdna} style={{ ...TOKEN_KNAPP.tertiar }}>Ändra ordning</button>}
          </div>
          {(() => {
            const korta = kortaNamn([...(f.nuObjekt ? [f.nuObjekt.namn] : []), ...koPoster.map((p) => p.objekt.namn)]);
            const nuKort = f.nuObjekt ? korta[0] : null;
            const koKort = korta.slice(f.nuObjekt ? 1 : 0);
            // Under namnet: en fara (som förut) och ALLT traktanalysen hittat på trakten, en rad (Martin 2026-11-06: "varning för tre saker").
            const underFor = (o: OversiktObjekt) => {
              const fara = faraRad(varning(o.id)); const fynd = analysAllaOrd(lasTraktAnalys(o));
              return [fara, fynd ? { text: fynd, color: FARG.orange } : null].filter((x): x is { text: string; color: string } => !!x);
            };
            const stationer: { key: string; prick: React.ReactNode; namn: string; hoger: string; under: { text: string; color: string }[]; onClick?: () => void; sista: boolean }[] = [
              ...(f.nuObjekt && nuKort ? [{ key: 'nu', prick: <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: RADIE.cirkel, background: FARG.text, display: 'block' }} />, namn: nuKort, hoger: 'nu', under: underFor(f.nuObjekt), onClick: () => onOppnaObjekt(f.nuObjekt!.id), sista: koPoster.length === 0 }] : []),
              ...koPoster.map((p, i) => ({
                key: p.objekt.id,
                prick: <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: RADIE.cirkel, background: FARG.gron, color: FARG.bg, ...TYP.meta, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>,
                namn: `${koKort[i]}${arGrotKo(p.objekt) ? ' · GROT' : ''}`, hoger: kmText(legs[i]), under: underFor(p.objekt),
                onClick: () => onOppnaObjekt(p.objekt.id), sista: i === koPoster.length - 1,
              })),
            ];
            if (koPoster.length === 0) {
              return (<>
                <div style={{ color: f.okand && forslagPoster.length === 0 ? FARG.orange : FARG.text2, minHeight: 44, display: 'flex', alignItems: 'center' }}>
                  {forslagPoster.length > 0 ? 'Inget i kön' : f.okand === 'ko' ? KO_OKAND_TEXT : f.okand === 'skord' ? SKORD_OKAND_TEXT : f.okand === 'pos' ? POS_OKAND_TEXT : f.okand === 'grot' ? grotDoltText(f.doldaAvslutade ?? 0) : 'Inget planerat efter det här'}
                </div>
              </>);
            }
            return stationer.map((st) => (
              <button key={st.key} onClick={st.onClick} aria-label={`Öppna ${st.namn}`}
                style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr) auto', columnGap: AVSTAND.m, alignItems: 'stretch', padding: 0, border: 'none', background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', minHeight: 48 }}>
                {/* linjen löper genom prickarna; den sista har ingen linje nedåt */}
                <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {!st.sista && <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', bottom: 0, width: 2, transform: 'translateX(-50%)', background: FARG.text3 }} />}
                  {st.key !== stationer[0].key && <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 0, height: '50%', width: 2, transform: 'translateX(-50%)', background: FARG.text3 }} />}
                  <span style={{ position: 'relative' }}>{st.prick}</span>
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0, padding: `${AVSTAND.s}px 0` }}>
                  <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{st.namn}</span>
                  {st.under.map((u, k) => <span key={k} style={{ ...TYP.meta, color: u.color }}>{u.text}</span>)}
                </span>
                <span style={{ color: FARG.text2, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>{st.hoger}</span>
              </button>
            ));
          })()}
          {/* Appens förslag är en EGEN grupp utan nummer — aldrig en fortsättning på kön. */}
          {forslagPoster.length > 0 && (<>
            <div style={{ ...TYP.micro, color: FARG.text2, marginTop: AVSTAND.s }}>Appen föreslår</div>
            {forslagPoster.map((p, j) => {
              const i = koPoster.length + j;
              const fara = faraRad(varning(p.objekt.id));
              const under = p.troligt ? { text: 'troligt — kan ändras', color: FARG.text2 } : fara;
              return (
                <button key={p.objekt.id} onClick={() => onOppnaObjekt(p.objekt.id)} aria-label={`Öppna ${p.objekt.namn}`} style={{ ...RAD_KORT, gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                  <div style={{ color: FARG.text2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{kortNamn(koNamn(p.objekt))}</div>
                  <div style={{ color: FARG.text2, whiteSpace: 'nowrap' }}>{kmText(legs[i])}</div>
                  {under && <div style={{ ...TYP.meta, color: under.color, gridColumn: '1 / 3' }}>{under.text}</div>}
                </button>
              );
            })}
          </>)}
        </div>
      )}

      {/* KNAPPARNA, i ordning: Ring <förare> (förman: det man oftast vill) · Kör till <maskin> · Se det föraren ser. */}
      {!ordnaLage && (<>
        {!forare && telFel && !telefon && (
          <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m }}>
            <div role="alert" style={{ ...TYP.meta, color: FARG.orange, flex: 1 }}>{TEL_OKAND_TEXT}</div>
            <button onClick={onForsokTel} style={{ ...KNAPP_LITEN, flexGrow: 0, flexShrink: 0, padding: `0 ${AVSTAND.m}px` }}>Försök igen</button>
          </div>
        )}
        {!forare && telefon && <a href={`tel:${telefon}`} style={{ ...TOKEN_KNAPP.primar, textDecoration: 'none' }}><SvgRing />Ring {forarNamn ?? 'föraren'}</a>}
        {f.nuObjekt
          ? <KorDit objekt={f.nuObjekt} fran={fran} text={`Kör till ${namn}`} sekundar={!forare && !!telefon} />
          : nasta && <KorDit objekt={nasta} fran={fran} text={`Kör till ${kortNamn(koNamn(nasta))}`} sekundar={!forare && !!telefon} />}
        {!forare && !kanOrdna && <button onClick={oppnaLagg} style={{ ...KNAPP_LITEN }}>+ Lägg till objekt</button>}
        {onVisaPlan && (
          <button onClick={onVisaPlan} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, padding: 0, border: 'none', background: 'none', color: FARG.text, fontFamily: 'inherit', cursor: 'pointer', ...TYP.text }}>
            <span>{dinMaskin ? 'Min plan' : 'Se det föraren ser'}</span><span style={{ color: FARG.text2 }}>›</span>
          </button>
        )}
      </>)}
      </>)}
    </div>
  );
}

// ══════════════════════════════ OBJEKT-ARK ═══════════════════════════════════
function klararObjekt(klararTyp: string | null, typ: string | undefined): boolean {
  const k = (klararTyp || 'bada').toLowerCase();
  return k === 'bada' || k === typ; // 'bada' klarar allt, annars måste typ matcha
}
// Skotarens roll mot objekttyp (speglar nasta-v2 rollMatchar): 'allt' tar allt, annars typ===roll.
function rollMatcharTyp(roll: string | null, typ: string | undefined): boolean {
  if (roll === 'allt') return true;
  return (roll === 'slutavverkning' || roll === 'gallring') && roll === typ;
}
const SvgTillbaka = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>;

const SvgSms = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.2-4.3A8 8 0 1 1 21 12z" /></svg>;

type KobarMaskin = { id: string; namn: string; roll: MaskinTyp };
// forare = LÄSLÄGE: inga kö-knappar. Allt annat — faror/hänsyn med kommentar, bärighet, Ring och Sms till markägaren — visas för både
// förare och förman. onTillbaka finns när arket öppnats från en rad i maskin-arket (pilen går tillbaka dit).
// Köåtgärderna är verifierade och svarar null när det landade, annars ett meddelande som visas här under knapparna (aldrig tyst).
// Sms-knappen öppnar telefonens sms-app med färdig text — appen skickar ALDRIG något själv.
/** Svenska ordningstal: 1:a, 2:a, 3:e … 11:e, 12:e, 21:a, 22:a. */
function ordningstal(n: number): string {
  const t = n % 100; const e = n % 10;
  return `${n}:${(e === 1 || e === 2) && t !== 11 && t !== 12 ? 'a' : 'e'}`;
}

function ObjektArk({ o, skord, koFel, warn, skordare, skotare, maskinNamn, maskinRoll, maskinKo, forare, fornamn, smsMaskin, onLaggIKo, onFlytta, onTaBort, onSenFel, onTillbaka, tillbakaText = 'Tillbaka till maskinen', koFokus = false, onClose, fran, onGrotKlar, tidskrav = null }: {
  /** Din position, för km i Kör dit. */
  fran?: { lat: number; lng: number } | null;
  /** GROT/klipp: föraren trycker "GROT klart" → avslut (lib/avslutaObjekt). null = avslutat, annars ett meddelande. */
  onGrotKlar?: (objektId: string) => Promise<string | null>;
  o: OversiktObjekt; skord: Record<string, SkordAggV2>; warn: VarningsSvar; // läst (kan vara tomt = "ingen"), misslyckat eller pågående
  koFel: boolean; // kön gick inte att läsa: "i kö"-uppgifterna kan saknas — arket säger det i stället för att låta en tom kö stå
  skordare: { id: string; namn: string; koordinat: { lat: number; lng: number } | null; klararTyp: string | null }[];
  skotare: { id: string; namn: string; skotarRoll: string | null }[];
  maskinNamn: (id: string) => string; maskinRoll: (id: string) => MaskinTyp | null; maskinKo: MaskinKoItem[]; forare: boolean;
  /** Inloggades förnamn (sms:et skrivs i det) och maskinen arket kom från ("maskinen" när objektet öppnats direkt från kartan). */
  fornamn: string | null; smsMaskin: MaskinOrd;
  onLaggIKo: (maskinId: string, objektId: string) => Promise<string | null>; onFlytta: (koId: string, tillMaskin: string) => Promise<string | null>; onTaBort: (koId: string) => Promise<string | null>;
  /** En sparning som felade efter att arket stängts — sidan visar en toast. */
  onSenFel: (fel: string) => void;
  onTillbaka?: () => void; onClose: () => void;
  /** Vart pilen går ("Tillbaka till Lovat markägarna" när arket öppnats från listan). */
  tillbakaText?: string;
  /** Öppnat för att välja maskin (Lovat markägarna, "Ingen maskin – lägg i kö ›"): arket rullar direkt till Kön. */
  koFokus?: boolean;
  /** MARKÄGAREN VILL — kraven på trakten (./Tidskrav TidskravSektion), ritade av sidan. */
  tidskrav?: React.ReactNode;
}) {
  const [avstand, setAvstand] = useState<Record<string, number | null>>({});
  const [valjFlytt, setValjFlytt] = useState<string | null>(null); // kö-rad (id) vars "Flytta till …"-val är öppet
  const [arbetar, setArbetar] = useState(false);
  const [meddelande, setMeddelande] = useState<string | null>(null);
  const levande = useRef(true);
  useEffect(() => { levande.current = true; return () => { levande.current = false; }; }, []);
  const felRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (meddelande) felRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [meddelande]); // arket rullar — felet ska synas
  const koRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (koFokus) koRef.current?.scrollIntoView?.({ block: 'center' }); }, [koFokus]);
  const kor = async (skrivning: () => Promise<string | null>) => {
    if (arbetar) return;
    setArbetar(true); setMeddelande(null);
    const fel = await skrivning();
    if (levande.current) { setArbetar(false); setMeddelande(fel); } else if (fel) onSenFel(fel); // arket stängt före svaret: toast i stället
  };
  const agg = aggFor(o, skord);
  const areal = o.areal ? `${o.areal.toLocaleString('sv-SE')} ha` : null;
  const atgard = o.atgard || (o.typ === 'gallring' ? 'Gallring' : 'Slutavverkning');
  const vol = o.volym_planerad ?? (o.volym || null);
  const bar = barighetText(o.barighet);
  const ringHref = telHref(o.markagare_tel);
  const smsLank = smsHref(o.markagare_tel, smsText({ fornamn, maskin: smsMaskin, objektnamn: rensaObjektnamn(o.namn, o.vo_nummer) }), typeof navigator !== 'undefined' && arIos(navigator.userAgent, navigator.maxTouchPoints));
  const vantatDatum = (o as any).klar_skickad_timestamp || (o as any).created_at || null;
  // Kö över roller: objektet kan ligga i EN skördares och EN skotares kö samtidigt — en kö-rad per roll. Skördare först.
  const rang = (id: string) => (maskinRoll(id) === 'skotare' ? 1 : 0);
  const koRader = maskinKo.filter((k) => k.objekt_id === o.id).sort((a, b) => rang(a.maskin_id) - rang(b.maskin_id) || maskinNamn(a.maskin_id).localeCompare(maskinNamn(b.maskin_id), 'sv'));
  // Lägg-i-kö-kandidater: skördare (klarar_typ) + skotare (skotar_roll mot objekttyp).
  const eligible: KobarMaskin[] = [
    ...skordare.filter((s) => klararObjekt(s.klararTyp, o.typ)).map((s) => ({ id: s.id, namn: s.namn, roll: 'skordare' as const })),
    // Egen skotning (markägaren skotar själv, objekt.egen_skotning — Martin 2026-12-04, Hönshylte): ingen skotare erbjuds.
    // En skotare som redan står i kön syns kvar i raderna ovanför och kan tas bort; den läggs bara inte till igen.
    ...((o as { egen_skotning?: boolean | null }).egen_skotning === true ? [] : skotare.filter((s) => rollMatcharTyp(s.skotarRoll, o.typ)).map((s) => ({ id: s.id, namn: s.namn, roll: 'skotare' as const }))),
  ];
  // Att lägga i kö: bara maskiner vars roll inte redan har objektet. En annan roll än den som har det går bra.
  const attLagga = eligible.filter((s) => koLaget({ objektId: o.id, maskinId: s.id, roll: s.roll, ko: maskinKo, rollAv: maskinRoll, namnAv: maskinNamn }).spar.length === 0);
  // Att flytta en kö-rad till: andra maskiner av SAMMA roll som inte redan har objektet.
  const flyttMal = (r: MaskinKoItem) => eligible.filter((s) => s.roll === maskinRoll(r.maskin_id) && s.id !== r.maskin_id && !koRader.some((x) => x.maskin_id === s.id));
  const knappStil = (stil: React.CSSProperties): React.CSSProperties => (arbetar ? { ...stil, ...INAKTIV } : stil);

  useEffect(() => {
    let c = false;
    (async () => {
      if (o.lat == null || o.lng == null) return;
      const r: Record<string, number | null> = {};
      for (const s of skordare) { if (s.koordinat) r[s.id] = await vagKm(s.koordinat, { lat: o.lat!, lng: o.lng! }); }
      if (!c) setAvstand(r);
    })();
    return () => { c = true; };
  }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const avstText = skordare.filter((s) => s.koordinat).map((s) => `${avstand[s.id] != null ? Math.round(avstand[s.id]!) : '–'} km från ${s.namn}`).join(' · ') || '–';
  const rad = (label: string, val: React.ReactNode) => (<><div style={{ color: FARG.text2 }}>{label}</div><div>{val}</div></>);

  // Status i ord — EN rad under fakta. Står den i kö säger raden hos vem och vilken plats; det är det planeraren letar efter.
  const statusText = o.status === 'pagaende' ? 'Pågår'
    : koRader.length ? `I kö för ${koRader.map((r) => maskinNamn(r.maskin_id)).join(' och ')}`
    : koFel ? 'Kön kunde inte läsas'
    : harMaskin(o) ? 'Planerad' : 'Väntar · ingen maskin';
  const fakta = [atgard, areal, vol != null ? `${fmt(vol)} m³` : null].filter(Boolean).join(' · ');
  const faror = warn !== 'laddar' && warn !== 'fel' ? warn.faror : [];
  const [mer, setMer] = useState(false);
  const [grotFraga, setGrotFraga] = useState(false); // "Är riset bortkört?" — ett tryck till avslutar
  // GROT har ingen volym att räkna mot och hämtas ofta i omgångar → appen gissar aldrig när det är klart; föraren säger det (Martin 2026-11-05).
  const arGrotJobb = ['grot', 'energiklippning'].includes((o.typ || '').toLowerCase()) && o.status !== 'avslutat' && !!onGrotKlar;

  return (
    <div className="sheet-upp" style={{ ...SheetBas, boxSizing: 'border-box', maxHeight: '62%', overflowY: 'auto' }}>
      <Grabber onClose={onClose} />

      {/* SVARET FÖRST: namnet, vad det är, och läget i ord. */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: AVSTAND.xs }}>
        {onTillbaka && (
          <button onClick={onTillbaka} aria-label={tillbakaText}
            style={{ width: 44, height: 44, minWidth: 44, marginLeft: -AVSTAND.m, marginTop: -AVSTAND.s, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'none', color: FARG.text2, cursor: 'pointer' }}>
            <SvgTillbaka />
          </button>
        )}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <a href={`/planering?valt=${o.id}`} style={{ ...TYP.rubrik, color: FARG.text, textDecoration: 'none' }}>{o.namn} <span style={{ ...TYP.meta, color: FARG.text2 }}>›</span></a>
          <div style={{ ...TYP.text, ...TNUM }}>{fakta}</div>
          <div style={{ ...TYP.meta, color: koFel && !koRader.length ? FARG.orange : FARG.text2 }}>{statusText}</div>
        </div>
      </div>

      <KorDit objekt={o} fran={fran ?? null} />

      {/* FAROR syns alltid — det föraren måste veta innan han kör dit. Hänsyn och resten bor under "Mer om trakten". */}
      {warn === 'fel' && <div role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{VARNING_LASFEL}</div>}
      {faror.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <div style={{ ...TYP.micro, color: FARG.text2 }}>{faror.length === 1 ? 'Fara på trakten' : `${faror.length} faror på trakten`}</div>
          <VarningLista items={faror} farg={FARG.rod} />
        </div>
      )}

      {/* MARKÄGAREN VILL — markägarens tidskrav på trakten (lib/tidskrav). Före skyddet: det är ett datum någon har lovat. */}
      {tidskrav}

      {/* SKYDDAT — vad traktanalysen hittat (./traktanalys). Inget hittat = ingen rad; kunde inte köras = det sägs. */}
      {(() => { const r = analysRader(lasTraktAnalys(o)); return r.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <div style={{ ...TYP.micro, color: FARG.text2 }}>Skyddat på trakten</div>
          {r.map((x, i) => (
            <div key={i} style={{ ...TYP.text, display: 'flex', alignItems: 'center', gap: AVSTAND.s, color: x.fel ? FARG.orange : FARG.text }}>
              {x.farg && <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: RADIE.cirkel, background: x.farg, flexShrink: 0 }} />}{x.text}
            </div>
          ))}
        </div>
      ); })()}

      {/* GROT KLART — bara GROT/klipp. Två tryck: frågan står i arket (aldrig en dialog), Avbryt går tillbaka. */}
      {arGrotJobb && (grotFraga ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <div style={{ ...TYP.text }}>Är riset bortkört? Trakten avslutas och tas ur alla köer.</div>
          <div style={{ display: 'flex', gap: AVSTAND.s }}>
            <button disabled={arbetar} onClick={() => { setGrotFraga(false); void kor(() => onGrotKlar!(o.id)); }} style={knappStil(KNAPP_LITEN)}>Ja, GROT klart</button>
            <button disabled={arbetar} onClick={() => setGrotFraga(false)} style={{ minHeight: 44, padding: `0 ${AVSTAND.m}px`, border: 'none', background: 'none', color: FARG.bla, fontFamily: 'inherit', ...TYP.text, cursor: 'pointer' }}>Avbryt</button>
          </div>
        </div>
      ) : (
        <button disabled={arbetar} onClick={() => setGrotFraga(true)} style={knappStil(KNAPP_LITEN)}>GROT klart</button>
      ))}

      {/* KÖN (förman): en rad per maskin som har trakten, med Flytta och Ta bort på raden. */}
      {!forare && (
        <div ref={koRef} data-ko-sektion="" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <div style={{ ...TYP.micro, color: FARG.text2 }}>Kön</div>
          {koFel && <div role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{KO_OKAND_TEXT} — vilka köer objektet ligger i kan saknas.</div>}
          {koRader.map((r) => {
            const plats = maskinKo.filter((k) => k.maskin_id === r.maskin_id).sort((a, b) => a.ordning - b.ordning).findIndex((k) => k.id === r.id) + 1;
            const mal = flyttMal(r);
            return (
              <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s, minHeight: 44, ...TYP.text }}>
                  <div style={{ flex: 1, minWidth: 0 }}>{maskinNamn(r.maskin_id)} <span style={{ color: FARG.text2 }}>· {ordningstal(plats)} i kön</span></div>
                  {mal.length > 0 && <button disabled={arbetar} onClick={() => setValjFlytt((x) => (x === r.id ? null : r.id))} style={knappStil({ ...KNAPP_LITEN, flexGrow: 0, padding: `0 ${AVSTAND.m}px` })}>Flytta</button>}
                  <button disabled={arbetar} onClick={() => kor(() => onTaBort(r.id))} aria-label={`Ta bort ur ${maskinNamn(r.maskin_id)}s kö`} style={knappStil({ minHeight: 44, padding: `0 ${AVSTAND.s}px`, border: 'none', background: 'none', color: FARG.rod, fontFamily: 'inherit', ...TYP.text, cursor: 'pointer' })}>Ta bort</button>
                </div>
                {valjFlytt === r.id && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s }}>
                    {mal.map((m) => (
                      <button key={m.id} disabled={arbetar} onClick={() => { setValjFlytt(null); void kor(() => onFlytta(r.id, m.id)); }} style={knappStil({ ...KNAPP_LITEN, flexGrow: 0, padding: `0 ${AVSTAND.l}px` })}>Till {m.namn}</button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {attLagga.length === 1 ? (
            <button disabled={arbetar} onClick={() => kor(() => onLaggIKo(attLagga[0].id, o.id))} style={knappStil(KNAPP_LITEN)}>+ Lägg i kö för {attLagga[0].namn}</button>
          ) : attLagga.length > 1 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s }}>
              {attLagga.map((m) => <button key={m.id} disabled={arbetar} onClick={() => kor(() => onLaggIKo(m.id, o.id))} style={knappStil({ ...KNAPP_LITEN, flexGrow: 0, padding: `0 ${AVSTAND.l}px` })}>+ {m.namn}</button>)}
            </div>
          ) : koRader.length === 0 ? <div style={{ ...TYP.meta, color: FARG.text2 }}>Ingen maskin passar den här åtgärden.</div> : null}
          {arbetar && <div role="status" style={{ ...TYP.meta, color: FARG.text2 }}>Sparar…</div>}
          {meddelande && <div ref={felRef} role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{meddelande}</div>}
        </div>
      )}

      {forare && arbetar && <div role="status" style={{ ...TYP.meta, color: FARG.text2 }}>Sparar…</div>}
      {forare && meddelande && <div ref={felRef} role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{meddelande}</div>}

      {/* MARKÄGAREN */}
      {(ringHref || smsLank) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <div style={{ ...TYP.micro, color: FARG.text2 }}>Markägaren</div>
          <div style={{ display: 'flex', gap: AVSTAND.s, flexWrap: 'wrap' }}>
            {ringHref && <a href={ringHref} style={KNAPP}><SvgRing />Ring</a>}
            {smsLank && <a href={smsLank} style={KNAPP}><SvgSms />Sms</a>}
          </div>
        </div>
      )}

      {/* MER — det man ibland behöver, aldrig det första man ser. */}
      <button onClick={() => setMer((v) => !v)} aria-expanded={mer}
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, padding: 0, border: 'none', background: 'none', color: FARG.text, fontFamily: 'inherit', cursor: 'pointer', ...TYP.text }}>
        <span>Mer om trakten</span><span style={{ color: FARG.text2 }}>{mer ? '⌃' : '⌄'}</span>
      </button>
      {mer && (
        <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', columnGap: AVSTAND.m, rowGap: AVSTAND.s, ...TYP.text }}>
          {rad('Bärighet', bar ? <span style={{ color: bar.begransning ? FARG.orange : FARG.text }}>{bar.text}</span> : <span style={{ color: FARG.text2 }}>–</span>)}
          {warn === 'laddar' ? rad('Hänsyn', <span style={{ color: FARG.text2 }}>–</span>)
            : warn !== 'fel' && rad('Hänsyn', warn.hansyn.length ? <VarningLista items={warn.hansyn} farg={FARG.orange} /> : <span style={{ color: FARG.text2 }}>ingen</span>)}
          {rad('Avstånd', <span style={{ color: FARG.text2 }}>{avstText}</span>)}
          {rad('Väntat', <span style={{ color: FARG.text2 }}>{vantatDatum ? `sedan ${kortDatum(vantatDatum)} · ${dagarSedan(vantatDatum)} dgr` : '–'}</span>)}
        </div>
      )}
    </div>
  );
}
