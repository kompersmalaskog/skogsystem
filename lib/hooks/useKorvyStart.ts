'use client';

// Körvyns start- och GPS-vakter (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4A — bara flytt).
// useGpsVakter: skärmen hålls vaken så länge ett objekt eller körvyn är öppen (lib/skarmVaken), "GPS saknas" loggas tyst (lib/gpsKalla loggaGps → fart_logg) och kollas var 5:e sekund medan körvyn är öppen.
// useKorvyStart: maskindatorns startsekvens — faserna (svart → översikt → EN flyTo → landat) och deras sidoeffekter. Hooks anropas där blocken stod i sidan: effekternas ordning styr.
// Inga nya beroenden: beroendelistorna är de gamla. Tillståndet (startSekvensStart m.fl.) och refarna ägs fortfarande av sidan — andra delar läser dem.
import { useEffect, useRef } from 'react';
import { gpsSaknas } from '@/lib/gpsSaknas';
import { loggaGps } from '@/lib/gpsKalla';
import { hallSkarmenVakenIWebblasare } from '@/lib/skarmVaken';
import { useGpsEffekt } from '@/lib/hooks/useGpsLive';
import { startFas, flygKlar, startKameraLas, FLY_MS, COVER_FADE_MS, type StartFas } from '@/lib/maskinstart';
import { markeraStart } from '@/lib/maskinstartMatning';
import { vantaPaGrundkarta, kameraLage, kameraAndrad } from '@/lib/kartaLaddad';
import { KORVY_OVERSIKT_ZOOM } from '@/lib/karta/korvyKonstanter';
import { maskinModell } from '@/lib/karta/maskinHjalp';

type MapRef = { current: any };

/** Wake lock + "GPS saknas" (page.tsx rad 2821–2846). */
export function useGpsVakter(p: { valtObjekt: any; korvyActive: boolean; gpsSaknasNu: boolean; setGpsSaknasNu: (v: boolean) => void; senasteGiltigFixRef: { current: number | null }; testlageAktivRef: MapRef }) {
  const { valtObjekt, korvyActive, gpsSaknasNu, setGpsSaknasNu, senasteGiltigFixRef, testlageAktivRef } = p;
  // "GPS saknas" (lib/gpsSaknas): kollas var 5:e sekund medan körvyn är öppen; raden försvinner vid nästa giltiga fix (gpsSaknasNu nollas direkt i GPS-hanteraren).
  // === WAKE LOCK — skärmen är vaken så länge körvyn (eller ett objekt) är öppen, och låset begärs om DIREKT när webbläsaren släpper det (lib/skarmVaken) ===
  // iPad/telefon i hytten: Autolås slår annars till mitt i en lossning och GPS-loggningen tystnar. Saknas API:t är det en tyst no-op.
  useEffect(() => {
    if (!valtObjekt && !korvyActive) return;
    return hallSkarmenVakenIWebblasare();
  }, [!!valtObjekt, korvyActive]);   // eslint-disable-line react-hooks/exhaustive-deps
  const korvyOppnadMsRef = useRef<number | null>(null);
  // GPS saknas → loggas tyst (lib/gpsKalla loggaGps → fart_logg), så att orsaken går att se i efterhand: när den försvann och hur länge den var borta.
  // Gäller både COM-porten och telefonens/iPadens GPS. Oskar 16 nov: 1,5 h utan position, och ingenting i någon logg.
  const gpsSaknasSedanRef = useRef<number | null>(null);
  useEffect(() => {
    if (gpsSaknasNu) {
      if (gpsSaknasSedanRef.current == null) { gpsSaknasSedanRef.current = senasteGiltigFixRef.current ?? Date.now(); loggaGps('saknas', Date.now() - gpsSaknasSedanRef.current); }
    } else if (gpsSaknasSedanRef.current != null) {
      if (korvyActive) loggaGps('fix-tillbaka', Date.now() - gpsSaknasSedanRef.current);
      gpsSaknasSedanRef.current = null;
    }
  }, [gpsSaknasNu, korvyActive]);
  useEffect(() => {
    if (!korvyActive) { korvyOppnadMsRef.current = null; setGpsSaknasNu(false); return; }
    korvyOppnadMsRef.current = Date.now();
    const kolla = () => setGpsSaknasNu(!testlageAktivRef.current && gpsSaknas(Date.now(), senasteGiltigFixRef.current, korvyOppnadMsRef.current));
    const t = setInterval(kolla, 5000);
    return () => clearInterval(t);
  }, [korvyActive]);
}

/** Startsekvensen (page.tsx rad 6941–7060). Returnerar det sidan och JSX:en läser. */
export function useKorvyStart(p: { maskinlage: boolean; enhetMaskinId: string | null; enhetRoll: any; dimMaskiner: any[]; valtObjekt: any; maskinSomParam: string | null; maskinSomBeslut: any; startSekvensStart: number | null; setStartSekvensStart: (v: number | null) => void; startSekvensNu: number; setStartSekvensNu: (v: number) => void; startKartaRedo: number | null; setStartKartaRedo: (v: number | null) => void; startIngenKarta: boolean; setStartIngenKarta: (v: boolean) => void; startPosMs: number | null; setStartPosMs: (v: number | null) => void; startFlygStart: number | null; setStartFlygStart: (v: number | null) => void; startDold: boolean; setStartDold: (v: boolean) => void; startHinderNu: any; startFasRef: MapRef; startKameraLasRef: MapRef; startOversiktSattRef: MapRef; startFlygGjordRef: MapRef; startKameraAssertGjordRef: MapRef; startFixFarskSattRef: MapRef; startPosRef: MapRef; oversiktKommerRef: MapRef; flygVantarSedanRef: MapRef; mapInstanceRef: MapRef; mapLibreReady: boolean; gps: any; dotPadFrac: () => number; korvyZoomRef: MapRef; korvyGrundzoomRef: MapRef; liveKartBearing: () => number; setGpsFixFarsk: (v: boolean) => void; berakVolymKvar: (o: any, roll: 'skordare' | 'skotare') => number | null }) {
  const { maskinlage, enhetMaskinId, enhetRoll, dimMaskiner, valtObjekt, maskinSomParam, maskinSomBeslut, startSekvensStart, setStartSekvensStart, startSekvensNu, setStartSekvensNu, startKartaRedo, setStartKartaRedo, startIngenKarta, setStartIngenKarta, startPosMs, setStartPosMs, startFlygStart, setStartFlygStart, startDold, setStartDold, startHinderNu, startFasRef, startKameraLasRef, startOversiktSattRef, startFlygGjordRef, startKameraAssertGjordRef, startFixFarskSattRef, startPosRef, oversiktKommerRef, flygVantarSedanRef, mapInstanceRef, mapLibreReady, gps, dotPadFrac, korvyZoomRef, korvyGrundzoomRef, liveKartBearing, setGpsFixFarsk, berakVolymKvar } = p;
  // === Maskindator-startsekvens: faser + sidoeffekter (svart → översikt → EN flyTo → landat) ===
  const startIn = startSekvensStart != null
    ? { startMs: startSekvensStart, nuMs: startSekvensNu, kartaRedoMs: startKartaRedo, ingenKarta: startIngenKarta, posMs: startPosMs, flygStartMs: startFlygStart }
    : null;
  const startFasNu: StartFas | null = startIn ? startFas(startIn) : null;
  const startFlygKlar = startIn ? flygKlar(startIn) : false;
  // Sekvensen äger kameran i svart/översikt/flygning. Låset läses av körvyns följ-effekt (deps) och — via ref —
  // av geometri-effektens asynkrona fitBounds. Ref skrivs i render (idempotent; samma värde varje gång).
  const startKameraLasNu = startKameraLas(startFasNu);
  startKameraLasRef.current = startKameraLasNu;
  startFasRef.current = startFasNu;
  const startOverlayAktiv = startSekvensStart != null && !startDold;
  const startMaskinNamn = enhetMaskinId ? maskinModell(dimMaskiner.find((m) => m.maskin_id === enhetMaskinId)) : '';
  // Volym kvar räknas på maskinens roll ur registret. Okänd roll → ingen siffra (aldrig en gissad skotar-siffra).
  const startM3Kvar = valtObjekt && enhetRoll ? berakVolymKvar(valtObjekt, enhetRoll) : null;

  // Starta sekvensen EN gång så fort maskinläget + maskinen är satta — INTE först när körvyn öppnats.
  // (Tidigare väntade den på körvyn, och overlayen låg efter objektlistans early-return → loggan kunde
  // aldrig visas FÖRST; objektlistan syntes under tiden. Nu täcker loggan från första stund.)
  // Inte medan något hindrar starten (registret gick inte att hämta, maskinen finns inte, roll saknas): då visar felskärmen
  // vad som saknas — en svart sekvens som väntar på en karta som aldrig kommer är precis det vi inte vill ha.
  const harStartHinder = !!startHinderNu;
  useEffect(() => {
    if (!maskinlage || !enhetMaskinId || startSekvensStart != null || harStartHinder) return;
    const t = Date.now(); setStartSekvensStart(t); setStartSekvensNu(t);
    markeraStart('sekvensStart');
  }, [maskinlage, enhetMaskinId, startSekvensStart, harStartHinder]);
  // Har sekvensen redan startat när ett hinder uppstår (t.ex. registret släpper efter 30 s) → släpp svart direkt.
  useEffect(() => {
    if (harStartHinder) setStartIngenKarta(true);
  }, [harStartHinder]);

  // /maskin: svart TÄCKER tills sekvensens eget svarta täckskikt tar över (identiskt utseende → inget hopp). Täcker
  // även den enda målade ramen mellan "tillåten" och "maskinläget satt" (annars blinkar admin-listan förbi).
  const maskinSomTackSvart = !!maskinSomParam
    && maskinSomBeslut.typ !== 'ingen' && maskinSomBeslut.typ !== 'avvisa'
    && startSekvensStart == null;
  // Tickande klocka medan overlayen lever (driver översikt→flygning→landat→klar).
  useEffect(() => {
    if (startSekvensStart == null || startDold) return;
    const iv = setInterval(() => setStartSekvensNu(Date.now()), 250);
    return () => clearInterval(iv);
  }, [startSekvensStart, startDold]);
  // Första riktiga position (fix) — gäller när startflödet inte redan gett en senast känd position.
  useGpsEffekt(gps, () => {
    if (startSekvensStart != null && startPosMs == null && gps.pos() != null) { setStartPosMs(Date.now()); markeraStart('positionKand'); }
  }, [startSekvensStart, startPosMs]);
  // 'klar' → svart har tonat ut (COVER_FADE_MS) → avmontera.
  useEffect(() => {
    if (startFasNu === 'klar' && !startDold) { const t = setTimeout(() => setStartDold(true), COVER_FADE_MS + 100); return () => clearTimeout(t); }
  }, [startFasNu, startDold]);

  // ÖVERSIKT (bakom svart): så fort KARTAN finns och objektet är valt ställs kameran utzoomad över maskinens position (annars
  // objektets) — pitch 0, norr upp, ingen körvy-padding, omedelbart. Kartan skapas redan i den kameran (kartStart), så oftast
  // finns inget nytt att hämta. Vi väntar INTE på objektets geometri: svart ska bara vara tills GRUNDKARTANS första rutor ritats
  // (terräng, överlägg och objektets lager får komma efter — de tonar in). Sedan kartaRedo → svart tonar ut. Körs efter
  // centreraPaObjekt (deklarerad tidigare) — som numera är tyst i sekvensen.
  useEffect(() => {
    if (startFasNu !== 'svart' || startKartaRedo != null || startOversiktSattRef.current) return;
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !valtObjekt?.id) return;
    startOversiktSattRef.current = true;
    let andrad = true;
    try {
      const fore = kameraLage(map);
      map.resize();   // centreraPaObjekt resizar med 50 ms fördröjning
      const c = startPosRef.current ?? (valtObjekt.lat != null && valtObjekt.lng != null ? { lat: valtObjekt.lat, lon: valtObjekt.lng } : null);
      map.jumpTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, ...(c ? { center: [c.lon, c.lat] as [number, number], zoom: KORVY_OVERSIKT_ZOOM } : {}) });
      andrad = kameraAndrad(fore, kameraLage(map));
    } catch { /* kameran blir som den är — sekvensen går vidare ändå */ }
    vantaPaGrundkarta(map, {
      andratKamera: andrad,
      maxMs: 2500,   // reserv: 'sourcedata'/'idle' uteblir om rutor hänger → gå vidare ändå
      klart: () => { setStartKartaRedo(Date.now()); markeraStart('kartaRedo'); },
    });
  }, [startFasNu, startKartaRedo, mapLibreReady, valtObjekt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // FLYGNINGEN: kartan har tonat upp (REVEAL_MS) OCH vi har en position (senast känd eller riktig fix) → EN mjuk flyTo ner till maskinen, med
  // körriktning upp (kartBearing) och körvyns baszoom/lutning/padding — exakt det körvyns egen kamera landar i,
  // så följ-effekten tar över utan hopp. startFlygKlar blir true EN gång (sedan är fasen 'flyger').
  useGpsEffekt(gps, () => {
    if (!startFlygKlar || startFlygGjordRef.current) return;
    const map = mapInstanceRef.current;
    const pos = gps.pos() ?? startPosRef.current;   // riktig fix går före den senast kända
    if (!map || !pos) return;   // saknas något nu → effekten kör om när position/karta finns (gps.pos() i deps)
    // Öppnas "Hela trakten" av sig själv ska kartan INTE först flyga ner till maskinen och vrida sig, för att sedan zooma ut till trakten igen
    // (Martin 2026-11-12: "när man börjar trakten flyger kartan lustigt"). Vänta högst 8 s på beslutet (markeringar, kommentarer och kvitton läses; i testfliken tog det ~5 s); vet vi inte då flyger vi som förut.
    const beslut = oversiktKommerRef.current;
    if (beslut === null && Date.now() - (flygVantarSedanRef.current ??= Date.now()) < 8000) return;
    startFlygGjordRef.current = true;   // EN flyTo, även om en GPS-tick landar innan fasen hunnit byta
    if (beslut === 'visa') {
      startKameraAssertGjordRef.current = true;   // ingen inramning på maskinen heller — överblicken ramar in trakten, Börja köra flyger ner
      setStartFlygStart(Date.now() - FLY_MS);      // direkt till 'landat': kameralåset släpps och överblicken öppnas
      markeraStart('flygStart');
      return;
    }
    const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
    korvyZoomRef.current = korvyGrundzoomRef.current;   // närhets-zoomen startar från förarens grundzoom (standard: bas), som körvyns egen setup
    try {
      map.flyTo({
        center: [pos.lon, pos.lat],
        zoom: korvyGrundzoomRef.current,
        pitch: 28,
        bearing: liveKartBearing(),
        padding: { top: topPad, bottom: 0, left: 0, right: 0 },
        duration: FLY_MS,
        essential: true,   // spela flygningen även om OS:et ber om minskad rörelse
      });
    } catch { /* */ }
    setStartFlygStart(Date.now());
    markeraStart('flygStart');
  }, [startFlygKlar, startSekvensNu]); // eslint-disable-line react-hooks/exhaustive-deps

  // Utzoomad utan RIKTIG fix: GPS-pricken DÄMPAD (en gång). Tänds av passiva watchern vid första giltiga fix.
  // (Senast känd position räknas inte — den är inte en fix. Testfliken har en utlagd position → ingen dämpning.)
  useGpsEffekt(gps, () => {
    if (startFasNu !== 'oversikt' || gps.pos() != null || startFixFarskSattRef.current) return;
    startFixFarskSattRef.current = true;
    setGpsFixFarsk(false);
  }, [startFasNu]);
  return { startFasNu, startKameraLasNu, startOverlayAktiv, startMaskinNamn, startM3Kvar, maskinSomTackSvart };
}
