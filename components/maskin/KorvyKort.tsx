'use client';

// Korten som ligger över kartan i maskinläget (körvyn): larm, Uppfattat, instruktion, påminnelse i ytan, besök, risk, väder, grind, fastighetsgräns, "Sett"-raden och målbladet.
// STEG 3A i uppdelningen av components/planering/PlannerKarna.tsx: ordagrann flytt av JSX-blocken, ingen ändring av vad som visas eller i vilken ordning. Hooks och layoutmått (top-värden) ligger
// kvar i sidan och kommer hit som props — komponenten äger inget eget tillstånd. DOM-ordningen är densamma som förut: KorvyKortOverst, sidans Produktion/Massa-ark, KorvyKortStapel.
// En ny fast ruta överst i körvyn byggs HÄR, inte i sidan.

import type { ComponentProps } from 'react';
import { markeringarSaknasText } from '@/lib/hamtning';
import LarmKontrollKort from '@/components/planering/LarmKontrollKort';
import BesokKortHytt from '@/components/besok/BesokKortHytt';
import RiskKortHytt from '@/components/planering/RiskKortHytt';
import VaderKortHytt from '@/components/planering/VaderKortHytt';
import { YtaPaminnelseVy } from '@/components/planering/YtaPaminnelse';
import { PassageRad } from '@/components/planering/PassageRad';
import { fastighetsFall, FASTIGHET_FALL_M, type RagangModell } from '@/lib/fastighetsgrans';
import { FastighetsgransKortVy } from '@/components/planering/FastighetsgransKort';
import { LarmAvstandContext } from '@/lib/larm/avstandSteg';
import { GrindKortVy, LarmKortVy, SettRad, larmMalbild, LARM_KOMMENTAR_RAD_PX } from '@/components/planering/LarmKort';
import { InstruktionKortVy } from '@/components/planering/InstruktionKort';
import { LARM_MALBILD_RAD_PX, MalbildBlad } from '@/components/malbild/Malbild';
import { VidaSaknasRad } from '@/components/planering/VidaSaknasRad';
import { NyttFranRad } from '@/components/planering/NyttFranRad';
import { LarmRam } from '@/components/planering/LarmRam';
import { larmRamFarg } from '@/lib/larm/ram';
import { GRIND_TYP } from '@/lib/grind';
import { SymbolIkon } from '@/components/SymbolIkon';
import { allvarliga, type ForarRisk } from '@/lib/riskbedomning';
import { PILL_HOJD_PX } from '@/components/planering/KorvyObjektPill';
import HyttNotisTillat from '@/components/planering/HyttNotisTillat';
import { AVSTAND } from '@/lib/design/tokens';
import { TESTBANNER_HOJD_PX } from '@/lib/karta/korvyKonstanter';
import type { GpsLive } from '@/lib/gpsLive';
import type { Maskinroll } from '@/lib/malbilder';
import type { fragaOm } from '@/lib/larmKontroll';
import type { useKorvyLarm } from '@/lib/hooks/useKorvyLarm';
import type { useInstruktioner } from '@/lib/hooks/useInstruktioner';
import type { useBesokHytt } from '@/lib/hooks/useBesokHytt';
import type { useNyttFranPlaneraren } from '@/lib/hooks/useNyttFranPlaneraren';
import type { useMinikarta } from '@/lib/hooks/useMinikarta';
import type { useVaderHytt } from '@/lib/hooks/useVaderHytt';
import type { useRiskLast } from '@/lib/hooks/useRiskLast';
import type { useLarmKontroll } from '@/lib/hooks/useLarmKontroll';
import type { useGrind } from '@/lib/hooks/useGrind';
import type { useVidaLagerFel } from '@/lib/hooks/useVidaLagerFel';
import type { useFallning } from '@/lib/hooks/useFallning';

type TestLage = { maskinId?: string | null } | null | undefined;

export interface KorvyKortOverstProps {
  korvyActive: boolean;
  vidaFel: ReturnType<typeof useVidaLagerFel>;
  markSaknasVisas: boolean;
  markers: readonly unknown[];
  testlage: TestLage;
  vidaRadH: number;
  radOverstPx: number;
  nyttFran: ReturnType<typeof useNyttFranPlaneraren>;
  larm: ReturnType<typeof useKorvyLarm>;
  inst: ReturnType<typeof useInstruktioner>;
  mini: Pick<ReturnType<typeof useMinikarta>, 'kartaIMini'>;
  gps: GpsLive;
  korvyHeading: number;
  korvyRiktning: (bearing: number, heading: number) => string;
  malbildRoll: Maskinroll | null;
  setLarmMalbildOppen: (v: string | null) => void;
  larmFotonFor: (id: string | null | undefined) => ComponentProps<typeof LarmKortVy>['foton'];
  larmTopBas: string;
  instruktionerAktiv: boolean;
  besokKortSynligt: boolean;
  besokKortHojd: number;
}

/** Raderna och larmkortet överst: Vidas lager saknas, markeringar saknas, "Nytt från …", kant vid fara-yta och det stora larmkortet. */
export function KorvyKortOverst({
  korvyActive, vidaFel, markSaknasVisas, markers, testlage, vidaRadH, radOverstPx, nyttFran, larm, inst, mini, gps, korvyHeading, korvyRiktning,
  malbildRoll, setLarmMalbildOppen, larmFotonFor, larmTopBas, instruktionerAktiv, besokKortSynligt, besokKortHojd,
}: KorvyKortOverstProps) {
  return (
    <>
    {/* === LARMET (körvy + skotarläge): ETT kort överst, "Sett <Namn>" nederst. Se lib/larm och useKorvyLarm. === */}
    {korvyActive && vidaFel.fel && (
      <VidaSaknasRad top={`calc(env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px)`} />
    )}
    {markSaknasVisas && (
      <VidaSaknasRad
        text={markeringarSaknasText(markers.length > 0)} testid="markeringar-saknas-rad"
        top={`calc(env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px + ${vidaRadH}px)`}
      />
    )}
    {korvyActive && nyttFran.rad && (
      <NyttFranRad
        text={nyttFran.rad.text} ton={nyttFran.rad.ton} antal={nyttFran.rad.antal} onTryck={nyttFran.tryck}
        top={`calc(env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px + ${radOverstPx}px)`}
      />
    )}
    {korvyActive && !mini.kartaIMini && (() => { const f = larmRamFarg(larm.kort, !!larm.settRad && !!larm.kort && larm.settRad.id === larm.kort.id, larm.faraYtaInne); return f ? <LarmRam farg={f} /> : null; })()}   {/* larmramen (Martin 2026-12-14): hela skärmen i larmets färg medan larmet gäller */}
    {korvyActive && larm.kort && !inst.kort && (   // instruktionen har platsen (larmet är då sett och ingen Fara): larmkortet kommer tillbaka efter dess Sett
      <LarmAvstandContext.Provider value={{ gps, hamta: larm.avstandNu }}>
        <LarmKortVy
          kort={larm.kort}
          fler={larm.fler}
          riktning={larm.kort.bearing != null ? korvyRiktning(larm.kort.bearing, korvyHeading) : null}
          roll={malbildRoll}
          onVisaMalbild={setLarmMalbildOppen}
          foton={larmFotonFor(larm.kort.id)}
          top={`calc(${larmTopBas} + ${instruktionerAktiv && besokKortSynligt ? besokKortHojd + AVSTAND.s : 0}px)`}
        />
      </LarmAvstandContext.Provider>
    )}
    </>
  );
}

export interface KorvyKortStapelProps {
  korvyActive: boolean;
  skotarKorvy: boolean;
  testlage: TestLage;
  enhetMaskinId: string | null | undefined;
  instruktionerAktiv: boolean;
  hyttNotiserPa: boolean;
  lossningVisas: boolean;
  gps: GpsLive;
  larm: ReturnType<typeof useKorvyLarm>;
  inst: ReturnType<typeof useInstruktioner>;
  fall: ReturnType<typeof useFallning>;
  fgFall: ComponentProps<typeof FastighetsgransKortVy>['fall'] | null;
  ragang: RagangModell | null;
  grindKort: ReturnType<typeof useGrind>;
  besokHytt: ReturnType<typeof useBesokHytt>;
  besokKortSynligt: boolean;
  setBesokKortHojd: (h: number) => void;
  riskLast: ReturnType<typeof useRiskLast>;
  riskKortData: ForarRisk | null;
  riskKortSynligt: boolean;
  riskKortSparar: boolean;
  riskKortFel: boolean;
  setRiskKortSparar: (v: boolean) => void;
  setRiskKortFel: (v: boolean) => void;
  vaderHytt: ReturnType<typeof useVaderHytt>;
  vaderKortSynligt: boolean;
  larmKontroll: ReturnType<typeof useLarmKontroll>;
  larmKontrollSynlig: boolean;
  larmKontrollPunkt: NonNullable<ReturnType<typeof fragaOm>> | null;
  paminnelseOppen: string | null;
  setPaminnelseOppen: (v: string | null) => void;
  larmMalbildOppen: string | null;
  setLarmMalbildOppen: (v: string | null) => void;
  malbildRoll: Maskinroll | null;
  larmTopBas: string;
  instruktionTop: string;
  radOverstPx: number;
  nyttRadH: number;
  screenSize: { width: number; height: number };
}

/** Besök, risker, väder, tillåt notiser, instruktion, påminnelse i ytan, passage, grind, larmplats-kontroll, fastighetsgräns, "Sett"-raden och målbladet. */
export function KorvyKortStapel({
  korvyActive, skotarKorvy, testlage, enhetMaskinId, instruktionerAktiv, hyttNotiserPa, lossningVisas, gps, larm, inst, fall, fgFall, ragang, grindKort, besokHytt, besokKortSynligt,
  setBesokKortHojd, riskLast, riskKortData, riskKortSynligt, riskKortSparar, riskKortFel, setRiskKortSparar, setRiskKortFel, vaderHytt, vaderKortSynligt, larmKontroll,
  larmKontrollSynlig, larmKontrollPunkt, paminnelseOppen, setPaminnelseOppen, larmMalbildOppen, setLarmMalbildOppen, malbildRoll, larmTopBas, instruktionTop, radOverstPx,
  nyttRadH, screenSize,
}: KorvyKortStapelProps) {
  return (
    <>
    {/* BESÖK PÅ TRAKTEN — orange kort högst upp i hytten tills Uppfattat (hooken useBesokHytt). Göms aldrig av ett larm: larmkortet flyttas ner under det. Lossningsflödet går före. */}
    {instruktionerAktiv && besokKortSynligt && (
      <BesokKortHytt
        top={larm.kort ? `calc(${larmTopBas})` : instruktionTop}
        onHojd={setBesokKortHojd}
        besok={besokHytt.vantar[0]}
        fler={besokHytt.vantar.length - 1}
        sparar={besokHytt.sparar === besokHytt.vantar[0].id}
        fel={besokHytt.fel}
        onUppfattat={() => { void besokHytt.kvittera(besokHytt.vantar[0].id); }}
      />
    )}
    {/* RISKERNA PÅ TRAKTEN — tills föraren tryckt "Jag har läst". Larm, lossning och besök går före; instruktionerna väntar på det. */}
    {riskKortSynligt && riskKortData?.risker && (
      <RiskKortHytt
        risker={allvarliga(riskKortData.risker)}
        top={instruktionTop}
        sparar={riskKortSparar}
        fel={riskKortFel}
        onLast={() => {
          if (!riskKortData.underlag) return;
          setRiskKortFel(false); setRiskKortSparar(true);
          void riskLast.kvittera(riskKortData.underlag, testlage?.maskinId ?? enhetMaskinId ?? null).then((ok) => { setRiskKortSparar(false); setRiskKortFel(!ok); });
        }}
      />
    )}
    {/* VÄDRET HAR SLAGIT OM — skördaren på morgonen, tills "Sett" eller en kontroll. Larm, lossning, besök och risker går före; instruktionerna väntar på det. */}
    {vaderKortSynligt && vaderHytt.kort && (
      <VaderKortHytt kort={vaderHytt.kort} top={instruktionTop} onSett={vaderHytt.sett} />
    )}
    {/* TILLÅT NOTISER: en gång vid start i maskinen, bara om Chrome inte frågat. Larm, besök och lossning går före. */}
    <HyttNotisTillat aktiv={instruktionerAktiv && hyttNotiserPa} dolj={!!larm.kort || besokKortSynligt || lossningVisas || !!inst.kort || riskKortSynligt || vaderKortSynligt} top={instruktionTop} />
    {korvyActive && inst.kort && (
      <InstruktionKortVy
        kort={inst.kort}
        onSett={inst.settKort}
        top={instruktionTop}
      />
    )}
    {/* PÅMINNELSEN I YTAN: redan sedd instruktion + inne i ytan → pill (bricka + första punkten) en stund, sedan bara brickan; tryck = hela instruktionen utan Sett. */}
    {korvyActive && inst.paminnelse && paminnelseOppen !== inst.paminnelse.nyckel && (
      <YtaPaminnelseVy paminnelse={inst.paminnelse} top={instruktionTop} onTryck={() => setPaminnelseOppen(inst.paminnelse!.nyckel)} />
    )}
    {korvyActive && inst.paminnelse && paminnelseOppen === inst.paminnelse.nyckel && (
      <InstruktionKortVy
        kort={{ nyckel: inst.paminnelse.nyckel, namn: inst.paminnelse.namn, avlagg: inst.paminnelse.avlagg, instruktioner: inst.paminnelse.instruktioner, fler: 0, bricka: inst.paminnelse.bricka, typ: inst.paminnelse.typ, brickaGrupp: inst.paminnelse.brickaGrupp }}
        utanSett={{ onStang: () => setPaminnelseOppen(null) }}
        top={instruktionTop}
      />
    )}
    {/* PASSAGE PÅ PLANERAD VÄG genom en förbjuden yta: inget larmkort, inget ljud, bara raden "Passage genom Hänsyn 6" (lib/larm/passage). Allt annat överst går före. */}
    {korvyActive && larm.passage && !larm.kort && !inst.kort && !inst.paminnelse && !besokKortSynligt && !riskKortSynligt && !lossningVisas && (
      <PassageRad passage={larm.passage} top={instruktionTop} />
    )}
    {korvyActive && grindKort && (
      <GrindKortVy
        kod={grindKort.kod}
        symbol={<SymbolIkon typ={GRIND_TYP} storlek={52} />}
        top={`calc(env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px + ${larm.kort && !inst.kort ? 96 : 0}px + ${larmMalbild(inst.kort ? null : larm.kort) ? LARM_MALBILD_RAD_PX : 0}px + ${!inst.kort && larm.kort?.kommentarer.length ? LARM_KOMMENTAR_RAD_PX : 0}px)`}
      />
    )}
    {larmKontrollSynlig && larmKontrollPunkt && (
      <LarmKontrollKort
        key={`${larmKontrollPunkt.lat},${larmKontrollPunkt.lng}`}
        namn={larmKontrollPunkt.namn}
        top={instruktionTop}
        sparar={larmKontroll.sparar}
        fel={larmKontroll.fel}
        onJa={() => { void larmKontroll.svara(larmKontrollPunkt, 'ja', null); }}
        onNej={(t) => { void larmKontroll.svara(larmKontrollPunkt, 'nej', t); }}
        onInteNu={() => larmKontroll.avfarda(larmKontrollPunkt)}
      />
    )}
    {korvyActive && !skotarKorvy && fgFall && !fall.grupp && !larm.kort && !inst.kort && !grindKort && !riskKortSynligt && (
      <FastighetsgransKortVy
        fall={fgFall}
        gps={gps}
        hamtaAvstand={() => (korvyActive && !skotarKorvy ? fastighetsFall(gps.pos(), ragang, FASTIGHET_FALL_M + 4)?.avstandM ?? null : null)}
        onVisa={() => setLarmMalbildOppen('kant')}
        top={`calc(env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px + ${radOverstPx}px + ${nyttRadH}px)`}
      />
    )}
    {korvyActive && larm.settRad && (
      <SettRad namn={larm.settRad.namn} farg={larm.settRad.farg} smal={screenSize.width < 640} onSett={larm.kvittera} />
    )}
    {larmMalbildOppen && (
      <MalbildBlad
        nyckel={larmMalbildOppen}
        roll={malbildRoll}
        onStang={() => setLarmMalbildOppen(null)}
        // "✓ Sett" finns i bladet bara när larmet som bladet öppnades från är det som väntar på kvittering (samma knapp som raden längst ner).
        onSett={larm.settRad && larm.kort && larm.settRad.id === larm.kort.id && larmMalbild(larm.kort) === larmMalbildOppen ? () => { larm.kvittera(); setLarmMalbildOppen(null); } : undefined}
      />
    )}
    </>
  );
}
