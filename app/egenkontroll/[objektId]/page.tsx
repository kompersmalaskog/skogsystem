'use client';

// Egenkontroll - rundan for ett objekt.
//
// Rundan skapas FORST nar planeraren trycker "Starta egenkontroll" - aldrig
// av att vyn oppnas. Att bara titta pa ett objekt far inte lamna spar i
// databasen, och det partiella unika indexet gor en oavsiktlig runda dyr:
// den blockerar varje nytt forsok tills nagon stadar bort den.
//
// TVA DELAR. Del 1 = planpunkterna, kontroll MOT PLANEN, svaras OK/Avvikelse.
// Del 2 = Utforandet, hantverket, svaras Bra/Godkant/Kan bli battre. De far
// aldrig dela svarsskala: "Kan bli battre" ar ingen avvikelse.
//
// KARTAN AR HELA VYN, FOTOT LEDER (2026-12-03, Martin: "kör på det"). Huvud overst (pil, objektnamn, ETT tal: vad som aterstar), kartan
// under, och ett ark NEDERST som borjar sankt. Ingen brickvagg over kartan: utforandefragorna besvaras i FRAGOR (FragorArk) - tryck pa
// "N kvar" i huvudet ger en lista med svarsknapparna PA RADEN, och "Ga igenom" (eller Avsluta med nagot kvar) ger en fraga per skarm.
// Ett FOTO svarar pa fragan med samma amne om den ar obesvarad (lib/egenkontrollFotoObs.ts, fotoBesvarar).
//
// Planpunkterna (kontroll MOT PLANEN, OK/Avvikelse) ligger pa kartan; ett tryck pa en markerar den och dockan bar dess rad (OK, Avvikelse,
// Foto - Not). Planpunkter utan plats pa kartan besvaras i Fragor. Observationer ar tillagg och ingar aldrig i "N kvar".
//
// Rundan skapas FORST nar planeraren trycker "Starta egenkontroll" - aldrig
// av att vyn oppnas. Att bara titta pa ett objekt far inte lamna spar i
// databasen, och det partiella unika indexet gor en oavsiktlig runda dyr:
// den blockerar varje nytt forsok tills nagon stadar bort den.
//
// TVA DELAR. Del 1 = planpunkterna, kontroll MOT PLANEN, svaras OK/Avvikelse.
// Del 2 = Utforandet, hantverket, svaras Bra/Godkant/Kan bli battre. De far
// aldrig dela svarsskala: "Kan bli battre" ar ingen avvikelse.
//
// KARTAN AR HELA VYN (PR 4, ramen). Huvud overst (pil, objektnamn, ETT tal: vad som aterstar), kartan under, och ett ark NEDERST
// som kan dras upp. Arkets understa lage ar dockan: raden for det markerade och de tio eller elva brickorna (utforandet). Brickorna
// ligger alltid overst i arket, sa man nar dem utan att byta lage och utan att tappa kartan. Rundan-innehallet (listan, kommentaren,
// observationerna, stubbehandlingen, avslutet) ligger under brickorna och syns nar arket dras upp.
//
// EN REGEL: TRYCK MARKERAR, RADEN SVARAR (lib/egenkontrollBricka.ts). Ett tryck pa en bricka markerar den; en OBESVARAD bricka far Bra i
// samma tryck (med Angra i fem sekunder). Raden under markeringen bar svaren: Bra, Godkant, Battre och "Foto - Not". Ett tryck pa en
// BESVARAD bricka skriver aldrig. Inga langtryck, inga svep, ingen gest att lara sig.
//
// Planpunkterna (kontroll MOT PLANEN, OK/Avvikelse) ligger pa kartan och i listan i arket; ett tryck pa en markerar den, och raden bar
// OK, Avvikelse och Foto - Not. Observationer ar tillagg ("Notera har" vid kartan) och ingar aldrig i "N kvar".
//
// Rundan skapas FORST nar planeraren trycker "Starta egenkontroll" - aldrig av att vyn oppnas.
//
// SJU MEDVETNA AVSTEG FRAN PLANERINGSVYN star som kodkommentarer dar de goers, markta "AVSTEG n/7":
//   1 (borttaget 2026-12-03: brickorna)   2 (borttaget)   3 har (kartan navigerar inte bort vid svar)
//   4 RundArk.tsx (tre lagen)   5 lib/egenkontrollBricka.ts (katalogdriven, ej redigerbar lista)   6 har (avslut i arket)
//   7 BrickaRad.tsx (lastriggern gor vyn helt lasbar nar rundan ar klar)

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  medVantande, vantandeObservationer, vantandeRundKommentar, koLage, vantarText, tomtEllerNull, medVantandeObservationer, medVantandeProvytor,
  medVantandeNoteringar, vantandeStubbar, type KoPost,
} from '@/lib/egenkontrollKo';
import { medSparad, noteraOppnat, sparadLager, sparadText, sparaSidan } from '@/lib/egenkontrollSparad';
import {
  laggIEgenkontrollKo, egenkontrollKoPoster, prenumereraEgenkontrollKo, korEgenkontrollKo, slangEgenkontrollPost,
  EGENKONTROLL_KO_SKICKAD, type SkickadDetalj,
} from '@/lib/egenkontrollKoKopplad';
import SectionHeader from '@/components/SectionHeader';
import PageContainer from '@/components/PageContainer';
import { typLabel } from '@/lib/objekt/typ';
import { T } from '@/lib/listTema';
import {
  hamtaRunda,
  generateEgenkontroll,
  avslutaRunda,
  kompletteraRunda,
  kompletteraVader,
  saknadeUtforandepunkter,
  hamtaFoton,
  hamtaKartkommentarer,
  hamtaKontextmarkeringar,
  hamtaVidaGrans,
  hamtaProvytor,
  hamtaNoteringar,
  hamtaAvverkadeStammar,
  hamtaStammoln,
  hamtaHyttspar,
  hamtaForarspar,
  punktPlatser,
  stubbeDom,
  tillNarmaste5,
  KRAVNIVA_STUBBEHANDLING,
  type RundVy,
  type EgenkontrollPunkt,
  type PunktDel,
  type PunktStatus,
  type EgenkontrollFoto,
  type EgenkontrollProvyta,
} from '@/lib/egenkontroll';
import { signeraFoto, komprimeraBild } from '@/lib/egenkontrollfoto';
import AvvikelseSheet, { type SheetLage } from '../AvvikelseSheet';
import RundKarta from '../RundKarta';
import KommentarKort from '../KommentarKort';
import { kommentarKortVy, kommentarNyckel as kommentarNyckelFor } from '@/lib/egenkontrollKommentar';
import { forfattarText, viktigtPerNyckel, type KommentarVy } from '@/lib/kartkommentar';
import StubbeSheet from '../StubbeSheet';
import ProvytaSheet from '../ProvytaSheet';
import ObservationSheet from '../ObservationSheet';
import FotoObservationSheet from '../FotoObservationSheet';
import { fotoBesvarar } from '@/lib/egenkontrollFotoObs';
import NoteringSheet from '../NoteringSheet';
import FotoNoteringYta from '../FotoNoteringYta';
import RitaRad from '../RitaRad';
import { arDubbeltryck, type LngLat, type TryckPunkt } from '@/lib/ritaPunkter';
import { ritningTillKoordinater, type Notering, type NoteringVerktyg } from '@/lib/egenkontrollNotering';
import ObservationLista, { observationAntalText } from '../ObservationLista';
import ProvyteLista, { type MinPosition } from '../ProvyteLista';
import Forutsattningar from '../Forutsattningar';
import KartLagerMeny from '@/components/KartLagerMeny';
import { BASKARTOR, BASKARTA_DEFAULT, type BaskartaId } from '@/lib/mapLayers';
import { useMapLayers, useStringSetting } from '@/lib/hooks/useMapLayers';
import { useEgenkontrollLager } from '@/lib/hooks/useEgenkontrollLager';
import {
  arBasvagPunkt, lagerRader, raknaPlanVagar, sparKnapp, sparLasningUr, tillampaSparKnapp,
  type LagerIndata, type SparLasning, type ForarLasning,
} from '@/lib/egenkontrollLager';
import { STRAK_FARG, UTE_FARG } from '@/lib/sparStil';
import ProvyteSammanstallning from '../ProvyteSammanstallning';
import RundKommentarSheet, { KOMMENTAR_FALT, KOMMENTAR_PLATSHALLARE } from '../RundKommentarSheet';
import RapportDela from '../RapportDela';
import { byggRapport } from '@/lib/egenkontrollRapport';
import { byggRapportIndata } from '@/lib/egenkontrollRapportIndata';
import { arUtkast, lasUtkast, rensaUtkast, sparaUtkast } from '@/lib/egenkontrollKommentarUtkast';
import GaTillYta from '../GaTillYta';
import { skadeandel as _skadeandel, type LatLng } from '@/lib/provytor';
import {
  beslutaOrigo,
  markeringsGranser,
  markeringsPunkter,
  origoForklaring,
  snapshotPunkter,
  type OrigoBeslut,
  type VidaGrans,
} from '@/lib/egenkontrollOrigo';
import { AVSLUTA_KONSEKVENS, anmarkningsText, gammalRundaNot, kortDatum } from '../format';
import { AVSTAND, FARG, INAKTIV, KNAPP, KOLUMN, LAYOUT, RADIE, TRAFFYTA, TYP, designCss, FONT, medSafeBotten } from '@/lib/design/tokens';
import KartHuvud, { GLAS_RUND, InfoIkon, underKartHuvud } from '@/components/design/KartHuvud';
import KartKnapp from '@/components/design/KartKnapp';
import Ikon from '@/components/design/Ikon';
import { CentreraKnapp } from '@/components/planering/CentreraKnapp';
import RundArk, { RUND_PANEL_FRAN_PX, RUND_PANEL_YTA } from '../RundArk';
import FragorArk, { type Fraga } from '../FragorArk';
import BrickaRad from '../BrickaRad';
import AvslutaRad from '../AvslutaRad';
import { useKartPadding } from '../useKartPadding';
import {
  ANGRA_MS, BRICKSTATUS, DOCK_SKYDD_MS, byggBrickor, inomDockSkydd, kvarText, radSkyddNyckel, svarsDel,
  type DockSkydd,
} from '@/lib/egenkontrollBricka';
import { efterSymboltryck, type ArkLage } from '@/lib/egenkontrollArk';
import {
  UTAN_POSITION_MENING,
  avstandPerPunkt as beraknaAvstand,
  positionSkalText,
} from '@/lib/egenkontrollFlode';
import { useLevandePosition, type LevandePosition } from '../useMinPosition';
import { Bil } from '../ListDelar';
import { useVagavstand } from '@/lib/hooks/useVagavstand';
import { harKoordinat, startaNavigering } from '@/lib/navigera';
import { fagelKm, kmText } from '@/lib/objektVal';
import { GUL } from '../svar';
import { avslutaStatus, sistaSvaret, visaAvslutaRad } from '@/lib/egenkontrollAvsluta';
import { hansynBild, inteBra, klarTal, klarUnderrad } from '@/lib/egenkontrollKlar';
import type { ObservationTyp } from '@/lib/egenkontrollObservation';
import { forval, lasSett, naraPunkt, sparaSett, stegaSett } from '@/lib/egenkontrollSett';
import { byggEkTraktKort, lasTraktLast, maskinRader, sparaTraktLast } from '@/lib/egenkontrollTraktKort';
import InfoRam from '@/components/planering/InfoRam';
import TraktOversikt from '@/components/planering/TraktOversikt';
import { SymbolIkon } from '@/components/SymbolIkon';
import type { KartMarkering } from '@/lib/objektKort';
import { useCurrentMedarbetare } from '@/lib/CurrentMedarbetareContext';

/** Hela meter. GPS:en under krontak ar 5-15 m - decimaler hade latsats om en
 *  precision som inte finns. Over en kilometer: en decimal i km. */
function avstandText(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Stammolnets rad sager sitt eget tillstand - tomt far inte betyda tva saker. */
function stamBeskrivning(stammar: LatLng[] | null, fel: boolean): string {
  if (stammar === null) return 'Hämtas när lagret slås på';
  if (fel) return 'Kunde inte läsas — försök igen senare';
  if (stammar.length === 0) return 'Inga hittades för objektet';
  return `${stammar.length.toLocaleString('sv-SE')} stammar ur maskindatan`;
}

/**
 * Matningskortet. Ingen svarsskala - matningen ar ett TAL, och statusen faller
 * ut av det. Kortstorleken foljer PunktKort, som ar bekraftad i falt.
 */
function MatningsKort({
  punkt,
  fotoUrler,
  last,
  onOppna,
}: {
  punkt: EgenkontrollPunkt;
  fotoUrler: string[];
  last: boolean;
  onOppna: () => void;
}) {
  const varde = punkt.varde_bekraftat != null ? Number(punkt.varde_bekraftat) : null;
  const dom = varde != null ? stubbeDom(varde) : null;
  const domFarg = dom == null ? T.t2 : dom.status === 'ok' ? T.green : GUL;
  const antalStubbar = fotoUrler.length;

  return (
    <div style={{ background: T.group, borderRadius: 12, padding: '12px 14px' }}>
      <div style={{ fontSize: 16, fontWeight: 500 }}>{punkt.rubrik}</div>

      {varde == null ? (
        <div style={{ fontSize: 13, color: T.t2, fontWeight: 600, margin: '2px 0 0' }}>
          Obesvarad
        </div>
      ) : (
        <>
          <div style={{ fontSize: 13, color: domFarg, fontWeight: 600, margin: '2px 0 0' }}>
            {varde} % · {dom!.text}
            {antalStubbar > 1 && (
              <span style={{ color: T.t2, fontWeight: 400 }}>
                {' · '}{antalStubbar} stubbar
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: T.t2, marginTop: 2 }}>
            Kravnivå {KRAVNIVA_STUBBEHANDLING} %
          </div>
        </>
      )}

      {fotoUrler.length > 0 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          {fotoUrler.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt="" style={{ width: 56, height: 56, borderRadius: 8, objectFit: 'cover' }} />
          ))}
        </div>
      )}

      {!last && (
        <button
          onClick={onOppna}
          style={{
            marginTop: 10, width: '100%', minHeight: 44, borderRadius: 10,
            border: `1.5px solid ${varde == null ? T.green : 'rgba(255,255,255,0.14)'}`,
            background: varde == null ? T.green : 'transparent',
            color: varde == null ? '#000' : T.t1,
            fontSize: 16, fontWeight: 600, fontFamily: T.ff,
          }}
        >
          {varde == null ? 'Mät stubbehandling' : 'Fler stubbar'}
        </button>
      )}
    </div>
  );
}

/**
 * En planpunkt som INTE har nagon plats pa kartan (ingen betrodd kartplacering): den enda vagen att MARKERA den. Alla andra planpunkter markeras
 * genom att man trycker pa dem pa kartan - de ar aldrig med har. Raden svarar aldrig sjalv: ett tryck markerar punkten och raden i dockan
 * bar svarsknapparna, precis som for en punkt pa kartan.
 */

/**
 * Positionens tillstand i klartext. Sager rakt ut vad som saknas och varfor,
 * och ger en vag tillbaka (ett tryck startar bevakningen om, i en gest).
 * Ritar ingenting nar positionen duger.
 */
function PositionRad({ pos }: { pos: LevandePosition }) {
  if (pos.status === 'ok') return null;
  if (pos.status === 'soker') {
    return (
      <div role="status" style={{ fontSize: 14, color: T.t2 }}>
        Söker din position…
      </div>
    );
  }
  const skal = positionSkalText(pos.skal, pos.senasteNoggrannhet);
  return (
    <div role="status" style={{ fontSize: 13, color: T.orange, lineHeight: 1.45 }}>
      <div>{UTAN_POSITION_MENING}</div>
      {skal && <div style={{ color: T.t2 }}>{skal}</div>}
      <button
        onClick={pos.forsokIgen}
        style={{
          marginTop: 6, minHeight: 44, width: '100%', borderRadius: 10,
          border: '1.5px solid rgba(255,255,255,0.14)', background: 'transparent',
          color: T.t1, fontSize: 15, fontWeight: 600, fontFamily: T.ff,
        }}
      >
        Försök hämta positionen igen
      </button>
    </div>
  );
}

export default function EgenkontrollRundaPage() {
  const params = useParams<{ objektId: string }>();
  const objektId = params.objektId;
  const { medarbetare } = useCurrentMedarbetare();

  // Rundan som den står i DATABASEN. Det som visas (vy) är den plus det som väntar i kön - se lib/egenkontrollKo.ts.
  const [vyServer, setVy] = useState<RundVy | null>(null);
  // KÖN (2026-12-02): svar, avvikelser, kommentarer och foton sparas i telefonen först och skickas när nätet finns.
  const [koPoster, setKoPoster] = useState<KoPost[]>([]);
  // Fotoraderna som de ar (sokvag, punkt, tackningsgrad) - rapportens bilaga behover dem, kortet bara URL:erna.
  const [fotoRader, setFotoRader] = useState<EgenkontrollFoto[]>([]);
  const vy = useMemo<RundVy | null>(() => {
    if (!vyServer) return null;
    const egna = vyServer.egenkontroll ? koPoster.filter((p) => p.rundaId === vyServer.egenkontroll!.id) : [];
    if (egna.length === 0) return vyServer;
    const rk = vantandeRundKommentar(egna);
    // En observation som sparats utan täckning syns direkt, innan servern har den; ändringar och borttagningar likaså.
    const nyaObs = vantandeObservationer(egna, new Set(vyServer.observationer.map((o) => o.id))) as unknown as EgenkontrollPunkt[];
    const observationer = medVantandeObservationer(nyaObs.length > 0 ? [...vyServer.observationer, ...nyaObs] : vyServer.observationer, egna);
    // STUBBAR som väntar: punktens medelvärde räknat på samma sätt som servern gör (alla stubbfoton på punkten, närmaste 5).
    const stubbar = vantandeStubbar(egna);
    const punkter = medVantande(vyServer.punkter, egna).map((p) => {
      const nya = stubbar[p.id];
      if (!nya) return p;
      const varden = [
        ...fotoRader.filter((f) => f.punkt_id === p.id && f.tackningsgrad != null).map((f) => Number(f.tackningsgrad)),
        ...nya,
      ];
      const medel = tillNarmaste5(varden.reduce((a, b) => a + b, 0) / varden.length);
      return { ...p, status: stubbeDom(medel).status, varde_bekraftat: medel, besvarad: p.besvarad ?? new Date().toISOString() } as EgenkontrollPunkt;
    });
    return {
      ...vyServer,
      punkter,
      observationer,
      egenkontroll: vyServer.egenkontroll && rk !== undefined ? { ...vyServer.egenkontroll, kommentar: rk } : vyServer.egenkontroll,
    };
  }, [vyServer, koPoster, fotoRader]);
  const [laddarRunda, setLaddar] = useState(true);
  const [fel, setFel] = useState<string | null>(null);
  const [startar, setStartar] = useState(false);
  const [sparStatus, setSparStatus] = useState<Record<string, boolean>>({});
  const [sparFel, setSparFel] = useState<string | null>(null);
  // RUNDAN UTAN TÄCKNING (2026-12-09): när rundan visas ur telefonen (servern svarade inte) — när kopian sparades. null = färsk.
  const [visarSparad, setVisarSparad] = useState<number | null>(null);
  const [visaAvslutsdialog, setVisaAvslutsdialog] = useState(false);
  // Signerade URL:er per punkt. Misslyckad signering ger INGEN post - kortet
  // visar da ingen miniatyr i stallet for en trasig bildikon.
  const [fotoPerPunkt, setFotoPerPunkt] = useState<Record<string, string[]>>({});
  // Samma foton med sitt id, i SAMMA ordning (index i raden = index här): fotoytan (9b) behöver id:t - noteringarna hänger på fotot.
  const [fotoMeta, setFotoMeta] = useState<Record<string, { id: string; url: string }[]>>({});
  // Fotot som är öppnat i helskärm (PR 9b). Namnet sparas när det öppnas: titeln och den förifyllda texten ändras inte medan bilden står uppe.
  const [fotoYta, setFotoYta] = useState<{ punktId: string; index: number; rubrik: string } | null>(null);
  const [sheet, setSheet] = useState<{ lage: SheetLage; punkt: EgenkontrollPunkt } | null>(null);
  // Markerad punkt: en bricka (utforande) eller en planpunkt pa kartan/i listan. Raden i dockan visar den.
  const [markeradId, setMarkeradId] = useState<string | null>(null);
  const [stubbePunkt, setStubbePunkt] = useState<EgenkontrollPunkt | null>(null);
  const [provytorServer, setProvytor] = useState<EgenkontrollProvyta[]>([]);
  // Provytorna som de ser ut med mätningar som väntar i kön (sparade i telefonen, inte framme än).
  const provytor = useMemo(() => medVantandeProvytor(provytorServer, koPoster), [provytorServer, koPoster]);
  const [provytaVald, setProvytaVald] = useState<EgenkontrollProvyta | null>(null);
  // "Notera har": ny observation (med positionen i det ogonblick man tryckte) eller en befintlig som oppnats for andring.
  const [observationSheet, setObservationSheet] = useState<
    | { lage: 'ny'; start: { lat: number; lng: number; noggrannhet: number | null } | null }
    | { lage: 'andra'; observation: EgenkontrollPunkt }
    | null
  >(null);

  // DIN POSITION, levande. Sidan ager bevakningen och delar ut den - kartan,
  // kortet och listan ska aldrig kunna vara oense om var man ar.
  const pos = useLevandePosition();
  // Vägbeskrivningen i hel-läget (PR 5): samma navigering och samma vägavstånd som listan och objektlistan i planeringen.
  const vagLat = pos.position?.lat ?? null;
  const vagLng = pos.position?.lng ?? null;
  const vagPos = useMemo(() => (vagLat != null && vagLng != null ? { lat: vagLat, lng: vagLng } : null), [vagLat, vagLng]);
  const kartLat = vy?.kartObjekt.lat ?? null;
  const kartLng = vy?.kartObjekt.lng ?? null;
  const vagObjekt = useMemo(() => (harKoordinat({ lat: kartLat, lng: kartLng }) ? [{ id: objektId, lat: kartLat, lng: kartLng }] : []), [objektId, kartLat, kartLng]);
  const vagKm = useVagavstand({ aktiv: true, pos: vagPos, objekt: vagObjekt, urval: () => true })[objektId] ?? null;
  const minPosition: MinPosition = pos.position;

  // ARKETS LAGE och det MARKERADE: val man gjort pa skarmen - ingenting harleds, ingenting lagras.
  // Arket börjar SÄNKT (2026-12-03): kartan och fotot leder. Frågorna öppnas från "N kvar" i huvudet, inte en brickvägg över kartan.
  const [arkLage, setArkLage] = useState<ArkLage>('sankt');
  // FRÅGORNA (FragorArk): listan med svarsknappar på raden, eller genomgången (en fråga per skärm).
  const [fragorOppen, setFragorOppen] = useState<{ genomgang: boolean; avslut?: boolean } | null>(null);
  // Kartans padding mats om nar arket bytt lage (matNyckel); sidoknapparna doljs medan arket dras.
  const huvudRef = useRef<HTMLElement>(null);
  const malRef = useRef<HTMLDivElement>(null);
  const [matNyckel, setMatNyckel] = useState('');
  const [drar, setDrar] = useState(false);
  // BRED SKÄRM (tavla 14): rundan som panel till höger, kartan fyller resten. Följer fönstret (en iPad som vrids byter direkt).
  const [panel, setPanel] = useState(() => typeof window !== 'undefined' && window.innerWidth >= RUND_PANEL_FRAN_PX);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(`(min-width: ${RUND_PANEL_FRAN_PX}px)`);
    const byt = () => setPanel(mq.matches);
    byt();
    mq.addEventListener?.('change', byt);
    return () => mq.removeEventListener?.('change', byt);
  }, []);
  const [centreraPa, setCentreraPa] = useState<{ lat: number; lng: number } | null>(null);
  // Angra efter ett svar som ett FOTO skrev (fotoBesvarar, ANGRA_MS): appen svarade at besiktaren, sa svaret ska ga att ta tillbaka.
  // Ett svar man sjalv gett i Fragor har ingen Angra - det andras med en annan knapp pa raden.
  const [angra, setAngra] = useState<{ punktId: string; rubrik: string; status: PunktStatus } | null>(null);
  // DOCKVAKTEN (lib/egenkontrollBricka.ts, DOCK_SKYDD_MS): vilken tryckyta (bricka eller radknapp) som skrev senast och till när den ar skyddad.
  // Ett ref, inte state: ingenting ritas om.
  const dockSkydd = useRef<DockSkydd>(null);
  // KARTLAGREN. overlays delas med planeringsvyn genom mapLayers_v4 - slar
  // man pa Markfuktighet har ar den pa dar ocksa, och tvartom. Baskartan
  // sparas per vy: planeringsvyn haller sin i en vanlig useState och tappar
  // valet vid varje omladdning, egenkontrollen minns det. Skillnaden ar
  // avsiktlig och forsvinner i PR B.
  const [overlays, setOverlays] = useMapLayers();
  const [baskarta, setBaskarta] = useStringSetting<BaskartaId>(
    'egenkontroll_baskarta', BASKARTA_DEFAULT, BASKARTOR.map((b) => b.id),
  );
  const [lagerMeny, setLagerMeny] = useState(false);

  // NOTERINGAR (PR 9a): ord pa kartan. `rita` = man ritar (verktyg null = har inte valt an); `noteringSheet` = formularet (ny efter ritandet,
  // andra efter ett tryck pa en notering). Avbryter man formularet efter en ny ritning ligger ritningen kvar - en linje man dragit forsvinner inte.
  const [noteringarServer, setNoteringar] = useState<Notering[]>([]);
  const [noteringarFel, setNoteringarFel] = useState(false);   // rapporten ska saga att noteringarna inte gick att lasa, aldrig utelamna dem tyst
  const [rita, setRita] = useState<{ verktyg: NoteringVerktyg | null; tryck: LngLat[] } | null>(null);
  const [noteringSheet, setNoteringSheet] = useState<
    { lage: 'ny'; verktyg: NoteringVerktyg; koordinater: [number, number][] } | { lage: 'andra'; notering: Notering } | null
  >(null);
  const senasteRitaTryck = useRef<TryckPunkt | null>(null);

  // Egenkontrollens egna lager (lib/egenkontrollLager). Punkter, provytor och observationer ar PA som default - de ar vad rundan handlar om.
  // Underlagen (planens vagar i full styrka, hyttspar, Vidas traktgrans, stammoln) ar AV: det ar tillagg man tander nar man vill se dem,
  // inte nagot som ligger och skrapar. Valet SPARAS PER ENHET (hooken) och galler medan man gar - ett svar, en ny bricka eller ett byte
  // av arklage ror det aldrig. Tomt/trasigt/avstangt minne = standarden.
  const [egnaVarden, setEgnaVarden] = useEgenkontrollLager();
  const visaStammar = egnaVarden.ekStammar === true;
  const [gaTill, setGaTill] = useState<EgenkontrollProvyta | null>(null);
  // Stammarna hamtas EN gang och bara nar lagret slas pa i menyn.
  const [stammar, setStammar] = useState<LatLng[] | null>(null);
  const [stamFel, setStamFel] = useState(false);
  // Kontextlagret - orientering, aldrig dokumentets innehall.
  const [kontext, setKontext] = useState<{ data: any; marker_id?: string | null }[]>([]);
  // Kontexten och Vidas traktgrans ar UNDERLAGET till origobeslutet (beslutaOrigo). Medan de laddas, eller om de inte gick att lasa, ar origot
  // inte beslutat - det far aldrig tolkas som "inga markeringar" (da hade en strikt kontroll tyst blivit en svag).
  const [kontextStatus, setKontextStatus] = useState<'laddar' | 'ok' | 'fel'>('laddar');
  const [vida, setVida] = useState<VidaGrans>({ typ: 'laddar' });
  const [kommentarer, setKommentarer] = useState<KommentarVy[]>([]);
  const [kommentarFel, setKommentarFel] = useState(false);
  /** Nyckeln for den kommentar besiktaren tryckt pa (bubblan pa kartan). null = inget kort. */
  const [kommentarNyckel, setKommentarNyckel] = useState<string | null>(null);
  const [avslutar, setAvslutar] = useState(false);
  // Rundans kommentar: utkastet (null = inget utkast, det sparade galler) och arket. Samma falt skrivs i arket och i avslutsdialogen.
  const [kommentarUtkast, setKommentarUtkast] = useState<string | null>(null);
  const [visaKommentar, setVisaKommentar] = useState(false);
  // Utforandepunkter som saknas pa rundan och inte gick att lagga till (ingen tackning) - sags i listan, aldrig tyst.
  const [kompletteringSaknas, setKompletteringSaknas] = useState(0);

  // TYST OMLASNING. Efter varje sparad avvikelse, provyta och stubbe las rundan om -
  // och den gamla ladda() satte laddar=true, sa HELA vyn byttes mot "Hamtar
  // rundan…" och kartan avmonterades mitt i rundan. Kartan ar nu huvudsaken, sa
  // en omlasning far aldrig synas: gamla vyn star kvar tills den nya ar framme,
  // och ett fel pa vagen ar ett meddelande, inte en tom skarm.
  const ladda = useCallback(async (val: { tyst?: boolean } = {}) => {
    if (!val.tyst) { setLaddar(true); setFel(null); }
    try {
      const lager = await sparadLager();
      const forst = await medSparad(lager, objektId, 'runda', () => hamtaRunda(objektId));
      let rund = forst.data;
      setVisarSparad(forst.sparad);
      if (forst.sparad === null) {
        void noteraOppnat(lager, objektId);
        // Sidan själv sparas en gång per visning (inte vid varje tyst omläsning), så den går att öppna utan nät.
        if (!val.tyst) void sparaSidan(`/egenkontroll/${objektId}`);
      }
      // RYGGRADEN: en PAGAENDE runda far de utforandepunkter katalogen kraver NAR DEN OPPNAS (additivt, se kompletteraRunda). Bara vid en riktig
      // oppning, inte vid de tysta omlasningarna efter varje sparning - en misslyckad komplettering ska inte gora varje sparning langsammare.
      // Gar det inte (ingen tackning) oppnas rundan som forut och sidan sager hur manga punkter som saknas.
      // Rundan som den las FORE kompletteringarna. Egen variabel: `rund` skrivs
      // om nedan, och da tappar TypeScript att egenkontroll inte ar null.
      // En kopia ur telefonen kompletteras inte: det finns inget nät att komplettera med.
      const oppnad = !val.tyst && forst.sparad === null && rund.egenkontroll && rund.egenkontroll.status !== 'klar'
        ? rund.egenkontroll
        : null;
      if (oppnad) {
        const saknas = saknadeUtforandepunkter(oppnad.objekt_typ, rund.punkter.map((p) => p.punkt_typ)).length;
        if (saknas > 0) {
          try {
            await kompletteraRunda(oppnad.id);
            rund = await hamtaRunda(objektId);
            setKompletteringSaknas(0);
          } catch {
            setKompletteringSaknas(saknas);
          }
        } else {
          setKompletteringSaknas(0);
        }

        // VADRET: en pagaende runda som aldrig fick nagot vader far det nu, om
        // fonstret finns i dag (se kompletteraVader). Samma regler som
        // ryggraden: bara vid en riktig oppning, aldrig vid de tysta
        // omlasningarna, och ett misslyckande ar tyst - raden sager redan att
        // vadret saknas, och vyn ska oppna i skogen aven utan tackning.
        const vstatus = oppnad.vader?.status ?? null;
        if (vstatus === null || vstatus === 'saknar_skotdatum') {
          try {
            const svar = await kompletteraVader(oppnad.id);
            if (svar.fyllt) rund = await hamtaRunda(objektId);
          } catch { /* ingen tackning - rundan oppnar som forut */ }
        }
      }
      setVy(rund);
      // Kopian i telefonen ska vara rundan som den VISAS (efter kompletteringarna), inte som den lästes första gången.
      if (forst.sparad === null && rund !== forst.data && lager) { try { await lager.skriv(`${objektId}|runda`, rund, Date.now()); } catch { /* */ } }
    } catch (e) {
      const text = e instanceof Error ? e.message : 'Kunde inte hämta egenkontrollen.';
      if (val.tyst) {
        setSparFel(`Ändringen sparades, men rundan kunde inte läsas om: ${text} Ladda om sidan.`);
      } else {
        setVy(null);
        setFel(text);
      }
    } finally {
      if (!val.tyst) setLaddar(false);
    }
  }, [objektId]);

  useEffect(() => {
    ladda();
  }, [ladda]);


  // Stammolnet: hamtas forst nar lagret slas pa i menyn, och bara en gang. Det ar
  // 12 000 rader pa en gallring. Forr hamtades det nar den stora kartan oppnades;
  // nu ar kartan standardvyn, och da skulle varje runda ladda 12 000 rader i onodan.
  const vo = vy?.kartObjekt?.vo_nummer ?? null;
  useEffect(() => {
    if (!visaStammar || stammar !== null || !vo) return;
    let avbruten = false;
    hamtaAvverkadeStammar(vo)
      .then((s) => { if (!avbruten) { setStammar(s); setStamFel(false); } })
      .catch(() => { if (!avbruten) { setStammar([]); setStamFel(true); } });
    return () => { avbruten = true; };
  }, [visaStammar, stammar, vo]);

  // Kontextmarkeringarna hamtas separat: gar de inte att lasa ska kartan anda
  // rita kontrollpunkterna, som ar det dokumentet handlar om.
  useEffect(() => {
    let avbruten = false;
    setKontextStatus('laddar');
    sparadLager().then((l) => medSparad(l, objektId, 'kontext', () => hamtaKontextmarkeringar(objektId)))
      .then(({ data: m }) => { if (!avbruten) { setKontext(m); setKontextStatus('ok'); } })
      .catch(() => { if (!avbruten) { setKontext([]); setKontextStatus('fel'); } });
    return () => { avbruten = true; };
  }, [objektId]);

  // PLANERARENS KOMMENTARER PA KARTAN (2026-12-01). Egen lasning som aldrig far falla kartan: gar de inte att lasa ritas
  // inga pratbubblor och raden under kartan sager det - punkterna, kontexten och Vidas lager ritas som forut.
  useEffect(() => {
    let avbruten = false;
    setKommentarFel(false);
    sparadLager().then((l) => medSparad(l, objektId, 'kommentarer', () => hamtaKartkommentarer(objektId)))
      .then(({ data: r }) => { if (!avbruten) setKommentarer(r); })
      .catch(() => { if (!avbruten) { setKommentarer([]); setKommentarFel(true); } });
    return () => { avbruten = true; };
  }, [objektId]);

  // Vidas traktgrans (L_TRAKTDEL), for kvittot i beslutaOrigo. Hamtas en gang per objekt; har objektet kartbild_bounds behovs den inte
  // (beslutaOrigo vantar inte pa den da), och zip-objekten har ingen geometrirad.
  useEffect(() => {
    let avbruten = false;
    setVida({ typ: 'laddar' });
    // Ett 'fel' ur hamtaVidaGrans räknas som en läsning som inte gick (då gäller kopian i telefonen); 'saknas' är ett svar och sparas.
    sparadLager().then((l) => medSparad(l, objektId, 'vida', async () => {
      const g = await hamtaVidaGrans(objektId);
      if (g.typ === 'fel') throw Object.assign(new Error(g.meddelande ?? 'Vidas traktgräns kunde inte läsas.'), { vida: g });
      return g;
    }))
      .then(({ data: g }) => { if (!avbruten) setVida(g); })
      .catch((e) => { if (!avbruten) setVida((e as { vida?: VidaGrans })?.vida ?? { typ: 'fel', meddelande: e instanceof Error ? e.message : undefined }); });
    return () => { avbruten = true; };
  }, [objektId]);

  // PROVYTOR OCH FOTON hamtas separat fran rundan - och las om efter VARJE sparad
  // andring (se onSparad nedan).
  //
  // Forr las den har effekten bara pa rundans id, och ladda() andrar aldrig det.
  // Efter en sparad provytematning visade darfor kartan, listan och sammanstallningen
  // ytan som omatt tills sidan laddades om - sedan provytorna byggdes (PR 9). Samma
  // sak gallde fotominiatyrerna efter en avvikelse eller en stubbe.
  //
  // Bilderna signeras efterat, och provytorna och fotona hamtas var for sig: en
  // misslyckad signering ska aldrig gora att punkterna inte gar att besvara, och
  // ett fel pa fotona far aldrig tomma provytorna (forr gjorde det det - ett
  // gemensamt catch).
  //
  // Lopnumret gor att det SENASTE anropet vinner. Tva sparningar tat efter varandra
  // far annars svaren i fel ordning, och den aldre kan skriva over den nyare.
  const rundaId = vy?.egenkontroll?.id;
  // Noteringarna som de ser ut med det som väntar i kön: nya, ändrade och borttagna syns direkt.
  const noteringar = useMemo(
    () => (rundaId ? medVantandeNoteringar(noteringarServer, koPoster, rundaId) : noteringarServer),
    [noteringarServer, koPoster, rundaId],
  );
  // Forst nar provytorna ar inlasta kan Avsluta-knappen veta om nagon yta ar omatt; annars blinkar den till aktiv.
  const [ytorLasta, setYtorLasta] = useState(false);
  const tillbehorLopnr = useRef(0);
  const laddaTillbehor = useCallback(async (omlasning = false) => {
    const mitt = ++tillbehorLopnr.current;
    const galler = () => mitt === tillbehorLopnr.current;
    if (!rundaId) { setFotoPerPunkt({}); setFotoMeta({}); setFotoRader([]); setProvytor([]); setNoteringar([]); setYtorLasta(false); return; }
    let miste = false;
    const lager = await sparadLager();
    const kopia = <T,>(namn: string, hamta: () => Promise<T>) => medSparad(lager, objektId, `${namn}:${rundaId}`, hamta).then((r) => r.data);
    try {
      const ytor = await kopia('provytor', () => hamtaProvytor(rundaId));
      if (galler()) setProvytor(ytor);
    } catch {
      // Forsta laddningen: tomt, som forr. Omlasning: behall det som visas och SAG det.
      if (galler()) { if (omlasning) miste = true; else setProvytor([]); }
    }
    if (galler()) setYtorLasta(true);
    try {
      // Bilderna själva går inte att visa utan nät (de signeras); raderna gör det, så punkterna vet att de har foto.
      const foton = await kopia('foton', () => hamtaFoton(rundaId));
      const par = await Promise.all(
        foton.map(async (f: EgenkontrollFoto) => ({
          id: f.id,
          punktId: f.punkt_id,
          url: await signeraFoto(f.sokvag),
        })),
      );
      if (!galler()) return;
      const karta: Record<string, string[]> = {};
      const meta: Record<string, { id: string; url: string }[]> = {};
      for (const p of par) {
        if (!p.punktId || !p.url) continue; // osignerbar bild hoppas over tyst i kortet
        (karta[p.punktId] ??= []).push(p.url);
        (meta[p.punktId] ??= []).push({ id: p.id, url: p.url });
      }
      setFotoPerPunkt(karta);
      setFotoMeta(meta);
      setFotoRader(foton);
    } catch {
      if (galler()) { if (omlasning) miste = true; else { setFotoPerPunkt({}); setFotoMeta({}); setFotoRader([]); } }
    }
    try {
      const nt = await kopia('noteringar', () => hamtaNoteringar(rundaId));
      if (galler()) { setNoteringar(nt); setNoteringarFel(false); }
    } catch {
      if (galler()) setNoteringarFel(true);
      // Ett lasfel ar ett fel, aldrig "inga noteringar": kartan skulle annars se ut som att det man ritat forsvunnit.
      if (galler()) setSparFel(omlasning ? 'Ändringen sparades, men noteringarna kunde inte läsas om. Ladda om sidan.' : 'Noteringarna kunde inte läsas — de syns inte på kartan just nu. Ladda om sidan.');
    }
    if (miste && galler()) {
      setSparFel('Ändringen sparades, men provytor eller bilder kunde inte läsas om. Ladda om sidan.');
    }
  }, [rundaId, objektId]);

  useEffect(() => {
    laddaTillbehor();
    // Avmontering eller ny runda: kasta svar som fortfarande ar pa vag.
    return () => { tillbehorLopnr.current++; };
  }, [laddaTillbehor]);

  // Visas rundan ur telefonen läses den om när nätet kommer tillbaka (och när appen kommer fram igen), så kopian aldrig står kvar i onödan.
  useEffect(() => {
    if (visarSparad === null) return;
    const igen = () => { if (document.visibilityState === 'visible') { void ladda({ tyst: true }); void laddaTillbehor(true); } };
    window.addEventListener('online', igen);
    document.addEventListener('visibilitychange', igen);
    return () => { window.removeEventListener('online', igen); document.removeEventListener('visibilitychange', igen); };
  }, [visarSparad, ladda, laddaTillbehor]);

  const laddaRef = useRef(ladda);
  laddaRef.current = ladda;

  // KÖN: läs det som väntar för rundan och följ ändringarna. När en sak kommit fram läggs serverns rad in i rundan INNAN den tas ur kön,
  // så skärmen aldrig hoppar tillbaka. Ett foto som kommit fram hämtas om (då får det sin riktiga bild och kan öppnas i helskärm).
  useEffect(() => {
    if (!rundaId) { setKoPoster([]); return; }
    let avbruten = false;
    const lasKo = () => { egenkontrollKoPoster(rundaId).then((p) => { if (!avbruten) setKoPoster(p); }).catch(() => {}); };
    lasKo();
    const sluta = prenumereraEgenkontrollKo(lasKo);
    const skickad = (e: Event) => {
      const { post, rad } = (e as CustomEvent<SkickadDetalj>).detail;
      if (post.rundaId !== rundaId) return;
      if (post.typ === 'foto') { void laddaTillbehor(true); return; }
      // Provytor, noteringar och stubbar bor i tillbehören (och stubben ändrar punktens medelvärde): läs om dem.
      if (post.typ === 'provyta' || post.typ === 'provytahopp' || post.typ === 'notering' || post.typ === 'noteringandra' || post.typ === 'noteringbort') {
        void laddaTillbehor(true); return;
      }
      if (post.typ === 'stubbe') {
        void laddaTillbehor(true);
        const r = rad as EgenkontrollPunkt | undefined;
        if (r?.id) setVy((v) => (v ? { ...v, punkter: v.punkter.map((p) => (p.id === r.id ? r : p)) } : v));
        return;
      }
      // Observationerna ligger i en egen lista: en ny eller ändrad läggs in där, en borttagen tas bort - så den aldrig blinkar bort
      // mellan att den lämnat kön och att rundan lästs om.
      if (post.typ === 'observation' || post.typ === 'obsandra') {
        const r = rad as EgenkontrollPunkt | undefined;
        if (r?.id) {
          setVy((v) => {
            if (!v) return v;
            const finns = v.observationer.some((o) => o.id === r.id);
            return { ...v, observationer: finns ? v.observationer.map((o) => (o.id === r.id ? r : o)) : [...v.observationer, r] };
          });
        } else void laddaRef.current({ tyst: true });
        return;
      }
      if (post.typ === 'obsbort') {
        setVy((v) => (v ? { ...v, observationer: v.observationer.filter((o) => o.id !== post.punktId) } : v));
        return;
      }
      if (post.typ === 'rundkommentar') {
        const r = rad as { id?: string; kommentar?: string | null } | undefined;
        if (r?.id) setVy((v) => (v?.egenkontroll ? { ...v, egenkontroll: { ...v.egenkontroll, kommentar: r.kommentar ?? null } } : v));
        return;
      }
      const r = rad as EgenkontrollPunkt | undefined;
      if (r?.id) setVy((v) => (v ? { ...v, punkter: v.punkter.map((p) => (p.id === r.id ? r : p)) } : v));
      // Ingen rad tillbaka (t.ex. ett Ångra där svaret redan hade ändrats): läs om rundan, så skärmen visar det som står i databasen.
      else void laddaRef.current({ tyst: true });
    };
    window.addEventListener(EGENKONTROLL_KO_SKICKAD, skickad);
    void korEgenkontrollKo(true);
    return () => { avbruten = true; sluta(); window.removeEventListener(EGENKONTROLL_KO_SKICKAD, skickad); };
  }, [rundaId, laddaTillbehor]);

  // Fotona som väntar i kön visas som miniatyrer direkt (efter de som redan ligger på servern).
  const vantandeFoton = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const p of koPoster) {
      if ((p.typ !== 'foto' && p.typ !== 'stubbe') || p.fel || !p.punktId) continue;
      (m[p.punktId] ??= []).push(URL.createObjectURL(new Blob([p.buf], { type: p.mime })));
    }
    return m;
  }, [koPoster]);
  useEffect(() => () => { for (const l of Object.values(vantandeFoton)) for (const u of l) URL.revokeObjectURL(u); }, [vantandeFoton]);
  const fotoVisade = useMemo(() => {
    const m: Record<string, string[]> = { ...fotoPerPunkt };
    for (const [id, l] of Object.entries(vantandeFoton)) m[id] = [...(m[id] ?? []), ...l];
    return m;
  }, [fotoPerPunkt, vantandeFoton]);
  const ko = useMemo(() => koLage(koPoster), [koPoster]);

  const starta = async () => {
    setStartar(true);
    setSparFel(null);
    try {
      await generateEgenkontroll(objektId);
      await ladda();
    } catch (e) {
      setSparFel(e instanceof Error ? e.message : 'Kunde inte starta egenkontrollen.');
    } finally {
      setStartar(false);
    }
  };

  const svara = async (punkt: EgenkontrollPunkt, status: PunktStatus): Promise<boolean> => {
    // Trycket pa redan valt svar ar en no-op: ingen skrivning, ingen blink. Det raknas
    // som lyckat - serien gar da vidare utan att skriva nagot.
    if (punkt.status === status) return true;
    if (!vy?.egenkontroll) return false;
    setSparFel(null);
    // KÖN: svaret sparas i telefonen och syns direkt; kön skickar det när nätet finns. Ett fel här betyder att TELEFONEN inte kunde spara
    // (inte att nätet saknas) - och då säger vi det.
    try {
      await laggIEgenkontrollKo({
        typ: 'svar', rundaId: vy.egenkontroll.id, punktId: punkt.id, del: punkt.del as PunktDel, status, tid: new Date().toISOString(),
      });
      return true;
    } catch (e) {
      setSparFel(`Svaret kunde inte sparas i telefonen. ${e instanceof Error ? e.message : ''}`.trim());
      return false;
    }
  };

  const avsluta = async () => {
    if (!vy?.egenkontroll) return;
    setAvslutar(true);
    setSparFel(null);
    try {
      // KOMMENTAREN FORST: skrivs den inte ska rundan inte heller avslutas - efteraat gar den inte att andra. Gar sparningen fel
      // stannar texten kvar som utkast och rundan ar fortfarande oppen.
      if (arUtkast(kommentarUtkast, vy.egenkontroll.kommentar)) {
        try {
          await laggIEgenkontrollKo({ typ: 'rundkommentar', rundaId: vy.egenkontroll.id, kommentar: tomtEllerNull(kommentarUtkast) });
        } catch (e) {
          setVisaAvslutsdialog(false);
          setSparFel(`Rundan är inte avslutad — kommentaren kunde inte sparas i telefonen. ${e instanceof Error ? e.message : ''} Det du skrivit ligger kvar.`.trim());
          return;
        }
        rensaUtkast(vy.egenkontroll.id);
        setKommentarUtkast(null);
      }
      // ALLT SOM VÄNTAR MÅSTE FRAM FÖRST: en avslutad runda är låst, och det som inte hunnit fram skulle aldrig komma med i rapporten.
      await korEgenkontrollKo(true);
      const kvar = koLage(await egenkontrollKoPoster(vy.egenkontroll.id));
      if (kvar.fel.length > 0) {
        setVisaAvslutsdialog(false);
        setSparFel(`Rundan är inte avslutad — ${kvar.fel.length === 1 ? 'en sak' : `${kvar.fel.length} saker`} kunde inte sparas. Se raden överst.`);
        return;
      }
      if (kvar.vantar > 0) {
        setVisaAvslutsdialog(false);
        setSparFel(`Rundan är inte avslutad — ${kvar.vantar === 1 ? '1 ändring väntar' : `${kvar.vantar} ändringar väntar`} på nät. Allt är sparat i telefonen. Avsluta när du har täckning.`);
        return;
      }
      await avslutaRunda(vy.egenkontroll.id);
      setVisaAvslutsdialog(false);
      await ladda(); // las om fran DB - skarmen visar det som faktiskt star dar
    } catch (e) {
      setVisaAvslutsdialog(false);
      setSparFel(e instanceof Error ? e.message : 'Kunde inte avsluta rundan.');
    } finally {
      setAvslutar(false);
    }
  };

  const planpunkter = useMemo(
    () => (vy?.punkter ?? []).filter((p) => p.del === 'plan'),
    [vy?.punkter],
  );
  const matningspunkter = useMemo(
    () => (vy?.punkter ?? []).filter((p) => p.del === 'matning').sort((a, b) => a.ordning - b.ordning),
    [vy?.punkter],
  );
  // FALLBACK: en framtida del far aldrig falla bort tyst. Allt som inte ar
  // plan/utforande/matning hamnar i en egen sektion i stallet for att
  // forsvinna - avslutaRunda raknar den anda, och en punkt som kravs men inte
  // syns gor rundan omojlig att avsluta.
  const ovrigaPunkter = useMemo(
    () => (vy?.punkter ?? [])
      .filter((p) => !['plan', 'utforande', 'matning'].includes(p.del))
      .sort((a, b) => a.ordning - b.ordning),
    [vy?.punkter],
  );

  // ORIGO: objektStartKamera, SAMMA som planeringsvyn, med ett kvitto mot Vidas traktgrans nar objektet saknar kartbild_bounds
  // (lib/egenkontrollOrigo.ts - lasa huvudet dar innan du andrar nagot har, och SKRIV ALDRIG kartbild_bounds for att losa det).
  // Ingen egen regel har: att den var "bara bounds" gjorde alla objekt fran Vidas envz-leverans blinda.
  const origoBeslut = useMemo<OrigoBeslut>(
    () => beslutaOrigo({
      objekt: vy?.kartObjekt ?? null,
      punkter: [...snapshotPunkter(vy?.punkter ?? []), ...markeringsPunkter(kontext)],
      granser: markeringsGranser(kontext),
      // Reserven i den svaga kontrollen: en GPS-sparad basvag ut till allman vag far inte sanka en ratt placerad trakt (Bondeskog AU 2026).
      rader: kontext,
      // Utan lasta markeringar vet kvittot inte om det finns gransmarkeringar: da ar beslutet inte taget (aldrig en tyst svagare kontroll).
      vida: kontextStatus === 'laddar' ? { typ: 'laddar' }
        : kontextStatus === 'fel' ? { typ: 'fel', meddelande: 'Markeringarna gick inte att läsa.' }
        : vida,
    }),
    [vy?.kartObjekt, vy?.punkter, kontext, kontextStatus, vida],
  );
  const origoText = origoForklaring(origoBeslut);
  // Origot ar inte beslutat an (Vidas traktgrans / markeringarna laddas): vyn laddar. Annars hade en runda utan kartbild_bounds oppnats i
  // LISTAN och last dar - startvalet fryser forsta gangen (effekten nedan) - trots att kartan hade gatt att anvanda en kort stund senare.
  const origoVantar = !!vy?.egenkontroll && !origoBeslut.ok && origoBeslut.skal === 'laddar';
  const laddar = laddarRunda || origoVantar;
  // Stabil identitet efter VARDE: en tyst omlasning bygger nya objekt, och kartans geometrier far inte byggas om for det.
  const origoVarde = origoBeslut.ok ? origoBeslut.origo : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const origo = useMemo(() => origoVarde, [origoVarde?.lat, origoVarde?.lng, origoVarde?.zoom]);

  // Avstand och riktning per punkt (en LINJE matas till sin narmaste brytpunkt -
  // lib/egenkontrollFlode.ts), ur din position nu. Visas pa raden i dockan for den markerade planpunkten.
  const avstandLive = useMemo(
    () => beraknaAvstand(planpunkter, origo, minPosition),
    [planpunkter, origo, minPosition],
  );

  // LUGN RUNDA (lib/egenkontrollSett, Martin 2026-12-05): appen frågar ingenting ute på hygget. Den minns vilka planpunkter
  // man VARIT VID (inom 25 m), vibrerar kort när man kommer fram, och ringar in närmaste punkt man inte varit vid (inom 30 m).
  // Vid Avsluta är det man varit vid förvalt — det man aldrig var nära står överst utan förval.
  const rundaIdSett = vy?.egenkontroll?.id ?? null;
  const [sett, setSett] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => { setSett(rundaIdSett ? lasSett(rundaIdSett) : new Set()); }, [rundaIdSett]);
  const rundanKlarSett = vy?.egenkontroll?.status === 'klar';
  useEffect(() => {
    if (!rundaIdSett || rundanKlarSett || avstandLive.size === 0) return;
    setSett((fore) => {
      const r = stegaSett(fore, avstandLive, minPosition?.noggrannhet ?? null);
      if (r.nya.length === 0) return fore;
      sparaSett(rundaIdSett, r.sett);
      try { navigator.vibrate?.(150); } catch { /* inte alla enheter */ }
      return r.sett;
    });
  }, [avstandLive, rundaIdSett, rundanKlarSett, minPosition?.noggrannhet]);
  const naraId = useMemo(() => {
    if (rundanKlarSett) return null;
    const besvarade = new Set(planpunkter.filter((p) => p.status).map((p) => p.id));
    return naraPunkt(avstandLive, sett, besvarade);
  }, [avstandLive, sett, planpunkter, rundanKlarSett]);

  // INNAN DU BÖRJAR (Martin 2026-12-05): samma kort som förarens Hela trakten — allt som är sagt om trakten. Kommer av sig självt
  // när en pågående runda öppnas och man inte tryckt "Börja rundan" på just den rundan; sedan bara när man trycker på traktnamnet.
  // Efter starten är panelen på bred skärm borta (kartan får hela bredden); "Rundan" tar fram den, och en markerad punkt gör det också.
  const [traktLast, setTraktLast] = useState(false);
  const [traktKortOppen, setTraktKortOppen] = useState(false);
  const [panelOppen, setPanelOppen] = useState(false);
  useEffect(() => {
    if (!rundaIdSett) return;
    const last = lasTraktLast(rundaIdSett);
    setTraktLast(last);
    if (!last && !rundanKlarSett && vy?.objektInfo) setTraktKortOppen(true);
  }, [rundaIdSett, rundanKlarSett, !!vy?.objektInfo]); // eslint-disable-line react-hooks/exhaustive-deps
  const traktKort = useMemo(() => byggEkTraktKort({
    objekt: vy?.objektInfo ?? null, objektTyp: vy?.egenkontroll?.objekt_typ ?? null,
    kontext: kontextStatus === 'ok' ? kontext : [], origo: origo ?? null, kommentarer, vidaFeatures: vida.typ === 'ok' ? vida.features ?? [] : [], objektId,
  }), [vy?.objektInfo, vy?.egenkontroll?.objekt_typ, kontext, kontextStatus, origo, kommentarer, vida, objektId]);

  // Punkterna som FINNS pa kartan. De markeras genom att man trycker pa dem dar. Resten gissas aldrig in pa kartan - de far en egen,
  // snal lista i arket (planUtanPlats) sa att de inte blir omojliga att besvara.
  const harPlats = useMemo(() => {
    const s = new Set<string>();
    if (!origo) return s;
    for (const p of planpunkter) if (punktPlatser(p, origo).length > 0) s.add(p.id);
    return s;
  }, [planpunkter, origo]);
  const antalAvvikelser = planpunkter.filter((p) => p.status === 'avvikelse').length;
  const antalMatning = matningspunkter.length;
  const besvaradeMatning = matningspunkter.filter((p) => p.status !== null).length;

  // Avslutet raknar BADA delarna. Kvar-talet ar det som faktiskt aterstar,
  // aldrig en gissning - det star pa knappen sa man vet hur langt man har kvar
  // utan att blada.
  const allaPunkter = vy?.punkter ?? [];
  // OBSERVATIONER ar tillagg, inga punkter: de ar redan bortdelade i hamtaRunda och ingar aldrig i allaPunkter,
  // kvar, "N av M klara" eller avslutsknappen.
  const observationer = vy?.observationer ?? [];
  const kvar = allaPunkter.filter((p) => p.status === null).length;
  const antalBattre = allaPunkter.filter((p) => p.status === 'battre').length;
  const rundanKlar = vy?.egenkontroll?.status === 'klar';

  // RUNDANS KOMMENTAR. Ett utkast som sparats lokalt (appen laddades om, tackningen forsvann) tas tillbaka nar rundan laddats - men bara
  // om det skiljer sig fran det som redan star pa servern, och aldrig for en klar runda (den ar last). Servern ar sanningen.
  const rundaKommentar = vy?.egenkontroll?.kommentar ?? null;
  useEffect(() => {
    if (!rundaId || rundanKlar) { setKommentarUtkast(null); return; }
    const lagrad = lasUtkast(rundaId);
    if (arUtkast(lagrad, rundaKommentar)) setKommentarUtkast(lagrad);
    else { if (lagrad !== null) rensaUtkast(rundaId); setKommentarUtkast(null); }
  }, [rundaId, rundanKlar, rundaKommentar]);
  const kommentarText = kommentarUtkast ?? rundaKommentar ?? '';
  const andraKommentar = (t: string) => { setKommentarUtkast(t); if (rundaId) sparaUtkast(rundaId, t); };
  // AVSLUTA RAKNAR BADA SLAGEN, som avslutaRunda. Forr raknade knappen bara punkterna: den var
  // aktiv med omatta provytor kvar och gav sedan ett fel ("6 provytor aterstar") - sedan
  // provytorna byggdes. Sa "kan avslutas" och "avslutaRunda tar emot det" kan inte vara oense.
  const avsl = avslutaStatus(allaPunkter, provytor);
  const kanAvsluta = !!vy?.egenkontroll && !rundanKlar && avsl.kan && ytorLasta;
  // Gicks rundan for lange sedan for att i dag ska ga som besoksdag? Raknas nar bekraftelsen oppnas, inte vid varje rendering.
  // Tavla 5: räknas bara när avslutsarket är öppet.
  const klarTalen = useMemo(() => klarTal(allaPunkter), [allaPunkter]);
  const inteBraRader = useMemo(
    () => (visaAvslutsdialog ? inteBra(allaPunkter, observationer, fotoVisade) : []),
    [visaAvslutsdialog, allaPunkter, observationer, fotoVisade],
  );
  const hansynUtanBild = useMemo(
    () => (visaAvslutsdialog ? hansynBild(allaPunkter, observationer, fotoVisade) : ({ saknas: false } as const)),
    [visaAvslutsdialog, allaPunkter, observationer, fotoVisade],
  );
  const gammalRundaNoten = useMemo(
    () => (visaAvslutsdialog ? gammalRundaNot(sistaSvaret(allaPunkter)) : null),
    [visaAvslutsdialog, allaPunkter],
  );

  // --- BRICKORNA OCH DET MARKERADE ------------------------------------------
  const brickor = useMemo(() => byggBrickor(vy?.punkter ?? []), [vy?.punkter]);
  const markerad = markeradId ? allaPunkter.find((p) => p.id === markeradId) ?? null : null;
  /** Bred skärm: panelen syns bara när den tagits fram, när en punkt är markerad, eller när rundan är klar (rapporten). */
  const panelVisas = panel && (panelOppen || !!markerad || vy?.egenkontroll?.status === 'klar');

  // --- LAGREN (PR 8a): hyttspar, planens vagar, Vidas traktgrans --------------------------------------------------------------------------
  // Hyttsparet hamtas forst nar nagon ber om det: menyn oppnas, Basvag-brickan markeras eller ett sparlager ar tant (sparat val). Ett helt
  // objekts hyttspar ar inget man hamtar i onodan. Ett fel ar ett fel ("kunde inte lasas"), aldrig "inget spar", och menyn forsoker igen nar den
  // oppnas nasta gang. Lasningen horer till ett OBJEKT: byter man objekt galler den inte langre.
  const [sparState, setSparState] = useState<{ objektId: string; lasning: SparLasning; data: { roll: 'skordare' | 'skotare'; linjer: LatLng[][] }[] } | null>(null);
  const spar: SparLasning | null = sparState && sparState.objektId === objektId ? sparState.lasning : null;
  const sparData = useMemo(() => (sparState && sparState.objektId === objektId ? sparState.data : []), [sparState, objektId]);
  const basvagMarkerad = arBasvagPunkt(markerad?.punkt_typ);
  const sparBegard = lagerMeny || basvagMarkerad || egnaVarden.ekSparSkordare === true || egnaVarden.ekSparSkotare === true;
  useEffect(() => {
    if (!sparBegard || spar !== null) return;
    const for_ = objektId;
    setSparState({ objektId: for_, lasning: { typ: 'laddar' }, data: [] });
    hamtaHyttspar(for_)
      .then((rader) => setSparState((nu) => (nu && nu.objektId === for_ ? { objektId: for_, lasning: sparLasningUr(rader), data: rader } : nu)))
      .catch(() => setSparState((nu) => (nu && nu.objektId === for_ ? { objektId: for_, lasning: { typ: 'fel' }, data: [] } : nu)));
  }, [sparBegard, spar, objektId]);
  // FÖRARE (vem körde var): bara admin, hämtas när menyn öppnas eller lagret är tänt (sparat val). Samma regler som hyttspåret.
  const arAdmin = medarbetare?.roll === 'admin';
  const [forareState, setForareState] = useState<{ objektId: string; lasning: ForarLasning; linjer: { linje: [number, number][]; namn: string; farg: string; text: string }[] } | null>(null);
  const forareLasning: ForarLasning | null = forareState && forareState.objektId === objektId ? forareState.lasning : null;
  const forareLinjer = useMemo(() => (forareState && forareState.objektId === objektId ? forareState.linjer : []), [forareState, objektId]);
  const forareBegard = arAdmin && (lagerMeny || egnaVarden.ekForare === true);
  useEffect(() => {
    if (!forareBegard || forareLasning !== null) return;
    const for_ = objektId;
    setForareState({ objektId: for_, lasning: { typ: 'laddar' }, linjer: [] });
    hamtaForarspar(for_)
      .then((r) => setForareState((nu) => (nu && nu.objektId === for_
        ? (r ? { objektId: for_, lasning: { typ: 'ok', forklaring: r.forklaring }, linjer: r.linjer } : { objektId: for_, lasning: { typ: 'fel' }, linjer: [] })
        : nu)))
      .catch(() => setForareState((nu) => (nu && nu.objektId === for_ ? { objektId: for_, lasning: { typ: 'fel' }, linjer: [] } : nu)));
  }, [forareBegard, forareLasning, objektId]);
  /** Menyn oppnas: ett tidigare misslyckat forsok gors om (spar nollas -> effekten ovan hamtar igen). */
  const oppnaLagerMeny = () => {
    if (spar?.typ === 'fel') setSparState(null);
    if (forareLasning?.typ === 'fel') setForareState(null);
    setLagerMeny(true);
  };

  const planVagar = useMemo(() => raknaPlanVagar(kontext, vy?.punkter ?? []), [kontext, vy?.punkter]);
  // HELA Vidas leverans till kartan - inte bara traktgransens ringar (2026-12-01). Lases EN gang med origokvittot
  // (lasVidaGrans), aldrig en andra fraga mot objekt_geometri.
  const vidaLagerData = useMemo(() => (vida.typ === 'ok' ? vida.features ?? [] : []), [vida]);
  // Nycklarna som HAR en kommentar, och de som har en Viktigt-rad (orange bubbla). Kartan far bara mangderna - texten
  // laser kortet upp ur samma rader.
  const kommentarNycklar = useMemo(() => new Set(kommentarer.map((r) => r.yta_nyckel)), [kommentarer]);
  const viktigtNycklar = useMemo(() => new Set(viktigtPerNyckel(kommentarer).keys()), [kommentarer]);
  /** Kortet for den tryckta bubblan. Markeringen slas upp pa nyckeln (var egen) - Vidas objekt har ingen markering. */
  const kommentarKort = useMemo(() => {
    if (!kommentarNyckel) return null;
    const markering = kontext.find((m) => kommentarNyckelFor(m.data, m.marker_id) === kommentarNyckel)
      ?? vy?.punkter.map((p) => ({ data: p.geometri_snapshot, marker_id: p.markering_marker_id }))
        .find((m) => kommentarNyckelFor(m.data, m.marker_id) === kommentarNyckel)
      ?? null;
    return kommentarKortVy({ nyckel: kommentarNyckel, kommentarer, markering, forfattare: forfattarText });
  }, [kommentarNyckel, kommentarer, kontext, vy?.punkter]);
  const lagerIndata = useMemo<LagerIndata>(() => ({
    origoOk: !!origo, kontextStatus, planVagar, spar, vida,
    stammarText: stamBeskrivning(stammar, stamFel),
    // Pricken i lagermenyn ar den farg kartan FAKTISKT ritar (lib/sparStil kartSpar): skordarens strak lila, och skotarens EGET band
    // ljust/vitt - det ar bara dar skordaren inte kort. En gron prick vore en lognaktig teckenforklaring.
    rollFarg: { skordare: STRAK_FARG, skotare: UTE_FARG },
    // Förarlagret finns bara för admin (personuppgifter om kollegor); utelämnat = ingen rad.
    ...(arAdmin ? { forare: forareLasning } : {}),
  }), [origo, kontextStatus, planVagar, spar, vida, stammar, stamFel, arAdmin, forareLasning]);
  const lagerRaderLista = useMemo(() => lagerRader(lagerIndata), [lagerIndata]);
  // Knappen "Visa hyttspåret" (Basvag-brickan): skriver SAMMA varden som menyn, sa menyn aldrig star pa "av" medan lagret ar pa.
  const sparKnappen = basvagMarkerad ? sparKnapp(lagerIndata, egnaVarden) : null;
  // ETT tal i huvudet: allt som aterstar (punkter OCH provytor), samma som avslutsknappen raknar.
  const kvarTotalt = avsl.kvarPunkter + avsl.kvarProvytor;
  // Kartan ar hela vyn nar rundan finns och ar inladdad - ocksa utan koordinater (da tom bakgrund + en forklarande rad, brickorna fungerar anda).
  const kartaSynlig = !!vy?.egenkontroll && !laddar && !fel;
  const mat = useKartPadding(huvudRef, malRef, kartaSynlig, matNyckel);

  // RAPPORTENS KARTLAGER hamtas bara for en AVSLUTAD runda (stammolnet kan vara over 12 000 punkter): stammoln och hyttspar, var for sig sa att
  // ett fel pa det ena aldrig tar det andra. Ett lasfel blir null och sags pa kartan - aldrig "inga stammar".
  const [rapportKartdata, setRapportKartdata] = useState<{
    stammar: LatLng[] | null; antalStammar: number | null; hyttspar: Awaited<ReturnType<typeof hamtaHyttspar>> | null;
  } | null>(null);
  useEffect(() => {
    if (!rundanKlar || !vo) { setRapportKartdata(null); return; }
    let avbruten = false;
    (async () => {
      const [st, hy] = await Promise.allSettled([hamtaStammoln(vo), hamtaHyttspar(objektId)]);
      if (avbruten) return;
      setRapportKartdata({
        stammar: st.status === 'fulfilled' ? st.value.punkter : null,
        antalStammar: st.status === 'fulfilled' ? st.value.antal : null,
        hyttspar: hy.status === 'fulfilled' ? hy.value : null,
      });
    })();
    return () => { avbruten = true; };
  }, [rundanKlar, vo, objektId]);

  // RAPPORTEN (A4 + bilaga): bara pa en AVSLUTAD runda. Samma tillstand som sidan visar - origot ar det som beslutaOrigo betrodde
  // (null = inga platser och ingen traktgrans i rapporten, hellre farre pinnar an en punkt pa fel plats).
  const rapportModell = useMemo(() => {
    if (!vy?.egenkontroll || vy.egenkontroll.status !== 'klar' || !rapportKartdata) return null;
    return byggRapport(byggRapportIndata({
      objektNamn: vy.objektNamn,
      voNummer: vy.kartObjekt.vo_nummer,
      runda: vy.egenkontroll,
      punkter: vy.punkter,
      observationer: vy.observationer,
      foton: fotoRader,
      provytor,
      origo,
      granserXy: markeringsGranser(kontext),
      // Kartlagren: ett lasfel ar null (sagt i rapporten), aldrig "inga".
      kontext: kontextStatus === 'ok' ? kontext : null,
      stammar: rapportKartdata.stammar,
      antalStammar: rapportKartdata.antalStammar,
      hyttspar: rapportKartdata.hyttspar,
      noteringar: noteringarFel ? null : noteringar,
      areal: vy.kartObjekt.areal ?? null,
    }));
  }, [vy, fotoRader, provytor, origo, kontext, kontextStatus, rapportKartdata, noteringar, noteringarFel]);

  // ANGRA star i ANGRA_MS - och forsvinner om svaret hunnit andras med raden (da vore Angra att skriva over ett annat svar).
  useEffect(() => {
    if (!angra) return;
    const t = setTimeout(() => setAngra(null), ANGRA_MS);
    return () => clearTimeout(t);
  }, [angra]);
  useEffect(() => {
    if (angra && allaPunkter.find((p) => p.id === angra.punktId)?.status !== angra.status) setAngra(null);
  }, [angra, allaPunkter]);

  // AVSTEG 3/7 FRAN PLANERINGSVYN: KARTAN NAVIGERAR INTE BORT NAR MAN SVARAR.
  // Planeringsvyn flyttar kameran till det man just gjort (en ny symbol, en ny markering). Den tidigare rundvyn gjorde likadant: efter ett
  // svar gick kortet - och med det kartan - vidare till nasta narmaste obesvarade punkt. Det ar bra i en bil och fel till fots: den som just
  // svarat vill se vad hen svarade, och en karta som hoppar medan fingret ar kvar pa skarmen ger ett oavsiktligt tryck pa nasta sak.
  // Darfor: ett svar skriver svaret och ror ingenting annat. Ingen auto-markering av "nasta", ingen kameraflytt, ingen timer. Kartan flyttar
  // sig bara nar man SJALV markerar en punkt (tryck pa en symbol eller en rad i listan) eller trycker Centrera.
  const radSvarar = (status: PunktStatus) => {
    const nyckel = radSkyddNyckel(status);
    if (!markerad || inomDockSkydd(Date.now(), dockSkydd.current, nyckel)) return;
    // Bara ett tryck som SKRIVER startar skyddet (samma svar igen skriver ingenting).
    if (markerad.status !== status) dockSkydd.current = { nyckel, till: Date.now() + DOCK_SKYDD_MS };
    void svara(markerad, status);
  };

  /** Tryck pa en symbol pa kartan eller en rad i listan: markera punkten. Ar arket sankt lyfts det till dock sa att raden gar att na (det enda som
   *  hojer arket av sig sjalvt); dock och hel ligger kvar - raden syns i bada. */
  const markeraPunkt = (id: string) => { setMarkeradId(id); setArkLage(efterSymboltryck); };

  const angraSvaret = async () => {
    const a = angra;
    if (!a) return;
    setAngra(null);
    setSparFel(null);
    if (!vy?.egenkontroll) return;
    try {
      await laggIEgenkontrollKo({ typ: 'angra', rundaId: vy.egenkontroll.id, punktId: a.punktId, del: 'utforande', svar: a.status });
    } catch (e) {
      setSparFel(`Svaret kunde inte ångras. ${e instanceof Error ? e.message : ''}`.trim());
    }
  };

  /**
   * "Notera har": positionen tas NU, i trycket. Saknas den (ingen fix an) startar bevakningen om i samma tryck -
   * i en installerad PWA pa iOS ges ingen platsprompt utan en riktig gest - och arket tar forsta duglig fix.
   */

  // FOTO FÖRST (2026-12-03): kameran öppnas i SAMMA tryck (iOS kräver en riktig gest), bilden komprimeras och arket kommer upp.
  const fotoInput = useRef<HTMLInputElement>(null);
  // EN KNAPP (2026-12-09): "Notera" öppnar kameran. Bilden → arket. Avbryts kameran kommer arket ändå, utan bild ("cancel" på input).
  const [fotoArk, setFotoArk] = useState<{ bild: Blob | null } | null>(null);
  // Påminnelsen om hänsynsbild i avslutsarket öppnar kameran med "Natur" förvalt (tavla 5).
  const [fotoStartTyp, setFotoStartTyp] = useState<ObservationTyp | null>(null);
  const taFoto = (startTyp: ObservationTyp | null = null) => {
    setSparFel(null);
    setFotoStartTyp(startTyp);
    if (pos.status === 'saknas') pos.forsokIgen();
    fotoInput.current?.click();
  };
  const fotoValt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fil = e.target.files?.[0];
    e.target.value = '';
    if (!fil) return;
    try { setFotoArk({ bild: await komprimeraBild(fil) }); }
    catch (err) { setSparFel(err instanceof Error ? err.message : 'Bilden kunde inte behandlas.'); }
  };

  // Kameran avbröts: arket kommer ändå, utan bild — man kan notera något man inte fotograferat. (Webbläsare utan 'cancel' på
  // en fil-input visar inget; trycket på Notera gör då ingenting, som förut på Foto.)
  useEffect(() => {
    const el = fotoInput.current;
    if (!el) return;
    const avbrot = () => setFotoArk({ bild: null });
    el.addEventListener('cancel', avbrot);
    return () => el.removeEventListener('cancel', avbrot);
  }, [rundanKlar]);

  // RITA (PR 9a). Rita-knappen tander lagret Noteringar om det ar slackt: man ser annars inte det man ritar. Det ar det enda lager som tands av ett
  // verktyg - planens vagar och hyttsparet (underlagen) tands aldrig av sig sjalva.
  const startaRita = () => {
    setSparFel(null);
    if (egnaVarden.ekNoteringar === false) setEgnaVarden((prev) => ({ ...prev, ekNoteringar: true }));
    senasteRitaTryck.current = null;
    setRita({ verktyg: null, tryck: [] });
  };
  const ritaTryck = (plats: LngLat, tid: number, px: { x: number; y: number }) => {
    if (!rita || rita.verktyg === null || noteringSheet) return;
    const nytt: TryckPunkt = { x: px.x, y: px.y, tid };
    if (arDubbeltryck(senasteRitaTryck.current, nytt)) return;   // samma tryck igen (dubbelhandelse), aldrig tva horn
    senasteRitaTryck.current = nytt;
    if (rita.verktyg === 'punkt') {
      const k = ritningTillKoordinater('punkt', [plats]);
      if (k) setNoteringSheet({ lage: 'ny', verktyg: 'punkt', koordinater: k });
      return;
    }
    setRita({ ...rita, tryck: [...rita.tryck, plats] });
  };
  const ritaKlar = () => {
    if (!rita || rita.verktyg === null || rita.verktyg === 'punkt') return;
    const k = ritningTillKoordinater(rita.verktyg, rita.tryck);
    if (k) setNoteringSheet({ lage: 'ny', verktyg: rita.verktyg, koordinater: k });
  };

  // PLANPUNKTER UTAN PLATS PA KARTAN: de enda planpunkter som far en rad i arket. Alla andra markeras pa kartan och besvaras i raden i dockan -
  // en punkt har EN vag in, aldrig tva. Utan en betrodd kartplacering (t.ex. objekt vars traktgrans saknas, se lib/egenkontrollOrigo.ts) finns
  // ingen symbol att trycka pa, och da vore punkten omojlig att besvara och rundan omojlig att avsluta. Avslutad runda: ingen lista.
  const planUtanPlats = rundanKlar ? [] : planpunkter.filter((p) => !harPlats.has(p.id)).sort((a, b) => a.ordning - b.ordning);

  // FRÅGORNA: utförandepunkterna (det som förut var brickorna) i rundans ordning, sedan planpunkterna utan plats på kartan.
  // Status läses ur allaPunkter (kön lagd ovanpå), så ett svar syns direkt.
  const fragor: Fraga[] = useMemo(() => {
    const ut = brickor.map((b) => {
      const p = allaPunkter.find((q) => q.id === b.id);
      return { id: b.id, del: 'utforande', rubrik: b.rubrik, namn: b.namn, status: p ? p.status : b.status, kommentar: p?.kommentar ?? null, fotoUrler: fotoVisade[b.id] ?? [] };
    });
    const plan = planUtanPlats.map((p) => ({ id: p.id, del: 'plan', rubrik: p.rubrik, namn: p.rubrik, status: p.status, kommentar: p.kommentar ?? null, fotoUrler: fotoVisade[p.id] ?? [] }));
    return [...ut, ...plan];
  }, [brickor, allaPunkter, planUtanPlats, fotoVisade]);
  // AVSLUTET (lugn runda): ALLA frågor — utförandet och planens punkter, också de med plats på kartan — med förval efter
  // var man gått (lib/egenkontrollSett forval). Det man aldrig var nära har inget förval och står överst.
  const fragorAvslut: Fraga[] = useMemo(() => {
    const ut = fragor.filter((f) => f.del === 'utforande');
    const plan = [...planpunkter].sort((a, b) => a.ordning - b.ordning).map((p) => ({
      id: p.id, del: 'plan' as const, rubrik: p.rubrik, namn: p.rubrik, status: p.status, kommentar: p.kommentar ?? null, fotoUrler: fotoVisade[p.id] ?? [],
    }));
    return [...ut, ...plan].map((f) => ({
      ...f,
      forval: forval({ id: f.id, del: f.del as 'plan' | 'utforande', status: f.status ?? null, harPlats: harPlats.has(f.id) }, sett),
    }));
  }, [fragor, planpunkter, fotoVisade, harPlats, sett]);
  const avslutKvar = fragorAvslut.filter((f) => !f.status).length;
  // Obesvarade planpunkter som HAR en plats: de besvaras på kartan, och arket säger hur många.
  const kvarPaKartan = rundanKlar ? 0 : planpunkter.filter((p) => harPlats.has(p.id) && !p.status).length;
  const svaraFraga = (id: string, status: PunktStatus) => {
    const p = allaPunkter.find((q) => q.id === id);
    if (p) void svara(p, status);
  };

  const sidoknapparSynliga = panel || (arkLage !== 'hel' && !drar);
  const sidoBottom = (extra: number) => `${mat.bottom + AVSTAND.m + extra}px`;
  /** En rad ovanfor arket, i arkets kolumn: tryck gar igenom mellan knapparna (pointerEvents none) och varje knapp slar pa sin egen. */
  const kolumnStil = (bottom: string): React.CSSProperties => ({
    position: 'fixed', left: 0, right: 0, bottom, marginLeft: 'auto', marginRight: 'auto', maxWidth: KOLUMN.ark, boxSizing: 'border-box', padding: `0 ${AVSTAND.l}px`,
    display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', pointerEvents: 'none', zIndex: 5,
  });

  // RUNDAN-INNEHALLET: det som syns nar arket dras upp, under brickorna. RUNDAN, INTE PUNKTERNA (Martin 2026-10-19): utforandepunkterna bor i
  // dockan och planpunkterna pa kartan, och ingen av dem har en rad har - annars gar samma punkt att namnge och markera pa tva stallen, och
  // det ar den gamla fraga-listan tillbaka bakom ett drag. Har ligger: objektets namn och atgard, vagbeskrivningen (PR 5), forutsattningarna,
  // kommentaren, matningarna (stubbehandling och provytor, som inte ar brickor), observationerna och avslutet. Undantaget ar planUtanPlats.
  const rundanInnehall = vy?.egenkontroll ? (
    <>
      {panel && panelOppen && !markerad && !rundanKlar && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" data-testid="panel-dolj" onClick={() => setPanelOppen(false)} style={{ ...KNAPP.lank, minHeight: TRAFFYTA.min }}>Dölj</button>
        </div>
      )}
      <div style={{ marginTop: AVSTAND.s }} data-testid="rund-rubrik">
        <div style={{ ...TYP.rubrik }}>{vy.objektNamn}</div>
        <div style={{ ...TYP.text, color: FARG.text2, margin: `${AVSTAND.xs}px 0 0` }}>{typLabel(vy.egenkontroll.objekt_typ)}</div>
        <p style={{ ...TYP.text, color: antalAvvikelser > 0 ? FARG.rod : antalBattre > 0 ? FARG.orange : FARG.text2, margin: `${AVSTAND.xs}px 0 0` }}>
          {anmarkningsText(antalAvvikelser, antalBattre)}
        </p>
      </div>

      {/* VAGBESKRIVNINGEN (PR 5): direkt under namn och atgard, innan forutsattningarna. Samma navigering (lib/navigera) som listans bilknapp och
          objektinfons Vagbeskrivning. Avstandet ar vagavstand nar det kommit, annars fagelvag med ~, utan position inget - men knappen star kvar
          (kartappen vet var du ar). Saknar objektet plats ritas ingen knapp. */}
      {harKoordinat({ lat: kartLat, lng: kartLng }) && (() => {
        const avst = vagKm != null ? kmText(vagKm) : vagPos ? kmText(fagelKm(vagPos.lat, vagPos.lng, kartLat as number, kartLng as number), true) : '';
        return (
          <button
            type="button"
            data-testid="vagbeskrivning"
            aria-label={`Vägbeskrivning till ${vy.objektNamn}${avst ? `, ${avst}` : ''}`}
            onClick={() => startaNavigering({ lat: kartLat, lng: kartLng })}
            style={{ ...KNAPP.sekundar, marginTop: AVSTAND.m, justifyContent: 'space-between' }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: AVSTAND.inuti }}><Bil />Vägbeskrivning</span>
            {avst && <span style={{ color: FARG.text2 }}>{avst}</span>}
          </button>
        );
      })()}

      {kompletteringSaknas > 0 && !rundanKlar && (
        <div role="status" style={{ ...TYP.meta, color: FARG.orange, margin: `${AVSTAND.s}px 0 0` }}>
          {kompletteringSaknas === 1 ? '1 punkt saknas och läggs' : `${kompletteringSaknas} punkter saknas och läggs`} till när det finns täckning.
        </div>
      )}

      {/* Forutsattningarna ses en gang och scrollas bort - aldrig nere vid svarsknapparna (se filhuvudet i Forutsattningar.tsx). */}
      {!gaTill && (
        <Forutsattningar vader={vy.egenkontroll.vader} maskiner={vy.egenkontroll.maskiner} rundaId={vy.egenkontroll.id} kordaMaskiner={maskinRader(vy.maskinerPaTrakten)} objektId={objektId} />
      )}

      {/* RUNDANS KOMMENTAR: texten syns, ett tryck oppnar arket. En klar runda visar den skrivskyddad (ingen text = ingen rad). */}
      {!gaTill && (rundanKlar ? !!kommentarText.trim() : true) && (
        <div style={{ marginTop: AVSTAND.s }}>
          <button
            type="button"
            onClick={rundanKlar ? undefined : () => setVisaKommentar(true)}
            disabled={rundanKlar}
            data-testid="kommentar-rad"
            style={{
              width: '100%', textAlign: 'left', background: FARG.upphojt, border: 'none', borderRadius: RADIE.kort, padding: AVSTAND.l, color: FARG.text,
              fontFamily: 'inherit', minHeight: TRAFFYTA.min, display: 'flex', alignItems: 'flex-start', gap: AVSTAND.m, cursor: rundanKlar ? 'default' : 'pointer',
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ ...TYP.micro, color: FARG.text2, display: 'block', marginBottom: AVSTAND.xs }}>KOMMENTAR OM RUNDAN</span>
              <span style={{ ...TYP.text, color: kommentarText.trim() ? FARG.text : FARG.text2, display: 'block', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {kommentarText.trim() ? kommentarText : 'Skriv några rader — de hamnar sist i rapporten.'}
              </span>
            </span>
            {!rundanKlar && <Ikon namn="chevron_right" />}
          </button>
        </div>
      )}

      <div style={{ marginTop: AVSTAND.s }}>
        <ProvyteLista
          provytor={provytor}
          minPosition={minPosition}
          last={rundanKlar}
          onValj={(y) => setProvytaVald(y)}
          onGaTill={(y) => setGaTill(y)}
        />
      </div>

      {harPlats.size > 0 && !rundanKlar && pos.status !== 'ok' && (
        <div style={{ margin: `${AVSTAND.s}px 0` }}><PositionRad pos={pos} /></div>
      )}

      {/* MATNINGAR: stubbehandlingen ar en matning, inget betyg - den bor i arket, inte bland brickorna. */}
      {(antalMatning > 0 || provytor.length > 0) && (
        <div>
          <SectionHeader>Mätningar</SectionHeader>
          {antalMatning > 0 && (
            <div style={{ ...TYP.text, color: FARG.text2, padding: `0 ${AVSTAND.l}px ${AVSTAND.s}px` }}>{besvaradeMatning} av {antalMatning}</div>
          )}
          {provytor.length > 0 && (
            <div style={{ background: FARG.upphojt, borderRadius: RADIE.kort, padding: AVSTAND.m, marginBottom: AVSTAND.s }}>
              <ProvyteSammanstallning provytor={provytor} />
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
            {matningspunkter.map((p) => (
              <MatningsKort key={p.id} punkt={p} fotoUrler={fotoPerPunkt[p.id] ?? []} last={rundanKlar} onOppna={() => setStubbePunkt(p)} />
            ))}
          </div>
        </div>
      )}

      {/* OBSERVATIONERNA: det besiktaren sag ute, atskilt fran det planen fragade om. Egen rubrik, aldrig i "N kvar". */}
      {observationer.length > 0 && (
        <div>
          <SectionHeader>Observationer</SectionHeader>
          <div style={{ ...TYP.meta, color: FARG.text2, padding: `0 ${AVSTAND.l}px ${AVSTAND.s}px` }}>
            {observationAntalText(observationer.length)} — det du såg ute, utöver det planen frågade om
          </div>
          <ObservationLista
            observationer={observationer}
            fotoPerPunkt={fotoVisade}
            onOppna={rundanKlar ? undefined : (o) => setObservationSheet({ lage: 'andra', observation: o })}
          />
        </div>
      )}

      {/* En okand del far aldrig forsvinna tyst - avslutaRunda raknar den. Antalet sags, punkten namnges inte (ingen punktlista har). */}
      {ovrigaPunkter.length > 0 && (
        <div role="status" data-testid="okand-del" style={{ ...TYP.meta, color: FARG.orange, marginTop: AVSTAND.s }}>
          {ovrigaPunkter.length === 1 ? '1 punkt av en okänd sort kan inte visas här' : `${ovrigaPunkter.length} punkter av en okänd sort kan inte visas här`}.
        </div>
      )}

      {/* AVSTEG 6/7 FRAN PLANERINGSVYN: AVSLUT LIGGER I ARKET OCH INTE I HUVUDET.
          Planeringsvyn lagger "Avsluta objekt" i en meny hogst upp (Mer). Har ar avslutet oåterkalleligt - rundan lases i databasen och blir
          rapporten till Vida - och det kommer EFTER allt annat: forst de som aterstar, sedan avslutet. Huvudet bar darfor bara talet (vad som
          aterstar) och knappen ligger sist i listan i arket. En klar runda har ingen knapp alls - den ska kannas last, inte som en knapp man
          inte far trycka pa.

          RATTAT 2026-11-13: knappen var ocksa ALDRIG ETT TRYCK FRAN KARTAN, och det var fel. Tre rundor stod fardiggangna och aldrig
          avslutade (Ulfsnas 22 av 22 sedan 28 aug, Ravemala 25 av 25 sedan 17 okt, Krokshult 11 av 11 sedan 19 okt): man svarar i dockan,
          huvudets tal byter till "Klart" - och sedan ligger avslutet bakom ett drag uppat som ingenting ber om. Nar rundan ar fardig visas
          darfor raden "Rundan ar klar" ovanfor arket (AvslutaRad, regeln i visaAvslutaRad). Ordningen i arket ar orord, bekraftelsen ar
          densamma, och en klar runda har fortfarande ingen knapp nagonstans. */}
      {rundanKlar ? (
        <>
          <div style={{ marginTop: AVSTAND.xxl, background: FARG.upphojt, borderRadius: RADIE.kort, padding: AVSTAND.l, display: 'flex', alignItems: 'center', gap: AVSTAND.m }}>
            <Ikon namn="check_circle" farg={FARG.gron} />
            <span style={{ ...TYP.text }}>
              Avslutad {vy.egenkontroll.klar ? kortDatum(vy.egenkontroll.klar) : 'datum saknas'}
              {' — '}
              {anmarkningsText(antalAvvikelser, antalBattre)}
            </span>
          </div>
          {/* RAPPORTEN: A4 och bilaga (lib/egenkontrollRapport.ts). Bara pa en avslutad runda. */}
          {rapportModell && <RapportDela modell={rapportModell} />}
          {!rapportModell && (
            <div role="status" style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xl }}>Förbereder rapporten — hämtar kartlagren…</div>
          )}
        </>
      ) : (
        // LUGN RUNDA: ute på hygget frågar appen ingenting. Är något obesvarat öppnar Avsluta EN lista där det man varit vid
        // är förvalt och "Resten stämmer" sparar det — i stället för att gå igenom fråga för fråga.
        avslutKvar > 0 ? (
          <button type="button" onClick={() => setFragorOppen({ genomgang: false, avslut: true })} data-testid="avsluta-knapp" style={{ ...KNAPP.primar, marginTop: AVSTAND.xxl }}>
            Avsluta rundan
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setVisaAvslutsdialog(true)}
            disabled={!kanAvsluta}
            data-testid="avsluta-knapp"
            style={{ ...KNAPP.primar, marginTop: AVSTAND.xxl, ...(kanAvsluta ? {} : INAKTIV) }}
          >
            {avsl.etikett}
          </button>
        )
      )}
    </>
  ) : null;

  return (
    <div style={{ minHeight: '100vh', background: FARG.bg, color: FARG.text, fontFamily: T.ff }}>
      <style>{designCss}</style>

      {/* INNAN DU BÖRJAR — förarens kort Hela trakten (components/planering/TraktOversikt), med "Börja rundan" som kvitto per runda. */}
      {kartaSynlig && vy?.egenkontroll && (
        <InfoRam oppen={traktKortOppen} vy="oversikt" ariaLabel="Innan du börjar" onStang={() => setTraktKortOppen(false)}>
          {() => (
            <TraktOversikt
              namn={vy.objektNamn}
              under={traktKort.under}
              larm={traktKort.larm ? { ...traktKort.larm, onVisa: () => { setTraktKortOppen(false); } } : null}
              faror={traktKort.faror}
              risker={null}
              skydd={traktKort.skydd}
              brand={null}
              onBrand={() => {}}
              cert={null}
              certLage={traktKort.certLage}
              tillForaren={traktKort.tillForaren}
              helaTrakten={traktKort.helaTrakten}
              infor={maskinRader(vy.maskinerPaTrakten)}
              markeringar={traktKort.markeringar}
              miljo={[]}
              ikon={(m: KartMarkering) => (m.slag === 'symbol' ? <SymbolIkon typ={m.typ} storlek={AVSTAND.xl + AVSTAND.xs} /> : <Ikon namn={m.slag === 'linje' ? 'timeline' : 'pentagon'} />)}
              objektId={objektId}
              nya={new Set()}
              nyaTexter={new Set()}
              last={traktLast}
              lastKnapp="Börja rundan"
              onLast={async () => {
                if (rundaIdSett) sparaTraktLast(rundaIdSett);
                setTraktLast(true);
                setTraktKortOppen(false);
                return true;
              }}
              onOppna={(m: KartMarkering) => {
                setTraktKortOppen(false);
                if (m.lat != null && m.lng != null) setCentreraPa({ lat: m.lat, lng: m.lng });
              }}
              onFoto={(src: string) => { try { window.open(src, '_blank'); } catch { /* inget */ } }}
              onStang={() => setTraktKortOppen(false)}
            />
          )}
        </InfoRam>
      )}

      {kartaSynlig && vy?.egenkontroll ? (
        // KARTAN AR HELA VYN. z 40: under felbannern (900), formularen och dialogen (1100) och ga-vyn (1200), sa ingenting de visar hamnar
        // bakom kartan. Huvud, ark och sidoknappar ligger i samma lager (ovanpa kartan).
        // På bred skärm slutar rutan RUND_PANEL_YTA från högerkanten och blir ram för sina fixed-barn (transform): huvudet, sidoknapparna och
        // Centrera hamnar då över KARTAN, och panelen står till höger om rutan (RundArk panel).
        <div style={{ position: 'fixed', top: 0, left: 0, right: panelVisas ? RUND_PANEL_YTA : 0, bottom: 0, zIndex: 40, background: FARG.bg, ...(panel ? { transform: 'translateZ(0)' } : null) }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <RundKarta
              objekt={vy.kartObjekt}
              origo={origo}
              origoText={origoText}
              punkter={vy.punkter}
              settIds={sett}
              naraId={naraId}
              kontext={kontext}
              provytor={provytor}
              observationer={observationer}
              valdPunktId={markeradId}
              hojd="100%"
              kartPadding={{ top: mat.top, bottom: mat.bottom }}
              centreraPa={centreraPa}
              stammar={stammar ?? []}
              visaStammar={visaStammar}
              baskarta={baskarta}
              overlays={overlays}
              egnaVarden={egnaVarden}
              spar={sparData}
              forare={forareLinjer}
              vidaFeatures={vidaLagerData}
              kommentarNycklar={kommentarNycklar}
              viktigtNycklar={viktigtNycklar}
              onValjKommentar={setKommentarNyckel}
              position={pos.position}
              noteringar={noteringar}
              rita={rita && rita.verktyg !== null && !noteringSheet ? { verktyg: rita.verktyg, tryck: rita.tryck } : null}
              onRitaTryck={ritaTryck}
              // En notering oppnas for andring bara medan rundan ar oppen och man inte ritar - en klar runda ar last.
              onValjNotering={rundanKlar || rita ? undefined : (id) => {
                const n = noteringar.find((q) => q.id === id);
                if (n) setNoteringSheet({ lage: 'andra', notering: n });
              }}
              onValjPunkt={markeraPunkt}
              onValjProvyta={(nr) => {
                const y = provytor.find((q) => q.nummer === nr);
                if (y) setProvytaVald(y);
              }}
              // En observation oppnas for andring bara medan rundan ar oppen - en klar runda ar last.
              onValjObservation={rundanKlar ? undefined : (id) => {
                const o = observationer.find((q) => q.id === id);
                if (o) setObservationSheet({ lage: 'andra', observation: o });
              }}
            />
            {/* PLANERARENS KOMMENTAR: ett tryck pa en pratbubbla pa kartan oppnar texten. Bara lasning. */}
            {kommentarKort ? (
              <KommentarKort vy={kommentarKort} bottenPx={mat.bottom} onStang={() => setKommentarNyckel(null)} />
            ) : null}
            {/* Gick kommentarerna inte att lasa SAGS det - inga bubblor ser ut som "planeraren skrev ingenting". */}
            {kommentarFel && (
              <div
                data-testid="ek-kommentar-fel"
                style={{
                  position: 'absolute', bottom: `calc(${mat.bottom}px + ${AVSTAND.m}px)`, left: AVSTAND.l, right: AVSTAND.l, zIndex: 5, pointerEvents: 'none',
                  padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.kort, background: FARG.kort, ...TYP.meta, color: FARG.orange,
                }}
              >
                Planerarens kommentarer kunde inte läsas — kartan visar inga pratbubblor.
              </div>
            )}
            {/* Sag varfor stammolnet ar tomt - tyst avstangt ser ut som trasigt. */}
            {visaStammar && stammar !== null && stammar.length === 0 && (
              <div
                style={{
                  position: 'absolute', top: `calc(${mat.top}px + ${AVSTAND.s}px)`, left: AVSTAND.l, right: AVSTAND.l, zIndex: 5, pointerEvents: 'none',
                  padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.kort, background: FARG.kort, ...TYP.meta, color: FARG.orange,
                }}
              >
                {stamFel
                  ? 'Stammarna kunde inte läsas.'
                  : 'Inga avverkade stammar hittades för objektet — lägena kunde inte kontrolleras mot avverkad yta.'}
              </div>
            )}
          </div>

          <KartHuvud
            ref={huvudRef}
            flytande
            tillbakaHref="/egenkontroll"
            tillbakaEtikett="Tillbaka till egenkontroll"
            titel={vy.objektNamn}
            // Ingen räknare under rundan (lugn runda) — bara "Klart" när allt är besvarat och "Avslutad" efteråt.
            meta={rundanKlar || kvarTotalt <= 0 ? kvarText(kvarTotalt, rundanKlar) : undefined}
            onTryck={() => setFragorOppen({ genomgang: false })}
            tryckEtikett="Visa frågorna"
            oppen={!!fragorOppen}
            glas
            hoger={
              // Som planeringsvyns ⓘ: en egen rund glasknapp till höger om namnet (Martin 2026-12-06: "så lik planeringsvyn det går").
              <button type="button" data-testid="trakt-info" aria-label="Vad är sagt om trakten" className="press-scale glas glas-ikon" onClick={() => setTraktKortOppen(true)} style={GLAS_RUND}>
                <InfoIkon />
              </button>
            }
          />

          {/* SIDOKNAPPARNA ligger ovanfor arket och foljer dess overkant (mat.bottom): Notera har till vanster, Lager och Centrera till hoger.
              Doljs nar arket ar helt uppdraget eller dras (da ligger de annars ovanpa huvudet). */}
          {sidoknapparSynliga && (
            <>
              {/* Notera har (vanster), Lager (hoger) och kvittot ligger i SAMMA kolumn som huvudet och arket (max KOLUMN.ark, centrerad) -
                  pa en bred skarm sprids de annars till var sin kant. Centrera ar den delade knappen och ligger vid skarmkanten, som i planeringen. */}
              <div style={{ ...kolumnStil(sidoBottom(0)), columnGap: AVSTAND.s }}>
                {rita ? (
                  // MEDAN MAN RITAR ersatter EN rad knapparna (ett lage i taget, en uppsattning knappar).
                  <RitaRad
                    verktyg={rita.verktyg}
                    antalTryck={rita.tryck.length}
                    onVal={(v) => { senasteRitaTryck.current = null; setRita({ verktyg: v, tryck: [] }); }}
                    onAngra={() => setRita((r) => (r ? { ...r, tryck: r.tryck.slice(0, -1) } : r))}
                    onKlar={ritaKlar}
                    onAvbryt={() => setRita(null)}
                  />
                ) : (
                  <>
                    {!rundanKlar ? (
                      <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'flex-end', gap: AVSTAND.s }}>
                        <KartKnapp ikon="photo_camera" etikett="Notera" onClick={() => taFoto()} stor smalt />
                        <KartKnapp ikon="edit" etikett="Rita" onClick={startaRita} ordSmalt />
                      </div>
                    ) : <span />}
                    <div style={{ pointerEvents: 'auto', display: 'flex', gap: AVSTAND.s }}>
                      <KartKnapp ikon="layers" etikett="Lager" ariaLabel="Kartlager" onClick={oppnaLagerMeny} ordSmalt />
                      {panel && !panelVisas && <KartKnapp ikon="view_sidebar" etikett="Rundan" ariaLabel="Visa rundan" onClick={() => setPanelOppen(true)} ordSmalt />}
                    </div>
                  </>
                )}
              </div>
              <CentreraKnapp
                synlig={pos.position != null}
                // Ett NYTT objekt vid varje tryck: effekten i RundKarta kor da pa nytt, aven om man stannat pa samma plats.
                onTryck={() => { if (pos.position) setCentreraPa({ lat: pos.position.lat, lng: pos.position.lng }); }}
                bottom={sidoBottom(TRAFFYTA.primar + AVSTAND.s)}
              />
              {/* "Visa hyttspåret": syns BARA när en basväg är markerad, ovanför Centrera i högerkanten - utanför dockan, sa dockan aldrig
                  vaxer nar man markerar (inget tryckbart far flytta sig under fingret) och knappen finns aven nar arket ar sankt. Skriver SAMMA varden
                  som lagermenyn. Ar spåret redan tant star "Dölj hyttspåret"; finns inget står en dampad rad som sager det. */}
              {sparKnappen && (
                <div style={{ ...kolumnStil(sidoBottom(2 * (TRAFFYTA.primar + AVSTAND.s))), justifyContent: 'flex-end' }}>
                  {sparKnappen.typ === 'ingen' ? (
                    <div
                      role="status"
                      data-testid="spar-knapp-ingen"
                      style={{ pointerEvents: 'auto', padding: `${AVSTAND.s}px ${AVSTAND.l}px`, borderRadius: RADIE.knapp, background: FARG.kort, color: FARG.text2, ...TYP.meta }}
                    >
                      {sparKnappen.etikett}
                    </div>
                  ) : (
                    <div style={{ pointerEvents: 'auto' }} data-testid="spar-knapp" data-lage={sparKnappen.typ}>
                      <KartKnapp
                        ikon="route"
                        etikett={sparKnappen.etikett}
                        onClick={() => setEgnaVarden((prev) => tillampaSparKnapp(lagerIndata, prev))}
                      />
                    </div>
                  )}
                </div>
              )}
              {/* RUNDAN AR KLAR: samma spar som Angra-kvittot, samma hojd. Angra gar forst (det handlar om svaret man
                  just gav och star i 5 s) - sedan kommer avslutet. Regeln ar ren: visaAvslutaRad. */}
              {visaAvslutaRad({ kan: kanAvsluta, klar: rundanKlar, angraVisas: !!angra, ritar: !!rita }) && (
                <div style={kolumnStil(sidoBottom(TRAFFYTA.primar + AVSTAND.s))}>
                  <AvslutaRad onAvsluta={() => setVisaAvslutsdialog(true)} avslutar={avslutar} />
                </div>
              )}
              {angra && (
                <div style={kolumnStil(sidoBottom(TRAFFYTA.primar + AVSTAND.s))}>
                  <div
                    role="status"
                    data-testid="angra-kvitto"
                    style={{
                      pointerEvents: 'auto', flex: 1, minWidth: 0, marginRight: TRAFFYTA.min + AVSTAND.s, display: 'flex', alignItems: 'center',
                      justifyContent: 'space-between', gap: AVSTAND.s, minHeight: TRAFFYTA.primar, padding: `0 ${AVSTAND.l}px`, borderRadius: RADIE.knapp,
                      background: FARG.kort, color: FARG.text, ...TYP.text,
                    }}
                  >
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{angra.rubrik}: {BRICKSTATUS[angra.status]?.ord ?? angra.status}</span>
                    <button type="button" onClick={angraSvaret} style={{ ...KNAPP.lank }}>Ångra</button>
                  </div>
                </div>
              )}
            </>
          )}

          <RundArk
            lage={arkLage}
            onLage={setArkLage}
            malRef={malRef}
            onMatt={setMatNyckel}
            onDrar={setDrar}
            panel={panel}
            dold={panel && !panelVisas}
            topp={
              // Ingen brickvägg (2026-12-03): dockan bär bara raden för en planpunkt man tryckt på på kartan. Utförandefrågorna
              // besvaras i Frågor (huvudets "N kvar") och med fotot.
              markerad && svarsDel(markerad.del) ? (
                <BrickaRad
                  punkt={markerad}
                  fotoUrler={fotoVisade[markerad.id] ?? []}
                  sparar={!!sparStatus[markerad.id]}
                  last={rundanKlar}
                  hjalp={false}
                  avstandText={markerad.del === 'plan' && avstandLive.get(markerad.id) ? avstandText(avstandLive.get(markerad.id)!.m) : null}
                  onSvara={radSvarar}
                  onAvvikelse={() => setSheet({ lage: 'avvikelse', punkt: markerad })}
                  onFotoNot={() => setSheet({ lage: 'foto', punkt: markerad })}
                  onOppnaFoto={(i) => { if (i < (fotoMeta[markerad.id]?.length ?? 0)) setFotoYta({ punktId: markerad.id, index: i, rubrik: markerad.rubrik }); }}
                />
              ) : null
            }
          >
            {rundanInnehall}
          </RundArk>
        </div>
      ) : (
        // INGEN KARTA: rundan laddas, kunde inte laddas, eller ar inte startad. Samma huvud som pa kartan, men en vanlig sida under.
        // Layoutens toppfaltsluft (paddingTop LAYOUT.topbar i app/layout.tsx, till for TopBar) dras tillbaka sa huvudet sitter dar toppfaltet satt.
        <div style={{ marginTop: `calc(-1 * ${LAYOUT.topbar})` }}>
          <KartHuvud tillbakaHref="/egenkontroll" tillbakaEtikett="Tillbaka till egenkontroll" titel={vy?.objektNamn ?? 'Egenkontroll'} />
          <PageContainer width="smal" style={{ paddingBottom: medSafeBotten(AVSTAND.xxl * 4), paddingTop: 0 }}>
            {laddar && <div style={{ padding: `${AVSTAND.xxl}px ${AVSTAND.xs}px`, ...TYP.text, color: FARG.text2 }}>Hämtar rundan…</div>}

            {!laddar && fel && (
              <div style={{ background: FARG.kort, borderRadius: RADIE.kort, padding: AVSTAND.l, marginTop: AVSTAND.m }}>
                <div style={{ ...TYP.text, marginBottom: AVSTAND.m }}>{fel}</div>
                <button type="button" onClick={() => ladda()} style={{ ...KNAPP.primar }}>Försök igen</button>
              </div>
            )}

            {!laddar && !fel && vy && !vy.egenkontroll && (
              <>
                <p style={{ ...TYP.text, color: FARG.text2, margin: `${AVSTAND.l}px 0 ${AVSTAND.xl}px` }}>
                  Ingen egenkontroll är startad. När du startar skapas checklistan ur objektets planering — hänsyn, kulturlämningar, basvägar och
                  avlägg som planerades — plus punkterna om själva utförandet.
                </p>
                <button type="button" onClick={starta} disabled={startar} style={{ ...KNAPP.primar, ...(startar ? INAKTIV : {}) }}>
                  {startar ? 'Startar…' : 'Starta egenkontroll'}
                </button>
              </>
            )}
          </PageContainer>
        </div>
      )}

      {/* Allt nedan ligger UTANFOR kartans omslag: formularen, dialogen och menyn ska oppnas OVANPA kartan och arket (z-index over 1000). */}

        {/* MENYN - samma komponent som planeringsvyn ska anvanda i PR B.
            Bara de props som hor till egenkontrollen skickas; planeringens sex
            sektioner far inga och ritas darfor inte alls. */}
        <KartLagerMeny
          oppen={lagerMeny}
          onStang={() => setLagerMeny(false)}
          // OVER toppfaltet (1000) och kartlagret (40). Menyn oppnas fran kartan, och
          // en meny under sitt eget underlag ar en knapp som fyrar utan att
          // nagot syns - se doc-kommentaren i KartLagerMeny.
          zIndex={1250}
          mapType={baskarta}
          setMapType={setBaskarta}
          overlays={overlays}
          setOverlays={setOverlays}
          egnaLager={lagerRaderLista}
          egnaVarden={egnaVarden}
          setEgnaVarden={setEgnaVarden}
        />

        {gaTill && vy && (
          <GaTillYta
            yta={gaTill}
            objekt={vy.kartObjekt}
            origo={origo}
            origoText={origoText}
            punkter={vy.punkter}
            kontext={kontext}
            provytor={provytor}
            baskarta={baskarta}
            overlays={overlays}
            egnaVarden={egnaVarden}
            onStang={() => setGaTill(null)}
            onMat={() => { setProvytaVald(gaTill); setGaTill(null); }}
          />
        )}

        {provytaVald && vy?.egenkontroll && (
          <ProvytaSheet
            yta={provytaVald}
            egenkontrollId={vy.egenkontroll.id}
            noggrannhetM={minPosition?.noggrannhet ?? null}
            onStang={() => setProvytaVald(null)}
            onSparad={() => setProvytaVald(null)}
          />
        )}

        {stubbePunkt && vy?.egenkontroll && (
          <StubbeSheet
            punkt={stubbePunkt}
            egenkontrollId={vy.egenkontroll.id}
            antalSedanTidigare={(fotoVisade[stubbePunkt.id] ?? []).length}
            onStang={() => setStubbePunkt(null)}
            onSparad={() => setStubbePunkt(null)}
          />
        )}

        {sheet && vy?.egenkontroll && (
          <AvvikelseSheet
            lage={sheet.lage}
            punkt={sheet.punkt}
            egenkontrollId={vy.egenkontroll.id}
            onStang={() => setSheet(null)}
            onSparad={() => setSheet(null)}
          />
        )}

        {fragorOppen && vy?.egenkontroll && (
          <FragorArk
            fragor={fragorOppen.avslut ? fragorAvslut : fragor}
            avslut={!!fragorOppen.avslut}
            startaGenomgang={fragorOppen.genomgang}
            last={rundanKlar}
            kvarPaKartan={kvarPaKartan}
            kvarProvytor={avsl.kvarProvytor}
            kanAvsluta={kanAvsluta}
            onSvara={svaraFraga}
            onAvvikelse={(id) => {
              const p = allaPunkter.find((q) => q.id === id);
              setFragorOppen(null);
              if (p) setSheet({ lage: 'avvikelse', punkt: p });
            }}
            onFotoNot={(id) => {
              const p = allaPunkter.find((q) => q.id === id);
              setFragorOppen(null);
              if (p) setSheet({ lage: 'foto', punkt: p });
            }}
            onOppnaFoto={(id, i) => {
              const p = allaPunkter.find((q) => q.id === id);
              if (!p || i >= (fotoMeta[id]?.length ?? 0)) return;
              setFragorOppen(null);
              setFotoYta({ punktId: id, index: i, rubrik: p.rubrik });
            }}
            onAvsluta={() => { setFragorOppen(null); setVisaAvslutsdialog(true); }}
            onStang={() => setFragorOppen(null)}
          />
        )}

        {/* NOTERA HAR / ANDRA EN OBSERVATION. Bildens sokvag bar punktens id (lasbarande - ror inte byggSokvag). */}
        {/* KAMERANS INPUT ligger alltid i sidan (inte bara bland kartknapparna): avslutsarkets "Ta en bild" öppnar den också. */}
        {!rundanKlar && <input ref={fotoInput} type="file" accept="image/*" capture="environment" onChange={fotoValt} style={{ display: 'none' }} data-testid="foto-input" />}
        {fotoArk && vy?.egenkontroll && (
          <FotoObservationSheet
            bild={fotoArk.bild}
            startTyp={fotoStartTyp}
            egenkontrollId={vy.egenkontroll.id}
            position={pos.status === 'ok' ? pos.position : null}
            reservPosition={harKoordinat({ lat: kartLat, lng: kartLng }) ? { lat: kartLat as number, lng: kartLng as number } : null}
            onStang={() => setFotoArk(null)}
            kanSkicka={medarbetare?.roll === 'admin'}
            onSparad={async (ton, typ) => {
              // Arket ligger kvar och visar Sparat (vem körde här, skicka till föraren) — det stängs med Till kartan.
              // Fotot SVARAR på frågan med samma ämne om den är obesvarad (lib/egenkontrollFotoObs.ts, fotoBesvarar).
              // Ångra visas först när svaret ligger i telefonen - annars ser vakten nedan ett obesvarat läge och tar bort kvittot.
              const svar = fotoBesvarar(typ, ton, allaPunkter);
              const p = svar ? allaPunkter.find((q) => q.id === svar.punktId) : undefined;
              if (svar && p && (await svara(p, svar.status))) setAngra({ punktId: p.id, rubrik: p.rubrik, status: svar.status });
            }}
          />
        )}
        {observationSheet && vy?.egenkontroll && (
          <ObservationSheet
            key={observationSheet.lage === 'ny' ? 'ny' : observationSheet.observation.id}
            lage={observationSheet.lage}
            egenkontrollId={vy.egenkontroll.id}
            observation={observationSheet.lage === 'andra' ? observationSheet.observation : undefined}
            fotoUrler={observationSheet.lage === 'andra' ? fotoVisade[observationSheet.observation.id] ?? [] : []}
            startPosition={observationSheet.lage === 'ny' ? observationSheet.start : null}
            pos={pos}
            onStang={() => setObservationSheet(null)}
            onSparad={() => setObservationSheet(null)}
          />
        )}

        {/* FOTOYTAN (PR 9b): ett foto i helskärm med ord pa bilden. Ligger under noteringsarket (Ark ar z-index 1600, ytan 1500). */}
        {fotoYta && vy?.egenkontroll && (fotoMeta[fotoYta.punktId]?.length ?? 0) > 0 && (
          <FotoNoteringYta
            key={fotoYta.punktId}
            egenkontrollId={vy.egenkontroll.id}
            foton={fotoMeta[fotoYta.punktId]}
            start={fotoYta.index}
            rubrik={fotoYta.rubrik}
            noteringar={noteringar}
            noteringarFel={noteringarFel}
            last={rundanKlar}
            onStang={() => setFotoYta(null)}
            onAndrad={() => {}}
          />
        )}

        {/* NOTERING: ORD PA KARTAN. Ny efter ritandet (platsen ar satt), andra efter ett tryck pa en notering. */}
        {noteringSheet && vy?.egenkontroll && (
          noteringSheet.lage === 'ny' ? (
            <NoteringSheet
              key="ny"
              lage="ny"
              egenkontrollId={vy.egenkontroll.id}
              verktyg={noteringSheet.verktyg}
              koordinater={noteringSheet.koordinater}
              onStang={() => setNoteringSheet(null)}
              onSparad={() => { setNoteringSheet(null); setRita(null); }}
            />
          ) : (
            <NoteringSheet
              key={noteringSheet.notering.id}
              lage="andra"
              notering={noteringSheet.notering}
              onStang={() => setNoteringSheet(null)}
              onSparad={() => setNoteringSheet(null)}
            />
          )
        )}

        {/* APP-EGEN DIALOG - aldrig confirm(). Den blockeras tyst i inbaddade
            lagen, och ett tyst blockerat confirm() betyder att avslutet bara
            "inte hander" utan att nagon forstar varfor.
            Sammanfattningen sager vad som sparas INNAN det sparas: efterat gar
            rundan inte att andra i appen. */}
        {visaAvslutsdialog && vy?.egenkontroll && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Avsluta rundan"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.6)',
              zIndex: 1100,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
            }}
            onClick={() => { if (!avslutar) setVisaAvslutsdialog(false); }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: T.group,
                borderRadius: '16px 16px 0 0',
                padding: '20px 16px calc(20px + env(safe-area-inset-bottom))',
                width: '100%',
                maxWidth: 480,
                maxHeight: '92dvh',
                overflowY: 'auto',
                fontFamily: T.ff,
              }}
            >
              {/* TAVLA 5 "Rundan är klar": svaret, påminnelsen om hänsynsbild, talen och det som inte var bra - sedan kommentaren och
                  knappen. Allt räknas i lib/egenkontrollKlar (talen = A4-rapportens: punkterna, aldrig observationerna). */}
              <div style={{ ...TYP.rubrik, color: FARG.text }}>Rundan är klar</div>
              <div style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 ${AVSTAND.l}px` }}>
                {klarUnderrad(vy.objektNamn, allaPunkter.length)}
              </div>

              {hansynUtanBild.saknas && (
                <div data-testid="klar-hansyn" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, background: FARG.upphojt, borderRadius: RADIE.kort, padding: AVSTAND.m, marginBottom: AVSTAND.l }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ ...TYP.listtitel, color: FARG.orange }}>Ingen bild på hänsynen</div>
                    <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>
                      {hansynUtanBild.vad.length > 0 ? `${hansynUtanBild.vad.join(' · ')} – ta en innan du åker` : 'Ta en innan du åker'}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="klar-hansyn-foto"
                    disabled={avslutar}
                    onClick={() => { setVisaAvslutsdialog(false); taFoto('hansyn'); }}
                    style={{ ...KNAPP.sekundar, flexShrink: 0, padding: `0 ${AVSTAND.l}px`, ...(avslutar ? INAKTIV : {}) }}
                  >
                    Foto
                  </button>
                </div>
              )}

              <div data-testid="klar-tal" style={{ display: 'flex', gap: AVSTAND.s, marginBottom: AVSTAND.l }}>
                {[
                  { n: klarTalen.bra, ord: 'Bra', farg: FARG.gron, visa: true },
                  { n: klarTalen.godkant, ord: 'Godkänt', farg: FARG.text, visa: klarTalen.godkant > 0 },
                  { n: klarTalen.battre, ord: 'Bättre', farg: FARG.orange, visa: true },
                  { n: klarTalen.avvikelse, ord: klarTalen.avvikelse === 1 ? 'Avvikelse' : 'Avvikelser', farg: FARG.rod, visa: true },
                ].filter((t) => t.visa).map((t) => (
                  <div key={t.ord} style={{ flex: 1, background: FARG.upphojt, borderRadius: RADIE.kort, padding: `${AVSTAND.m}px ${AVSTAND.s}px`, textAlign: 'center' }}>
                    <div style={{ ...TYP.tal, color: t.n > 0 ? t.farg : FARG.text3 }}>{t.n}</div>
                    <div style={{ ...TYP.meta, color: FARG.text2 }}>{t.ord}</div>
                  </div>
                ))}
              </div>
              {observationer.length > 0 && (
                <div style={{ ...TYP.meta, color: FARG.text2, margin: `-${AVSTAND.s}px 0 ${AVSTAND.l}px` }}>
                  {observationer.length === 1 ? '1 observation' : `${observationer.length} observationer`} · räknas inte i talen
                </div>
              )}

              {inteBraRader.length > 0 && (
                <div data-testid="klar-inte-bra" style={{ marginBottom: AVSTAND.l }}>
                  <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.xs }}>DET SOM INTE VAR BRA</div>
                  <div style={{ background: FARG.upphojt, borderRadius: RADIE.kort }}>
                    {inteBraRader.map((r, i) => (
                      <div key={r.id} style={{ display: 'flex', gap: AVSTAND.m, alignItems: 'flex-start', padding: `${AVSTAND.m}px`, borderTop: i === 0 ? 'none' : `1px solid ${FARG.linje}` }}>
                        <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: r.allvar === 'avvikelse' ? FARG.rod : FARG.orange, marginTop: AVSTAND.s, flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ ...TYP.listtitel, color: FARG.text }}>{r.namn}<span style={{ ...TYP.meta, color: FARG.text2 }}>{r.allvar === 'avvikelse' ? ' · avvikelse' : ' · kan bli bättre'}</span></div>
                          {(r.text || r.harFoto) && (
                            <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>{[r.text, r.harFoto ? 'foto' : null].filter(Boolean).join(' · ')}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* GICKS RUNDAN EN ANNAN DAG: slutdagen blir ALLTID i dag - ett datum vi inte matt hittas aldrig pa - men den som avslutar en
                  runda fran i somras ska veta vad rapporten kommer att saga INNAN hen trycker. Texten och regeln ar rena (gammalRundaNot). */}
              {gammalRundaNoten && (
                <div role="note" data-testid="gammal-runda-not" style={{ ...TYP.meta, color: FARG.orange, marginBottom: AVSTAND.l }}>
                  {gammalRundaNoten}
                </div>
              )}

              {/* KOMMENTAREN TILL RAPPORTEN: samma falt som arket under rundan, med det som redan star. Sista chansen - efteraat gar
                  rundan inte att andra. Sparas FORE avslutet; gar det inte avslutas inte rundan. */}
              <div style={{ marginBottom: AVSTAND.l }}>
                <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.xs }}>KOMMENTAR TILL RAPPORTEN</div>
                <textarea
                  value={kommentarText}
                  onChange={(e) => andraKommentar(e.target.value)}
                  placeholder={KOMMENTAR_PLATSHALLARE}
                  aria-label="Kommentar till rapporten"
                  disabled={avslutar}
                  style={{ ...KOMMENTAR_FALT, minHeight: 96, background: FARG.upphojt }}
                />
                <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>Hamnar sist på sida 1. Valfritt.</div>
              </div>

              <div data-testid="avsluta-konsekvens" style={{ ...TYP.listtitel, color: FARG.text }}>{AVSLUTA_KONSEKVENS}</div>
              <div style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 ${AVSTAND.m}px` }}>
                Rapporten till Vida finns i rundan när den är avslutad.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  onClick={avsluta}
                  disabled={avslutar}
                  style={{
                    width: '100%', minHeight: 52, borderRadius: 12, border: 'none',
                    background: T.green, color: '#000', fontSize: 17, fontWeight: 700,
                    fontFamily: T.ff, opacity: avslutar ? 0.5 : 1,
                  }}
                >
                  {avslutar ? 'Avslutar…' : 'Avsluta rundan'}
                </button>
                <button
                  onClick={() => setVisaAvslutsdialog(false)}
                  disabled={avslutar}
                  style={{
                    width: '100%', minHeight: 52, borderRadius: 12,
                    border: '1.5px solid rgba(255,255,255,0.14)',
                    background: 'transparent', color: T.t1, fontSize: 17, fontWeight: 600,
                    fontFamily: T.ff,
                  }}
                >
                  Gå tillbaka
                </button>
              </div>
            </div>
          </div>
        )}

        {visaKommentar && vy?.egenkontroll && !rundanKlar && (
          <RundKommentarSheet
            egenkontrollId={vy.egenkontroll.id}
            sparad={vy.egenkontroll.kommentar}
            text={kommentarText}
            onText={andraKommentar}
            onStang={() => setVisaKommentar(false)}
            onSparad={() => { setVisaKommentar(false); setKommentarUtkast(null); }}
          />
        )}

        {/* KÖN: det som väntar på nät sägs lugnt; det som inte gick att spara sägs med vad och en Släng-knapp. Inget visas när allt är framme. */}
        {!sparFel && (visarSparad !== null || ko.vantar > 0 || ko.fel.length > 0) && (
          <div
            role="status"
            data-testid="ek-ko-rad"
            style={{
              position: 'fixed', left: 12, right: 12, zIndex: 890,
              ...(kartaSynlig ? { top: underKartHuvud(AVSTAND.s) } : { bottom: 88 }),
              background: ko.fel.length > 0 ? FARG.kort : 'rgba(28,28,30,0.92)',
              border: ko.fel.length > 0 ? `1px solid ${FARG.orange}` : 'none',
              borderRadius: 12, padding: '8px 14px', ...TYP.meta, color: FARG.text,
              display: 'flex', flexDirection: 'column', gap: 6,
            }}
          >
            {visarSparad !== null && <span data-testid="ek-sparad" style={{ color: FARG.text2 }}>{sparadText(visarSparad)}</span>}
            {ko.vantar > 0 && <span style={{ color: FARG.text2 }}>{vantarText(ko.vantar, ko.fotoVantar)}</span>}
            {ko.fel.map((f) => (
              <div key={f.nyckel} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ flex: 1, color: FARG.orange }}>{f.text}</span>
                <button
                  onClick={() => { void slangEgenkontrollPost(f.nyckel); }}
                  style={{ minHeight: 44, minWidth: 44, border: 'none', background: 'transparent', color: FARG.bla, fontFamily: FONT, ...TYP.meta }}
                >
                  Släng
                </button>
              </div>
            ))}
          </div>
        )}

        {/* App-egen felruta - aldrig alert(), den blockeras tyst i inbaddade lagen. */}
        {sparFel && (
          <div
            role="alert"
            style={{
              position: 'fixed',
              left: 12,
              right: 12,
              // PA KARTAN ligger kortet med OK/Avvikelse nere - da hamnar felet
              // OVER kartan, sa det aldrig skymmer knapparna man just forsokte trycka pa.
              ...(kartaSynlig ? { top: underKartHuvud(AVSTAND.s) } : { bottom: 88 }),
              background: T.red,
              color: '#fff',
              borderRadius: 12,
              padding: '12px 14px',
              fontSize: 14,
              lineHeight: 1.4,
              zIndex: 900,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
            }}
          >
            <span style={{ flex: 1 }}>{sparFel}</span>
            <button
              onClick={() => setSparFel(null)}
              style={{
                minHeight: 44,
                minWidth: 44,
                border: 'none',
                background: 'transparent',
                color: '#fff',
                fontSize: 15,
                fontWeight: 700,
                fontFamily: T.ff,
              }}
            >
              Stäng
            </button>
          </div>
        )}
    </div>
  );
}
