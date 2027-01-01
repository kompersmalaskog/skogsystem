'use client';

// Körvyns kamera och följ (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 3E-3 — bara flytt): kamerans uppsättning när körvyn öppnas/stängs, närhetskön, följet per GPS-fix,
// "kameran landar rätt", markhöjden, pausen vid drag/nyp/hjul, kompassen (kartan vriden för hand), Centrera och håll in Centrera → Spara den här zoomen, samt
// aterFoljKarta (minikartans "tillbaka till följ"). Hooken anropas där den första effekten stod i sidan — effekternas ordning styr (kön före följet, följet före "landar rätt").
// Inga nya beroenden: beroendelistorna är de gamla. Tillståndet korvyFollowPaused ägs fortfarande av sidan (startsekvensen och fler läser det).
import { useEffect, useRef, useState } from 'react';
import { ZOOM_KVITTO_MS } from '@/lib/korvyZoom';
import { arKartanPaPositionen, centreraKnappSynlig } from '@/lib/centrera';
import { jamkaMarkhojd, MARKHOJD_KONTROLL_MS } from '@/lib/kartaMarkhojd';
import { foljTid } from '@/lib/korvyKurs';
import { hamtaTaktKonfig } from '@/lib/gpsTakt';
import { useGpsEffekt } from '@/lib/hooks/useGpsLive';
import { useHandRotation } from '@/lib/hooks/useHandRotation';
import { mt, rakna } from '@/lib/fart/matt';
import { arPrick } from '@/lib/miljokrav';
import { symbolFarg } from '@/lib/larm/grupper';
import { haversineM } from '@/lib/karta/hjalpare';
import { harXY, type MedXY } from '@/lib/karta/typer';
import { korvyProximityZoom } from '@/lib/karta/korvyKonstanter';

type MapRef = { current: any };
type NextItem = { id: string; type: string; comment?: string; dist: number; color: string; bearing: number };

/** Kamera/följ-blocket ur page.tsx (rad 7463–7710) + aterFoljKarta (rad 8048–8056). */
export function useKorvyKamera(p: { mapInstanceRef: MapRef; mapLibreReady: boolean; gps: any; korvyActive: boolean; skotarKorvy: boolean; foraresKarta: boolean; markers: any[]; svgToLatLon: (x: number, y: number) => { lat: number; lon: number }; bearingTo: (lat1: number, lon1: number, lat2: number, lon2: number) => number; dotPadFrac: () => number; kartlageEff: any; kartRoterar: boolean; liveKartBearing: () => number; korvyFollowPaused: boolean; setKorvyFollowPaused: (v: boolean) => void; korvyZoomRef: MapRef; korvyGrundzoomRef: MapRef; korvyNextItemsRef: { current: NextItem[] }; korvyPrevCameraRef: MapRef; korvyOppenRef: MapRef; sparaKorvyGrundzoom: (zoom: number) => number | null; harGpsPos: boolean; startFasNu: string | null; startKameraLasNu: boolean; startKameraLasRef: MapRef; startKameraAssertGjordRef: MapRef; startFlygGjordRef: MapRef; startPosRef: MapRef; markeraStart: (fas: any) => void }) {
  const { mapInstanceRef, mapLibreReady, gps, korvyActive, skotarKorvy, foraresKarta, markers, svgToLatLon, bearingTo, dotPadFrac, kartlageEff, kartRoterar, liveKartBearing, korvyFollowPaused, setKorvyFollowPaused, korvyZoomRef, korvyGrundzoomRef, korvyNextItemsRef, korvyPrevCameraRef, korvyOppenRef, sparaKorvyGrundzoom, harGpsPos, startFasNu, startKameraLasNu, startKameraLasRef, startKameraAssertGjordRef, startFlygGjordRef, startPosRef, markeraStart } = p;
  // 1) Camera setup när korvyActive togglas: spara nuvarande kamera, sätt 3D-perspektiv. Avsluta → restore.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if (korvyActive) {
      if (!korvyPrevCameraRef.current) {
        const c = map.getCenter();
        korvyPrevCameraRef.current = {
          center: [c.lng, c.lat],
          zoom: map.getZoom(),
          bearing: map.getBearing(),
          pitch: map.getPitch(),
        };
      }
      if (startKameraLasRef.current) return;   // sekvensen äger kameran; assert-effekten lägger körvyns kamera när låset släpps
      const pos = gps.pos() as any;
      // Prick i NEDRE TREDJEDELEN: centrera på FÖRAREN och skjut ner den via padding.top (mest
      // karta framåt, lite bakåt). Byter ut den gamla "50 m bakom"-offseten som satt pricken
      // för högt. Pixel-baserat → sitter kvar när närhets-zoomen varierar.
      const targetCenter: [number, number] = pos && pos.lon != null && pos.lat != null
        ? [pos.lon, pos.lat]
        : [map.getCenter().lng, map.getCenter().lat];
      const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
      korvyZoomRef.current = korvyGrundzoomRef.current;  // starta närhets-zoomen från förarens grundzoom (standard: bas)
      map.easeTo({
        center: targetCenter,
        zoom: korvyGrundzoomRef.current,
        // STEG 1: lätt lutning (~28°) ger "vägen framåt"-känsla utan brant 3D. Platt mark
        // (terräng-exaggeration 1.0, ej 1.8 — se effekten nedan) gör att stenmurar/markeringar
        // inte förvrängs. Heading-up + följande = "det känns som att köra", ej statisk norr-upp.
        pitch: 28,
        bearing: liveKartBearing(),
        padding: { top: topPad, bottom: 0, left: 0, right: 0 },
        duration: 800,
      });
    } else if (korvyPrevCameraRef.current) {
      const prev = korvyPrevCameraRef.current;
      // Nollställ padding (körvy satte top-padding för lågt sittande prick) → planeringsvyn opåverkad.
      map.easeTo({ center: prev.center, zoom: prev.zoom, bearing: prev.bearing, pitch: prev.pitch, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 });
      korvyPrevCameraRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, mapLibreReady]);

  // 7) (flyttad före följ-effekten: kön måste vara räknad för DENNA fix när kameran zoomar) Beräkna nästa-kö (3 närmaste markeringar inom 300m, alla riktningar) + nollställ vid avsluta. Kön styr bara kamerans närhets-zoom;
  //    larmet (kort, ljud, ringar) ligger i lib/larm och useKorvyLarm (effekt 8 nedan).
  useGpsEffekt(gps, () => {
    if (!korvyActive) {
      korvyNextItemsRef.current = [];
      return;
    }
    const pos = gps.pos();
    if (!pos || pos.lat == null || pos.lon == null) { korvyNextItemsRef.current = []; return; }
    // Skotarläget använder en annan producent (stråk + autopanel) — skördarens markör-kö tystas
    // helt (tom kö ⇒ nästa-panelen + akutvarningen visas inte, och zoomen ligger på baszoom).
    if (skotarKorvy) { korvyNextItemsRef.current = []; return; }
    const symbolMarkers = markers.filter((m): m is MedXY => harXY(m) && !!m.isMarker && !arPrick(m.type));   // högstubbe/evighetsträd = prickar, inget proximitetskort
    const items: NextItem[] = [];
    for (const m of symbolMarkers) {
      const ll = svgToLatLon(m.x, m.y);
      const dist = haversineM(pos.lat, pos.lon, ll.lat, ll.lon);
      if (dist > 300) continue; // kö-fönster — alla riktningar nu (var ±90°)
      const brg = bearingTo(pos.lat, pos.lon, ll.lat, ll.lon);
      items.push({
        id: String(m.id),
        type: m.type || 'default',
        comment: m.comment,
        dist: Math.round(dist),
        color: symbolFarg(m.type),
        bearing: brg,
      });
    }
    items.sort((a, b) => a.dist - b.dist);
    korvyNextItemsRef.current = items.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, markers, skotarKorvy]);

  // 2) GPS-following + heading när korvyActive (mjuk easing per uppdatering, behåll offset)
  const foljForraRef = useRef<number>(0);
  const foljFixRef = useRef<number | null>(null);   // vilken fix (gps.fixAt) som senast fick kameran att röra sig
  const foljMinMsRef = useRef<number>(hamtaTaktKonfig().intervallMs);
  useGpsEffekt(gps, mt('folj', () => {
    if (!korvyActive) return;
    // Har föraren dragit i kartan pausas följet tills centrera-knappen trycks (gäller alla körvyer).
    if (korvyFollowPaused) return;
    // Startsekvensen äger kameran (svart → översikt → EN flyTo). Utan det här låset anropar följet easeTo vid
    // VARJE GPS-tick och avbryter översikten/flygningen. Låset släpps vid landning → effekten kör om direkt
    // (startKameraLasNu i deps) och följet tar över från exakt där flygningen landade — inget hopp.
    if (startKameraLasNu) return;
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const pos = gps.pos() as any;
    if (!pos || pos.lon == null || pos.lat == null) return;
    const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
    // Närhets-zoom: glid mot närmaste hindret (korvyNextItems[0], förar-avstånd). Lerp (0.35)
    // mot mål-zoomen → mjuk glidning som dämpar GPS-jitter så zoomen aldrig studsar runt en tröskel.
    const rawZoom = korvyProximityZoom(korvyNextItemsRef.current[0]?.dist ?? null, korvyGrundzoomRef.current);
    korvyZoomRef.current += (rawZoom - korvyZoomRef.current) * 0.35;
    const nuMs = Date.now();
    // Kameran får aldrig starta en NY animation oftare än GPS-taktens intervall (lib/gpsTakt) — varje easeTo avbryter den förra och startar om från mitten av rörelsen.
    // Grinden i fix-hanteringen ger redan högst ~2 fixar i sekunden; det här är säkerhetsnätet för fixar som kommer in på andra vägar. En NY fix (annan tid än förra följet) som kommer
    // för tidigt hoppas över — nästa behandlade fix tar kameran dit; en omkörning av samma fix (ändrade beroenden, Centrera) följer alltid direkt.
    const fixNu = gps.fixAt();
    if (fixNu !== foljFixRef.current && foljForraRef.current && nuMs - foljForraRef.current < foljMinMsRef.current) { rakna('foljHoppad'); return; }
    foljFixRef.current = fixNu;
    rakna('foljAnimation');
    map.easeTo({
      center: [pos.lon, pos.lat],   // pricken centreras; padding.top skjuter ner den i nedre tredjedelen
      bearing: liveKartBearing(),
      zoom: korvyZoomRef.current,
      padding: { top: topPad, bottom: 0, left: 0, right: 0 },
      // LUGN GLIDNING (lib/korvyKurs foljTid): kartan glider lika länge som det gått sedan förra punkten, i jämn fart. Förut 500 ms med
      // in- och utbromsning per punkt – en punkt i sekunden gav då ryck: flytta, stå, flytta, stå.
      duration: foljTid(foljForraRef.current ? nuMs - foljForraRef.current : null),
      easing: (t: number) => t,
    });
    foljForraRef.current = nuMs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [korvyActive, korvyFollowPaused, startKameraLasNu, kartlageEff, kartRoterar]);

  // KAMERAN LANDAR RÄTT. När sekvensen släpper kameralåset (landat — eller klar utan att flygningen hunnit) lägger vi EN gång
  // körvyns egen inramning: maskinens position, baszoom, lutning 28°, körriktning upp, körvy-padding. Följ-effekten rättar annars bara
  // kameran vid nästa GPS-tick — en stillastående position (testfliken) får aldrig någon, så kameran fastnade i det sista som rört den
  // (översiktens pitch 0, eller en zoom-ut). Deklarerad EFTER följ-effekten: i samma commit körs den sist och vinner.
  useGpsEffekt(gps, () => {
    if (startFasNu === 'landat') markeraStart('landat');
    if ((startFasNu !== 'landat' && startFasNu !== 'klar') || startKameraAssertGjordRef.current) return;
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !korvyActive || korvyFollowPaused) return;   // har föraren redan dragit rör vi inte kameran
    const pos = gps.pos() ?? startPosRef.current;
    if (!pos) return;
    startKameraAssertGjordRef.current = true;
    korvyZoomRef.current = korvyGrundzoomRef.current;
    const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
    try {
      map.easeTo({
        center: [pos.lon, pos.lat], zoom: korvyGrundzoomRef.current, pitch: 28, bearing: liveKartBearing(),
        padding: { top: topPad, bottom: 0, left: 0, right: 0 },
        duration: startFlygGjordRef.current ? 0 : 800,   // flygningen landade → samma ram, ingen synlig rörelse; annars mjuk inflygning
      });
    } catch { /* */ }
  }, [startFasNu, mapLibreReady, korvyActive, korvyFollowPaused]); // eslint-disable-line react-hooks/exhaustive-deps

  // MARKHÖJD i 3D-terräng (lib/kartaMarkhojd): MapLibre fryser kamerans centerhöjd under en animation och släpper den inte om
  // höjddata (DEM) kommer EFTER animationen → pricken hamnar markhöjden × sin(lutning) för högt (Hålabäck: 25 % i st.f. 70 %).
  // Rätta när kameran står still — aldrig mitt i en animation (jumpTo avbryter den) och inte medan sekvensen äger kameran.
  // Händelserna idle/moveend räcker INTE: i skördarflödet (objektlistan → körvy, ingen startsekvens) kom aldrig någon idle efter att
  // höjddatan laddats (0 idle på 6 s i testselen) → pricken stod kvar på 54 %. Därför även en billig kontroll var MARKHOJD_KONTROLL_MS:e ms (700)
  // (en uppslagning; gör inget så länge centerhöjden stämmer).
  // GÄLLER ALLTID, inte bara körvyn (2026-11-11): i planeringsvyn och när föraren dragit kartan (följet pausat) stod centerhöjden kvar på 0 m
  // (Vashult: marken 163 m, pitch 50°) → symbolerna ritades ~130 px ovanför sin plats medan trycket (unproject) träffade rätt plats. Man såg
  // symbolen på ett ställe och fick ytans kort när man tryckte på den. jamkaMarkhojd rör bara höjden och aldrig en kamera som rör sig.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const jamka = () => { if (!startKameraLasRef.current) jamkaMarkhojd(map); };
    map.on('idle', jamka);
    map.on('moveend', jamka);
    const iv = setInterval(jamka, MARKHOJD_KONTROLL_MS);
    jamka();
    return () => { clearInterval(iv); try { map.off('idle', jamka); map.off('moveend', jamka); } catch { /* */ } };
  }, [mapLibreReady]);

  // KÖRVY: fingret/musen drar kartan → pausa auto-följet ('dragstart' med originalEvent = äkta gest, inte vår easeTo).
  // Bunden en gång; dörrvaktar på korvyOppenRef (render-skriven). Följet återupptas av centrera-knappen och när körvyn stängs.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const onDrag = (e: any) => { if (korvyOppenRef.current && e && e.originalEvent) setKorvyFollowPaused(true); };
    map.on('dragstart', onDrag);
    // Nyp och hjul pausar följet på samma sätt som drag (zoomen är tillfällig tills föraren trycker Centrera). Nyp bär originalEvent redan på 'zoomstart', men
    // HJULET först på de följande 'zoom'-bilderna (uppmätt i MapLibre 5: movestart/zoomstart saknar originalEvent vid hjul, zoom-bilderna har det) — därför båda.
    map.on('zoomstart', onDrag);
    map.on('zoom', onDrag);
    return () => { try { map.off('dragstart', onDrag); map.off('zoomstart', onDrag); map.off('zoom', onDrag); } catch { /* */ } };
  }, [mapLibreReady]);
  useEffect(() => { if (!korvyActive) setKorvyFollowPaused(false); }, [korvyActive]);
  // Kompassen (kartan vriden för hand, lib/hooks/useHandRotation): försvinner när kartan sätts tillbaka — av kompassen själv, av Centrera, av "Spara den här zoomen" och när körvyn stängs.
  const hand = useHandRotation(() => mapInstanceRef.current, mapLibreReady, korvyActive && foraresKarta, () => setKorvyFollowPaused(true));
  const slappHandRotation = hand.slapp;
  const kompassTryck = () => {
    const map = mapInstanceRef.current;
    slappHandRotation();
    if (map) { try { map.easeTo({ bearing: liveKartBearing(), duration: 400 }); } catch { /* kartan är borta */ } }
  };

  // === CENTRERA-KNAPPEN (EN komponent, lib/centrera) ===
  // PLANERINGSVYN: "kartan står inte på positionen" = positionens skärmpunkt ligger > CENTRERA_PX från kartans mitt. Räknas vid
  // varje kartrörelse ('move') och varje positionsändring — så knappen syns så fort man drar och försvinner när kartan nått positionen.
  // KÖRVYN använder i stället korvyFollowPaused (dold så länge kartan följer maskinen).
  const [kartaFranPosition, setKartaFranPosition] = useState(false);
  useGpsEffekt(gps, () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const berakna = () => { const p = gps.pos(); setKartaFranPosition(!!p && !arKartanPaPositionen(map, p)); };
    berakna();
    map.on('move', berakna);
    map.on('resize', berakna);
    return () => { try { map.off('move', berakna); map.off('resize', berakna); } catch { /* */ } };
  }, [mapLibreReady]);
  const centreraSynlig = centreraKnappSynlig({ korvy: korvyActive, harPosition: harGpsPos, foljningPausad: korvyFollowPaused, kartaFranPosition });
  const centreraTryck = () => {
    const map = mapInstanceRef.current;
    const pos = gps.pos();
    if (!map || !pos) return;
    if (navigator.vibrate) navigator.vibrate(15);
    if (korvyActive) {
      // Körvyn: följningen igen — recentrera direkt på maskinen med förarens SPARADE zoom (grundzoomen, plus närhets-tillägget om något är nära),
      // riktning och padding, sedan tar följ-effekten över. All zoom och allt drag i körvyn är tillfälligt; det som gäller är det han sparat.
      setKorvyFollowPaused(false);
      slappHandRotation();   // Centrera sätter tillbaka riktningen (easeTo nedan) → kompassen har gjort sitt
      const zoom = korvyProximityZoom(korvyNextItemsRef.current[0]?.dist ?? null, korvyGrundzoomRef.current);
      korvyZoomRef.current = zoom;   // följet fortsätter från exakt den här zoomen (inget hopp vid nästa GPS-punkt)
      const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
      map.easeTo({ center: [pos.lon, pos.lat], zoom, bearing: liveKartBearing(), padding: { top: topPad, bottom: 0, left: 0, right: 0 }, duration: 500 });
    } else {
      // Planeringen: centrera EN gång (ingen följning) — kartan står då på positionen och knappen döljs av sig själv.
      map.flyTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
    }
  };

  // === Håll in Centrera → "Spara den här zoomen" (lib/korvyZoom). Valet stängs av ett tryck utanför (inget sparas) och av att följet återupptas. ===
  const [zoomValOppen, setZoomValOppen] = useState(false);
  const [zoomKvitto, setZoomKvitto] = useState(false);
  useEffect(() => { if (!korvyActive || !centreraSynlig) setZoomValOppen(false); }, [korvyActive, centreraSynlig]);
  useEffect(() => { if (!korvyActive) setZoomKvitto(false); }, [korvyActive]);
  useEffect(() => {
    if (!zoomKvitto) return;
    const t = setTimeout(() => setZoomKvitto(false), ZOOM_KVITTO_MS);
    return () => clearTimeout(t);
  }, [zoomKvitto]);
  const sparaZoomNu = () => {
    setZoomValOppen(false);
    const map = mapInstanceRef.current;
    if (!map) return;
    const z = sparaKorvyGrundzoom(map.getZoom());   // aktuell zoom blir den nya grundzoomen
    if (z == null) return;
    korvyZoomRef.current = z;
    setKorvyFollowPaused(false);   // kartan centreras på maskinen på den nya nivån, följet tar över
    slappHandRotation();
    const pos = gps.pos();
    if (pos) {
      const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
      map.easeTo({ center: [pos.lon, pos.lat], zoom: z, bearing: liveKartBearing(), padding: { top: topPad, bottom: 0, left: 0, right: 0 }, duration: 500 });
    }
    if (navigator.vibrate) navigator.vibrate(15);
    setZoomKvitto(true);
  };

  const aterFoljKarta = () => {
    const map = mapInstanceRef.current;
    const pos = gps.pos();
    if (!map || !pos) return;
    setKorvyFollowPaused(false);
    const zoom = korvyProximityZoom(korvyNextItemsRef.current[0]?.dist ?? null, korvyGrundzoomRef.current);
    korvyZoomRef.current = zoom;
    map.easeTo({ center: [pos.lon, pos.lat], zoom, bearing: liveKartBearing(), padding: { top: (map.getContainer()?.clientHeight || 800) * dotPadFrac(), bottom: 0, left: 0, right: 0 }, duration: 500 });
  };
  return { hand, kompassTryck, centreraSynlig, centreraTryck, zoomValOppen, setZoomValOppen, zoomKvitto, sparaZoomNu, aterFoljKarta };
}
