'use client';

// Minikartans koppling mot sidan (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 3E-3 — bara flytt): maskinens id, gränserna minikartan ritar varning mot, useMinikarta-anropet och
// kortPortal (kort ritas i det fönster föraren tittar på). Anropas där blocket stod i sidan.
import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useMinikarta } from '@/lib/hooks/useMinikarta';

type MapRef = { current: any };

/** Minikarta-blocket ur page.tsx (rad 8041–8075, utom aterFoljKarta som bor i useKorvyKamera). */
export function useMinikartaKoppling(p: { testlage: any; enhetMaskinId: string | null; maskinSomParam: string | null; maskinlage: boolean; mapInstanceRef: MapRef; mapLibreReady: boolean; korvyActive: boolean; valtObjekt: any; gps: any; larm: any; traktdelDelar: any[]; markers: any[]; svgToLatLon: (x: number, y: number) => { lat: number; lon: number }; aterFoljKarta: () => void; setMaskinMenyOppen: (v: boolean) => void; stangTraktKort: () => void; setMarkerMenuOpen: (v: any) => void; miniOppenRef: MapRef; miniFonsterOppetRef: MapRef; korspTjEff: any }) {
  const { testlage, enhetMaskinId, maskinSomParam, maskinlage, mapInstanceRef, mapLibreReady, korvyActive, valtObjekt, gps, larm, traktdelDelar, markers, svgToLatLon, aterFoljKarta, setMaskinMenyOppen, stangTraktKort, setMarkerMenuOpen, miniOppenRef, miniFonsterOppetRef, korspTjEff } = p;
  // ── MINIKARTAN (Martin 2026-11-30): ett litet flytande fönster ovanpå Dasa/Opti med DEN RIKTIGA kartan i (lib/minikarta/pipKarta). Bara H8E -26 tills vidare (lib/minikarta/pa).
  // Kartan följer maskinen och går tillbaka till den efter en nypzoom; raden överst är räknarna; kanten blinkar vid fara/kultur/hänsyn/gräns (lib/minikarta/varning).
  const miniMaskinId = testlage?.maskinId ?? enhetMaskinId;
  const miniGranser = useMemo(() => [
    ...traktdelDelar.map((d: any) => d.ringLatLon as { lat: number; lon: number }[]),
    ...markers.filter((m: any) => m.isLine && m.lineType === 'boundary' && m.path?.length > 2).map((m: any) => m.path.map((p: any) => svgToLatLon(p.x, p.y)) as { lat: number; lon: number }[]),
  ], [traktdelDelar, markers]); // eslint-disable-line react-hooks/exhaustive-deps
  const mini = useMinikarta({
    tillatet: !!(maskinlage || maskinSomParam),
    testlage: !!testlage,   // admin som maskin (/maskin?som=): minikartan går att prova som valfri maskin
    maskinId: miniMaskinId,
    karta: () => mapInstanceRef.current,
    mapLibreReady,
    korvyActive: !!(korvyActive && valtObjekt),
    gps,
    larmNu: larm.larmNu,
    granser: miniGranser,
    aterFolj: aterFoljKarta,
    tillStora: () => { setMaskinMenyOppen(false); aterFoljKarta(); },   // kartan flyttades till stora fönstret (knappen i minifönstrets rad)
    borjadeKora: () => { stangTraktKort(); setMarkerMenuOpen(null); },   // kortet i minifönstret skymmer kartan när maskinen rör sig
    flagga: miniOppenRef,
    fonsterOppet: miniFonsterOppetRef,
    tjocklek: korspTjEff,
  });
  // Kort (tryck på en symbol eller yta) ritas i det fönster föraren tittar på: minifönstret när det är öppet, annars som vanligt.
  const kortPortal = (n: import("react").ReactNode): import("react").ReactNode => (mini.kartaIMini && mini.handtag ? createPortal(n, mini.handtag.doc.body) : n);
  return { mini, kortPortal };
}
