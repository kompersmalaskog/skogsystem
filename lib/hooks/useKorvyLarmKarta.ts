'use client';

// Körvyns larm och maskinpil på kartan (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 3E-2 — bara flytt): fällningscirkeln, larmets ringar, pulsen på det stora
// larmets objekt och maskinens punkt/pil (maskin-source). Effekterna sitter på exakt samma plats i sidans hook-ordning som förut (direkt efter
// useKorvyLagerSynlighet, före useKorvyEtiketter). Inga nya beroenden — beroendelistorna är de gamla; `circlePolygon` och `liveKorvyHeading` är sidans egna stängningar
// och skickas in (de läses vid varje körning, precis som när effekterna låg i sidan).
import { useEffect, useRef } from 'react';
import { useGpsEffekt } from './useGpsLive';
import type { GpsLive } from '../gpsLive';
import type { KorvyLarmUt } from './useKorvyLarm';
import type { FallningUtfall } from '@/lib/larm/fallning';
import { mt, rakna, registreraVaxer } from '@/lib/fart/matt';
import { FALLNING_M } from '@/lib/larm/fallning';
import { FALL_KALLA, fallningCirkelPaint, fallningOrsakData } from '@/lib/larm/fallningKarta';
import { PULS_KALLA, PULS_MAX_MS, andasNu, markeraAndats, pulsData, pulsFas, pulsPaint, type Puls } from '@/lib/larm/pulsKarta';
import { PulsDrivning } from '@/lib/larm/pulsDrivning';
import { fastighetsCirkelPaint } from '@/lib/fastighetsgransKarta';
import { maskinPilLage } from '@/lib/maskinPil';

type MapRef = { current: any };

export function useKorvyLarmKarta(p: {
  mapInstanceRef: MapRef;
  mapLibreReady: boolean;
  gps: GpsLive;
  korvyActive: boolean;
  skotarKorvy: boolean;
  fall: FallningUtfall;
  fgFall: unknown;
  larm: KorvyLarmUt;
  ytaPuls: Puls | null;
  circlePolygon: (lat: number, lon: number, radiusM: number, segments?: number) => [number, number][][];
  liveKorvyHeading: () => number;
  gpsFixFarsk: boolean;
  testlage: unknown;
  gpsKallaTyp: unknown;
  serialGpsAktiv: boolean;
  maskinlage: boolean;
  kartlageEff: unknown;
  kartRoterar: boolean;
  deviceHeading: number;
}) {
  const { mapInstanceRef, mapLibreReady, gps, korvyActive, skotarKorvy, fall, fgFall, larm, ytaPuls, circlePolygon, liveKorvyHeading, gpsFixFarsk, testlage, gpsKallaTyp, serialGpsAktiv, maskinlage, kartlageEff, kartRoterar, deviceHeading } = p;
  // === KÖRVY: fällningscirkeln (30 m runt skördaren) — syns BARA när något skyddsvärt eller en fastighetsgräns ligger inom 30 m, i gruppens färg ===
  // Skotarläget har ingen cirkel. Orsaken (objektet som ger färgen) lyser upp i larm-fall-lagren. Tyst: inget ljud, inget kort.
  useGpsEffekt(gps, mt('fallning', () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const pos = gps.pos() as any;
    try {
      // CIRKELN SYNS BARA NÄR DEN GÄLLER (Martin 2026-11-16): något skyddsvärt (fara, kultur, natur) eller en fastighetsgräns inom 30 m.
      // Förut låg den alltid kvar, svag och vit – en cirkel som alltid är där slutar man se. Bara skördaren (skotaren har ingen).
      const visa = korvyActive && !skotarKorvy && pos && pos.lat != null && pos.lon != null && (!!fall.grupp || !!fgFall);
      const src = map.getSource('gps-radie-source') as any;
      if (src) {
        src.setData(visa
          ? { type: 'FeatureCollection', features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: circlePolygon(pos.lat, pos.lon, FALLNING_M, 48) } }] }
          : { type: 'FeatureCollection', features: [] });
      }
      if (map.getLayer('gps-radie-line')) {
        for (const [k, v] of Object.entries(!fall.grupp && fgFall ? fastighetsCirkelPaint(!!visa) : fallningCirkelPaint(fall, !!visa))) map.setPaintProperty('gps-radie-line', k, v);
      }
      const fsrc = map.getSource(FALL_KALLA) as any;
      if (fsrc) fsrc.setData(fallningOrsakData(fall, !!visa));
    } catch (e) { console.error('[Körvy] fällningscirkel update:', e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [korvyActive, skotarKorvy, mapLibreReady, fall, fgFall]);

  // === KÖRVY: larmets ringar på kartan (gruppens färg) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource('larm-ring-source') as any;
    if (!src) return;
    try {
      src.setData({
        type: 'FeatureCollection',
        features: korvyActive
          ? larm.ringar.filter((r) => r.geometri).map((r) => ({ type: 'Feature' as const, properties: { id: r.id, farg: r.farg, steg: r.steg, grupp: r.grupp, roll: r.roll }, geometry: r.geometri as any }))
          : [],
      });
    } catch (e) { console.error('[Körvy] larm-ring update:', e); }
  }, [larm.ringar, korvyActive, mapLibreReady]);

  // === KÖRVY: pulsen på det stora larmets objekt. Datan (geometrin) skrivs när den ändrats; andningen sköts av kartans övergångar (lib/larm/pulsDrivning: två skrivningar per period, ingen klocka). ===
  const pulsNu = korvyActive ? (larm.puls ?? ytaPuls) : null;
  const pulsSkrivenRef = useRef<{ src: any; sig: string } | null>(null);
  useGpsEffekt(gps, () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource(PULS_KALLA) as any;
    if (!src) return;
    const pos = gps.pos();
    // En linje klipps till sträckan närmast maskinen (ändras med positionen); en yta eller punkt är densamma — den skrivs inte om vid varje position.
    const data = pulsData(pulsNu, pos);
    const sig = JSON.stringify(data);
    const senast = pulsSkrivenRef.current;
    if (senast && senast.src === src && senast.sig === sig) return;
    try { src.setData(data); pulsSkrivenRef.current = { src, sig }; } catch (e) { console.error('[Körvy] larm-puls update:', e); }
  }, [larm.puls, ytaPuls, korvyActive, mapLibreReady]);
  const pulsPa = !!pulsNu;
  const pulsId = pulsNu?.id ?? null;
  // Pulsen andas några sekunder per objekt och står sedan stilla på mitten (lib/larm/pulsKarta PULS_MAX_MS) — en puls som aldrig slutar höll kartan i ständig omritning (H8, N Rimshult).
  // Samma objekt som blir det stora larmets objekt igen inom PULS_OM_MS börjar inte andas om; ett NYTT objekt gör det.
  const andasMinneRef = useRef(new Map<string, number>());
  const pulsPaRef = useRef(false);
  pulsPaRef.current = pulsPa;
  useEffect(() => registreraVaxer('pulsNu', () => (pulsPaRef.current ? 1 : 0)), []);   // mätningen: fanns ett stort larmobjekt just nu (andades det eller stod det stilla?)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !pulsPa || !pulsId) return;
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (minskad || !andasNu(andasMinneRef.current, pulsId, Date.now())) {   // stilla på mitten (som förut vid minskad rörelse: pulsFas ger 0,5)
      for (const [lager, egenskaper] of Object.entries(pulsPaint(pulsFas(Date.now(), true)))) {
        if (!map.getLayer(lager)) continue;
        for (const [k, v] of Object.entries(egenskaper)) { try { map.setPaintProperty(lager, k, v); } catch { /* lagret kan vara på väg bort */ } }
      }
      if (!minskad) rakna('pulsStilla');
      return;
    }
    const drivning = new PulsDrivning(map as any, Date.now, {
      maxMs: PULS_MAX_MS,
      vidStart: () => rakna('pulsStart'),
      vidKlar: (aktivMs, orsak) => { rakna('pulsMs', aktivMs); if (orsak === 'tid') rakna('pulsStilla'); markeraAndats(andasMinneRef.current, pulsId, Date.now(), aktivMs); },
    });
    drivning.start();
    return () => drivning.stop();
  }, [pulsPa, pulsId, mapLibreReady]);

  // === KÖRVY: uppdatera maskin-source (Point + heading) vid varje tick ===
  useGpsEffekt(gps, mt('maskinPunkt', () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !korvyActive) return;
    const pos = gps.pos() as any;
    if (!pos || pos.lat == null || pos.lon == null) return;
    try {
      const src = map.getSource('maskin-source') as any;
      if (!src) return;
      src.setData({
        type: 'FeatureCollection',
        features: [{
          type: 'Feature' as const,
          properties: { heading: liveKorvyHeading(), lage: maskinPilLage({ farsk: gpsFixFarsk || !!testlage, noggrannhetM: testlage ? null : gps.noggrannhet() }) },
          geometry: { type: 'Point' as const, coordinates: [pos.lon, pos.lat] },
        }],
      });
    } catch (e) { console.error('[Körvy] maskin-source update:', e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [korvyActive, mapLibreReady, gpsFixFarsk, testlage, gpsKallaTyp, serialGpsAktiv, maskinlage, kartlageEff, kartRoterar, deviceHeading]);
}
