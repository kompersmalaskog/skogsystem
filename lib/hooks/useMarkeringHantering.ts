'use client';

// Markeringshantering: ångra, radera (med kommentarsfrågan, Ångra-kvittot och "Kommentarer utan symbol") och placera symbol
// (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4K-1 — bara flytt). Sidan äger fortfarande tillståndet (markers, history, borttagenKvitto,
// raderaKommentarFraga m.fl. deklareras i sidan där de alltid stått) och skickar in det. TVÅ hooks, anropade där blocken stod, så att hook-ordningen
// i sidan är oförändrad:
//   useMarkeringHantering  (där "=== MARKERING HANTERING ===" stod) = saveToHistory, undo, kommentarsfrågan vid radering, deleteMarker/raderaMarkering/raderaJusterade,
//                          kommentarer utan symbol, och Ångra-raden "Symbol borttagen" (visaBorttagen/angraBorttagen)
//   useSymbolPlacering     (där "PLACERING" stod) = placeraSymbol (EN väg för all symbolplacering, med dubbeltrycksskyddet), odlingsrösen (roseSatta/angraRose)
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { kommentarerForRadering, markerNyckel, type KommentarRaderingsRad } from '../kartkommentar';
import { finnDubblett, foraldralosaKommentarer, markeringUrLogg, raderadTypNamn, type ForaldralosKommentar, type RaderingsLogg } from '../markeringSkydd';
import { aterstallMarkering, borttagenText, BORTTAGEN_MS } from '../borttagenKvitto';
import { ateranslutGrannar } from '../traktTopologi';
import { slutRing } from '../ringEdit';
import { skickaVantandeForst } from '@/lib/markeringSynkKo';
import { loggaHamtning } from '@/lib/hamtning';
import { arAlltidPrick } from '../miljokrav';
import { angraMarkering, kvittoRubrik } from '../snabbMarkering';
import { harXY } from '../karta/typer';
import { nySymbolUtsattning } from '../karta/utsattning';
import { GRIND_TYP } from '../grind';

type Ref = { current: any };

export function useMarkeringHantering(p: {
  markers: any[]; setMarkers: Dispatch<SetStateAction<any[]>>; markersRef: Ref;
  setHistory: Dispatch<SetStateAction<any[][]>>; history: any[][]; setShowUndo: (v: boolean) => void; undoTimeoutRef: Ref;
  valtObjekt: any; kk: any; anteckningarRef: Ref; currentMedarbetare: any; isAdminRiktig: boolean;
  visaHornKvitto: (text: string, ton: 'ok' | 'fel') => void;
  markersLoaded: boolean; markeringarLaddarInte: boolean; markersUppdateradAt: number | null;
  setMarkerMenuOpen: (v: any) => void;
  deleteMarkerFromDb: (id: any) => void; saveMarkerToDb: (m: any) => void;
  raderaYtaData: (nyckel: string) => any; stangTraktKort: () => void;
  traktdelDelarRef: Ref; svgToLatLon: (x: number, y: number) => { lat: number; lon: number }; latLonToSvg: (lat: number, lon: number) => { x: number; y: number };
  borttagenKvitto: { text: string; marker: any } | null; setBorttagenKvitto: (v: { text: string; marker: any } | null) => void; borttagenTimerRef: Ref;
}) {
  const { markers, setMarkers, markersRef, setHistory, history, setShowUndo, undoTimeoutRef, valtObjekt, kk, anteckningarRef, currentMedarbetare, isAdminRiktig,
    visaHornKvitto, markersLoaded, markeringarLaddarInte, markersUppdateradAt, setMarkerMenuOpen, deleteMarkerFromDb, saveMarkerToDb, raderaYtaData, stangTraktKort,
    traktdelDelarRef, svgToLatLon, latLonToSvg, borttagenKvitto, setBorttagenKvitto, borttagenTimerRef } = p;

  const saveToHistory = (prevMarkers: any[]) => {
    setHistory(prev => [...prev.slice(-20), prevMarkers]); // Spara max 20 steg
    setShowUndo(true);
    
    // Göm ångra-knappen efter 5 sek
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    undoTimeoutRef.current = setTimeout(() => setShowUndo(false), 5000);
  };
  
  const undo = () => {
    if (history.length === 0) return;
    const previousState = history[history.length - 1];
    setMarkers(previousState);
    setHistory(prev => prev.slice(0, -1));
    
    // Förläng synligheten
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    if (history.length > 1) {
      undoTimeoutRef.current = setTimeout(() => setShowUndo(false), 5000);
    } else {
      setShowUndo(false);
    }
  };

  // RADERA EN MARKERING SOM HAR EN KOMMENTAR (Martin 2026-11-26, utökad 2026-12-05): fråga först, med kommentarens text synlig ("Den här har en kommentar – radera ändå?"),
  // Avbryt förvalt. Utan kommentar (eller Viktigt-rad) raderas den direkt som förut. `utfor` gör själva raderingen och körs först när man svarat.
  // INGEN KOMMENTAR FÅR BLI FÖRÄLDRALÖS: man väljer Flytta (kommentaren följer med NÄSTA symbol som sätts) eller Ta bort (kommentaren raderas med symbolen). Kan man inte ta bort
  // kommentaren (någon annans) återstår Avbryt och Flytta. Lösa kommentarer som ändå uppstår (äldre, eller en radering från en annan skärm) syns i listan "Kommentarer utan symbol".
  const [raderaKommentarFraga, setRaderaKommentarFraga] = useState<{ rader: KommentarRaderingsRad[]; utfor: () => void; nyckel: string; markerId: string; omrade: boolean } | null>(null);
  const kkRef = useRef(kk); kkRef.current = kk;
  const parkeradKommentarRef = useRef<{ fran: string; objektId: string; sedda: Set<string>; tid: number } | null>(null);
  const kommentarStadRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());   // väntar på att Ångra-tiden går ut innan kommentarerna raderas med symbolen
  const nyckelFor = (marker: any): string => (marker && marker.isLine && marker.lineType === 'boundary' ? `omrade:${marker.id}` : markerNyckel(marker?.id));
  const medKommentarFraga = (marker: any, utfor: () => void) => {
    const id = marker?.id;
    const nyckel = nyckelFor(marker);
    const rader = valtObjekt ? kommentarerForRadering({ rader: kk.rader, nyckel, objektId: String(valtObjekt.id), aldreText: marker?.comment ?? anteckningarRef.current[nyckel]?.text ?? null, minId: currentMedarbetare?.id ?? null, arAdmin: isAdminRiktig }) : [];
    if (rader.length === 0) { utfor(); return; }
    setRaderaKommentarFraga({ rader, utfor, nyckel, markerId: String(id), omrade: nyckel.startsWith('omrade:') });
  };
  // "Radera och ta bort kommentaren": symbolen raderas nu; kommentarerna (kartkommentar-raderna) när Ångra-tiden gått ut — Ångra ger tillbaka symbolen MED kommentaren.
  // Ett område/en traktgräns har ingen Ångra, så där tas kommentarerna bort direkt.
  const raderaMedKommentar = () => {
    const f = raderaKommentarFraga; setRaderaKommentarFraga(null);
    if (!f) return;
    f.utfor();
    const ider = f.rader.filter((r) => !r.aldre).map((r) => r.id);
    const stada = () => { kommentarStadRef.current.delete(f.markerId); for (const id of ider) kkRef.current.radera(id); };
    if (ider.length === 0) return;
    if (f.omrade) { stada(); return; }
    const gammal = kommentarStadRef.current.get(f.markerId); if (gammal) clearTimeout(gammal);
    kommentarStadRef.current.set(f.markerId, setTimeout(stada, BORTTAGEN_MS + 700));
  };
  // Databasen flyttar bara från en markering som INTE finns kvar på servern (kartkommentar_flytta, SQLSTATE 55000): skicka först den lokala kön så raderingen hunnit fram
  // (hooken försöker dessutom igen några gånger om den ändå inte hunnit).
  const flyttaKommentar = async (fran: string, till: string): Promise<number | null> => {
    try { await skickaVantandeForst(8000); } catch { /* kön försöker igen själv */ }
    return kkRef.current.flytta(fran, till);
  };
  // "Radera och flytta": symbolen raderas nu; nästa symbol/linje/yta som sätts HÄR (ny, av oss, efter nu) får kommentarerna via kartkommentar_flytta.
  const raderaOchFlytta = () => {
    const f = raderaKommentarFraga; setRaderaKommentarFraga(null);
    if (!f || !valtObjekt) return;
    f.utfor();
    parkeradKommentarRef.current = { fran: f.nyckel, objektId: String(valtObjekt.id), sedda: new Set((markersRef.current as any[]).map((m: any) => String(m.id))), tid: Date.now() };
    visaHornKvitto('Kommentaren följer med nästa symbol du sätter', 'ok');
  };
  useEffect(() => {
    const p = parkeradKommentarRef.current;
    if (!p) return;
    if (!valtObjekt?.id || String(valtObjekt.id) !== p.objektId) { parkeradKommentarRef.current = null; return; }   // annat objekt: det som är kvar syns i "Kommentarer utan symbol"
    // En NY markering som den här enheten satte efter raderingen (id = tidpunkten den sattes; en markering som kommit från en annan skärm bär andradAv).
    const ny = (markers as any[]).find((m: any) => !p.sedda.has(String(m.id)) && Number(m.id) >= p.tid && !m.andradAv && (m.isMarker || m.isLine || m.isZone || m.isArrow));
    if (!ny) return;
    parkeradKommentarRef.current = null;
    void flyttaKommentar(p.fran, nyckelFor(ny)).then((n) => { if (n && n > 0) visaHornKvitto('Kommentaren följde med', 'ok'); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, valtObjekt?.id]);
  useEffect(() => () => { for (const t of kommentarStadRef.current.values()) clearTimeout(t); }, []);

  // KOMMENTARER UTAN SYMBOL (Martin 2026-12-05): kommentarer på marker:/omrade: vars markering inte finns. Bara planeraren ser listan (raderingsloggen säger vem som raderade).
  // Räknas först när markeringarna är lästa FRÅN SERVERN (markersUppdateradAt) och kommentarerna lästa — annars är allt "föräldralöst" medan något laddas.
  const foraldralosa = useMemo(() => {
    if (!isAdminRiktig || !valtObjekt?.id || !kk.laddad || kk.lasFel || !markersLoaded || markeringarLaddarInte || markersUppdateradAt == null) return [];
    const oid = String(valtObjekt.id);
    return foraldralosaKommentarer(kk.rader.filter((r: any) => r.objekt_id === oid && !r.vantar), new Set((markers as any[]).map((m: any) => String(m.id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminRiktig, valtObjekt?.id, kk.laddad, kk.lasFel, kk.rader, markers, markersLoaded, markeringarLaddarInte, markersUppdateradAt]);
  const [foraldralosOppen, setForaldralosOppen] = useState(false);
  const [foraldralosLogg, setForaldralosLogg] = useState<RaderingsLogg[] | null | 'fel'>(null);
  const foraldralosIds = foraldralosa.map((g) => g.markerId).join(',');
  useEffect(() => {
    if (!foraldralosOppen || !valtObjekt?.id || !foraldralosIds) return;
    let avbruten = false;
    setForaldralosLogg(null);
    fetch(`/api/markeringar/foraldralosa?objekt=${encodeURIComponent(String(valtObjekt.id))}&ids=${encodeURIComponent(foraldralosIds)}`)
      .then((r) => r.json()).then((j) => { if (!avbruten) setForaldralosLogg(j?.ok ? (j.rader as RaderingsLogg[]) : 'fel'); })
      .catch(() => { if (!avbruten) setForaldralosLogg('fel'); });
    return () => { avbruten = true; };
  }, [foraldralosOppen, valtObjekt?.id, foraldralosIds]);
  // Lägg tillbaka symbolen exakt där den satt (raderingsloggens data, samma id): kommentaren hittar den igen. Går som en vanlig ny markering genom kön.
  const aterstallForaldralos = (grupp: ForaldralosKommentar, logg: RaderingsLogg) => {
    const m = markeringUrLogg(logg);
    if (!m) return;
    setMarkers((prev: any[]) => (prev.some((x: any) => String(x.id) === grupp.markerId) ? prev : [...prev, m]));
    visaHornKvitto(`${raderadTypNamn(logg)} återställd`, 'ok');
  };
  const taBortForaldralos = (grupp: ForaldralosKommentar) => { for (const k of grupp.kommentarer) kkRef.current.radera(k.id); };
  const deleteMarker = (id: string | number) => medKommentarFraga((markers as any[]).find((m: any) => m.id === id) ?? { id }, () => raderaMarkering(id));
  const raderaMarkering = (id: string | number) => {
    const marker = markers.find((m: any) => m.id === id);
    saveToHistory([...markers]);
    setMarkers(prev => prev.filter(m => m.id !== id));
    setMarkerMenuOpen(null);
    deleteMarkerFromDb(id);
    // Eget område / traktgräns (boundary) → städa dess yt-data (anteckning + media + storage-filer),
    // nyckel 'omrade:<marker_id>'. Andra markörtyper har ingen yt-nyckel-kopplad data.
    // Ångra-raden gäller alla utom traktgränsen: dess yt-data raderas på riktigt här och kan inte ges tillbaka.
    if (marker && marker.isLine && marker.lineType === 'boundary') raderaYtaData('omrade:' + id);
    else visaBorttagen(marker);
  };

  // Radera justerade traktdelar (boundary med fromVidaTd): bara den här, eller ALLA justerade delar på objektet (tillbaka till Vidas egna delar, som visas igen). Yt-data städas per del.
  const raderaJusterade = (id: string | number, alla: boolean) => {
    const ider = new Set<string>(alla ? (markers as any[]).filter((m: any) => m.isLine && m.lineType === 'boundary' && m.fromVidaTd).map((m: any) => String(m.id)) : [String(id)]);
    // Bara den här delen: grannkopiorna som satt ihop med den längs en sträcka följer med till Vidas original, så grannen och Vidas del fortfarande ligger på SAMMA linje (lib/traktTopologi ateranslutGrannar).
    const andradeGrannar = new Map<string, any>();
    if (!alla) {
      const borta: any = (markers as any[]).find((m: any) => String(m.id) === String(id));
      const vidaDel = borta?.fromVidaTd ? traktdelDelarRef.current?.find((d: any) => d.partKey === String(borta.fromVidaTd)) : null;
      const grannar = (markers as any[]).filter((m: any) => m.isLine && m.lineType === 'boundary' && m.fromVidaTd && String(m.id) !== String(id) && Array.isArray(m.path) && m.path.length >= 3);
      if (borta && vidaDel && grannar.length > 0 && Array.isArray(borta.path) && borta.path.length >= 3) {
        const tillRing = (path: any[]) => path.map((p: any) => { const { lat, lon } = svgToLatLon(p.x, p.y); return [lon, lat] as [number, number]; });
        const ny = ateranslutGrannar(tillRing(borta.path), vidaDel.ringLngLat as [number, number][], grannar.map((g: any) => ({ id: String(g.id), ring: tillRing(g.path) })));
        for (const r of ny) {
          const g = grannar.find((x: any) => String(x.id) === r.id);
          if (g) andradeGrannar.set(r.id, { ...g, path: slutRing(r.ring).map(([lng, lat]) => latLonToSvg(lat, lng)) });
        }
      }
    }
    saveToHistory([...markers]);
    setMarkers((prev: any[]) => prev.filter((m: any) => !ider.has(String(m.id))).map((m: any) => andradeGrannar.get(String(m.id)) || m));
    for (const m of andradeGrannar.values()) saveMarkerToDb(m);
    if (andradeGrannar.size > 0) visaHornKvitto('Grannens kant följer Vidas original', 'ok');
    setMarkerMenuOpen(null);
    for (const m of markers as any[]) if (ider.has(String(m.id))) { deleteMarkerFromDb(m.id); raderaYtaData('omrade:' + m.id); }
    stangTraktKort();
  };

  // Borttagen markering: försvinner direkt, raden nertill ger tillbaka den i 5 s. Raderingen är redan lagd i synkkön (en grav); Ångra lägger markeringen
  // tillbaka i minnet och synken räknar den som NY (graven ersätts). Ett nytt borttag byter ut raden — bara den senaste kan ångras.
  const visaBorttagen = (marker: any) => {
    if (!marker) return;
    if (borttagenTimerRef.current) clearTimeout(borttagenTimerRef.current);
    setBorttagenKvitto({ text: borttagenText(marker), marker });
    borttagenTimerRef.current = setTimeout(() => { setBorttagenKvitto(null); borttagenTimerRef.current = null; }, BORTTAGEN_MS);
  };
  const angraBorttagen = () => {
    const b = borttagenKvitto;
    if (borttagenTimerRef.current) { clearTimeout(borttagenTimerRef.current); borttagenTimerRef.current = null; }
    setBorttagenKvitto(null);
    if (!b) return;
    // Ångra ger tillbaka symbolen MED sin kommentar: kommentarerna som skulle raderas med den raderas inte, och en parkerad flytt avbryts.
    const stadId = String(b.marker?.id);
    const stad = kommentarStadRef.current.get(stadId); if (stad) { clearTimeout(stad); kommentarStadRef.current.delete(stadId); }
    if (parkeradKommentarRef.current?.fran === nyckelFor(b.marker)) parkeradKommentarRef.current = null;
    setMarkers((prev: any[]) => aterstallMarkering(prev, b.marker));
    if (navigator.vibrate) navigator.vibrate(15);
  };

  return {
    saveToHistory, medKommentarFraga, raderaMedKommentar, raderaOchFlytta, flyttaKommentar, deleteMarker, raderaJusterade, visaBorttagen, angraBorttagen,
    foraldralosa, foraldralosOppen, setForaldralosOppen, foraldralosLogg, aterstallForaldralos, taBortForaldralos, raderaKommentarFraga, setRaderaKommentarFraga,
  };
}

export function useSymbolPlacering(p: {
  selectedSymbol: string | null; setSelectedSymbol: (v: string | null) => void; setMarkers: Dispatch<SetStateAction<any[]>>; markers: any[]; markersRef: Ref;
  deleteMarkerFromDb: (id: any) => void; saveToHistory: (prev: any[]) => void;
  latLonToSvg: (lat: number, lon: number) => { x: number; y: number }; svgToLatLon: (x: number, y: number) => { lat: number; lon: number };
  korvyActive: boolean; klarGaller: boolean; visaKvitto: (text: string, ton: 'ok' | 'fel', markerId?: number) => void; symbolNamn: (typ: string) => string;
  korvyEgnaMarkorRef: Ref; startaAvlaggVagkontroll: (markerId: number, lat: number, lon: number) => void;
  klarHook: any; klarFalt: any;
  setInfoMarkagareVed: (v: boolean) => void; setKlarStartMedVed: (v: boolean) => void; setInfoStartVy: (v: any) => void; setTraktOversiktOpen: (v: boolean) => void;
  setAntalPrompt: (v: { markerId: string; type: string } | null) => void; setKodPrompt: (v: string | null) => void; objektListaVal: boolean;
  setRecentSymbols: Dispatch<SetStateAction<string[]>>; klarAterAvlagg: boolean; setKlarAterAvlagg: (v: boolean) => void;
  noteraPlus: (post: any) => void; placeraSymbolRef: Ref;
}) {
  const { selectedSymbol, setSelectedSymbol, setMarkers, markers, markersRef, deleteMarkerFromDb, saveToHistory, latLonToSvg, svgToLatLon, korvyActive, klarGaller, visaKvitto, symbolNamn,
    korvyEgnaMarkorRef, startaAvlaggVagkontroll, klarHook, klarFalt, setInfoMarkagareVed, setKlarStartMedVed, setInfoStartVy, setTraktOversiktOpen, setAntalPrompt, setKodPrompt,
    objektListaVal, setRecentSymbols, klarAterAvlagg, setKlarAterAvlagg, noteraPlus, placeraSymbolRef } = p;

  // ── PLACERING: EN väg för räknarna i pillen, "Vid maskinen", långtryck på kartan och tryck på kartan ──
  // Markören hamnar EXAKT där trycket träffade (inget förskjutet över fingret) och går att dra efteråt. Körvyn: kvitto med Ångra,
  // antal 1. Planeringen: som förut (antal-frågan för evighetsträd/naturhörna/högstubbe).
  const [roseSatta, setRoseSatta] = useState<number[]>([]);
  useEffect(() => { if (!selectedSymbol || !arAlltidPrick(selectedSymbol)) setRoseSatta([]); }, [selectedSymbol]);
  const angraRose = () => {
    const id = roseSatta[roseSatta.length - 1];
    if (id == null) return;
    setRoseSatta((r) => r.slice(0, -1));
    setMarkers((prev: any[]) => angraMarkering(prev, id));
    deleteMarkerFromDb(id);
  };
  // DUBBELTRYCK (Martin 2026-12-05): samma symboltyp på samma punkt (högst 2 m) inom 3 s är EN symbol. Santhe hade sex högstubbar dubbelt eller tredubbelt på exakt samma
  // punkt, satta med sekunders mellanrum från H8 — tryck som registrerades flera gånger när appen frös. Jämförs mot det som är satt (markeringarna) OCH det som nyss
  // sattes men inte hunnit in i listan (senastSattRef): två tryck i samma bildruta ser inte varandras setMarkers.
  const senastSattRef = useRef<{ id: number; type: string; x: number; y: number }[]>([]);
  const placeraSymbol = (typ: string, lat: number, lon: number, osakerM?: number) => {
    const { x, y } = latLonToSvg(lat, lon);
    const nuMs = Date.now();
    senastSattRef.current = senastSattRef.current.filter((m) => nuMs - m.id <= 10_000);
    const dubblett = finnDubblett<any>([...(markersRef.current as any[]), ...senastSattRef.current], { typ, lat, lon }, nuMs,
      (m) => (harXY(m) ? (() => { const ll = svgToLatLon(m.x, m.y); return { lat: ll.lat, lon: ll.lon }; })() : null));
    if (dubblett) {
      loggaHamtning('markering:dubbeltryck', 0, { typ, aldreMs: nuMs - Number(dubblett.id) });
      if (korvyActive || (klarGaller && typ !== 'firewood')) visaKvitto(kvittoRubrik(symbolNamn(typ)), 'ok', Number(dubblett.id));   // samma kvitto, med Ångra på den som redan sattes
      return;
    }
    const id = nuMs;
    senastSattRef.current.push({ id, type: typ, x, y });
    const m: any = nySymbolUtsattning(typ, id, x, y);
    if (!korvyActive) saveToHistory([...markers]);
    setMarkers((prev: any[]) => [...prev, m]);
    korvyEgnaMarkorRef.current.add(String(id));
    if (typ === 'landing') startaAvlaggVagkontroll(id, lat, lon);
    if (typ === 'firewood') {
      // Ved-symbolen satt på kartan: platsen sparas i vedet (föraren ser symbolen), och Klar med trakten? öppnas igen på vedvyn.
      void klarHook.spara({ ved: { ...klarFalt.ved, plats: 'karta', lat, lng: lon, markeringId: String(id) } });
      setInfoMarkagareVed(true);
      setKlarStartMedVed(true);
      setInfoStartVy('klar');
      setTraktOversiktOpen(true);
    }
    if (!korvyActive && m.antal !== undefined) setAntalPrompt({ markerId: String(id), type: typ });
    if (objektListaVal && typ === GRIND_TYP) setKodPrompt(String(id));   // planeraren skriver hänglåskoden när grinden sätts — bara i planeringsläget, aldrig i maskinen
    if (navigator.vibrate) navigator.vibrate(30);
    // Ved-symbolen är ingen verktygssymbol: den ska aldrig hamna bland "senast använda" eller i plusdockan.
    if (typ !== 'firewood') setRecentSymbols((prev: string[]) => [typ, ...prev.filter((s) => s !== typ)].slice(0, 4));
    // Odlingsröse: läget ligger kvar så att man trycker ut alla rösen i rad (avslutas med ✓); ↩ tar bort det senaste.
    if (arAlltidPrick(typ)) setRoseSatta((r) => [...r, id]);
    else setSelectedSymbol(null);
    if (typ === 'landing' && klarAterAvlagg) { setKlarAterAvlagg(false); setInfoStartVy('klar'); setTraktOversiktOpen(true); }
    if (typ !== 'firewood') noteraPlus({ typ: 'symbol', id: typ });
    if (korvyActive || (klarGaller && typ !== 'firewood')) visaKvitto(osakerM ? `${kvittoRubrik(symbolNamn(typ))} · osäker ±${osakerM} m` : kvittoRubrik(symbolNamn(typ)), 'ok', id);
  };
  placeraSymbolRef.current = placeraSymbol;

  return { roseSatta, angraRose, placeraSymbol };
}
