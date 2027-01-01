'use client';
// Plus-menyn och lagerpanelen (steg 4L, flyttat ordagrant ur components/planering/PlannerKarna.tsx): lagerlistan (Lager-menyn och "Alla" i plusraden), plusradens katalog,
// dockan, Symboler/Rita & mät/Lager-flikarna och trycken på plusraden. Sidan äger allt tillstånd och skickar in det; hooken har ingen egen databas- eller nätåtkomst.
import React, { useRef } from 'react';
import { STRAK_FARG, UTE_FARG } from '../sparStil';
import { SymbolIkon } from '../../components/SymbolIkon';
import { KORVY_SKYDDSLAGER, skyddslagerSynligt } from '../korvySkyddslager';
import { TJOCKLEKAR } from '../korsparTjocklek';
import { KARTLAGEN, type Kartlage } from '../korvyKartlage';
import { objektHuvudtyp } from '../objektPlats';
import { vaxlaSkotarHogar } from '../skotarHogar';
import { type ArkData, type HallSvar, type LagerGrupp, type LagerRad, type PlusPostVy, type RitaKort, type SymbolKategori } from '../../components/planering/PlusRad';
import { type FlikId, redigeringTillState } from '../plusArk';
import { lagerBild, linjeYta, prickYta, sparYta, tonadYta } from '../lagerForhandsbild';
import { HOG_PRICK_FARG, HOG_VISA } from '../skotarHogarKvar';
import { PRICK_LAGER_ID, prickarSynliga } from '../miljokrav';
import { MAT_NAMN, MAX_FASTA, type PlusPost, RITA_NAMN, arDockPost, aterstallDocka, beraknaRad, fastaPost, nyckelTillPost, postNyckel } from '../plusRad';
import { basvagYta } from '../basvag';
import { FARG } from '../design/tokens';
import { ritadStatusText } from './useRitadKarta';
import { bakgrundReglage, overlayReglage } from '../lagerOpacitet';
import { PLANSPAR_LAGER, planSparPa, vaxlaPlanSpar } from '../planSparLager';
import { LAGER_UTAN_RAD, lagerUtanDubbletter, wmsLayerGroups } from '@/lib/mapLayers';
import { getIconDef } from '@/lib/marker-icons';

export function usePlusMeny(p: any) {
  const { aktiveraKompass, andrasRoll, avslutaPagaendeLage, avvikelseFlodeRef, foraresKarta, geoKategorier, geoTyper, hogVisa, hogarPa, hyttRoll, kartReglage, kartlageVal, korspTj, korvyActive, korvyKompass, langtryckPunkt, lineTypes, linjeRed, mapInstanceRef, mapType, markerTypes, maskinlage, noteraPlus, overlays, placeraSymbol, plusArkStart, plusRadOppen, plusRadRef, plusRadState, prickLage, renderIcon, ritadStatus, serialGpsAktiv, setActiveCategory, setAppDialog, setHogStreck, setHogVisa, setKorForslagNej, setKorLage, setLangtryckPunkt, setMapType, setMenuOpen, setOmradeRitning, setOverlays, setPlusArkStart, setPlusRadOppen, setSelectedSymbol, setSkotarFardigOppet, setSubMenu, setVisibleLayers, setVisibleLines, setVisibleZones, skotarKorvy, skotarLass, skotarLassAktiv, skyddSlackta, smalSkarm, startaFigur, stoppaKompass, symbolCategories, symbolNamn, testlage, uppdateraPlusRad, valtObjekt, vaxlaSkyddslager, visibleLayers, visibleLines, visibleZones, zoneTypes } = p;
  // ── LAGER: EN lista för Lager-menyn och för "Alla" i plusraden ──
  // Körvyns skyddslager har sitt eget läge (tända från start, släckta per objekt); allt annat är `overlays` som förut.
  const arKorvySkydd = (id: string): boolean => korvyActive && KORVY_SKYDDSLAGER.has(id);
  const lagerPa = (id: string): boolean => (arKorvySkydd(id) ? skyddslagerSynligt(id, skyddSlackta) : id === PRICK_LAGER_ID ? prickarSynliga(overlays) : !!overlays[id]);
  const vaxlaLager = (id: string) => { if (arKorvySkydd(id)) { vaxlaSkyddslager(id); return; } setOverlays((prev: any) => ({ ...prev, [id]: id === PRICK_LAGER_ID ? !prickarSynliga(prev) : !prev[id] })); };
  const overlayLista: { id: string; name: string; desc: string; enabled: boolean }[] = [
    { id: 'vidaKartbild', name: 'VIDA-kartbild', desc: 'Traktdirektivets kartbild', enabled: true },
    // Trakt-geometri (envz) — datadrivna: visas BARA när lagret faktiskt har data.
    // Traktdelar har ingen knapp — de är alltid tända (kontexten för allt annat).
    ...(geoTyper.has('hänsynsyta') ? [{ id: 'hansyn', name: 'Hänsynsytor – Vida', desc: 'Hänsynsytor att spara', enabled: true }] : []),
    ...(geoKategorier.has('nyckelbiotop') ? [{ id: 'traktNyckelbiotop', name: 'Nyckelbiotoper på trakten', desc: 'Ytorna som följde med trakten', enabled: true }] : []),
    ...((geoTyper.has('linje') || geoTyper.has('punkt')) ? [{ id: 'korFara', name: 'Kör & fara', desc: 'Basväg, avlägg, larm & kraftledning', enabled: true }] : []),
    { id: 'sks_markfuktighet', name: 'Markfuktighet', desc: 'SLU via Skogsstyrelsen', enabled: true },
    // EN rad som styr ALLT fastighetsgräns: Vidas rågång (vektor) när Vida levererat fastighetsytor, annars Lantmäteriets gräns i samma vita stil. Släckt = vanlig karta.
    { id: 'fastighetsgrans', name: 'Fastighetsgränser', desc: 'Vita gränser och beteckningar, utanför trakten tonas ned', enabled: true },
    { id: 'sks_diken', name: 'Diken', desc: 'Riktiga diken ur laserskanningen (Skogsstyrelsen)', enabled: true },
    { id: 'hydrografi', name: 'Vattenvägar (beräknade)', desc: 'Var vatten rinner enligt terrängen — inte uppmätta diken (SKS)', enabled: true },
    // Körvyn: högstubbar/evighetsträd som små prickar — eget lager, PÅ som standard (saknad nyckel = på)
    ...(korvyActive ? [{ id: PRICK_LAGER_ID, name: 'Högstubbar och evighetsträd', desc: 'Små symboler på kartan (på som standard)', enabled: true }] : []),
  ];
  const lagerPoster: { id: string; name: string }[] = (() => {
    const sett = new Set<string>();
    const ut: { id: string; name: string }[] = [];
    const lagg = (id: string, name: string) => { if (!sett.has(id)) { sett.add(id); ut.push({ id, name }); } };
    for (const o of overlayLista) if (o.enabled) lagg(o.id, o.name);
    for (const g of wmsLayerGroups) for (const l of g.layers) if (l.meny !== false && !LAGER_UTAN_RAD.has(l.id)) lagg(l.id, l.name);
    lagg('brandrisk', 'Brandrisk');
    return ut;
  })();

  // ── PLUSRADEN: katalog (alla poster), rad, "Alla" ──
  const postFinns = (p: PlusPost): boolean => (p.typ === 'symbol' ? markerTypes.some((m: any) => m.id === p.id) : p.typ === 'lager' ? lagerPoster.some((l: any) => l.id === p.id) : true);
  const hittaPost = (nyckel: string): PlusPost | null => {
    const i = nyckel.indexOf(':');
    if (i <= 0) return null;
    const typ = nyckel.slice(0, i), id = nyckel.slice(i + 1);
    if (typ === 'symbol' || typ === 'lager') { const p = { typ, id } as PlusPost; return postFinns(p) ? p : null; }
    if (typ === 'rita' && (id === 'linje' || id === 'yta')) return { typ, id };
    if (typ === 'matning' && (id === 'strackan' || id === 'yta')) return { typ, id };
    return null;
  };
  const postEtikett = (p: PlusPost): string =>
    p.typ === 'symbol' ? symbolNamn(p.id) : p.typ === 'lager' ? (lagerPoster.find((l) => l.id === p.id)?.name || p.id) : p.typ === 'rita' ? RITA_NAMN[p.id] : MAT_NAMN[p.id];
  const ikonPx = smalSkarm ? 28 : 36;
  const svgIkon = (barn: React.ReactNode) => (
    <svg aria-hidden="true" width={ikonPx} height={ikonPx} viewBox="0 0 24 24" fill="none" stroke={FARG.text} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{barn}</svg>
  );
  const postIkon = (p: PlusPost): React.ReactNode => {
    if (p.typ === 'symbol') {
      return <SymbolIkon typ={p.id} storlek={ikonPx} />;
    }
    if (p.typ === 'lager') return svgIkon(<><path d="M12 3 L2 8 L12 13 L22 8 Z" /><path d="M2 12 L12 17 L22 12" /><path d="M2 16 L12 21 L22 16" /></>);
    if (p.typ === 'rita') return p.id === 'linje' ? svgIkon(<path d="M4 20 C 8 8, 14 18, 20 4" />) : svgIkon(<path d="M5 6 L19 4 L20 18 L6 20 Z" fill={FARG.fyllning} />);
    return p.id === 'strackan'
      ? svgIkon(<><path d="M4 20 L20 4" /><circle cx="4" cy="20" r="2.2" fill={FARG.text} /><circle cx="20" cy="4" r="2.2" fill={FARG.text} /></>)
      : svgIkon(<><path d="M5 6 L19 4 L20 18 L6 20 Z" fill={FARG.fyllning} /><circle cx="5" cy="6" r="2" fill={FARG.text} /><circle cx="19" cy="4" r="2" fill={FARG.text} /><circle cx="20" cy="18" r="2" fill={FARG.text} /><circle cx="6" cy="20" r="2" fill={FARG.text} /></>);
  };
  const arFastNu = (p: PlusPost) => plusRadState.fasta.some((x: any) => postNyckel(x) === postNyckel(p));
  // Dockan: symbolens RIKTIGA färg (samma som ikonen på kartan: grön naturvård, orange kultur, röd fara, lila träd att avverka, annars mörk) + vit glyf.
  const postVy = (p: PlusPost, fast: boolean): PlusPostVy => {
    const dock = p.typ === 'symbol' ? { dockFarg: getIconDef(p.id).bg, dockRing: getIconDef(p.id).outline, dockGlyf: renderIcon(p.id, 30, FARG.text), dockSymbol: (px: number) => <SymbolIkon typ={p.id} storlek={px} /> } : {};
    return { nyckel: postNyckel(p), etikett: postEtikett(p), ikon: postIkon(p), fast, pa: p.typ === 'lager' ? lagerPa(p.id) : undefined, fastbar: arDockPost(p), ...dock };
  };
  // ── PLUS-ARKET: dockan + arkets tre flikar (Symboler · Rita & mät · Lager) — plus = kartan ──
  const stangPlus = () => { setPlusRadOppen(false); setLangtryckPunkt(null); setPlusArkStart(null); };
  const oppnaPlusArk = (flik: FlikId) => { setLangtryckPunkt(null); setPlusArkStart(flik); setPlusRadOppen(true); };

  // SYMBOLER: samma sex kategorier, samma namn och samma ordning som symbolCategories (menyn "Symboler" har alltid använt dem).
  const byggSymbolKategorier = (): SymbolKategori[] => symbolCategories.map((k: any) => ({
    id: k.name, rubrik: k.name,
    poster: k.symbols.map((s: any) => postVy({ typ: 'symbol', id: s.id }, arFastNu({ typ: 'symbol', id: s.id }))),
  }));

  // RITA & MÄT: ALLA ritverktyg bor här och ingen annanstans, SJU rutor: Rita linje, Rita yta, Nytt område, Pilar, Mät sträcka,
  // Mät yta, Spåra med GPS. Linjer-, Zoner- och Mätning-rutorna finns inte: de gjorde samma sak som Rita linje, Rita yta och Mät sträcka/yta.
  // Symboler har sin flik. Rita linje/Rita yta: typlistan öppnas direkt, i körvyn OCH planeringsvyn (typ först, sedan ritning; se
  // trycktPlusPost). Mät sträcka/Mät yta startar mätfiguren (Klar visar talet, inget sparas). Spåra med GPS öppnar GPS-undermenyn (samma startGpsTracking).
  const byggRita = (): RitaKort[] => {
    const alla: RitaKort[] = [
      // AVVIKELSE SOM BEVIS: kameran öppnas i SAMMA tryck (iOS kräver ett riktigt tryck för kameran) — se components/planering/AvvikelseFlode.
      ...(valtObjekt?.id ? [{ id: 'avvikelse', titel: 'Avvikelse', ikon: 'avvikelse' as const, onTryck: () => { avvikelseFlodeRef.current?.oppna(); stangPlus(); avslutaPagaendeLage(); } }] : []),
      { id: 'linje', titel: RITA_NAMN.linje, ikon: 'linje', onTryck: () => trycktPlusPost('rita:linje') },
      { id: 'yta', titel: RITA_NAMN.yta, ikon: 'yta', onTryck: () => trycktPlusPost('rita:yta') },
      // Eget område (ersätter "Spara som › Yta"): samma markering — traktgräns med nummer. Ritmekaniken = tryck hörn, stäng på första hörnet.
      { id: 'omrade', titel: 'Nytt område', ikon: 'omrade', onTryck: () => { stangPlus(); avslutaPagaendeLage(); const map = mapInstanceRef.current; setOmradeRitning(true); if (map) map.easeTo({ pitch: 0, bearing: 0, duration: 400 }); } },
      // Redigera linjer: sudda, förläng, koppla ihop (planeringen — hytten har ingen redigering av linjer). Listen nertill har Rita · Sudda · Förläng · Koppla ihop, Ångra och ✓ Klar.
      ...(korvyActive ? [] : [{ id: 'redigera', titel: 'Redigera linjer', ikon: 'redigera' as const, onTryck: () => { stangPlus(); avslutaPagaendeLage(); linjeRed.oppna('sudda'); const map = mapInstanceRef.current; if (map) map.easeTo({ pitch: 0, bearing: 0, duration: 400 }); } }]),
      // Markera skotat: dra ett brett streck över högarna som är tagna (prickläget, bara när tabellen finns). Ett tryck på en hög gör samma sak för en hög.
      ...(prickLage && hogarPa ? [{ id: 'hogstreck', titel: 'Högar i ett område', ikon: 'stickvag' as const, onTryck: () => { stangPlus(); avslutaPagaendeLage(); setHogStreck(true); } }] : []),
      { id: 'pilar', titel: 'Pilar', ikon: 'pilar', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setActiveCategory('arrows'); setMenuOpen(true); } },
      // Körordning: vägarna i den ordning de ska köras (lib/korordning). Ersätter de handplacerade körriktningspilarna.
      { id: 'korordning', titel: 'Körordning', ikon: 'korordning', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setKorForslagNej(false); setKorLage(true); } },
      { id: 'strackan', titel: MAT_NAMN.strackan, ikon: 'strackan', onTryck: () => trycktPlusPost('matning:strackan') },
      { id: 'matyta', titel: MAT_NAMN.yta, ikon: 'matyta', onTryck: () => trycktPlusPost('matning:yta') },
      { id: 'gps', titel: 'Spåra med GPS', ikon: 'gps', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setActiveCategory('lines'); setSubMenu('gps-lines'); setMenuOpen(true); } },
      // Gallring (snitsla stickvägar) har flyttat hit från objektinfons meny — den är ett ritverktyg. Öppnar samma Gallring-ark som förut.
      { id: 'stickvagar', titel: 'Gallring – snitsla stickvägar', ikon: 'stickvag', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setActiveCategory('gallring'); setMenuOpen(true); } },
    ];
    // På en gallringstrakt är snitslingen det man kom för: den står först (Martin 2026-11-13 hittade den inte sist i listan).
    const gallring = objektHuvudtyp(valtObjekt as any) === 'gallring';
    return gallring ? [...alla.filter((r) => r.id === 'stickvagar'), ...alla.filter((r) => r.id !== 'stickvagar')] : alla;
  };

  // Spårens förhandsfärg = linjens riktiga färg på kartan (lib/sparStil dampatSpar), inte en egen.
  const sparFarg = (art: 'egen' | 'andras'): string => {
    const roll = art === 'egen' ? hyttRoll : andrasRoll;
    return roll ? (roll === 'skotare' ? UTE_FARG : STRAK_FARG) : art === 'egen' ? FARG.gron : FARG.text2;
  };
  // LAGER: samma grupper i samma ordning som den gamla Lager-menyn (Bakgrundskarta, Kompass, Overlay, WMS-grupperna, SMHI, Dina
  // markeringar, Produktionsdata, Zontyper, Linjetyper). Raderna skriver samma state som förut (overlays,
  // visibleLayers, visibleZones, visibleLines, mapType) — det som tvingas i körvyn tvingas av kartans effekter, inte av listan.
  const byggLager = (): LagerGrupp[] => {
    const vaxel = (id: string, namn: string, under: string | undefined, pa: boolean, bild: string, onTryck: () => void): LagerRad => ({ id, namn, under, typ: 'vaxel', pa, bild, onTryck });
    const sla = (id: string) => () => setOverlays((prev: any) => ({ ...prev, [id]: !prev[id] }));
    // Reglaget under ett påslaget överlägg: Kartan syns ↔ Bara lagret, 15–100 steg 5. Startvärde = lagrets eget; sparas per enhet och lager (lib/kartReglage, lib/lagerOpacitet).
    // Produktionshögar, GROT, spår, markeringar och fara har inget reglage (de finns inte i tabellen).
    const medOp = (rad: LagerRad): LagerRad => { const reglage = overlayReglage(rad.id, kartReglage.lagerOp, kartReglage.setLagerOp); return reglage ? { ...rad, reglage } : rad; };
    const g: LagerGrupp[] = [];
    g.push({
      id: 'bakgrundskarta', rubrik: 'Bakgrundskarta',
      rader: ([
        { id: 'lantmateriet', name: 'Karta', desc: 'Lantmäteriet — dämpad' },
        { id: 'satellite', name: 'Flygfoto', desc: 'Lantmäteriet ortofoto 0,5 m' },
        { id: 'terrain', name: 'Topokarta', desc: 'Lantmäteriet — full färg' },
        { id: 'osm', name: 'OpenStreetMap', desc: 'Standardkarta' },
        { id: 'ritad', name: 'Ritad', desc: mapType === 'ritad' ? ritadStatusText(ritadStatus) : 'Skogen ritad ur laserdatan' },
        // Tesla-kartan (Martin 2026-11-06): samma ritade karta i mörk drägt — ett eget val, aldrig standard (lib/ritadKarta/mork).
        { id: 'mork', name: 'Mörk', desc: mapType === 'mork' ? ritadStatusText(ritadStatus) : 'Mörk karta — vägar och det du planerat lyser' },
      ] as const).map((t): LagerRad => ({ id: t.id, namn: t.name, under: t.desc, typ: 'val', pa: mapType === t.id, bild: lagerBild(t.id), onTryck: () => setMapType(t.id),
        // Reglaget under vald bakgrund: Dämpad ↔ Skarp, per bakgrund och per enhet (lib/kartBas, lib/kartReglage).
        reglage: bakgrundReglage(t.id, kartReglage.styrkor, kartReglage.setStyrka) })),
    });
    // Kompassraden finns bara där enhetens kompass kan styra kartan (telefon, surfplatta). På maskindatorn, i maskinläge och i testläget
    // styr GPS-kursen alltid (valjKorvyHeading: serialAktiv slår kompassen) och kartan roterar redan — raden skulle inte göra något.
    if (!(serialGpsAktiv || testlage || maskinlage)) g.push({
      id: 'kompass',
      rader: [vaxel('kompass', 'Kompass',
        korvyKompass === 'aktiv' ? 'På — kartan följer enhetens kompass'
          : korvyKompass === 'nekad' ? 'Nekad — tillåt rörelsesensorer i Inställningar och försök igen'
          : korvyKompass === 'saknas' ? 'Ingen kompass på enheten' : undefined,
        korvyKompass === 'aktiv', lagerBild('kompass'), () => { if (korvyKompass === 'aktiv') stoppaKompass(); else aktiveraKompass(true); })],
    });
    g.push({ id: 'overlay', rubrik: 'Overlay', rader: overlayLista.map((o) => medOp(vaxel(o.id, o.name, o.desc, lagerPa(o.id), lagerBild(o.id), () => { if (o.enabled) vaxlaLager(o.id); }))) });
    // Varje lager står EN gång (Martin 2026-11-12): det som redan har en rad under Overlay får ingen rad till under sin myndighet, och en grupp utan rader ritas inte.
    for (const grp of wmsLayerGroups) {
      const rader = lagerUtanDubbletter(grp.layers, overlayLista.map((o) => o.id));
      if (rader.length === 0) continue;
      g.push({ id: `wms-${grp.group}`, rubrik: grp.group, rader: rader.map((l) => medOp(vaxel(l.id, l.name, l.desc, arKorvySkydd(l.id) ? lagerPa(l.id) : !!(overlays as any)[l.id], lagerBild(l.id, l.color), arKorvySkydd(l.id) ? () => vaxlaLager(l.id) : sla(l.id)))) });
    }
    g.push({ id: 'smhi', rubrik: 'SMHI', rader: [vaxel('brandrisk', 'Brandrisk', 'SMHI prognos, uppdateras dagligen', !!(overlays as any).brandrisk, lagerBild('brandrisk'), sla('brandrisk'))] });
    g.push({
      id: 'markeringar', rubrik: 'Dina markeringar',
      rader: ([['symbols', 'Symboler'], ['lines', 'Linjer'], ['zones', 'Zoner'], ['arrows', 'Pilar']] as const)
        .map(([id, namn]) => vaxel(id, namn, undefined, !!visibleLayers[id], lagerBild(`markeringar-${id}`), () => setVisibleLayers((prev: any) => ({ ...prev, [id]: !prev[id] })))),
    });
    g.push({
      id: 'produktionsdata', rubrik: 'Produktionsdata',
      rader: [
        vaxel('produktionshogar', 'Avverkade stammar', undefined, hogarPa, lagerBild('produktionshogar'), skotarKorvy ? () => setOverlays((prev: any) => vaxlaSkotarHogar(prev)) : sla('produktionshogar')),
        vaxel('grothogar', 'GROT (grenar & toppar)', undefined, !!(overlays as any).grothogar, lagerBild('grothogar'), sla('grothogar')),
        // Körvyn: maskinens eget spår + den andres (lagren hyttspar-*). Planeringen: båda rollernas spår (lagren planspar-*),
        // PÅ från start — bara ett uttryckligt false släcker (Martin 2026-10-29: "vill kunna tända och släcka dom hela tiden").
        ...(korvyActive ? [
          vaxel('mittSpar', 'Mitt spår', undefined, !!(overlays as any).mittSpar, sparYta(sparFarg('egen')), sla('mittSpar')),
          vaxel('andrasSpar', andrasRoll === 'skordare' ? 'Skördarens spår' : 'Skotarens spår', undefined, !!(overlays as any).andrasSpar, sparYta(sparFarg('andras')), sla('andrasSpar')),
          // Förarens val (maskinläget): hur tjocka körspåren ritas, separat för skördarens och skotarens spår. Sparas per maskin; Mellan = som förut.
          ...(foraresKarta ? (['skordare', 'skotare'] as const).map((roll): LagerRad => ({
            id: `spar-tjocklek-${roll}`, namn: roll === 'skordare' ? 'Skördarens spår: tjocklek' : 'Skotarens spår: tjocklek', typ: 'segment',
            segment: { varde: korspTj.tjocklek[roll], alternativ: TJOCKLEKAR.map((t) => ({ id: t.id, namn: t.namn })), onVal: (id) => korspTj.sattRoll(roll, id as any) },
            onTryck: () => {},
          })) : []),
        ] : PLANSPAR_LAGER.map((l) => vaxel(l.id, l.namn, undefined, planSparPa(overlays, l.roll), sparYta(l.roll === 'skotare' ? UTE_FARG : STRAK_FARG),
          () => setOverlays((prev: any) => vaxlaPlanSpar(prev, l.roll))))),
      ],
    });
    // Förarens kartval (maskinläget, körvyn): Följ riktning (standard, som förut) eller Norr uppåt. Inga nya symboler på kartan i något av lägena.
    if (korvyActive && foraresKarta) {
      g.push({
        id: 'kartan-riktning', rubrik: 'Kartan',
        rader: [{
          id: 'kartan-riktning', namn: 'Riktning', typ: 'segment',
          segment: { varde: kartlageVal.lage, alternativ: KARTLAGEN.map((l) => ({ id: l.id, namn: l.namn })), onVal: (id) => kartlageVal.sattLage(id as Kartlage) },
          onTryck: () => {},
        }],
      });
    }
    // Skotarläget och planeringsvyn: vilka högar prickarna visar. Bara när högarna är på. Ett sortiment valt = prickarna får dess färg.
    if ((skotarKorvy || !korvyActive) && hogarPa) {
      g.push({
        id: 'skotar-hogar-visa', rubrik: 'Produktionshögar',
        rader: HOG_VISA.map((h): LagerRad => ({ id: `hogar-visa-${h.id}`, namn: h.namn, typ: 'val', pa: hogVisa === h.id, bild: prickYta(HOG_PRICK_FARG[h.id]), onTryck: () => setHogVisa(h.id) })),
      });
    }
    if (visibleLayers.zones) {
      g.push({ id: 'zontyper', rubrik: 'Zontyper', rader: zoneTypes.map((z: any) => vaxel(z.id, z.name, undefined, visibleZones[z.id] !== false, tonadYta(z.color), () => setVisibleZones((prev: any) => ({ ...prev, [z.id]: prev[z.id] === false })))) });
    }
    if (visibleLayers.lines) {
      g.push({
        id: 'linjetyper', rubrik: 'Linjetyper',
        rader: lineTypes.filter((l: any) => !l.id.includes('sideRoad'))
          .map((l: any) => vaxel(l.id, l.name, l.id === 'mainRoad' ? 'blå/gul · röd · gul · blå' : undefined, visibleLines[l.id] !== false, l.id === 'mainRoad' ? basvagYta() : linjeYta(l.color, l.striped ? l.color2 : undefined), () => setVisibleLines((prev: any) => ({ ...prev, [l.id]: prev[l.id] === false })))),
      });
    }
    if (skotarLassAktiv) {
      g.push({ id: 'skotad-trakt', rubrik: 'Trakten', rader: [{ id: 'registrera-lass', namn: 'Registrera lass', under: 'Där inget avlägg finns – lossar du vid ett avlägg trycker du på Lossa nere vid kartan', typ: 'knapp', onTryck: () => { stangPlus(); skotarLass.registreraLass(); } }, { id: 'lagg-till-lass', namn: 'Lägg till lass i efterhand', under: 'Om du kom på att ett lass inte registrerades', typ: 'knapp', onTryck: () => { stangPlus(); skotarLass.laggTillLass(); } }, { id: 'fardigskotad', namn: 'Trakten färdigskotad', under: skotarLass.avslut ? 'Redan avslutad' : 'Skotat sätts lika med skördat', typ: 'knapp', onTryck: () => { stangPlus(); setSkotarFardigOppet(true); } }] });
    }
    return g;
  };

  const byggPlusRad = (): { poster: PlusPostVy[]; ark: ArkData } => ({
    poster: beraknaRad(plusRadState, postFinns).map((r) => postVy(r.post, r.fast)),
    ark: { symboler: byggSymbolKategorier(), rita: byggRita(), lager: byggLager() },
  });
  // Det PlusRad visar: byggs bara medan plus är öppet; vid stängning ligger det senaste kvar (panelen glider ut med samma innehåll och flik).
  const plusRadSenasteRef = useRef<{ nyckel: string; poster: PlusPostVy[]; ark: ArkData; start: FlikId | null } | null>(null);
  const plusEpokRef = useRef(0);
  const plusForraOppenRef = useRef(false);
  if (plusRadOppen && !plusForraOppenRef.current) plusEpokRef.current += 1;
  plusForraOppenRef.current = plusRadOppen;
  if (plusRadOppen) {
    const { poster, ark } = byggPlusRad();
    plusRadSenasteRef.current = { nyckel: `${plusEpokRef.current}:${plusArkStart ?? 'docka'}`, poster, ark, start: plusArkStart };
  }
  const plusRadVisning = plusRadSenasteRef.current;
  // Klar i Redigera: arbetskopian blir dockans FASTA platser (lib/plusArk.redigeringTillState). Bara symboler som finns kommer med.
  const sparaDockaPlatser = (nycklar: string[]) => {
    const lista = nycklar.map(nyckelTillPost).filter((p): p is PlusPost => !!p && postFinns(p));
    uppdateraPlusRad((s: any) => redigeringTillState(s, lista));
  };

  const fastnaPlusPost = (nyckel: string): HallSvar => {
    const post = hittaPost(nyckel);
    if (!post) return { ok: false, text: 'Hittar inte posten' };
    const r = fastaPost(plusRadRef.current, post);
    if (!r.ok) return { ok: false, text: r.skal === 'full' ? `Dockan är full (${MAX_FASTA}/${MAX_FASTA}) — ta bort en under Redigera först` : r.skal === 'ej-symbol' ? 'Bara symboler går att fästa i dockan' : 'Redan fast i dockan' };
    uppdateraPlusRad(() => r.state);
    return { ok: true, text: 'Fast i dockan' };
  };
  // Återställ (längst ner i Redigera): alla dockans platser automatiska igen. Appens egen dialog frågar först (window.confirm blockeras tyst).
  const aterstallPlusDocka = (klart: () => void) => setAppDialog({
    message: 'Återställ dockan?\nDe sex platserna väljs automatiskt igen, efter vad du använder mest.',
    okLabel: 'Återställ', cancelLabel: 'Avbryt',
    onOk: () => { uppdateraPlusRad((s: any) => aterstallDocka(s)); klart(); },
  });

  // ── PLUSRADENS TRYCK ──
  const trycktPlusPost = (nyckel: string) => {
    const post = hittaPost(nyckel);
    if (!post) return;
    if (post.typ === 'lager') { vaxlaLager(post.id); noteraPlus(post); return; }   // raden stannar öppen — man ser att lagret slog om
    setPlusRadOppen(false);
    avslutaPagaendeLage();
    const punkt = langtryckPunkt;
    setLangtryckPunkt(null);
    if (post.typ === 'symbol') {
      if (punkt) placeraSymbol(post.id, punkt.lat, punkt.lng);   // höll fingret på kartan: symbolen hamnar där fingret var
      else setSelectedSymbol(post.id);                            // annars: smal list "Tryck där … ska stå"
      return;
    }
    noteraPlus(post);
    const yta = post.id === 'yta';
    if (post.typ === 'matning') startaFigur(yta);                                 // Mät sträcka/yta: samma figur och smala rad i körvyn och planeringen (Klar visar talet, inget sparas)
    else if (yta) { setActiveCategory('zones'); setMenuOpen(true); }               // Rita yta: zontyperna, i körvyn och planeringen (typ först, sedan ritning)
    else { setActiveCategory('lines'); setSubMenu('draw-lines'); setMenuOpen(true); }   // Rita linje: linjetyperna direkt, i körvyn och planeringen — inget tomt mellansteg
  };
  return { stangPlus, oppnaPlusArk, byggRita, plusRadVisning, sparaDockaPlatser, fastnaPlusPost, aterstallPlusDocka, trycktPlusPost, ikonPx };
}
