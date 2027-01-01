'use client';

// Skotarlägets avläggs-kartlager (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4B — bara flytt).
// Avläggen på kartan i skotarläget: vita rutor med numret i, vald får en ring (lib/skotarLass/avlaggKarta). De gamla avläggssymbolerna (Vidas punkt och egna
// markeringar) göms med filter medan skotarläget är aktivt — rutorna tar över som synlig symbol OCH träffyta (56 px). Kortets innehåll är oförändrat.
// Tre effekter i samma ordning som i sidan: (1) lagren läggs till/tas bort, (2) källans data följer avläggen och valt avlägg, (3) tryck på ett avlägg öppnar kortet.
// Tillståndet (skotarValtAvlagg m.fl.) och refarna ägs fortfarande av sidan — andra delar läser dem. "Ringen släcks"-effekten ligger kvar i sidan.
import { useEffect, useRef } from 'react';
import { avlaggFeatures, laggTillAvlaggslager, taBortAvlaggslager } from '@/lib/skotarLass/avlaggKarta';
import { visaNummer as visaAvlaggNummer } from '@/lib/skotarLass/avlagg';
import { byggTraktKort, ytaNyckel } from '@/lib/traktGeometri';

type Ref = { current: any };

export function useAvlaggKarta(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; skotarLassAktiv: boolean; korvyBasKarta: any;
  avlagg: any; skotarValtAvlagg: string | null; traktGeo: any;
  skotningDrawingRef: Ref; omradeRitningRef: Ref; hornEditActiveRef: Ref; korvyFigurAktivRef: Ref; selectedSymbolRef: Ref; plusRadOppenRef: Ref; ritlageRef: Ref; featureClickedRef: Ref; anteckningarRef: Ref;
  setSkotarValtAvlagg: (v: string | null) => void; setMarkerMenuOpen: (v: any) => void; setTraktInfo: (v: any) => void; setTraktKortNyckel: (v: any) => void; setTraktKortVida: (v: any) => void;
  setAnteckningUtkast: (v: string) => void; setAnteckningSkrivlage: (v: boolean) => void; setTraktKortSvepY: (v: number) => void;
}) {
  const { mapInstanceRef, mapLibreReady, skotarLassAktiv, korvyBasKarta, avlagg, skotarValtAvlagg, traktGeo,
    skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, ritlageRef, featureClickedRef, anteckningarRef,
    setSkotarValtAvlagg, setMarkerMenuOpen, setTraktInfo, setTraktKortNyckel, setTraktKortVida, setAnteckningUtkast, setAnteckningSkrivlage, setTraktKortSvepY } = p;
  const skotarOrigFilterRef = useRef<Record<string, any>>({});
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !skotarLassAktiv) return;
    try { skotarOrigFilterRef.current = laggTillAvlaggslager(map); } catch (e) { console.error('[Skotarlass] avläggslager:', e); }
    return () => {
      try { taBortAvlaggslager(map, skotarOrigFilterRef.current); skotarOrigFilterRef.current = {}; } catch { /* kartan är borta */ }
    };
  }, [skotarLassAktiv, mapLibreReady, korvyBasKarta]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !skotarLassAktiv) return;
    const src = map.getSource('skotar-avlagg-source') as any;
    if (!src) return;
    src.setData(avlaggFeatures(avlagg, skotarValtAvlagg));
  }, [skotarLassAktiv, mapLibreReady, korvyBasKarta, avlagg, skotarValtAvlagg]);
  // Tryck på ett avlägg: Vidas öppnar sitt vanliga trakt-kort (samma innehåll som förut), egna sitt markörkort — med "skotat hit" överst.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !skotarLassAktiv) return;
    const onKlick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current || ritlageRef.current) return;
      const id = String(e.features?.[0]?.properties?.id ?? '');
      if (!id) return;
      featureClickedRef.current = true;
      setSkotarValtAvlagg(id);
      if (id.startsWith('egen:')) { setMarkerMenuOpen(Number(id.slice(5)) as any); return; }
      const nr = id.slice(5);
      const f = (traktGeo?.features ?? []).find((x: any) => x?.properties?._typ === 'punkt' && visaAvlaggNummer(String(x.properties.EXTRA_LABE ?? x.properties.LOPNR ?? '')) === nr);
      if (!f) return;
      const props: any = f.properties || {};
      const nyckel = ytaNyckel(props);
      featureClickedRef.current = true;
      setTraktInfo(byggTraktKort(props));
      setTraktKortNyckel(nyckel);
      setTraktKortVida(null);
      setAnteckningUtkast(nyckel ? (anteckningarRef.current[nyckel]?.text || '') : '');
      setAnteckningSkrivlage(false);
      setTraktKortSvepY(0);
    };
    map.on('click', 'skotar-avlagg-hit', onKlick);
    return () => { try { map.off('click', 'skotar-avlagg-hit', onKlick); } catch { /* */ } };
  }, [skotarLassAktiv, mapLibreReady, korvyBasKarta, traktGeo]);
}
