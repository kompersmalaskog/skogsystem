'use client';
// Körordningen på kartan (steg 4C, flyttat ordagrant ur components/planering/PlannerKarna.tsx): nu-vägens täckning, källan kor-source (siffror, "m kvar", fasta pilar),
// klockan som flyttar de glidande pilarna (KorPilAnim) och "vägen blir grå av sig själv" när maskinen kört den.
// Sidan äger markeringarna, kartan och GPS-butiken och skickar in dem; hooken har ingen egen databas- eller nätåtkomst utöver den sparfunktion sidan ger.
import { useEffect, useMemo, useRef } from 'react';
import { korPunkter, KOR_KALLA } from '../korordningKarta';
import { KorPilAnim } from '../korPilAnim';
import { PIL_ANIM, medKor, nyTackning, laggTillFix, tackningStatus, ordnade, type KorVag, type Tackning, type LngLat as KorLngLat } from '../korordning';
import { useGpsEffekt } from './useGpsLive';

type Ref<T = any> = { current: T };
export interface KorordningKartaIn {
  mapInstanceRef: Ref; mapLibreReady: boolean; korvyActive: boolean; korVagar: KorVag[]; objektSaknarPosition: boolean;
  gps: any; testlageAktivRef: Ref<boolean>; markersRef: Ref<any[]>;
  setMarkers: (f: (prev: any[]) => any[]) => void; saveMarkerToDb: (m: any) => void;
}

export function useKorordningKarta(p: KorordningKartaIn): void {
  const { mapInstanceRef, mapLibreReady, korvyActive, korVagar, objektSaknarPosition, gps, testlageAktivRef, markersRef, setMarkers, saveMarkerToDb } = p;
  // === KÖRORDNING på kartan (lib/korordning, lib/korordningKarta) ===
  // Planeringen: siffra och fast pil på varje väg som ingår. Körvyn: bara NU (vita pilar som glider lugnt i körriktningen + "85 m kvar") och NÄSTA (siffran).
  const korTackningRef = useRef<{ id: string; nyckel: string; t: Tackning; prev: KorLngLat | null } | null>(null);
  const korTackning = (v: KorVag): Tackning => {
    const nyckel = `${v.coords.length}:${v.coords[0]}:${v.coords[v.coords.length - 1]}`;
    const cur = korTackningRef.current;
    if (cur && cur.id === v.id && cur.nyckel === nyckel) return cur.t;
    const t = nyTackning(v.coords);
    korTackningRef.current = { id: v.id, nyckel, t, prev: null };
    return t;
  };
  // Nu-vägen (körvyn): den väg i ordningen som inte är körd. Nyckeln ändras bara när vägen byts eller dess form ändras — inte när maskinen rör sig.
  const korNuVag = useMemo(() => (korvyActive ? ordnade(korVagar).find((v) => !v.klar) : undefined), [korVagar, korvyActive]);
  const korNuRef = useRef(korNuVag);
  korNuRef.current = korNuVag;
  const korNuNyckel = korNuVag ? `${korNuVag.id}|${korNuVag.bak ? 1 : 0}|${korNuVag.coords.length}|${korNuVag.coords[0]}|${korNuVag.coords[korNuVag.coords.length - 1]}` : '';
  // Det som står stilla i kor-source (siffror, "m kvar", planeringens fasta pilar). Skrivs bara när det faktiskt blivit något annat — förut skrevs det om vid varje GPS-position.
  const korStatiskSkrivenRef = useRef<{ src: any; sig: string } | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource(KOR_KALLA) as any;
    if (!src) return;
    const lage = korvyActive ? 'korvy' : 'planering';
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nu = korvyActive ? ordnade(korVagar).find((v) => !v.klar) : undefined;
    const animerad = !!nu && !minskad;   // pilarna på nu-vägen glider i kor-pil-source (effekten nedan); annars (planering, minskad rörelse) står de fasta här
    const tackning = nu ? korTackning(nu) : null;
    const data = objektSaknarPosition ? { type: 'FeatureCollection', features: [] } : korPunkter({ vagar: korVagar, lage, tMs: 0, statisk: minskad, tackning, animeradePilar: animerad });
    const sig = JSON.stringify(data);
    const senast = korStatiskSkrivenRef.current;
    if (senast && senast.src === src && senast.sig === sig) return;
    try { src.setData(data); korStatiskSkrivenRef.current = { src, sig }; } catch { /* källan är på väg bort */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korVagar, korvyActive, mapLibreReady, objektSaknarPosition]);
  // Klockan som flyttar pilarna (var PIL_ANIM.TICK_MS): bara feature-state, ingen ny data. Hör till nu-vägen — startar om bara när den byts.
  useEffect(() => {
    const map = mapInstanceRef.current;
    const nu = korNuRef.current;
    if (!map || !mapLibreReady || !korvyActive || !nu || objektSaknarPosition) return;
    if (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const anim = new KorPilAnim(map as any, { id: nu.id, coords: nu.coords, bak: nu.bak });
    if (!anim.start(Date.now())) return;
    const iv = setInterval(() => anim.tickFram(Date.now()), PIL_ANIM.TICK_MS);
    return () => { clearInterval(iv); anim.stop(); };
  }, [korNuNyckel, korvyActive, mapLibreReady, objektSaknarPosition]);

  // Vägen blir grå av sig själv när maskinen kört den (ingen knapp): varje GPS-punkt läggs på nu-vägen; när det som återstår är litet sparas `korKlar` på vägen.
  // Aldrig i testläget (admin som maskin: ingenting sparas). Täckningen finns bara i minnet — laddas appen om börjar nu-vägen om, men en körd väg förblir körd.
  useGpsEffekt(gps, () => {
    const pos = gps.pos();
    if (!korvyActive || testlageAktivRef.current || !pos) return;
    const nu = ordnade(korVagar).find((v) => !v.klar);
    if (!nu) return;
    const t = korTackning(nu);
    const cur = korTackningRef.current!;
    const fix: KorLngLat = [pos.lon, pos.lat];
    laggTillFix(t, cur.prev, fix);
    cur.prev = fix;
    const st = tackningStatus(t);
    if (!st.klar || !t.tackt.some(Boolean)) return;
    const m = markersRef.current.find((x) => String(x.id) === nu.id);
    if (!m || m.korKlar) return;
    const nytt = medKor(m, { korKlar: new Date().toISOString() });
    setMarkers((prev: any[]) => prev.map((x) => (String(x.id) === nu.id ? nytt : x)));
    saveMarkerToDb(nytt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, korVagar]);
}
