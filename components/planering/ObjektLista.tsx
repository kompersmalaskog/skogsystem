'use client';

// OBJEKTLISTAN i planeringsvyn — ersätter den gamla "Välj objekt"-sidan. Ett ark nerifrån under 900 px och en panel från höger från 900 px
// (samma regel och samma rörelse som plus-arket: lib/plusArk.plusLage, lib/hooks/useSkarmLage, RORELSE.byte). Ingen egen sida: kartan ligger kvar
// bakom (ingen mörk bakgrund), × / Esc / tryck på kartan stänger.
//
//   Sökfält överst · Här (bara när GPS:en står innanför ett objekts traktgräns) · Skördas · Väntar på skotare (orange) · Skotas · Pågår (utan fas) ·
//   Planerade · Oplanerade · (Martin 2026-11-06: rubriken säger var trakten är — ingen prick, ingen fas-etikett på raden utom under Här)
//   "Avslutade (N)" som en rad längst ner som öppnar dem i samma ark: överst en segmentväxlare med typerna som finns bland avslutade
//   ("Slutavverkning 38 · Gallring 18 · GROT 1", flest förvald), under den objekten av vald typ, senast avslutade först, med "Avslutat 2026-10-05"
//   på raden. Sök söker i alla typer (växlaren göms medan man söker).
//   Grupperna utgår från objekt.status (lib/objektVal) med två undantag från den gamla väljaren: avslutat + skotning kvar ligger under Pågår
//   med etiketten "Skotning kvar" (lib/skotningKvar), och objektet man står i ligger överst under Här. Alla typer visas, även GROT och energiklippning.
//   Raden: namn (fet) och under den typ · källa · m³. Tryck på raden = öppna objektet. Knappen till höger (bil + avstånd) startar navigeringen.
//
// Utan valt objekt (första gången / objektet borttaget) är listan det enda som finns: `kanStangas=false` → ingen ×, inget stängs.
// Ren presentation + datahämtning; vad ett val GÖR (öppna objektet, flytta kartan) avgör sidan.

import { FasSteg, fasStegText } from '@/components/objekt/FasSteg';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { hamtaEnGpsFix } from '@/lib/gpsKalla';
import { AVSTAND, FARG, RADIE, RORELSE, TNUM, TRAFFYTA, TYP, VIKT, medSafeBotten } from '@/lib/design/tokens';
import { PANEL_BREDD_PX, arketTarDraget, dragHojd, valjListdetent, type ListDetent } from '@/lib/plusArk';
import { useSkarmLage } from '@/lib/hooks/useSkarmLage';
import { useVagavstand } from '@/lib/hooks/useVagavstand';
import { oplaneradRadText } from '@/lib/klarTrakt';
import { aktivaTyper, arSkotningKvar, avTyp, avslutadMeta, avslutadeAvTyp, avslutadeTyper, effektivGrupp, fagelKm, fasOrdning, fasSteg, giltigAktivTyp, grupperaObjekt, kmText, maskinRang, radMeta, radMetaUtanTyp, valdAvslutadTyp, type AvslutadTyp, type ListObjekt } from '@/lib/objektVal';
import { arTilldelad, objektTraffPunkt, type KlararTyp } from '@/lib/objektPlats';
import { hamtaSkotningKvar } from '@/lib/skotningKvar';
import { harKoordinat } from '@/lib/navigera';
import { ARK_HOJD_PROCENT, byggPrickar, type KartPrickar } from '@/lib/objektKarta';
import { lasTraktAnalys, listRad } from '@/lib/traktAnalys/markning';
import { GRUPPER } from '@/lib/larm/grupper';

export type ListaObjekt = ListObjekt & Record<string, any>;

export interface ObjektListaProps {
  oppen: boolean;
  /** false = inget objekt är valt och inget finns bakom listan: ingen ×, Esc och tryck utanför stänger inte */
  kanStangas: boolean;
  /** det öppna objektet (markeras i listan) */
  valtId: string | null;
  onValj: (o: ListaObjekt) => void;
  /** km-knappen: samma navigering som objektinfons Vägbeskrivning */
  onNavigera: (o: ListaObjekt) => void;
  onStang: () => void;
  /**
   * Objekten som prickar på kartan bakom listan (lib/objektKarta). Anropas med null när listan är stängd, och med prickarna så fort objekten är
   * lästa (efter skotning-kvar-frågan, så färgerna är rätta redan första gången). Utan den här propen (första gången utan karta) händer inget.
   */
  onPrickar?: (p: KartPrickar | null) => void;
  /**
   * Kartan bakom tar trycken (sidan lyssnar på kartan och stänger/väljer själv): ingen osynlig fångst över kartan, så den går att panorera och
   * zooma medan listan är öppen, och arket är nedre halvan så kartan syns ovanför.
   */
  kartaTryck?: boolean;
  /**
   * Maskinläge (maskindatorn): inom varje grupp står objekt tilldelade DEN HÄR maskinen först (med etiketten "Den här maskinen"), sedan
   * objekt maskinen klarar, sedan övriga — avståndet avgör inom samma rang (lib/objektVal.maskinRang, samma ordning som gamla förarlistan).
   */
  maskin?: { maskinId: string | null; klararTyp: KlararTyp };
}

const GREPP_HOJD_PX = AVSTAND.xl + AVSTAND.xs;   // arkets grepp (samma mått som plus-arkets)
const LAG_HOJD_PX = GREPP_HOJD_PX + AVSTAND.xl + AVSTAND.s;   // lågt läge: greppet + rubrikraden ("Välj objekt") — resten av arket är neddraget
const DRAG_START_PX = 8;                         // kortare än så är det ett tryck på greppet, inte ett drag
const FALLBACK_POS = { lat: 56.40, lng: 14.70 };   // verksamhetens mitt när ingen GPS-fix finns (som den gamla väljaren)

const Kryss = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={FARG.text2} strokeWidth="2.6" strokeLinecap="round"><path d="M6 6 L18 18" /><path d="M18 6 L6 18" /></svg>
);
const Pil = ({ vanster = false }: { vanster?: boolean }) => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={vanster ? FARG.bla : FARG.text3} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d={vanster ? 'M15 6 L9 12 L15 18' : 'M9 6 L15 12 L9 18'} />
  </svg>
);
const Bil = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={FARG.text} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 16 L6.6 11 C6.9 10.1 7.7 9.5 8.6 9.5 H15.4 C16.3 9.5 17.1 10.1 17.4 11 L19 16" /><rect x="3.5" y="16" width="17" height="4" rx="1.5" />
    <circle cx="7.5" cy="18" r="0.6" fill={FARG.text} /><circle cx="16.5" cy="18" r="0.6" fill={FARG.text} />
  </svg>
);

export default function ObjektLista({ oppen, kanStangas, valtId, onValj, onNavigera, onStang, onPrickar, kartaTryck = false, maskin }: ObjektListaProps) {
  const lage = useSkarmLage(oppen);
  const draggbar = kartaTryck && lage === 'ark';
  // Dra var som helst på arket — inte i maskinen (Martin 2026-11-18: "rör inget i maskinen"): där gäller bara greppet, som förut.
  const draHelaArket = draggbar && !maskin;
  const [inne, setInne] = useState(false);
  const [utglidet, setUtglidet] = useState(!oppen);   // monterad stängd (sidan lämnar den monterad) → inget i DOM från början
  const [sok, setSok] = useState('');
  const [visaAvslutade, setVisaAvslutade] = useState(false);
  const [valdTyp, setValdTyp] = useState<AvslutadTyp | null>(null);   // null = den med flest
  const [aktivTyp, setAktivTyp] = useState<AvslutadTyp | null>(null); // aktiva objekt: null = Alla
  const [objekt, setObjekt] = useState<ListaObjekt[]>([]);
  const [laddar, setLaddar] = useState(true);
  const [fel, setFel] = useState(false);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);          // för avstånd: GPS-fix, annars verksamhetens mitt
  const [gpsPos, setGpsPos] = useState<{ lat: number; lng: number } | null>(null);       // bara en riktig, färsk fix — grunden för "Här"
  const [skotKvar, setSkotKvar] = useState<Set<string> | null>(null);                    // null = okänt (ingen markering, ingen gissning)
  const [startad, setStartad] = useState(false);                                      // öppningens nollställning (Avslutade av, ny sökning) är gjord → prickarna får skickas
  const [skotKvarKlar, setSkotKvarKlar] = useState(false);                               // frågan har besvarats (även med fel) minst en gång
  const [geometri, setGeometri] = useState<Map<string, any> | null>(null);               // null = ej laddad → ingen "Här"
  // Telefon: arket öppnas på halv höjd, dras upp till nästan full och ner igen; ett halvt ark som dras ned stängs. Som plus-arket, utom stängningen.
  const [detent, setDetent] = useState<ListDetent>('halv');
  const [dragPx, setDragPx] = useState<number | null>(null);
  const drag = useRef<{ y0: number; h0: number; flyttat: boolean } | null>(null);
  const arkRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stangRef = useRef(onStang);
  stangRef.current = onStang;

  // DRA VAR SOM HELST (telefon): egna touch-lyssnare på hela arket, inte passiva — annars kan rullningen inte hejdas när arket ska följa fingret.
  // Greppet har sina egna pekarhändelser (och fungerar med mus); ett drag som börjar där hoppas över här.
  const lageNu = useRef({ detent, kanStangas });
  lageNu.current = { detent, kanStangas };
  const nyssDraget = useRef(0);
  useEffect(() => {
    const ark = arkRef.current;
    if (!ark || !draHelaArket || !oppen) return;
    let d: { y0: number; x0: number; h0: number; tar: boolean | null; flyttat: boolean } | null = null;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1 || (e.target as HTMLElement | null)?.closest?.('[data-testid="objekt-lista-grepp"]')) { d = null; return; }
      d = { y0: e.touches[0].clientY, x0: e.touches[0].clientX, h0: ark.getBoundingClientRect().height, tar: null, flyttat: false };
    };
    const flytta = (e: TouchEvent) => {
      if (!d || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - d.y0, dx = e.touches[0].clientX - d.x0;
      if (d.tar === null) {
        if (Math.abs(dx) > Math.abs(dy)) { d.tar = false; return; }                       // vågrätt (typraden) → inte vårt
        if (dy === 0) return;
        d.tar = arketTarDraget(lageNu.current.detent, listRef.current?.scrollTop ?? 0, dy);
      }
      if (!d.tar) return;
      if (e.cancelable) e.preventDefault();
      if (Math.abs(dy) > DRAG_START_PX) d.flyttat = true;
      if (d.flyttat) setDragPx(dragHojd(d.h0, dy, window.innerHeight, LAG_HOJD_PX));
    };
    const slut = (e: TouchEvent) => {
      const g = d; d = null;
      if (!g || !g.tar) return;
      setDragPx(null);
      if (!g.flyttat) return;
      nyssDraget.current = Date.now();
      const y = e.changedTouches[0]?.clientY ?? g.y0;
      const nasta = valjListdetent(lageNu.current.detent, y - g.y0, lageNu.current.kanStangas);
      if (nasta === 'stang') stangRef.current(); else setDetent(nasta);
    };
    // Ett drag som slutar på en rad får inte räknas som ett tryck på raden.
    const klick = (e: MouseEvent) => { if (Date.now() - nyssDraget.current < 350) { e.preventDefault(); e.stopPropagation(); } };
    ark.addEventListener('touchstart', start, { passive: true });
    ark.addEventListener('touchmove', flytta, { passive: false });
    ark.addEventListener('touchend', slut);
    ark.addEventListener('touchcancel', slut);
    ark.addEventListener('click', klick, true);
    return () => {
      ark.removeEventListener('touchstart', start); ark.removeEventListener('touchmove', flytta);
      ark.removeEventListener('touchend', slut); ark.removeEventListener('touchcancel', slut); ark.removeEventListener('click', klick, true);
    };
  }, [draHelaArket, oppen]);

  // Varje öppning börjar rent: tom sökning, aktiva objekt (inte Avslutade), rörelsen in från kanten.
  useEffect(() => {
    if (!oppen) return;
    setDetent('halv');
    setDragPx(null);
    setSok('');
    setVisaAvslutade(false);
    setValdTyp(null);
    setAktivTyp(null);
    setStartad(true);
    setUtglidet(false);
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (minskad) { setInne(true); return; }
    setInne(false);
    const id = requestAnimationFrame(() => setInne(true));
    return () => cancelAnimationFrame(id);
  }, [oppen]);

  // Utglidningen klar → ta bort ur DOM.
  useEffect(() => {
    if (oppen) return;
    setStartad(false);
    setInne(false);
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setUtglidet(true), minskad ? 0 : RORELSE.byte + 50);
    return () => clearTimeout(t);
  }, [oppen]);

  // Esc stänger (inte ovanpå appens egen bekräftelsedialog, och inte när listan är det enda som finns).
  useEffect(() => {
    if (!oppen || !kanStangas) return;
    const tangent = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) { e.preventDefault(); stangRef.current(); }
    };
    window.addEventListener('keydown', tangent);
    return () => window.removeEventListener('keydown', tangent);
  }, [oppen, kanStangas]);

  // Objekten hämtas vid varje öppning (färsk status); det som redan finns visas under tiden.
  useEffect(() => {
    if (!oppen) return;
    let avbruten = false;
    (async () => {
      const { data, error } = await supabase.from('objekt').select('*').order('namn', { ascending: true });
      if (avbruten) return;
      if (error) { console.error('Objektlistan:', error); setFel(true); }
      else { setObjekt((data as ListaObjekt[]) || []); setFel(false); }
      setLaddar(false);
    })();
    return () => { avbruten = true; };
  }, [oppen]);

  // Skotning kvar (avslutat men virke på backen) och traktgränserna för "Här" — vid varje öppning, ihop med objekten.
  // Fel eller tomt svar = okänt (null), aldrig "inga": objekt_geometri har RLS, så en utgången session ger tomma rader UTAN fel
  // (CLAUDE.md, maskindator-start) — och utan gränser skulle varje objekt falla tillbaka på 300 m-regeln och ge falsk "Här".
  // Läser vyn objekt_traktgrans (bara L_TRAKTDEL, ~70 kB), aldrig hela objekt_geometri (6,4 MB vid varje öppning — 2026-11-05).
  useEffect(() => {
    if (!oppen) return;
    let avbruten = false;
    (async () => {
      const kvar = await hamtaSkotningKvar(supabase);
      if (!avbruten) { setSkotKvar(kvar); setSkotKvarKlar(true); }
      try {
        const { data, error } = await supabase.from('objekt_traktgrans').select('objekt_id, geometri');
        if (avbruten) return;
        if (error || !data || data.length === 0) { setGeometri(null); return; }
        const m = new Map<string, any>();
        for (const g of data as any[]) m.set(g.objekt_id, g.geometri);
        setGeometri(m);
      } catch { if (!avbruten) setGeometri(null); }
    })();
    return () => { avbruten = true; };
  }, [oppen]);

  // Positionen via GPS-källan (delad hub) — aldrig navigator.geolocation direkt (maskindatorn ger IP-position).
  // Avstånden får verksamhetens mitt när fix saknas; "Här" kräver en riktig fix från DEN HÄR öppningen (aldrig en gammal eller en reserv).
  useEffect(() => {
    if (!oppen) return;
    let avbruten = false;
    setGpsPos(null);
    hamtaEnGpsFix(10000).then((fix) => {
      if (avbruten) return;
      if (fix && fix.giltig && fix.lat != null && fix.lng != null) {
        const p = { lat: fix.lat, lng: fix.lng };
        setGpsPos(p);
        setPos(p);
      } else {
        setPos((tidigare) => tidigare ?? FALLBACK_POS);
      }
    });
    return () => { avbruten = true; };
  }, [oppen]);

  // Aktivt = inte avslutat — utom avslutat med skotning kvar, som ligger under Pågår.
  const arAktivt = (o: ListaObjekt) => effektivGrupp(o, skotKvar) !== 'avslutade';

  // Vägavstånd (OSRM) till de närmaste aktiva objekten, ett i taget (lib/hooks/useVagavstand — flyttad oförändrad). Fågelvägen visas med ~ tills vägavståndet kommit.
  const vag = useVagavstand({ aktiv: oppen, pos, objekt, urval: arAktivt, urvalNyckel: skotKvar });

  const avstandKm = (o: ListaObjekt): number | null =>
    vag[o.id] ?? (pos && harKoordinat(o) ? fagelKm(pos.lat, pos.lng, o.lat!, o.lng!) : null);
  // HÄR: riktig fix + laddade traktgränser + träff (objektTraffPunkt, samma som förarlistans gamla grupp). Annars ingen Här.
  const arHar = (o: ListaObjekt): boolean =>
    !!gpsPos && !!geometri && objektTraffPunkt({ ...o, geometri: geometri.get(o.id) ?? null }, gpsPos.lat, gpsPos.lng);
  const maskinId = maskin?.maskinId ?? null;
  const klararTyp = maskin?.klararTyp ?? null;
  const rang = maskin ? (o: ListaObjekt) => maskinRang(o, maskinId, klararTyp) : undefined;
  const grupperAllaTyper = useMemo(
    () => grupperaObjekt(objekt, { sok, avstandKm, skotningKvar: skotKvar, arHar, rang }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avstandKm/arHar/rang läser vag/pos/gpsPos/geometri/maskin som är med
    [objekt, sok, vag, pos, gpsPos, geometri, skotKvar, maskinId, klararTyp],
  );
  const sokar = sok.trim() !== '';
  // Kartan följer inte sökfältet (prickarna hoppar inte för varje tecken): samma uppdelning utan sökfiltret, därför en egen.
  const grupperUtanSokAllaTyper = useMemo(
    () => grupperaObjekt(objekt, { sok: '', avstandKm, skotningKvar: skotKvar, arHar, rang }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- som ovan
    [objekt, vag, pos, gpsPos, geometri, skotKvar, maskinId, klararTyp],
  );
  // Typväljaren för de aktiva (lib/objektVal.aktivaTyper): räknas utan sökningen så knapparna inte försvinner medan man skriver.
  const aktivaTyperLista = aktivaTyper([...grupperUtanSokAllaTyper.har, ...grupperUtanSokAllaTyper.pagar, ...grupperUtanSokAllaTyper.planerade, ...grupperUtanSokAllaTyper.oplanerade]);
  const aktivTypGiltig = giltigAktivTyp(aktivaTyperLista, aktivTyp);
  const medTyp = <G extends { har: ListaObjekt[]; pagar: ListaObjekt[]; planerade: ListaObjekt[]; oplanerade: ListaObjekt[] }>(g: G): G =>
    aktivTypGiltig ? { ...g, har: avTyp(g.har, aktivTypGiltig), pagar: avTyp(g.pagar, aktivTypGiltig), planerade: avTyp(g.planerade, aktivTypGiltig), oplanerade: avTyp(g.oplanerade, aktivTypGiltig) } : g;
  const grupper = medTyp(grupperAllaTyper);
  const grupperUtanSok = medTyp(grupperUtanSokAllaTyper);
  const avslutadeTyperLista = avslutadeTyper(grupper.avslutade);
  const valdAvslutad = valdAvslutadTyp(grupper.avslutade, valdTyp);
  const avslutadeVald = avslutadeAvTyp(grupper.avslutade, valdAvslutad);
  const finnsNagot = objekt.length > 0;
  const aktivaAntal = grupper.har.length + grupper.pagar.length + grupper.planerade.length + grupper.oplanerade.length;

  // Prickarna på kartan: aktiva objekt (Här/Pågår/Planerade), eller bara den valda typen när Avslutade-vyn är öppen. Skickas när objekten är lästa.
  const onPrickarRef = useRef(onPrickar);
  onPrickarRef.current = onPrickar;
  // Avslutade-vyn: prickarna är det listan visar — vald typ, eller alla typer när man söker (sök söker i alla typer).
  const avslutadeIListan = sokar ? grupper.avslutade : avslutadeAvTyp(grupperUtanSok.avslutade, valdAvslutadTyp(grupperUtanSok.avslutade, valdTyp));
  const kartNyckel = visaAvslutade ? (sokar ? 'avslutade:sok' : `avslutade:${valdAvslutadTyp(grupperUtanSok.avslutade, valdTyp) ?? '-'}`) : aktivTypGiltig ? `aktiva:${aktivTypGiltig}` : 'aktiva';
  const kartPrickar = useMemo(
    () => byggPrickar(grupperUtanSok, avslutadeIListan, skotKvar, visaAvslutade),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avslutadeIListan härleds ur grupper/grupperUtanSok/valdTyp/sokar som är med
    [grupperUtanSokAllaTyper, aktivTypGiltig, grupper.avslutade, sokar, skotKvar, valdTyp, visaAvslutade],
  );
  const prickarKlara = oppen && startad && !laddar && skotKvarKlar;
  const sigRef = useRef('');                                   // senast skickade prickar — vägavstånden som trillar in ändrar inte prickarna, och då skickas inget
  const objektRef = useRef(objekt);
  objektRef.current = objekt;
  const valjRef = useRef(onValj);
  valjRef.current = onValj;
  useEffect(() => {
    const cb = onPrickarRef.current;
    if (!cb) return;
    if (!prickarKlara) { if (sigRef.current !== '') { sigRef.current = ''; cb(null); } return; }
    const sig = `${kartNyckel}|${kartPrickar.map((p) => `${p.id}:${p.farg}:${p.har ? 1 : 0}:${p.lat}:${p.lng}:${p.namn}`).sort().join(',')}`;
    if (sig === sigRef.current) return;
    sigRef.current = sig;
    cb({ prickar: kartPrickar, nyckel: kartNyckel, valj: (id) => { const o = objektRef.current.find((x) => x.id === id); if (o) valjRef.current(o); } });
  }, [prickarKlara, kartPrickar, kartNyckel]);
  // Stängd (eller avmonterad): kartan ska inte ha kvar prickar.
  useEffect(() => () => { sigRef.current = ''; onPrickarRef.current?.(null); }, []);

  // Hooks är klara — nu får vi returnera tidigt. Stängd och utglidet = ingenting i DOM.
  if (!oppen && utglidet) return null;

  const glidInne = oppen && inne;
  const rad = (o: ListaObjekt, avslutadVy?: 'utanTyp' | 'medTyp') => {
    // Stegen Skörd och Skotning (objekt.fas, timjobbet) — raden säger själv hur långt trakten kommit.
    // Avslutat men skotning kvar = skördat klart, skotningen orange.
    const kvar = !avslutadVy && arSkotningKvar(o, skotKvar);
    const steg = kvar
      ? (fasSteg({ fas: 'vantar_skotare', typ: o.typ, status: 'pagaende' }) ?? []).map((x) => (x.id === 'skot' ? { ...x, text: 'Skotning kvar' } : x))
      : fasSteg(o);
    // Oplanerad = ingen har tryckt Klar för maskin: orange "N kvar" (eller ärligt "Inte klarplanerad" när kortet aldrig öppnats). Syns, spärrar aldrig.
    const planEtikett = !steg && (o.status ?? '').trim().toLowerCase() === 'oplanerad' ? oplaneradRadText(o.klar_kvar_antal) : null;   // med steg står det i planeringssteget
    const egen = !!maskin && !avslutadVy && arTilldelad({ skordare_maskin_id: o.skordare_maskin_id, skotare_maskin_id: o.skotare_maskin_id }, maskinId);   // maskinläge: tilldelat den här maskinen
    const meta = avslutadVy ? avslutadMeta(o, avslutadVy === 'medTyp') : steg ? null : aktivTypGiltig ? radMetaUtanTyp(o) : radMeta(o);   // med steg flyttar volymen in i trakten
    // Traktanalysen (servern, lib/traktAnalys): HÖGST en rad, bara när något finns — fossil åker, vattenskydd eller "Ej kontrollerad".
    const mark = avslutadVy ? null : listRad(lasTraktAnalys({ trakt_analys: o.trakt_analys }));
    const km = avstandKm(o);
    const arVag = vag[o.id] != null;
    const kmTxt = kmText(km, !arVag);
    const nav = harKoordinat(o);
    const aktuell = o.id === valtId;
    return (
      <div
        key={o.id}
        role="button"
        tabIndex={0}
        data-testid={`objekt-rad-${o.id}`}
        aria-current={aktuell ? 'true' : undefined}
        aria-label={`${o.namn ?? 'Objekt'}${meta ? `, ${meta}` : ''}${egen ? ', den här maskinen' : ''}${steg && steg.length ? `, ${fasStegText(steg)}` : ''}${planEtikett ? `, ${planEtikett}` : ''}${mark ? `, ${mark.text}` : ''}`}
        onClick={() => onValj(o)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onValj(o); } }}
        className="press-row"
        style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, minHeight: TRAFFYTA.primar + AVSTAND.l, padding: `${AVSTAND.s}px ${AVSTAND.l}px`, cursor: 'pointer',
          borderBottom: `1px solid ${FARG.linje}`, background: aktuell ? FARG.tonad : 'transparent' }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', ...TYP.listtitel, color: FARG.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.namn ?? 'Namnlöst objekt'}</span>
          {(meta || planEtikett || egen) && (
            <span style={{ display: 'block', ...TYP.meta, color: FARG.text2, overflowWrap: 'anywhere', ...TNUM }}>   {/* radbryts hellre än klipper volymen */}
              {meta}
              {egen && (
                <span data-testid={`objekt-egen-maskin-${o.id}`}
                  style={{ display: 'inline-block', marginLeft: meta ? AVSTAND.s : 0, padding: `0 ${AVSTAND.s}px`, borderRadius: RADIE.rad, background: FARG.fyllning, color: FARG.text, fontWeight: VIKT.halvfet }}>
                  Den här maskinen
                </span>
              )}
              {planEtikett && (
                <span data-testid={`objekt-oplanerad-${o.id}`}
                  style={{ display: 'inline-block', marginLeft: meta ? AVSTAND.s : 0, padding: `0 ${AVSTAND.s}px`, borderRadius: RADIE.rad, background: FARG.fyllning, color: FARG.orange, fontWeight: VIKT.halvfet }}>
                  {planEtikett}
                </span>
              )}
            </span>
          )}
          {steg && steg.length > 0 && <FasSteg steg={steg} testId={`objekt-steg-${o.id}`} kvarSkot={kvar} />}
          {mark && (
            <span data-testid={`objekt-trakt-${o.id}`} data-kategori={mark.kategori ?? 'ej'}
              style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, ...TYP.meta, color: mark.kategori ? FARG.text2 : FARG.text3 }}>
              {mark.kategori && (
                <span aria-hidden="true" style={{ width: AVSTAND.s, height: AVSTAND.s, borderRadius: RADIE.cirkel, flexShrink: 0,
                  background: mark.kategori === 'vattenskydd' ? GRUPPER.blott.farg : mark.kategori === 'skydd' ? GRUPPER.natur.farg : GRUPPER.kultur.farg }} />
              )}
              {mark.text}
            </span>
          )}
        </span>
        {nav && kmTxt && (
          <button
            type="button"
            data-testid={`objekt-km-${o.id}`}
            aria-label={`Vägbeskrivning till ${o.namn ?? 'objektet'}, ${kmTxt}`}
            onClick={(e) => { e.stopPropagation(); onNavigera(o); }}
            onKeyDown={(e) => e.stopPropagation()}
            style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, flexShrink: 0, minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.m}px`, border: 'none', borderRadius: RADIE.knapp,
              background: FARG.fyllning, color: FARG.text, fontFamily: 'inherit', cursor: 'pointer', ...TYP.meta, fontWeight: 600, ...TNUM, touchAction: 'manipulation' }}
          >
            <Bil />{kmTxt}
          </button>
        )}
      </div>
    );
  };

  const gruppRubrik = (id: string, txt: string, orange = false) => (
    <div data-testid={`objekt-grupp-${id}`} style={{ ...TYP.micro, color: orange ? FARG.orange : FARG.text2, padding: `${AVSTAND.l}px ${AVSTAND.l}px ${AVSTAND.s}px` }}>{txt}</div>
  );

  const tomText = laddar && !finnsNagot ? 'Hämtar objekt…'
    : fel && !finnsNagot ? 'Listan gick inte att hämta. Kontrollera nätet och öppna den igen.'
    : !finnsNagot ? 'Inga objekt ännu. De dyker upp här när Vida levererat dem eller när du startat ett jobb.'
    : null;

  const rubrik = (
    <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: AVSTAND.s, padding: `0 ${AVSTAND.l}px ${AVSTAND.s}px` }}>
      {visaAvslutade && (
        <button type="button" aria-label="Tillbaka till listan" data-testid="objekt-lista-tillbaka" onClick={() => setVisaAvslutade(false)}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: TRAFFYTA.min, height: TRAFFYTA.min, marginLeft: -AVSTAND.s, border: 'none', background: 'none', cursor: 'pointer' }}><Pil vanster /></button>
      )}
      <h2 style={{ flex: 1, margin: 0, ...TYP.rubrik, color: FARG.text }}>{visaAvslutade ? 'Avslutade' : 'Välj objekt'}</h2>
      {/* ÖVERBLICK (2026-12-05): allt som är inlagt per månad och maskin, utan karta — en länk, aldrig i maskinen. */}
      {!visaAvslutade && !maskin && (
        <a href="/oversikt?overblick=1" data-testid="objekt-lista-overblick"
          style={{ display: 'flex', alignItems: 'center', minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.xs}px`, ...TYP.meta, color: FARG.bla, textDecoration: 'none', whiteSpace: 'nowrap' }}>Överblick ›</a>
      )}
      {kanStangas && (
        <button type="button" aria-label="Stäng" data-testid="objekt-lista-stang" onClick={onStang}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: TRAFFYTA.min, height: TRAFFYTA.min, borderRadius: RADIE.cirkel, border: 'none', background: FARG.upphojt, cursor: 'pointer' }}><Kryss /></button>
      )}
    </div>
  );

  const innehall = (
    <>
      {rubrik}
      <div style={{ flexShrink: 0, padding: `0 ${AVSTAND.l}px ${AVSTAND.s}px` }}>
        <input
          type="search"
          inputMode="search"
          data-testid="objekt-lista-sok"
          aria-label="Sök objekt"
          placeholder="Sök objekt"
          value={sok}
          onChange={(e) => setSok(e.target.value)}
          style={{ width: '100%', boxSizing: 'border-box', minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.m}px`, border: 'none', borderRadius: RADIE.rad, background: FARG.upphojt, color: FARG.text, fontFamily: 'inherit', ...TYP.text, outline: 'none' }}
        />
      </div>
      {!visaAvslutade && aktivaTyperLista.length > 0 && (
        <div role="radiogroup" aria-label="Typ av objekt" data-testid="aktiva-typvaxlare"
          style={{ flexShrink: 0, display: 'flex', gap: AVSTAND.xs, margin: `0 ${AVSTAND.l}px ${AVSTAND.s}px`, padding: AVSTAND.xs, borderRadius: RADIE.rad, background: FARG.upphojt, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {[{ typ: null as AvslutadTyp | null, etikett: 'Alla', antal: null as number | null }, ...aktivaTyperLista].map((t) => {
            const vald = t.typ === aktivTypGiltig;
            return (
              <button key={t.typ ?? 'alla'} type="button" role="radio" aria-checked={vald} data-testid={`aktiva-typ-${t.typ ?? 'alla'}`} onClick={() => setAktivTyp(t.typ)}
                style={{ flex: '1 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, minHeight: TRAFFYTA.min - AVSTAND.s, padding: `0 ${AVSTAND.m}px`, border: 'none', borderRadius: RADIE.rad - AVSTAND.xs / 2,
                  background: vald ? FARG.fyllning : 'transparent', color: vald ? FARG.text : FARG.text2, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap', ...TYP.meta, fontWeight: vald ? VIKT.halvfet : VIKT.normal, touchAction: 'manipulation' }}>
                {t.etikett}{t.antal != null && <span style={TNUM}>{t.antal}</span>}
              </button>
            );
          })}
        </div>
      )}
      {visaAvslutade && !sokar && avslutadeTyperLista.length > 0 && (
        <div role="radiogroup" aria-label="Typ av avslutade objekt" data-testid="avslutade-typvaxlare"
          style={{ flexShrink: 0, display: 'flex', gap: AVSTAND.xs, margin: `0 ${AVSTAND.l}px ${AVSTAND.s}px`, padding: AVSTAND.xs, borderRadius: RADIE.rad, background: FARG.upphojt, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {avslutadeTyperLista.map((t) => {
            const vald = t.typ === valdAvslutad;
            return (
              <button key={t.typ} type="button" role="radio" aria-checked={vald} data-testid={`avslutade-typ-${t.typ}`} onClick={() => setValdTyp(t.typ)}
                style={{ flex: '1 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, minHeight: TRAFFYTA.min - AVSTAND.s, padding: `0 ${AVSTAND.m}px`, border: 'none', borderRadius: RADIE.rad - AVSTAND.xs / 2,
                  background: vald ? FARG.fyllning : 'transparent', color: vald ? FARG.text : FARG.text2, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap', ...TYP.meta, fontWeight: vald ? VIKT.halvfet : VIKT.normal, touchAction: 'manipulation' }}>
                {t.etikett}<span style={TNUM}>{t.antal}</span>
              </button>
            );
          })}
        </div>
      )}
      <div ref={listRef} data-testid="objekt-lista-innehall" style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', paddingBottom: medSafeBotten(AVSTAND.l),
        // Halvt ark: ett drag var som helst lyfter arket (listan rullar först när arket är uppe).
        touchAction: draHelaArket && detent !== 'hel' ? 'pan-x' : undefined }}>
        {tomText ? (
          <div style={{ ...TYP.meta, color: FARG.text2, textAlign: 'center', padding: `${AVSTAND.xxl}px ${AVSTAND.l}px` }}>{tomText}</div>
        ) : visaAvslutade ? (
          grupper.avslutade.length === 0
            ? <div style={{ ...TYP.meta, color: FARG.text2, textAlign: 'center', padding: `${AVSTAND.xxl}px ${AVSTAND.l}px` }}>{sok.trim() ? `Inget avslutat objekt matchar "${sok.trim()}".` : 'Inga avslutade objekt.'}</div>
            : sokar
              ? grupper.avslutade.map((o) => rad(o, 'medTyp'))                       // sök: alla typer, typen står på raden
              : avslutadeVald.map((o) => rad(o, 'utanTyp'))
        ) : (
          <>
            {grupper.har.length > 0 && <>{gruppRubrik('har', 'Här')}{grupper.har.map((o) => rad(o))}</>}
            {grupper.pagar.length > 0 && <>{gruppRubrik('pagar', `Pågår (${grupper.pagar.length})`)}{[...grupper.pagar].sort((a, b) => fasOrdning({ fas: a.fas }) - fasOrdning({ fas: b.fas })).map((o) => rad(o))}</>}
            {grupper.planerade.length > 0 && <>{gruppRubrik('planerade', `Planerade (${grupper.planerade.length})`)}{grupper.planerade.map((o) => rad(o))}</>}
            {grupper.oplanerade.length > 0 && <>{gruppRubrik('oplanerade', `Oplanerade (${grupper.oplanerade.length})`)}{grupper.oplanerade.map((o) => rad(o))}</>}
            {aktivaAntal === 0 && (
              <div style={{ ...TYP.meta, color: FARG.text2, textAlign: 'center', padding: `${AVSTAND.xl}px ${AVSTAND.l}px` }}>
                {sok.trim() ? `Inget objekt matchar "${sok.trim()}".` : 'Inga aktiva objekt. Avslutade finns längst ner.'}
              </div>
            )}
            {grupper.avslutade.length > 0 && (
              <div
                role="button"
                tabIndex={0}
                data-testid="objekt-lista-avslutade"
                onClick={() => setVisaAvslutade(true)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setVisaAvslutade(true); } }}
                className="press-row"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: TRAFFYTA.primar + AVSTAND.s, padding: `0 ${AVSTAND.l}px`, marginTop: AVSTAND.s, borderTop: `1px solid ${FARG.linje}`, cursor: 'pointer', ...TYP.listtitel, color: FARG.text }}
              >
                <span>Avslutade <span style={{ color: FARG.text2, fontWeight: 400, ...TNUM }}>({grupper.avslutade.length})</span></span>
                <Pil />
              </div>
            )}
          </>
        )}
      </div>
    </>
  );

  const fonsterH = () => (typeof window !== 'undefined' ? window.innerHeight : 800);
  const arkHojd = !kartaTryck ? '85%'
    : dragPx != null ? `${dragPx}px`
    : detent === 'hel' ? `calc(100% - env(safe-area-inset-top, 0px) - ${AVSTAND.s}px)`
    : detent === 'lag' ? `calc(${LAG_HOJD_PX}px + env(safe-area-inset-bottom, 0px))`
    : ARK_HOJD_PROCENT;
  const gripDown = (e: React.PointerEvent) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ }
    drag.current = { y0: e.clientY, h0: arkRef.current?.getBoundingClientRect().height || fonsterH() / 2, flyttat: false };
  };
  const gripMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dy = e.clientY - d.y0;
    if (Math.abs(dy) > DRAG_START_PX) d.flyttat = true;
    if (d.flyttat) setDragPx(dragHojd(d.h0, dy, fonsterH(), LAG_HOJD_PX));
  };
  const gripUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    setDragPx(null);
    if (!d) return;
    if (!d.flyttat) { setDetent(detent === 'halv' ? 'hel' : 'halv'); return; }   // tryck på greppet: halv → hel, hel → halv, lågt → halv
    const nasta = valjListdetent(detent, e.clientY - d.y0, kanStangas);
    if (nasta === 'stang') onStang(); else setDetent(nasta);
  };
  const ram: React.CSSProperties = lage === 'panel'
    ? {
        top: `calc(env(safe-area-inset-top, 0px) + ${AVSTAND.s}px)`, right: AVSTAND.s, bottom: `calc(env(safe-area-inset-bottom, 0px) + ${AVSTAND.s}px)`,
        width: `min(${PANEL_BREDD_PX}px, calc(100vw - ${2 * AVSTAND.s}px))`, paddingTop: AVSTAND.l, borderRadius: RADIE.sheet, border: `1px solid ${FARG.linje}`,
        transform: glidInne ? 'translateX(0)' : `translateX(calc(100% + ${2 * AVSTAND.s}px))`,
      }
    : {
        left: 0, right: 0, bottom: 0, height: arkHojd, maxHeight: '100%', paddingTop: draggbar ? 0 : AVSTAND.l, borderRadius: `${RADIE.sheet}px ${RADIE.sheet}px 0 0`, borderTop: `1px solid ${FARG.linje}`,
        transform: glidInne ? 'translateY(0)' : 'translateY(100%)',
      };
  const minskadRorelse = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const overgang = minskadRorelse ? 'none'
    : dragPx != null ? `transform ${RORELSE.byte}ms ${RORELSE.kurva}`
    : `transform ${RORELSE.byte}ms ${RORELSE.kurva}, height ${RORELSE.sheet}ms ${RORELSE.kurva}`;

  return (
    <>
      {oppen && kanStangas && !kartaTryck && (
        // Bara när kartan INTE tar trycken själv (ett kartläge pågår): en osynlig fångst så trycken inte når ritverktygen under listan. Den stänger inget —
        // listan stängs med ×, Esc eller (telefon) genom att dra ned arket.
        <div data-testid="objekt-lista-bakgrund" style={{ position: 'fixed', inset: 0, zIndex: 640 }} />
      )}
      <div
        role="dialog"
        aria-label="Välj objekt"
        data-testid="objekt-lista"
        data-lage={lage}
        data-oppen={oppen ? '1' : '0'}
        data-detent={draggbar ? detent : undefined}
        aria-hidden={oppen ? undefined : true}
        ref={arkRef}
        onClick={draggbar && detent === 'lag' ? () => setDetent('halv') : undefined}
        style={{ position: 'fixed', zIndex: 650, overflow: draggbar ? 'hidden' : undefined, boxSizing: 'border-box', background: FARG.kort, color: FARG.text, fontFamily: 'inherit', display: 'flex', flexDirection: 'column', overscrollBehavior: 'contain',
          pointerEvents: oppen ? 'auto' : 'none', transition: overgang, ...ram }}
      >
        {draggbar && (
          <button type="button" aria-label={detent === 'hel' ? 'Dra ned listan' : 'Dra upp listan'} data-testid="objekt-lista-grepp"
            onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={() => { drag.current = null; setDragPx(null); }}
            style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: GREPP_HOJD_PX, padding: 0, border: 'none', background: 'transparent', cursor: 'grab', touchAction: 'none' }}>
            <span style={{ width: AVSTAND.xxl + AVSTAND.s, height: AVSTAND.xs, borderRadius: AVSTAND.xs, background: FARG.text3 }} />
          </button>
        )}
        {innehall}
      </div>
    </>
  );
}
