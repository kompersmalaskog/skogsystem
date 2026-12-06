'use client';

// Kartan i rundvyn. 180 px, sticky overst - poangen ar att se var man ar medan
// man gar, och det ar vart en tredjedel av skarmen.
//
// TVA LAGER SOM ALDRIG FAR BLANDAS IHOP:
//
//   KONTROLLPUNKTERNA ritas ur punkternas geometri_snapshot. Snapshotten ar
//   dokumentets sanning - den overlever att markeringen raderas i planeringen.
//   De bar status som farg och gar att centrera pa.
//
//   KONTEXTLAGRET (grans, diken, pilar ...) lases ur planering_markeringar och
//   ar bara orientering. Nedtonat, underordnat, INTE tryckbart. Det ar inte
//   innehall i dokumentet och ska inte se ut som det.
//
// ORIGOT KOMMER FRAN SIDAN, ALDRIG FRAN KARTAN. Markeringar ligger i en SVG-rymd
// vars origo planeringsvyn bestammer (objektStartKamera: kartbildens mitt pa zoom 15,
// annars objektets lat/lng pa zoom 16). Sidan beslutar det i beslutaOrigo
// (lib/egenkontrollOrigo.ts), med ett kvitto mot Vidas traktgrans nar bounds saknas, och
// skickar det hit. Kartan har ingen egen regel - att den hade en ("bara bounds") gjorde
// alla objekt fran Vidas envz-leverans blinda trots att planeringen ritar dem ratt.
// origo = null: INGA markeringar ritas (hellre inga an nagra pa fel plats - PR 278 och 322)
// och origoText sager varfor. GPS-positionen ar redan WGS84 och behover ingenting.

import { FORARE_KALLA, forareGeo, forareLager, forareLagerIdn } from '@/lib/egenkontrollForare';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FORARKARTA_ATTRIBUTION } from '@/app/oversikt/forarkarta-stil';
import { BASKARTOR, BASKARTA_DEFAULT, buildKartStil, wmsTileLayers, type BaskartaId } from '@/lib/mapLayers';
import type { MapLayers } from '@/lib/hooks/useMapLayers';
import { signeraKartfil } from '@/lib/kartfiler';
import type { Origo } from '@/lib/kartkoordinater';
import {
  KOMMENTAR_KALLA, KOMMENTAR_HORN_KONTROLL, KOMMENTAR_TRAFF_LAGERLISTA,
  kommentarFriLager, kommentarHornLager, kommentarNyckel,
  harFoto as markeringHarFoto, harGammalText, teckenEgna, teckenForNyckel,
} from '@/lib/egenkontrollKommentar';
import { laggTillTeckenBilder, teckenPunkter, TECKEN_TRAFF_PX } from '@/lib/kommentarTecken';
import { traktdelDelytor } from '@/lib/traktGeometri';
import {
  BACKVAG_KALLA, KONTEXT_KALLA, KONTROLL_KALLA, NUMMER_KALLA, OBSERVATION_KALLA, PROVYTA_KALLA, VALD_LINJE_ID, VALD_SYMBOL_ID,
  geometriKoordinater, kontextFeature, kontextLager, kontextUtanKontrollpunkter,
  kontrollFeatures, kontrollLager, kontrollLagerIdn, observationFeatures, observationLager,
  observationLagerIdn, provytaFeatures, provytaLager,
  provytaLagerIdn, valdLinjeFilter, valdSymbolFilter,
} from '@/lib/egenkontrollkarta';
import { backvagFeatureUrData, backvagLager, klassaPunkt } from '@/lib/egenkontrollkarta';
import {
  BACKVAG_LAGER_ID, BACKVAG_OPACITET, SPAR_KALLA,
  planVagLager, planVagLagerIdn, sparKallor, sparLager, sparLagerIdn, SPAR_MITT_LAGER_ID,
} from '@/lib/egenkontrollkarta';
import { VIDA_KALLA, vidaFeatures as byggVidaFeatures, vidaKartLager, vidaKartLagerIdn } from '@/lib/egenkontrollVidaLager';
import { PIL_BILDER, PIL_KORUPP_KALLA, PIL_TRAD_KALLA, pilKallor, pilLager, pilarUr } from '@/lib/egenkontrollPilar';
import { svgTillGeoJson } from '@/lib/kartkoordinater';
import { RAA_BILDER, ritaRaaIkon } from '@/lib/raaIkon';
import { IKON_PIXELRATIO, provytaBildNamn, ritaProvytaIkon } from '@/lib/provytaIkon';
import { OBS_PIXELRATIO, observationBildNamn, ritaObservationIkon } from '@/lib/observationIkon';
import { OBSERVATION_TONER } from '@/lib/egenkontrollObservation';
import type { ProvytaStatus } from '@/lib/provytor';
import { snedstreckBild, snedstreckId, SNEDSTRECK_GRUPPER } from '@/lib/ytaStil';
import { KRAFTLEDNING_STOLPE_BILD, PIL_STIL, backvagIkonNamn, ritaBackvagStreck, ritaNummerIkon, ritaPilIkon, ritaStolpeIkon } from '@/lib/kartstil';
import { BACKVAG_STRECK_FARGER } from '@/lib/backvag';
import {
  TRAFF_RADIE_PX, avstandTillGeometriPx, traffIdFranEgenskaper, traffKindFranEgenskaper, valjTraff,
  type Kandidat,
} from '@/lib/egenkontrollTryck';
import { canvasToMapLibreImage, loadMarkerCanvas, loadMarkerImageForMaplibre, markerIconDefs } from '@/lib/marker-icons';
import { T } from '@/lib/listTema';
import { AVSTAND, FARG, KOLUMN, RADIE, TRAFFYTA, TYP } from '@/lib/design/tokens';
import type { EgenkontrollPunkt, EgenkontrollProvyta } from '@/lib/egenkontroll';
import {
  NOTERING_KALLA, RITNING_KALLA, noteringBilder, noteringEtikettLager, noteringFeatures, noteringLagerIdn, noteringLinjeLager,
  ritningFeatures, ritningLager,
} from '@/lib/egenkontrollNoteringKarta';
import { NOTERING_PIL_PIXELRATIO, ritaNoteringPilspets, ritaNoteringsEtikett } from '@/lib/egenkontrollNoteringBild';
import { ETIKETT_PIXELRATIO } from '@/lib/figurEtikettBild';
import type { Notering, NoteringVerktyg } from '@/lib/egenkontrollNotering';
import type { LngLat } from '@/lib/ritaPunkter';
import type { LatLng } from '@/lib/provytor';

declare global {
  interface Window { maplibregl: any }
}

/** Standardhojd i rundvyn. Helskarmslaget skickar in sin egen. */
const HOJD_INLINE = 180;

export type KartObjektData = {
  lat?: number | null;
  lng?: number | null;
  kartbild_url?: string | null;
  kartbild_bounds?: unknown;
};

type Geo = { type: 'FeatureCollection'; features: any[] };
const TOM: Geo = { type: 'FeatureCollection', features: [] };
/** Stabil tom lista: en ny [] vid varje rendering skulle starta om varje effekt som beror pa den. */
const INGA_OBSERVATIONER: EgenkontrollPunkt[] = [];
const INGET_SPAR: { roll: 'skordare' | 'skotare'; linjer: LatLng[][] }[] = [];
const INGA_VIDA: unknown[] = [];
const INGA_NYCKLAR: ReadonlySet<string> = new Set();
const INGA_NOTERINGAR: Notering[] = [];

/**
 * Noteringarnas bilder: pillen per unik text och avsikt, och pilspetsarna. Anropas aven nar noteringarna andras - en ny text behover sin bild
 * FORE datan, annars ritas ingen etikett. En bild som inte gar att rita far aldrig falla kartan (just den etiketten syns inte, och det larmas).
 */
function sakraNoteringBilder(map: any, noteringar: Notering[]): void {
  const { etiketter, pilar } = noteringBilder(noteringar);
  for (const e of etiketter) {
    if (map.hasImage(e.id)) continue;
    try {
      const r = ritaNoteringsEtikett(e.etikett, e.avsikt);
      if (r) map.addImage(e.id, r.bild, { pixelRatio: ETIKETT_PIXELRATIO });
      else console.error('[egenkontroll] noteringens etikett kunde inte ritas:', e.id);
    } catch (err) { console.error('[egenkontroll] noteringens etikett kunde inte laggas till:', e.id, err); }
  }
  for (const pil of pilar) {
    if (map.hasImage(pil.id)) continue;
    try {
      const c = ritaNoteringPilspets(pil.avsikt);
      const bild = c ? canvasToMapLibreImage(c) : null;
      if (bild) map.addImage(pil.id, bild, { pixelRatio: NOTERING_PIL_PIXELRATIO });
      else console.error('[egenkontroll] pilspetsen kunde inte ritas:', pil.id);
    } catch (err) { console.error('[egenkontroll] pilspetsen kunde inte laggas till:', pil.id, err); }
  }
}

/**
 * Bilderna lagren refererar: symbolerna (lib/marker-icons.ts - samma som
 * planeringen), pilarna och basvagsnumren. Maste finnas innan lagren laggs
 * till, annars ritas ingenting tills MapLibre hunnit be om dem.
 *
 * En bild som inte gar att ladda far aldrig falla kartan - da saknas bara den
 * symbolen, och resten ritas.
 */
async function laggTillBilder(map: any, nummer: number[]): Promise<void> {
  const laddar: Promise<void>[] = [];
  for (const def of markerIconDefs) {
    const namn = `marker-${def.id}`;
    if (map.hasImage(namn)) continue;
    laddar.push((async () => {
      try {
        const bild = await loadMarkerImageForMaplibre(def.id);
        if (bild && !map.hasImage(namn)) map.addImage(namn, bild);
      } catch { /* en ikon som inte gar att ladda ska inte fa falla kartan */ }
    })());
  }
  for (const pil of PIL_STIL) {
    const namn = `arrow-${pil.id}`;
    if (map.hasImage(namn)) continue;
    try {
      const bild = canvasToMapLibreImage(ritaPilIkon(pil.color));
      if (bild) map.addImage(namn, bild);
    } catch { /* se ovan */ }
  }
  await Promise.all(laddar);
  for (const f of BACKVAG_STRECK_FARGER) {
    const namn = backvagIkonNamn(f);
    if (map.hasImage(namn)) continue;
    try { const bild = canvasToMapLibreImage(ritaBackvagStreck(f)); if (bild) map.addImage(namn, bild); } catch { /* ett streck som saknas ska inte falla kartan */ }
  }
  for (const grupp of SNEDSTRECK_GRUPPER) {
    if (!map.hasImage(snedstreckId(grupp))) { try { map.addImage(snedstreckId(grupp), snedstreckBild(grupp)); } catch { /* en streckning som saknas ska inte falla kartan */ } }
  }
  sakraNummerBilder(map, nummer);
  sakraProvytaBilder(map);
  sakraObservationBilder(map);
}

/**
 * Observationernas tre ikoner (bra, battre, avvikelse): cirkel, triangel, romb (lib/observationIkon.ts).
 * En ikon som saknas gor att just den tonen inte syns, sa det larmas hellre an tigs.
 */
function sakraObservationBilder(map: any): void {
  for (const ton of OBSERVATION_TONER) {
    const namn = observationBildNamn(ton);
    if (map.hasImage(namn)) continue;
    try {
      const bild = canvasToMapLibreImage(ritaObservationIkon(ton));
      if (bild) map.addImage(namn, bild, { pixelRatio: OBS_PIXELRATIO });
      else console.error('[egenkontroll] observationsikonen kunde inte ritas:', ton);
    } catch (e) {
      console.error('[egenkontroll] observationsikonen kunde inte laggas till:', ton, e);
    }
  }
}

/**
 * Provytornas tre ikoner (omatt, matt, overhoppad). pixelRatio 3: ritas i 3x och
 * visas i 1x - skarpt pa tatt skarm. En ikon som saknas gor att just det
 * tillstandet inte syns, sa det larmas hellre an tigs.
 */
function sakraProvytaBilder(map: any): void {
  for (const status of ['omatt', 'matt', 'overhoppad'] as ProvytaStatus[]) {
    const namn = provytaBildNamn(status);
    if (map.hasImage(namn)) continue;
    try {
      const bild = canvasToMapLibreImage(ritaProvytaIkon(status));
      if (bild) map.addImage(namn, bild, { pixelRatio: IKON_PIXELRATIO });
      else console.error('[egenkontroll] provytaikonen kunde inte ritas:', status);
    } catch (e) {
      console.error('[egenkontroll] provytaikonen kunde inte laggas till:', status, e);
    }
  }
}

/** Basvagsnumren som ikoner. Anropas aven nar data andras - nya nummer kan tillkomma. */
function sakraNummerBilder(map: any, nummer: number[]): void {
  for (const nr of nummer) {
    const namn = `nr-${nr}`;
    if (map.hasImage(namn)) continue;
    try {
      const bild = canvasToMapLibreImage(ritaNummerIkon(nr));
      if (bild) map.addImage(namn, bild);
    } catch { /* se ovan */ }
  }
}

/**
 * Laggar till ett lager och SAGER det nar MapLibre avvisat det. addLayer med ett
 * ogiltigt uttryck kastar inte - det loggar ett fel och hoppar lagret, sa
 * bygget ar gront och lagret ar bara borta. Lib-testet validerar uttrycken, och
 * den har kontrollen fangar det som anda slank igenom.
 */
const INGEN_FORARE: { linje: [number, number][]; namn: string; farg: string }[] = [];

function laggTillLager(map: any, spec: any, fore?: string): void {
  try {
    map.addLayer(spec, fore);
    if (!map.getLayer(spec.id)) console.error('[egenkontroll] lagret avvisades av MapLibre:', spec.id);
  } catch (e) {
    console.error('[egenkontroll] lagret kunde inte laggas till:', spec.id, e);
  }
}

export default function RundKarta({
  objekt: objektProp,
  origo,
  origoText,
  punkter,
  settIds,
  naraId,
  kontext,
  provytor,
  observationer = INGA_OBSERVATIONER,
  noteringar = INGA_NOTERINGAR,
  valdPunktId,
  onPosition,
  position,
  onValjPunkt,
  onValjProvyta,
  onValjObservation,
  onValjNotering,
  rita = null,
  onRitaTryck,
  hojd = HOJD_INLINE,
  centreraPa,
  kartPadding,
  stammar,
  visaStammar = false,
  baskarta = BASKARTA_DEFAULT,
  overlays,
  egnaVarden,
  spar = INGET_SPAR,
  forare = INGEN_FORARE,
  vidaFeatures: vidaRaa = INGA_VIDA,
  kommentarNycklar = INGA_NYCKLAR,
  viktigtNycklar = INGA_NYCKLAR,
  onValjKommentar,
}: {
  objekt: KartObjektData | null;
  /**
   * Origot markeringarna ska lasas med, beslutat av sidan (beslutaOrigo). OBLIGATORISKT med flit: en
   * karta som tyst raknar ut ett eget origo ar den familj av fel som flyttat punkter flera mil (PR 278 och 322).
   * null = rita inga markeringar.
   */
  origo: Origo | null;
  /** Varfor origo ar null, i klartext (origoForklaring). Visas under kartan. */
  origoText?: string | null;
  punkter: EgenkontrollPunkt[];
  /** Planpunkter man varit vid (GPS, lib/egenkontrollSett) — grå ring när de är obesvarade. */
  settIds?: ReadonlySet<string>;
  /** Närmaste punkt man inte varit vid, inom 30 m — en vit stilla ring. */
  naraId?: string | null;
  /** Ravt data ur planering_markeringar - bara orientering. */
  kontext: { data: any; marker_id?: string | null }[];
  provytor: EgenkontrollProvyta[];
  /**
   * Besiktarens egna observationer, ritade DAR DE GJORDES (deras egen position). Aldrig kontrollpunkter:
   * de ligger i ett eget lager och en egen kalla, och ingar inte i punkter.
   */
  observationer?: EgenkontrollPunkt[];
  valdPunktId: string | null;
  /** Positionen delas uppat sa avstandslistan slipper en egen GPS-prenumeration. */
  onPosition?: (p: { lat: number; lng: number; noggrannhet: number | null } | null) => void;
  /**
   * Positionen UTIFRAN. Satt (aven null) = kartan hamtar ingen egen position och
   * ritar bara det sidan ger - sidan ager en levande bevakning (useMinPosition).
   * Utelamnad = som forut: en engangslasning vid montering (gå-vyn).
   */
  position?: { lat: number; lng: number; noggrannhet: number | null } | null;
  /** Tryck pa en kontrollpunkt (id). Symbol > linje > zon, se lib/egenkontrollTryck.ts. */
  onValjPunkt?: (punktId: string) => void;
  /** Tryck pa en provyta (dess nummer). */
  onValjProvyta?: (nummer: number) => void;
  /** Tryck pa en observation (id) - oppnar den for andring. */
  onValjObservation?: (id: string) => void;
  /** Noteringarna pa kartan (ord och streck besiktaren ritat). Ligger OVANPA planens vagar och hyttsparet; ritas av lib/egenkontrollNoteringKarta. */
  noteringar?: Notering[];
  /** Tryck pa en notering (id) - oppnar den for andring. Utelamnad = inte tryckbar (klar runda). */
  onValjNotering?: (id: string) => void;
  /**
   * Satt = man RITAR: varje tryck pa kartan blir ett tryck i ritningen (onRitaTryck) och markerar ingenting. `tryck` ar det som tryckts hittills
   * och ritas som en linje med en punkt per tryck. null = vanligt lage.
   */
  rita?: { verktyg: NoteringVerktyg; tryck: LngLat[] } | null;
  /** Ett tryck i ritlaget: platsen, tiden (ms) och skarmpixlarna - sidan filtrerar dubbelhandelser (arDubbeltryck). */
  onRitaTryck?: (plats: LngLat, tid: number, px: { x: number; y: number }) => void;
  /** 180 i rundvyn, '100%' i helskarm. Ett lage i taget ar monterat. */
  hojd?: number | string;
  /** Ga-vyn centrerar pa ytan. Rundvyns Centrera-knapp skickar ett NYTT objekt vid varje tryck - effekten kors da pa nytt. */
  centreraPa?: { lat: number; lng: number } | null;
  /**
   * Rundvyns flytande huvud (uppe) och docka (nere) ligger OVANPA kartan. Satt = (1) kameran passas in i den del som syns, sa en vald
   * punkt hamnar mellan huvudet och dockan, och (2) notisraderna under kartan (origo saknas, positionen kunde inte hamtas) ritas som
   * kort under huvudet i stallet for i en flexyta under kartan - dockan hade lagt sig ovanpa dem. Utelamnad = som forut (ga-vyn).
   */
  kartPadding?: { top: number; bottom: number } | null;
  /**
   * Avverkade stammar (WGS84). Skickas BARA i helskarmslaget - i den lilla
   * kartan ar 12 000 prickar brus, inte underlag.
   */
  stammar?: LatLng[];
  visaStammar?: boolean;
  /** Vald bakgrundskarta. Samma fyra som planeringsvyn. */
  baskarta?: BaskartaId;
  /** WMS-lager + vidaKartbild. Delas med planeringsvyn via mapLayers_v4. */
  overlays?: MapLayers;
  /** Egenkontrollens egna lager: punkter, provytor, stammar, planens vagar i full styrka, hyttspar, Vidas traktgrans (lib/egenkontrollLager). */
  egnaVarden?: Record<string, boolean>;
  /**
   * Hyttsparet per roll (utjamnat for RITNING) och Vidas traktgrans (yttre ringar). Sidan hamtar dem forst nar nagon ber om dem (menyn oppnas,
   * Basvag-brickan markeras, ett lager ar tant) och skickar dem hit; utan data (eller utan att lagret ar tant) ritas ingenting. Aldrig tom ruta.
   */
  spar?: { roll: 'skordare' | 'skotare'; linjer: LatLng[][] }[];
  /** Lagret "Förare": spåret delat per förare (lib/egenkontrollForare). Tom = inget ritas. Bara admin får data. */
  forare?: { linje: [number, number][]; namn: string; farg: string }[];
  /**
   * HELA Vidas geometri, oford och i leveransens ordning (lasVidaGrans().features). Ritas av lib/egenkontrollVidaLager:
   * hansynsytor, nyckelbiotoper, fornlamningar, RAA-lamningar, kraftledningen, avlagg, basvagar och traktdelens snitselgrans.
   * Tom lista = inga Vida-lager. Sidan hamtar den en gang och skickar den hit - kartan laser aldrig databasen sjalv.
   */
  vidaFeatures?: unknown[];
  /**
   * PLANERARENS KOMMENTARER (2026-12-01): nycklarna som HAR en kommentar (`marker:<id>`, `omrade:<id>`, `traktdel:<partKey>`,
   * Vidas `hansyn:…`/`linje:…`) och de som har en Viktigt-rad. Rundvyn ritar bara TECKNET — texten läser sidan upp i kortet.
   * Tomma mängder = inga bubblor (som förut).
   */
  kommentarNycklar?: ReadonlySet<string>;
  viktigtNycklar?: ReadonlySet<string>;
  /** Tryck på en bubbla (nyckeln). Utelämnad = bubblorna ritas men går inte att trycka på. */
  onValjKommentar?: (nyckel: string) => void;
}) {
  // Lases i map.on('load') som kor asynkront - da ar props ur forsta rendret
  // inte langre sanningen. Ref:en ger det som galler NAR lagret laggs pa.
  const overlaysRef = useRef<MapLayers | undefined>(overlays);
  overlaysRef.current = overlays;

  // Huvudet och dockan lagger sig ovanpa kartan (se kartPadding). Lases NAR kameran flyttas - hojden andras med kortets innehall,
  // och ingen kameraflytt ska ge en ny init av kartan.
  const kartPaddingRef = useRef<{ top: number; bottom: number } | null | undefined>(kartPadding);
  kartPaddingRef.current = kartPadding;
  /** MapLibre-padding for en kameraflytt: `n` runt om, plus det huvudet (uppe) och dockan (nere) upptar. Utan kartPadding: ett tal, som forut. */
  const padd = (n: number): number | { top: number; bottom: number; left: number; right: number } => {
    const kp = kartPaddingRef.current;
    return kp ? { top: kp.top + n, bottom: kp.bottom + n, left: n, right: n } : n;
  };

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [laddad, setLaddad] = useState(false);
  const [minPosition, setMinPosition] = useState<[number, number] | null>(null);
  const [positionsFel, setPositionsFel] = useState(false);

  // OBJEKTET STABILISERAS EFTER INNEHALL. hamtaRunda bygger ett NYTT kartObjekt-
  // objekt vid varje lasning, och kartans init-effekt beror pa det: med en tyst
  // omlasning (efter varje sparad avvikelse, provyta, stubbe) hade hela kartan
  // annars rivits och byggts om - kamera, tiles och lager borta mitt i rundan.
  // Innan omlasningen blev tyst syntes det inte: hela vyn byttes ut anda.
  const objektNyckel = objektProp
    ? JSON.stringify([objektProp.lat ?? null, objektProp.lng ?? null, objektProp.kartbild_url ?? null, objektProp.kartbild_bounds ?? null])
    : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const objekt = useMemo(() => objektProp, [objektNyckel]);
  // Ref sa hamtaPosition inte behover onPosition i sitt beroende och far ny identitet.
  const onPositionRef = useRef(onPosition);
  onPositionRef.current = onPosition;
  // Tryckhanterarna registreras EN gang vid skapandet - refs ger dem det som galler nu.
  const onValjPunktRef = useRef(onValjPunkt);
  onValjPunktRef.current = onValjPunkt;
  const onValjProvytaRef = useRef(onValjProvyta);
  onValjProvytaRef.current = onValjProvyta;
  const onValjObservationRef = useRef(onValjObservation);
  onValjObservationRef.current = onValjObservation;
  const onValjNoteringRef = useRef(onValjNotering);
  onValjNoteringRef.current = onValjNotering;
  const onValjKommentarRef = useRef(onValjKommentar);
  onValjKommentarRef.current = onValjKommentar;
  const onRitaTryckRef = useRef(onRitaTryck);
  onRitaTryckRef.current = onRitaTryck;
  const ritaAktivRef = useRef(rita !== null);
  ritaAktivRef.current = rita !== null;
  const noteringarRef = useRef(noteringar);
  noteringarRef.current = noteringar;
  const styrdPosition = position !== undefined;

  // --- Geometrierna ---------------------------------------------------------
  // KONTROLLPUNKTERNA: symbolen, linjen eller zonen sjalv, plus ett nummer mitt
  // pa varje numrerad basvag. Allt ur geometri_snapshot + punkt_typ.
  const kontroll = useMemo(() => {
    const punktFeatures: any[] = [];
    const nummerFeatures: any[] = [];
    // Linjer och ytor som ska fa en fristaende kommentarbubbla (symboler far sin i hornet, nedan).
    const kommentarEgna: { nyckel: string | null; feature: any; harText: boolean; harFoto: boolean }[] = [];
    if (origo) {
      for (const p of punkter) {
        const r = kontrollFeatures(p, origo);
        if (r.feature) {
          // LUGN RUNDA (lib/egenkontrollSett): besökt men obesvarad får en grå ring, närmaste obesökta en vit.
          if (settIds?.has(p.id)) r.feature.properties.sett = true;
          if (naraId === p.id) r.feature.properties.nara = true;
          // KOMMENTARTECKNET pa en kontrollpunkt: planerarens kommentar ligger i snapshoten (plan_kommentar), och
          // kartkommentarerna pa markeringens egen nyckel - samma nyckel som planeringsvyn och kortet skriver under.
          const nyckel = kommentarNyckel(p.geometri_snapshot, p.markering_marker_id);
          const harText = !!String(p.plan_kommentar ?? '').trim() || harGammalText(p.geometri_snapshot);
          const foto = markeringHarFoto(p.geometri_snapshot);
          const tecken = teckenForNyckel(nyckel, { nycklar: kommentarNycklar, viktigt: viktigtNycklar, harText, harFoto: foto });
          if (tecken && r.feature.properties.kind === 'symbol') { r.feature.properties.kommentar = tecken; r.feature.properties.kommentarNyckel = nyckel; }
          if (tecken) kommentarEgna.push({ nyckel, feature: r.feature, harText, harFoto: foto });
          punktFeatures.push(r.feature);
        }
        if (r.nummer) nummerFeatures.push(r.nummer);
      }
    }
    return {
      punktGeo: { type: 'FeatureCollection', features: punktFeatures } as Geo,
      nummerGeo: { type: 'FeatureCollection', features: nummerFeatures } as Geo,
      nummer: Array.from(new Set(nummerFeatures.map((f) => f.properties.nr as number))),
      kommentarEgna,
    };
  }, [punkter, origo, kommentarNycklar, viktigtNycklar, settIds, naraId]);
  const punktGeo = kontroll.punktGeo;
  const nummerGeo = kontroll.nummerGeo;
  // Latest-varden for init-effekten, som bara kor vid mount.
  const nummerRef = useRef<number[]>(kontroll.nummer);
  nummerRef.current = kontroll.nummer;

  // KONTEXTEN: markeringar som INTE ar kontrollpunkter. De som redan ar det
  // dras bort - annars ritas varje kontrollpunkt tva ganger.
  const kontextMed = useMemo(() => {
    if (!origo) return { geo: TOM, kommentarEgna: [] as { nyckel: string | null; feature: any; harText: boolean; harFoto: boolean }[] };
    const features: any[] = [];
    const kommentarEgna: { nyckel: string | null; feature: any; harText: boolean; harFoto: boolean }[] = [];
    for (const m of kontextUtanKontrollpunkter(kontext, punkter)) {
      const f = kontextFeature(m?.data, origo);
      if (!f) continue;
      // KOMMENTARTECKNET: nyckeln ar markeringens egen (`marker:<id>`, eget omrade `omrade:<id>`), samma som kortet laser.
      const nyckel = kommentarNyckel(m?.data, m?.marker_id);
      const harText = harGammalText(m?.data);
      const foto = markeringHarFoto(m?.data);
      const tecken = teckenForNyckel(nyckel, { nycklar: kommentarNycklar, viktigt: viktigtNycklar, harText, harFoto: foto });
      if (tecken && f.properties.kind === 'symbol') { f.properties.kommentar = tecken; f.properties.kommentarNyckel = nyckel; }
      if (tecken) kommentarEgna.push({ nyckel, feature: f, harText, harFoto: foto });
      features.push(f);
    }
    return { geo: { type: 'FeatureCollection', features } as Geo, kommentarEgna };
  }, [kontext, punkter, origo, kommentarNycklar, viktigtNycklar]);
  const kontextGeo = kontextMed.geo;

  // PLANERARENS PILAR: fällträdet och "kör upp och backa". `kontextFeature` känner bara de två gamla pilsorterna
  // (PIL_STIL) och släppte dessa TYST — Bondeskog har sex kör-upp-pilar som aldrig ritades. Samma bild, bredd och
  // ord som i hytten (lib/fallTrad, lib/korUpp); urvalet i lib/egenkontrollPilar.
  const pilGeo = useMemo(() => {
    if (!origo) return { trad: TOM, korUpp: TOM };
    const svg = (x: number, y: number) => { const [lon, lat] = svgTillGeoJson(x, y, origo); return { lat, lon }; };
    const p = pilKallor(pilarUr(kontext.map((m) => m?.data), svg));
    return { trad: p.trad as unknown as Geo, korUpp: p.korUpp as unknown as Geo };
  }, [kontext, origo]);

  /**
   * KOMMENTARBUBBLORNA som star for sig sjalva: linjer och ytor (planens och kontrollpunkternas), Vidas traktdelar och
   * Vidas egna objekt. Samma funktion som planeringsvyn och korvyn (lib/kommentarTecken `teckenPunkter`), sa ett tecken
   * star pa exakt den nyckel kortet laser. Symbolerna far sin bubbla i hornet (ovan) och ar inte med har.
   */
  const kommentarGeo = useMemo<Geo>(() => {
    if (!origo) return TOM;
    return teckenPunkter({
      nycklar: kommentarNycklar,
      viktigt: viktigtNycklar,
      egna: teckenEgna([...kontextMed.kommentarEgna, ...kontroll.kommentarEgna]),
      traktdelar: traktdelDelytor(vidaRaa as any[]).map((d) => ({ partKey: d.partKey, ring: d.ringLngLat as [number, number][] })),
      vida: { features: vidaRaa as any[] },
    }) as unknown as Geo;
  }, [origo, kommentarNycklar, viktigtNycklar, kontextMed.kommentarEgna, kontroll.kommentarEgna, vidaRaa]);

  // BACKVAG: tvarstreck i hinderanden av en vag. Kontrollpunkternas ur sin snapshot, kontextens ur planeringens markering (nedtonade).
  const backvagGeo = useMemo<Geo>(() => {
    if (!origo) return TOM;
    const features: any[] = [];
    for (const p of punkter) {
      const klass = klassaPunkt(p.punkt_typ, p.geometri_snapshot);
      if (klass?.kind !== 'linje') continue;
      const f = backvagFeatureUrData(p.geometri_snapshot, origo, klass.typ, false);
      if (f) features.push(f);
    }
    for (const m of kontextUtanKontrollpunkter(kontext, punkter)) {
      // dim=false: kontexten ritas i full styrka som i planeringsvyn (kontextLager, 2026-12-01), sa backvagsstrecken ska inte tonas ner heller.
      const f = backvagFeatureUrData(m?.data, origo, undefined, false);
      if (f) features.push(f);
    }
    return { type: 'FeatureCollection', features };
  }, [kontext, punkter, origo]);

  /**
   * Provytorna. Egen farg (bla), skild fran planens markeringar och fran
   * statusfargerna. TRE tillstand, och FORMEN skiljer dem: omatt = ihalig ring,
   * matt = fylld med bock, overhoppad = nedtonad ring med tvarstreck
   * (lib/provytaIkon.ts). Status harleds i provytaStatus - en yta som hoppats over
   * har ocksa matt satt, och ritades forr som matt.
   *
   * Ritas i FAST pixelstorlek, inte i sann skala: ytan ar 5,64 m i radie och
   * trakten ar over en kilometer bred, sa en sannskalig cirkel vore mindre an
   * en bildpunkt. Kartan ska hjalpa en att HITTA ytan - avstandslistan under
   * kartan ar det man faktiskt gar efter.
   */
  const provyteGeo = useMemo<Geo>(
    () => ({ type: 'FeatureCollection', features: provytaFeatures(provytor) }),
    [provytor],
  );

  /** Observationerna. Egen position, egen kalla, egna lager - se observationFeatures. */
  const observationGeo = useMemo<Geo>(
    () => ({ type: 'FeatureCollection', features: observationFeatures(observationer) }),
    [observationer],
  );

  /** Noteringarna och ritningen medan man ritar. Egna kallor, egna lager (ek-n-, ek-r-) - aldrig i punktgeometrin. */
  const noteringGeo = useMemo<Geo>(() => ({ type: 'FeatureCollection', features: noteringFeatures(noteringar) }), [noteringar]);
  const ritningGeo = useMemo<Geo>(() => ({ type: 'FeatureCollection', features: ritningFeatures(rita?.tryck ?? []) }), [rita]);

  /** Stammolnet. Sma, graa, ej tryckbara - underlag, inte innehall. */
  const stamGeo = useMemo<Geo>(() => ({
    type: 'FeatureCollection',
    features: (stammar ?? []).map((s2) => ({
      type: 'Feature', properties: {},
      geometry: { type: 'Point', coordinates: [s2.lng, s2.lat] },
    })),
  }), [stammar]);

  /**
   * Hyttsparet per roll (WGS84, ingen konvertering) och Vidas traktgrans. Tomma tills sidan ger dem.
   * `sparKallor` delar bada rollerna i ETT svep (klar/ute) - skordarens band maste veta var skotaren kort, och tvartom.
   */
  const sparGeo = useMemo(() => {
    const k = sparKallor(spar);
    return {
      skordare: { type: 'FeatureCollection', features: k.skordare } as Geo,
      skotare: { type: 'FeatureCollection', features: k.skotare } as Geo,
    };
  }, [spar]);
  const vidaData = useMemo(() => byggVidaFeatures(vidaRaa), [vidaRaa]);
  const forareData = useMemo(() => forareGeo(forare) as Geo, [forare]);

  /** Avvikelsernas EGNA positioner - redan WGS84, ingen konvertering. */
  const avvikelseGeo = useMemo<Geo>(() => ({
    type: 'FeatureCollection',
    features: punkter
      .filter((p) => p.lat != null && p.lng != null)
      .map((p) => ({
        type: 'Feature', properties: { id: p.id },
        geometry: { type: 'Point', coordinates: [p.lng as number, p.lat as number] },
      })),
  }), [punkter]);

  // --- Egen position. WGS84, kraver ingen bounds. --------------------------
  const hamtaPosition = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setPositionsFel(true); return; }
    setPositionsFel(false);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMinPosition([p.coords.longitude, p.coords.latitude]);
        onPositionRef.current?.({
          lat: p.coords.latitude, lng: p.coords.longitude,
          noggrannhet: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null,
        });
      },
      () => { setPositionsFel(true); onPositionRef.current?.(null); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  }, []);

  // Automatiskt forsok. I installerad PWA pa iOS ges ingen platsprompt utan en
  // riktig gest - da tystnar detta och raden nedanfor blir vagen in.
  // STYRD position (rundvyn): sidan ager bevakningen, och kartan hamtar ingen egen.
  useEffect(() => { if (!styrdPosition) hamtaPosition(); }, [hamtaPosition, styrdPosition]);

  // --- MapLibre fran CDN (samma injektion som ovriga kartvyer) -------------
  useEffect(() => {
    if (!document.getElementById('maplibre-css-egenkontroll')) {
      const link = document.createElement('link');
      link.id = 'maplibre-css-egenkontroll';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';
      document.head.appendChild(link);
    }
    if (window.maplibregl) { setMapReady(true); return; }
    let script = document.getElementById('maplibre-js-egenkontroll') as HTMLScriptElement | null;
    const onload = () => setMapReady(true);
    if (!script) {
      script = document.createElement('script');
      script.id = 'maplibre-js-egenkontroll';
      script.src = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js';
      document.head.appendChild(script);
    }
    script.addEventListener('load', onload);
    if (window.maplibregl) setMapReady(true);
    return () => { script?.removeEventListener('load', onload); };
  }, []);

  // --- Init kartan en gang -------------------------------------------------
  useEffect(() => {
    if (!mapReady || !containerRef.current || mapRef.current || !objekt) return;
    const center: [number, number] = origo
      ? [origo.lng, origo.lat]
      : objekt.lat != null && objekt.lng != null
        ? [objekt.lng, objekt.lat]
        : [14.7, 56.5];

    const map = new window.maplibregl.Map({
      container: containerRef.current,
      style: buildKartStil(baskarta),
      center, zoom: 14, maxPitch: 0, dragRotate: false, attributionControl: false,
    });
    mapRef.current = map;
    try { map.touchZoomRotate.disableRotation(); } catch { /* aldre maplibre */ }
    // NERE TILL VANSTER, inte i default-hornet. Lagerknappen flyter nere till
    // hoger i helskarmen, och attributionen far inte hamna under den - CC-BY
    // kraver att den ar synlig.
    map.addControl(new window.maplibregl.AttributionControl({
      customAttribution: FORARKARTA_ATTRIBUTION, compact: true,
    }), 'bottom-left');

    /**
     * En KONTEXTSYMBOL med kommentar (kontexten ar annars bara orientering och inte tryckbar). Oppnar kortet med texten.
     * Nyckeln star pa featuren (`kommentarNyckel`), sa kortet laser exakt den rad som gav bubblan.
     */
    const kontextKommentar = (karta: any, punkt: { x: number; y: number }) => {
      if (!onValjKommentarRef.current || !karta.getLayer('ek-k-sym')) return;
      const r = TRAFF_RADIE_PX;
      const traffar = karta.queryRenderedFeatures(
        [[punkt.x - r, punkt.y - r], [punkt.x + r, punkt.y + r]],
        { layers: ['ek-k-sym'] },
      ) as { properties: Record<string, unknown> }[];
      const n = traffar.map((f) => String(f.properties?.kommentarNyckel ?? '')).find((x) => x !== '');
      if (n) onValjKommentarRef.current(n);
    };

    // TRYCK. En ruta runt fingret (TRAFF_RADIE_PX per sida = 44 pt) i stallet for
    // en punkt: en basvag ar nagra pixlar bred och en tum ar det inte. Bara
    // kontrollpunkternas och provytornas lager fragas - KONTEXTEN (ek-k-*) ar
    // orientering och ska inte ga att trycka pa. Lager som ar slackta ger inga
    // traffar, sa en punkt man tagit bort ur kartan gar inte heller att tryck pa.
    map.on('click', (e: any) => {
      // RITAR man blir trycket en punkt i ritningen och markerar ingenting.
      if (ritaAktivRef.current) {
        onRitaTryckRef.current?.([e.lngLat.lng, e.lngLat.lat], Date.now(), { x: e.point.x, y: e.point.y });
        return;
      }
      // EN KOMMENTARBUBBLA GAR FORE ALLT UNDER SIG (samma regel som planeringsvyn): den star ofta UTANFOR det den hor till
      // (22 px over ytans namn), sa ett tryck pa den oppnade annars ytan eller traktdelen under. Hornbubblan hor till sin
      // symbol och fragas inte har - den foljer symbolens eget tryck.
      if (onValjKommentarRef.current) {
        const bubbelIdn = KOMMENTAR_TRAFF_LAGERLISTA.filter((id) => map.getLayer(id));
        if (bubbelIdn.length > 0) {
          const tr = TECKEN_TRAFF_PX;
          const bubblor = map.queryRenderedFeatures(
            [[e.point.x - tr, e.point.y - tr], [e.point.x + tr, e.point.y + tr]],
            { layers: bubbelIdn },
          ) as { properties: Record<string, unknown> }[];
          const n = bubblor.map((f) => String(f.properties?.id ?? '')).find((x) => x !== '');
          if (n) { onValjKommentarRef.current(n); return; }
        }
      }
      if (!onValjPunktRef.current && !onValjProvytaRef.current && !onValjObservationRef.current && !onValjNoteringRef.current) {
        kontextKommentar(map, e.point);
        return;
      }
      const noteringIdn = noteringLagerIdn();
      const lagerIdn = ((map.getStyle()?.layers ?? []) as { id: string }[])
        .map((l) => l.id)
        .filter((id) => id.startsWith('ek-p-') || provytaLagerIdn().includes(id) || observationLagerIdn().includes(id)
          || (onValjNoteringRef.current !== undefined && noteringIdn.includes(id)));
      if (lagerIdn.length === 0) return;
      const r = TRAFF_RADIE_PX;
      const traffar = map.queryRenderedFeatures(
        [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]],
        { layers: lagerIdn },
      ) as { properties: Record<string, unknown>; geometry: any }[];
      const kandidater: Kandidat[] = [];
      for (const f of traffar) {
        const kind = traffKindFranEgenskaper(f.properties);
        const id = traffIdFranEgenskaper(f.properties);
        if (!kind || id == null) continue;
        kandidater.push({ id, kind, dPx: avstandTillGeometriPx(f.geometry, e.point, (c) => map.project(c)) });
      }
      const traff = valjTraff(kandidater);
      // Ingen kontrollpunkt, provyta, observation eller notering under fingret: en KONTEXTSYMBOL med kommentar gar anda att
      // oppna (kontexten ar annars bara orientering). En kontrollpunkt vinner alltid - trycket ska aldrig stjalas fran uppgiften.
      if (!traff) { kontextKommentar(map, e.point); return; }
      if (traff.kind === 'provyta') onValjProvytaRef.current?.(Number(traff.id));
      else if (traff.kind === 'observation') onValjObservationRef.current?.(traff.id);
      else if (traff.kind === 'notering') onValjNoteringRef.current?.(traff.id);
      else {
        onValjPunktRef.current?.(traff.id);
        // En KONTROLLPUNKT med kommentar: punkten markeras som vanligt (trycket stjals aldrig fran uppgiften) OCH kortet
        // oppnas, for dockans rad visar bara snapshotens `plan_kommentar` — en kartkommentar skriven efteråt star inte dar,
        // och da vore bubblan ett lofte vi inte haller.
        const n = traffar.map((f) => (traffIdFranEgenskaper(f.properties) === traff.id ? String(f.properties?.kommentarNyckel ?? '') : ''))
          .find((x) => x !== '');
        if (n) onValjKommentarRef.current?.(n);
      }
    });

    // Kortet under kartan andrar hojd (kommentar, avvikelse) - da andras kartans
    // container, och MapLibre lyssnar bara pa FONSTRETS storlek. Utan detta ritas
    // kartan i fel storlek tills nagon vrider telefonen.
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(() => { try { map.resize(); } catch { /* kartan borttagen */ } });
      ro.observe(containerRef.current);
    }

    // INIT PA style.load - INTE bara 'load'. MapLibres 'load' avfyras forst nar den
    // forsta renderingen ar klar OCH alla synliga tiles ar klara, och den avfyras
    // bara fran en renderingsram. Gar ALLA bakgrundstiles fel (ingen tackning i
    // skogen) efter den sista ramen kommer ingen ny ram, och 'load' uteblir for
    // alltid: kartan star kvar med bara sin bakgrund - inga kontrollpunkter, inga
    // lager. Matt i testselen: 5 av 30 starter. Stilen ar var egen JSON utan
    // natverkshamtning, sa style.load kommer direkt och behover inga tiles.
    // 'load' star kvar som reserv; initierad-vakten ser till att det bara sker en gang.
    let initierad = false;
    const initiera = async () => {
      if (initierad) return;
      initierad = true;
      map.resize();

      // WMS-lagren laggs pa EN gang, alla slackta. De tands sedan ur
      // overlays - samma monster som planeringsvyn, och samma data
      // (lib/mapLayers.ts) sa de tva vyerna inte kan visa olika kartor.
      for (const l of wmsTileLayers) {
        try {
          map.addSource(`wms-${l.id}`, { type: 'raster', tiles: l.tiles, tileSize: 256 });
          map.addLayer({
            id: `wms-layer-${l.id}`, type: 'raster', source: `wms-${l.id}`,
            paint: { 'raster-opacity': l.tileOpacity ?? 0.7 },
            layout: { visibility: 'none' },
          });
        } catch { /* ett trasigt lager far inte falla kartan */ }
      }

      // VIDA:s kartbild - NU ETT LAGER SOM ALLA ANDRA. Den tandes forr
      // ovillkorligt sa fort bounds fanns; nu ar den en rad i menyn. Det gor
      // att kartan duger aven pa de objekt som saknar bounds, dar den forr
      // inte hade nagon bakgrund alls att erbjuda.
      if (objekt.kartbild_url && objekt.kartbild_bounds) {
        const url = await signeraKartfil(objekt.kartbild_url);
        const b = objekt.kartbild_bounds as [[number, number], [number, number]];
        if (url) {
          map.addSource('ek-kartbild', {
            type: 'image', url,
            // [[south,west],[north,east]] -> hornen medurs fran nordvast
            coordinates: [[b[0][1], b[1][0]], [b[1][1], b[1][0]], [b[1][1], b[0][0]], [b[0][1], b[0][0]]],
          });
          map.addLayer({
            id: 'ek-kartbild', type: 'raster', source: 'ek-kartbild',
            paint: { 'raster-opacity': 0.85 },
            layout: { visibility: overlaysRef.current?.vidaKartbild ? 'visible' : 'none' },
          });
        }
      }

      // STAMMOLNET allra underst - underlag under allt annat.
      map.addSource('ek-stammar', { type: 'geojson', data: stamGeo });
      map.addLayer({
        id: 'ek-stammar', type: 'circle', source: 'ek-stammar',
        layout: { visibility: visaStammar ? 'visible' : 'none' },
        paint: {
          'circle-color': 'rgba(58,58,64,0.70)', 'circle-radius': 2,
          'circle-stroke-color': 'rgba(255,255,255,0.55)', 'circle-stroke-width': 0.5,
        },
      });

      // BILDERNA FORE LAGREN: symboler, pilar och basvagsnummer - och kraftledningens stolpe, som bara Vidas lager behover.
      try {
        if (!map.hasImage(KRAFTLEDNING_STOLPE_BILD)) {
          const b = canvasToMapLibreImage(ritaStolpeIkon());
          if (b) map.addImage(KRAFTLEDNING_STOLPE_BILD, b);
        }
      } catch (e) { console.error('[egenkontroll] kraftledning-stolpe:', e); }
      await laggTillBilder(map, nummerRef.current);
      // Kartan kan ha tagits bort medan bilderna laddades (komponenten
      // avmonterades). Da finns inget att lagga lager pa - och addSource pa en
      // borttagen karta kastar.
      if (mapRef.current !== map) return;

      // VIDAS EGNA LAGER ovanpa stammolnet, under kontexten: hansynsytor, nyckelbiotoper, fornlamningar, RAA-lamningar,
      // kraftledningen, avlaggen, Vidas basvagar och traktdelens snitselgrans (lib/egenkontrollVidaLager, 2026-12-01).
      // Till 2026-12-01 ritades BARA traktgransen har, som en vit streckad linje - resten av Vidas leverans fanns inte pa kartan.
      map.addSource(VIDA_KALLA.geo, { type: 'geojson', data: vidaData.geo });
      map.addSource(VIDA_KALLA.delar, { type: 'geojson', data: vidaData.delar });
      map.addSource(VIDA_KALLA.etikett, { type: 'geojson', data: vidaData.etikett });
      // RAA-ikonerna ritas ur appens EGEN kulturlamningsbild (samma som planeringsvyn, lib/raaIkon). Hamtningen far ta tid:
      // lagren ritar inget forran bilden finns, och kartan ska inte vanta pa den. Ingen kultursymbol = inget R-marke, men
      // lamningarnas linjer och ytor ritas anda.
      loadMarkerCanvas('culturemonument').then((bas) => {
        if (mapRef.current !== map) return;
        for (const [namn, slag] of RAA_BILDER) {
          try {
            if (!map.hasImage(namn)) { const b = canvasToMapLibreImage(ritaRaaIkon(slag, bas)); if (b) map.addImage(namn, b); }
          } catch (e) { console.error('[egenkontroll] raa-ikon:', namn, e); }
        }
      }).catch(() => { /* se ovan */ });
      for (const spec of vidaKartLager()) laggTillLager(map, spec);

      // KONTEXT underst: nedtonat, tunt, ej tryckbart. Typens utseende behalls.
      map.addSource(KONTEXT_KALLA, { type: 'geojson', data: kontextGeo });
      for (const spec of kontextLager()) laggTillLager(map, spec);

      // PLANENS VAGAR I FULL STYRKA: samma kalla som kontexten, ritas ovanpa den nedtonade. Slackt tills menyn tander dem.
      for (const spec of planVagLager()) laggTillLager(map, spec);

      // KONTROLLPUNKTERNA over: typens eget utseende, med status som en ring
      // eller ett band RUNT - obesvarad har ingen. Se lib/kartstil.ts.
      map.addSource(KONTROLL_KALLA, { type: 'geojson', data: punktGeo });
      map.addSource(NUMMER_KALLA, { type: 'geojson', data: nummerGeo });
      for (const spec of kontrollLager()) laggTillLager(map, spec);

      // HYTTSPAR: over alla linjer men FORE kontrollpunkternas nummer och symboler - ett spar man tryckt fram doljer aldrig en punkt.
      // Slackta tills menyn (eller knappen i Basvag-brickans rad) tander dem.
      for (const roll of ['skordare', 'skotare'] as const) {
        map.addSource(SPAR_KALLA[roll], { type: 'geojson', data: sparGeo[roll] });
        for (const spec of sparLager(roll)) laggTillLager(map, spec, 'ek-p-nummer');
      }
      // FÖRARE: samma plats som hyttspåret (under punkternas nummer). Släckt tills lagret tänds.
      map.addSource(FORARE_KALLA, { type: 'geojson', data: forareData });
      for (const spec of forareLager()) laggTillLager(map, spec, 'ek-p-nummer');

      // PLANERARENS PILAR: fallträdet och "kor upp och backa", over sparen (en pil ska inte doljas av ett band) men FORE
      // kontrollpunkternas nummer och symboler. Alltid pa: det ar planerarens egna markeringar, och besiktaren ska kunna
      // kontrollera att det blev som planeraren sa. Samma bilder och lager som i hytten (lib/fallTrad, lib/korUpp).
      try {
        for (const b of PIL_BILDER) {
          if (map.hasImage(b.namn)) continue;
          const bild = canvasToMapLibreImage(b.rita());
          if (bild) map.addImage(b.namn, bild, { pixelRatio: b.pixelRatio });
        }
        map.addSource(PIL_KORUPP_KALLA, { type: 'geojson', data: pilGeo.korUpp });
        map.addSource(PIL_TRAD_KALLA, { type: 'geojson', data: pilGeo.trad });
        for (const spec of pilLager()) laggTillLager(map, spec, 'ek-p-nummer');
      } catch (e) { console.error('[egenkontroll] pilarna kunde inte laggas till:', e); }

      // NOTERINGARNA: linjer, punkter och pilspetsar over planens vagar och hyttsparet (8a) men FORE kontrollpunkternas nummer och symboler -
      // en rattelse ligger over det uppmatta, och doljer aldrig vilken punkt det galler. Etiketterna lagger sig overst, nedan.
      sakraNoteringBilder(map, noteringarRef.current);
      map.addSource(NOTERING_KALLA, { type: 'geojson', data: noteringGeo });
      for (const spec of noteringLinjeLager()) laggTillLager(map, spec, 'ek-p-nummer');

      // BACKVAG: tvarstrecket i hinderanden, over linjerna.
      map.addSource(BACKVAG_KALLA, { type: 'geojson', data: backvagGeo });
      for (const spec of backvagLager()) laggTillLager(map, spec);

      // Avvikelsernas egna GPS-positioner - eget lager, egen rymd.
      map.addSource('ek-avvikelser', { type: 'geojson', data: avvikelseGeo });
      map.addLayer({
        id: 'ek-avvikelse', type: 'circle', source: 'ek-avvikelser',
        paint: {
          'circle-color': 'rgba(255,69,58,0.25)', 'circle-radius': 9,
          'circle-stroke-color': '#FF453A', 'circle-stroke-width': 2,
        },
      });

      // PROVYTORNA: en symbol per tillstand, ur en spec som listan delar.
      map.addSource(PROVYTA_KALLA, { type: 'geojson', data: provyteGeo });
      for (const spec of provytaLager()) laggTillLager(map, spec);

      // OBSERVATIONERNA: ovanpa allt annat utom din egen position. En observation ska aldrig
      // doljas av en kontrollpunkt som hamnar pa samma plats.
      map.addSource(OBSERVATION_KALLA, { type: 'geojson', data: observationGeo });
      for (const spec of observationLager()) laggTillLager(map, spec);

      // KOMMENTARBUBBLORNA: hornbubblan pa symbolerna (en per symbolkalla - kontexten och kontrollpunkterna) och den
      // fristaende pa linjer, ytor, traktdelar och Vidas objekt, med sin osynliga traffyta. Overst bland markeringarna:
      // en bubbla som doljs av nasta symbol sager inget. Texten star aldrig pa kartan - kortet laser upp den.
      laggTillTeckenBilder(map);
      map.addSource(KOMMENTAR_KALLA, { type: 'geojson', data: kommentarGeo });
      for (const spec of [...kommentarHornLager(), ...kommentarFriLager()]) laggTillLager(map, spec);

      // ETIKETTERNA overst (de ska kunna lasas), och sedan ritningen medan man ritar. Din position ligger over allt.
      for (const spec of noteringEtikettLager()) laggTillLager(map, spec);
      map.addSource(RITNING_KALLA, { type: 'geojson', data: ritningGeo });
      for (const spec of ritningLager()) laggTillLager(map, spec);

      map.addSource('ek-jag', { type: 'geojson', data: TOM });
      map.addLayer({
        id: 'ek-jag', type: 'circle', source: 'ek-jag',
        paint: {
          'circle-color': '#0A84FF', 'circle-radius': 6,
          'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
        },
      });

      // STARTVYN PASSAS TILL TRAKTEN, INTE TILL MARKERINGARNA.
      //
      // En enda trasig markering skulle annars sanka hela kartan. Abogen har en
      // kulturlamning vars sparade x/y ar (2854, 2418) mot +/-60 for objektets
      // ovriga tolv punkter - den hamnar 9,9 km bort. Passade vi in alla
      // features skulle trakten krympa till en prick, just pa det objekt som
      // gatts i falt. Kartbildens bounds ar traktens sanna utstrackning.
      // Avvikaren ritas anda och "visa" centrerar pa den, sa datan doljs inte -
      // den far bara inte styra startvyn.
      const b2 = new window.maplibregl.LngLatBounds();
      let nagot = false;
      const bb = objekt.kartbild_bounds as [[number, number], [number, number]] | null;
      if (bb) {
        b2.extend([bb[0][1], bb[0][0]]);
        b2.extend([bb[1][1], bb[1][0]]);
        nagot = true;
      } else {
        for (const f of [...punktGeo.features, ...kontextGeo.features]) {
          for (const q of geometriKoordinater(f.geometry)) { b2.extend(q); nagot = true; }
        }
      }
      if (nagot) map.fitBounds(b2, { padding: padd(24), maxZoom: 16, duration: 0 });
      setLaddad(true);
    };
    map.once('style.load', initiera);
    map.once('load', initiera);

    return () => {
      ro?.disconnect();
      try { map.remove(); } catch { /* noop */ }
      mapRef.current = null;
      setLaddad(false);
    };
  }, [mapReady, objekt, origo]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Uppdatera data nar status andras -----------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad) return;
    // Nya basvagsnummer behover sin bild FORE datan, annars ritas inget nummer.
    sakraNummerBilder(map, kontroll.nummer);
    map.getSource(KONTROLL_KALLA)?.setData(punktGeo);
    map.getSource(NUMMER_KALLA)?.setData(nummerGeo);
    map.getSource(KONTEXT_KALLA)?.setData(kontextGeo);
    map.getSource(PIL_KORUPP_KALLA)?.setData(pilGeo.korUpp);
    map.getSource(PIL_TRAD_KALLA)?.setData(pilGeo.trad);
    laggTillTeckenBilder(map);                      // nya slag (orange Viktigt) behover sin bild FORE datan
    map.getSource(KOMMENTAR_KALLA)?.setData(kommentarGeo);
    map.getSource(BACKVAG_KALLA)?.setData(backvagGeo);
    map.getSource('ek-avvikelser')?.setData(avvikelseGeo);
    map.getSource(PROVYTA_KALLA)?.setData(provyteGeo);
    map.getSource(OBSERVATION_KALLA)?.setData(observationGeo);
    sakraNoteringBilder(map, noteringar);           // en ny text behover sin bild FORE datan
    map.getSource(NOTERING_KALLA)?.setData(noteringGeo);
    map.getSource(RITNING_KALLA)?.setData(ritningGeo);
    map.getSource('ek-stammar')?.setData(stamGeo);
    map.getSource(SPAR_KALLA.skordare)?.setData(sparGeo.skordare);
    map.getSource(SPAR_KALLA.skotare)?.setData(sparGeo.skotare);
    map.getSource(FORARE_KALLA)?.setData(forareData);
    map.getSource(VIDA_KALLA.geo)?.setData(vidaData.geo);
    map.getSource(VIDA_KALLA.delar)?.setData(vidaData.delar);
    map.getSource(VIDA_KALLA.etikett)?.setData(vidaData.etikett);
  }, [punktGeo, nummerGeo, kontextGeo, pilGeo, backvagGeo, kontroll.nummer, avvikelseGeo, provyteGeo, observationGeo, noteringar, noteringGeo, ritningGeo, stamGeo, sparGeo, forareData, vidaData, laddad]);

  // --- Bakgrundskartan ------------------------------------------------------
  // Alla fyra ligger redan i stilen; vi tander en och slacker de andra. Att
  // bygga om stilen hade tagit bort varje lager kartan lagt till efterat.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad) return;
    for (const b of BASKARTOR) {
      if (map.getLayer(b.layerId)) {
        map.setLayoutProperty(b.layerId, 'visibility', b.id === baskarta ? 'visible' : 'none');
      }
    }
  }, [baskarta, laddad]);

  // --- WMS-lagren + VIDA-bilden ---------------------------------------------
  // Ett saknat lager ar inte ett fel: kartbilden laggs bara till nar objektet
  // har en, och da ska raden i menyn helt enkelt inte gora nagot.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad || !overlays) return;
    for (const l of wmsTileLayers) {
      const id = `wms-layer-${l.id}`;
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', overlays[l.id] ? 'visible' : 'none');
      }
    }
    if (map.getLayer('ek-kartbild')) {
      map.setLayoutProperty('ek-kartbild', 'visibility', overlays.vidaKartbild ? 'visible' : 'none');
    }
  }, [overlays, laddad]);

  // --- Egenkontrollens egna lager -------------------------------------------
  // Punkter och provytor slacks som GRUPPER: en punkt far aldrig kunna vara
  // tand i ett lager och slackt i ett annat. Din position har ingen strombrytare
  // - den ar ankaret, och den som rakar slacka sig sjalv i skogen vinner inget.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad || !egnaVarden) return;
    const satt = (lagerId: string, pa: boolean) => {
      if (map.getLayer(lagerId)) map.setLayoutProperty(lagerId, 'visibility', pa ? 'visible' : 'none');
    };
    const punkterPa = egnaVarden.ekPunkter !== false;
    // Hornbubblan pa en kontrollpunkt foljer punkterna - en bubbla utan sin symbol sager ingenting.
    for (const id of [...kontrollLagerIdn(), 'ek-avvikelse', KOMMENTAR_HORN_KONTROLL]) satt(id, punkterPa);
    const ytorPa = egnaVarden.ekProvytor !== false;
    for (const id of provytaLagerIdn()) satt(id, ytorPa);
    const observationerPa = egnaVarden.ekObservationer !== false;
    for (const id of observationLagerIdn()) satt(id, observationerPa);
    const noteringarPa = egnaVarden.ekNoteringar !== false;
    for (const id of noteringLagerIdn()) satt(id, noteringarPa);

    // Underlagen ar AV tills nagon tander dem (=== true, inte !== false): standarden lagger inget nytt pa kartan.
    const planPa = egnaVarden.ekPlanVagar === true;
    for (const id of planVagLagerIdn()) satt(id, planPa);
    // Lyfts planens vagar lyfts tvarstrecken med (opacitet 1); annars ar kontextens nedtonade, som forut.
    if (map.getLayer(BACKVAG_LAGER_ID)) map.setPaintProperty(BACKVAG_LAGER_ID, 'icon-opacity', planPa ? 1 : BACKVAG_OPACITET);
    // Förarlagret ERSÄTTER rollspåren medan det är tänt: två färgsystem på samma spår går inte att läsa.
    const forarePa = egnaVarden.ekForare === true;
    for (const id of forareLagerIdn()) satt(id, forarePa);
    for (const roll of ['skordare', 'skotare'] as const) {
      const nyckel = roll === 'skordare' ? 'ekSparSkordare' : 'ekSparSkotare';
      for (const id of sparLagerIdn(roll)) satt(id, egnaVarden[nyckel] === true && !forarePa);
    }
    // Den vita mittlinjen = skotaren har kort i skordarens band: den syns bara nar BADA sparen ar pa (som i planeringen).
    satt(SPAR_MITT_LAGER_ID, egnaVarden.ekSparSkordare === true && egnaVarden.ekSparSkotare === true && !forarePa);
    for (const id of vidaKartLagerIdn()) satt(id, egnaVarden.ekVidaGrans === true);
  }, [egnaVarden, laddad]);

  // RITAR man: hårkors som pekare (som planeringens ritlage), annars MapLibres egen.
  const ritar = rita !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad) return;
    const cont = map.getCanvasContainer();
    if (ritar) cont.style.setProperty('cursor', 'crosshair', 'important');
    else cont.style.removeProperty('cursor');
    return () => { cont.style.removeProperty('cursor'); };
  }, [ritar, laddad]);

  // Strombrytaren tander/slacker lagret utan att rita om kartan.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad) return;
    if (map.getLayer('ek-stammar')) {
      map.setLayoutProperty('ek-stammar', 'visibility', visaStammar ? 'visible' : 'none');
    }
  }, [visaStammar, laddad]);

  // Ga-vyn: centrera pa ytan, inte pa trakten.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad || !centreraPa) return;
    map.easeTo({ center: [centreraPa.lng, centreraPa.lat], zoom: 17, duration: 400, ...(kartPaddingRef.current ? { padding: padd(0) } : {}) });
  }, [centreraPa, laddad]);

  // Pricken. STYRD position = det sidan ger (null = ingen prick - en position som
  // inte dugar ritas inte ut, en prick pa fel plats vilseleder mer an ingen).
  const jagKoord: [number, number] | null = styrdPosition
    ? (position ? [position.lng, position.lat] : null)
    : minPosition;
  const jagLng = jagKoord ? jagKoord[0] : null;
  const jagLat = jagKoord ? jagKoord[1] : null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad) return;
    map.getSource('ek-jag')?.setData(
      jagLng != null && jagLat != null
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [jagLng, jagLat] } }] }
        : TOM,
    );
  }, [jagLng, jagLat, laddad]);

  // --- Centrera pa vald punkt ---------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !laddad) return;
    const id = valdPunktId ?? '';
    if (map.getLayer(VALD_LINJE_ID)) map.setFilter(VALD_LINJE_ID, valdLinjeFilter(id));
    if (map.getLayer(VALD_SYMBOL_ID)) map.setFilter(VALD_SYMBOL_ID, valdSymbolFilter(id));
    if (!valdPunktId) return;
    const f = punktGeo.features.find((x: any) => x.properties.id === valdPunktId);
    if (!f) return;
    if (f.geometry.type === 'Point') {
      map.easeTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 16), duration: 450, ...(kartPaddingRef.current ? { padding: padd(0) } : {}) });
    } else {
      // Linjer och zoner: alla brytpunkter (en zon ar en Polygon - ringen ligger en niva ner).
      const b = new window.maplibregl.LngLatBounds();
      for (const c of geometriKoordinater(f.geometry)) b.extend(c);
      map.fitBounds(b, { padding: padd(40), maxZoom: 17, duration: 450 });
    }
  }, [valdPunktId, punktGeo, laddad]);

  // --- Tomma tillstand -----------------------------------------------------
  if (!objekt) return null;

  // FYLLER = hojd angiven som strang ('100%' fran helskarmen och ga-vyn).
  //
  // DA MASTE WRAPPERN SJALV BARA HOJDEN. Gjorde den inte det resolverade
  // containerns height:100% mot en auto-hog foralder och blev NOLL pixlar -
  // matt i Chrome: bararen 715 px, wrappern 0, kartan 0. Kartan initierades,
  // resize() kordes mot 0x0 och ingenting kastades. En nollhog container ar
  // helt tyst, sa varken typkontroll, bygge eller databaskoll kunde se den;
  // helskarmen och ga-vyn sag bara ut som knappar som inte gjorde nagot.
  //
  // Talfallet (rundvyns 180) ar orort - ett tal ger en definitiv hojd som
  // aldrig har berott pa foraldern.
  const fyller = typeof hojd === 'string';
  const overlagg = !!kartPadding;

  // Notisraderna. Under kartan i en flexyta (ga-vyn, som forut) - eller, med kartPadding, som kort UNDER huvudet ovanpa kartan.
  const notiser = (
    <>
      {/* Sag rakt ut vad kartan INTE kan har - anvandaren ska slippa prova sig fram. */}
      {!origo && (
        <div
          data-testid="karta-notis"
          style={overlagg
            ? { pointerEvents: 'auto', padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.kort, background: FARG.kort, ...TYP.meta, color: T.orange }
            : { ...TYP.meta, color: T.orange, marginTop: AVSTAND.s }}
        >
          {origoText ?? 'Planens punkter kan inte placeras på kartan – de finns under Frågor.'}
        </div>
      )}
      {origo && positionsFel && (
        <button
          onClick={hamtaPosition}
          style={overlagg
            ? { pointerEvents: 'auto', minHeight: TRAFFYTA.min, width: '100%', borderRadius: RADIE.kort, border: 'none', background: FARG.kort, color: FARG.text, ...TYP.meta, fontFamily: T.ff }
            : { marginTop: AVSTAND.s, minHeight: TRAFFYTA.min, width: '100%', borderRadius: RADIE.rad, border: 'none', background: FARG.fyllning, color: FARG.text2, ...TYP.meta, fontFamily: T.ff }}
        >
          Din position kunde inte hämtas — tryck för att försöka igen
        </button>
      )}
    </>
  );

  return (
    <div style={fyller
      ? { height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0, position: 'relative' }
      : { marginBottom: 12 }}>
      <div
        ref={containerRef}
        style={{
          // flex:1 i stallet for height:100% - da kommer hojden fran
          // flexlayouten och notisraderna nedan far plats utan att kartan
          // trycks utanfor.
          ...(fyller ? { flex: 1, minHeight: 0 } : { height: hojd }),
          borderRadius: fyller ? 0 : 12,
          overflow: 'hidden', background: '#ECEDE7',
        }}
      />
      {overlagg ? (
        <div
          style={{
            position: 'absolute', left: AVSTAND.l, right: AVSTAND.l, top: (kartPadding?.top ?? 0) + AVSTAND.s, maxWidth: KOLUMN.ark, zIndex: 5,
            display: 'flex', flexDirection: 'column', gap: AVSTAND.s, pointerEvents: 'none',
          }}
        >
          {notiser}
        </div>
      ) : notiser}
    </div>
  );
}
