'use client';

// PLUS-ARKET ("Alla"), Apple-modell: ett ark som täcker halva skärmen och kan dras upp till hel — kartan syns ovanför. Överst en
// flikväljare (Symboler · Rita & mät · Lager) och ett kryss. Redigera uppe till vänster i Symboler-fliken; Återställ längst ner i
// Redigera (alla platser automatiska igen, efter bekräftelse). Plus = kartan: lägga till,
// rita, mäta, välja vad kartan visar. Arket är detsamma i körvyn och planeringsvyn; sidan avgör innehållet.
//
//   Symboler    de sex kategorierna som i appen, namnet som liten grå rubrik, symbolerna som färgade cirklar. Tryck = samma flöde som dockan.
//   Rita & mät  stora rutor — ALLA ritverktyg bor här och ingen annanstans, SJU: Rita linje, Rita yta, Nytt område (planerare), Pilar,
//               Mät sträcka, Mät yta och Spåra med GPS. Typlistorna (linjetyp, zontyp) öppnas ur Rita linje/Rita yta i planeringsvyn.
//   Lager       alla lager i sina grupper, med liten förhandsbild och en iOS-strömbrytare.
//
// PANEL (≥ 900 px bred, lib/plusArk.plusLage): SAMMA komponent, samma flikar och samma Redigera — men som en panel från höger (380 px, full höjd
// med marginal) i stället för ett ark nerifrån, så den inte täcker maskinen längst ner i körvyn eller halva kartan. Ingen mörk bakgrund: kartan
// syns. Glider in/ut på RORELSE.byte utan studs. Innehållet läggs ut som på en smal skärm (panelen är smal). Under 900 px är allt som förut.
//
// Mus: klick på gripen växlar halv/hel (dra går också), hjulet scrollar arket (aldrig kartan bakom), Esc eller klick på kartan stänger,
// Redigera ordnas med musen. Inget kräver hovring eller svep.
// Ren presentation: vad ett tryck GÖR (placera, rita, mäta, växla lager, spara dockan) avgör sidan. Reglerna för Redigera
// och arkets lägen bor i lib/plusArk (testade); dockans regler i lib/plusRad.

import React, { useEffect, useRef, useState } from 'react';
import { AVSTAND, DELFARG, FARG, INAKTIV, KNAPP, RADIE, RORELSE, TNUM, TRAFFYTA, TYP, medSafeBotten } from '@/lib/design/tokens';
import {
  FLIKAR, arAndrad, dragHojd, flyttaPlats, laggTillPlats, ligger, platsUnderFinger, startaRedigering, taBortPlats, valjDetent,
  PANEL_BREDD_PX, type Detent, type FlikId, type PlusLage,
} from '@/lib/plusArk';
import { MAX_FASTA, nyckelTillPost, postNyckel, type PlusPost } from '@/lib/plusRad';

export interface PlusPostVy {
  nyckel: string;
  etikett: string;
  /** ikon för posten (sidans postVy bygger den; arket ritar symboler som cirklar med dockFarg/dockGlyf) */
  ikon: React.ReactNode;
  fast: boolean;
  /** lager: På/Av */
  pa?: boolean;
  /** symbol: går att lägga i dockan. Lager, Rita och mät går inte — och inte heller de två som bor i pillen. */
  fastbar?: boolean;
  /** cirkelns färg = symbolens riktiga färg på kartan, ringen runt den, och glyfen i mitten */
  dockFarg?: string;
  dockRing?: string;
  dockGlyf?: React.ReactNode;
  /** symbolen som på kartan (form + färg + glyf), ritad i given storlek. Går före dockFarg/dockRing/dockGlyf när den finns. */
  dockSymbol?: (px: number) => React.ReactNode;
}

export interface SymbolKategori { id: string; rubrik: string; poster: PlusPostVy[] }

export type RitaIkonId = 'avvikelse' | 'linje' | 'yta' | 'strackan' | 'matyta' | 'gps' | 'omrade' | 'pilar' | 'stickvag' | 'korordning' | 'redigera';
/** En stor ruta i Rita & mät. Vad ett tryck gör avgör sidan (samma flöden som förut). */
export interface RitaKort { id: string; titel: string; ikon: RitaIkonId; onTryck: () => void }

/** vaxel = strömbrytare, val = en av flera (bock), knapp = går vidare/utför något (ingen brytare) */
export type LagerRadTyp = 'vaxel' | 'val' | 'knapp' | 'segment';
export interface LagerRad {
  id: string;
  namn: string;
  under?: string;
  typ: LagerRadTyp;
  /** vaxel: på. val: vald. */
  pa?: boolean;
  /** liten förhandsbild: en CSS-bakgrund (gradient/färg) */
  bild?: string;
  /** typ 'segment': ett val av få (Tunn · Mellan · Bred) direkt på raden. Används i maskinläget (spårens tjocklek, kartans riktning). */
  segment?: { varde: string; alternativ: { id: string; namn: string }[]; onVal: (id: string) => void };
  /** Ett reglage under raden (Kartan tydligare): visas bara när raden är påslagen/vald. Sparas per enhet av sidan. */
  reglage?: LagerReglage;
  /** Lagret finns inte här eller går inte att läsa: raden är grå, visar "av" och går inte att trycka på. `under` säger varför. */
  avstangd?: boolean;
  onTryck: () => void;
}
/** Reglaget under en lagerrad: ett värde mellan min och max (steg), med en ord-ände åt vardera hållet. Gäller direkt när man drar. */
export interface LagerReglage { varde: number; min: number; max: number; steg: number; vanster: string; hoger: string; onAndra: (v: number) => void }
export interface LagerGrupp { id: string; rubrik?: string; rader: LagerRad[] }

export interface ArkData {
  symboler: SymbolKategori[];
  rita: RitaKort[];
  lager: LagerGrupp[];
}

const GREPP_HOJD_PX = AVSTAND.xl + AVSTAND.xs;           // 28
const CIRKEL_PX = 52;                                     // symbolcirkeln
const TILE_PX = 92;                                       // en symbolruta (cirkel + namn)
const BADGE_PX = AVSTAND.xl;                              // 24 — plus/minus/bock
const BADGE_TRAFF_PX = 44;                                // träffytan runt badgen
const BRYTARE_B = 51, BRYTARE_H = 31, BRYTARE_KNOPP = 27; // iOS-strömbrytare
const BILD_B = 64, BILD_H = 44;                           // förhandsbilden i en lagerrad
const FLIK_HOJD = 36;
const DRAG_START_PX = 8;
const RITA_KORT_PX = 150;                                 // höjden på en Rita & mät-ruta (kanvasen: 150)

const Kryss = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={FARG.text2} strokeWidth="2.6" strokeLinecap="round">
    <path d="M6 6 L18 18" /><path d="M18 6 L6 18" />
  </svg>
);
const Bock = ({ farg }: { farg: string }) => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={farg} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12 L10 17 L19 7" /></svg>
);
const Pil = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={FARG.text3} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6 L15 12 L9 18" /></svg>
);

/** Rita & mät-ruta: ikonen tecknad som i kanvasen (linje med punkter, yta, sträcka, yta med mått, GPS-sikte). */
function RitaIkon({ id }: { id: RitaIkonId }) {
  const f = DELFARG[0];
  const linje = { fill: 'none', stroke: f, strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const punkter = (pp: number[][]) => pp.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" fill={f} />);
  return (
    <svg aria-hidden="true" width="40" height="40" viewBox="0 0 40 40">
      {id === 'avvikelse' && <><path d="M6 14 H13 L16 9 H24 L27 14 H34 V32 H6 Z" {...linje} /><circle cx="20" cy="22" r="6" {...linje} /></>}
      {id === 'linje' && <><path d="M6 32 L16 14 L26 24 L34 8" {...linje} />{punkter([[6, 32], [16, 14], [26, 24], [34, 8]])}</>}
      {id === 'yta' && <><path d="M6 10 L30 6 L35 30 L10 34 Z" {...linje} />{punkter([[6, 10], [30, 6], [35, 30], [10, 34]])}</>}
      {id === 'strackan' && <path d="M5 20 H35 M5 13 V27 M35 13 V27" {...linje} />}
      {id === 'matyta' && <><path d="M6 6 H34 V34 H6 Z" {...linje} strokeDasharray="4 4" /><path d="M14 20 H26" {...linje} /></>}
      {id === 'gps' && <><circle cx="20" cy="20" r="5" {...linje} /><circle cx="20" cy="20" r="13" {...linje} /><path d="M20 3 V8 M20 32 V37 M3 20 H8 M32 20 H37" {...linje} /></>}
      {id === 'omrade' && <><path d="M6 10 L30 6 L35 30 L10 34 Z" {...linje} strokeDasharray="4 4" /><path d="M20 14 V26 M14 20 H26" {...linje} /></>}
      {id === 'redigera' && <><path d="M5 30 L16 20 L22 26 L35 10" {...linje} strokeDasharray="1 5" /><path d="M5 30 L13 22.5" {...linje} /><path d="M26 22 L35 10" {...linje} /></>}
      {id === 'pilar' && <path d="M7 33 L32 8 M32 8 H19 M32 8 V21" {...linje} />}
      {id === 'korordning' && <><path d="M6 33 L18 21 L26 27 L34 9" {...linje} /><path d="M34 9 H25 M34 9 V18" {...linje} /></>}
      {id === 'stickvag' && <><path d="M20 35 V5" {...linje} /><path d="M20 28 L8 22 M20 18 L32 12 M20 10 L9 5" {...linje} strokeDasharray="4 4" /></>}
    </svg>
  );
}

function Brytare({ pa }: { pa: boolean }) {
  return (
    <span aria-hidden="true" style={{ position: 'relative', flexShrink: 0, width: BRYTARE_B, height: BRYTARE_H, borderRadius: BRYTARE_H / 2, background: pa ? FARG.gron : FARG.fyllning, transition: `background ${RORELSE.tryck}ms ${RORELSE.kurva}` }}>
      <span style={{ position: 'absolute', top: (BRYTARE_H - BRYTARE_KNOPP) / 2, left: (BRYTARE_H - BRYTARE_KNOPP) / 2, width: BRYTARE_KNOPP, height: BRYTARE_KNOPP, borderRadius: '50%', background: FARG.text,
        transform: pa ? `translateX(${BRYTARE_B - BRYTARE_H}px)` : 'translateX(0)', transition: `transform ${RORELSE.tryck}ms ${RORELSE.kurva}` }} />
    </span>
  );
}

/** Symbolens cirkel: samma färg och glyf som på kartan (och i dockan). */
function Cirkel({ p, px = CIRKEL_PX }: { p: PlusPostVy; px?: number }) {
  if (p.dockSymbol) return <span aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: px, height: px }}>{p.dockSymbol(px)}</span>;
  return (
    <span aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: px, height: px, borderRadius: RADIE.cirkel, boxSizing: 'border-box',
      background: p.dockFarg ?? FARG.upphojt, boxShadow: `0 0 0 ${AVSTAND.xs / 2}px ${p.dockRing ?? FARG.fyllning}` }}>
      {p.dockGlyf}
    </span>
  );
}

const ingenting = () => {};

export function PlusArk({ data, flik: flikProp, onFlik = ingenting, bred: bredProp, lage = 'ark', oppen = true, dockRad, dockNu = [], onPost = ingenting, onSparaDocka = ingenting, onAterstall = ingenting, onStang, bara, zIndex = 650 }: {
  data: ArkData;
  flik: FlikId;
  onFlik?: (f: FlikId) => void;
  /** minst 760 px brett: allt i en rad överst och två kolumner av kategorier/grupper (ignoreras i panelen — den är smal) */
  bred: boolean;
  /** 'ark' = nerifrån (under 900 px, som förut), 'panel' = från höger (900 px och bredare) */
  lage?: PlusLage;
  /** panelen: öppen eller på väg ut (glider undan; komponenten ligger kvar i DOM tills sidan tar bort den). Arket tas bort direkt som förut. */
  oppen?: boolean;
  /** panelen: dockans symboler som en rad överst, ovanför flikarna (sidan/PlusRad bygger knapparna — samma som i dockan) */
  dockRad?: React.ReactNode;
  /** dockans platser just nu (fasta först, sedan mest använda) */
  dockNu?: PlusPostVy[];
  onPost?: (nyckel: string) => void;
  /** Klar i Redigera: dockans nya platser (nycklar, i ordning). Anropas bara om något ändrats. */
  onSparaDocka?: (nycklar: string[]) => void;
  /** Återställ längst ner i Redigera: sidan frågar (appens egen dialog) och anropar `klart` först när dockan är återställd */
  onAterstall?: (klart: () => void) => void;
  onStang: () => void;
  /** 'lager' = bara Lager-fliken, utan flikrad: rubriken "Lager" och krysset. Samma ark/panel och samma rader som planeringsvyns Lager
   *  (egenkontrollens Lager-knapp, 2026-12-05: "lager sidan ska vara samma som planeringsvyn"). */
  bara?: 'lager';
  /** Panelens/arkets z-index (bakgrundsfångsten ligger ett steg under). 650 i planeringsvyn; en vy vars karta ligger högre skickar ett högre. */
  zIndex?: number;
}) {
  const flik: FlikId = bara ?? flikProp;
  const panel = lage === 'panel';
  const bred = panel ? false : bredProp;
  // Panelen startar utanför skärmen och glider in en bildruta efter monteringen (samma mönster som dockan).
  const [inne, setInne] = useState(false);
  const [detent, setDetent] = useState<Detent>('halv');
  const [dragPx, setDragPx] = useState<number | null>(null);
  const drag = useRef<{ y0: number; h0: number; flyttat: boolean } | null>(null);
  const arkRef = useRef<HTMLDivElement>(null);
  const monterad = useRef(Date.now());
  const [redigerar, setRedigerar] = useState(false);
  const [lista, setLista] = useState<PlusPost[]>([]);
  const [medd, setMedd] = useState<string | null>(null);
  const meddTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (meddTimer.current) clearTimeout(meddTimer.current); }, []);

  // Esc stänger arket (precis som krysset — i Redigera kastas ändringarna). Lyssnaren sitter bara medan arket är öppet.
  const stangRef = useRef(onStang);
  stangRef.current = onStang;
  useEffect(() => {
    if (!oppen) return;   // en panel som glider undan lyssnar inte längre
    // Ligger appens bekräftelsedialog (Återställ) ovanpå är det den som får Esc-trycket, inte arket under.
    const tangent = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) { e.preventDefault(); stangRef.current(); } };
    window.addEventListener('keydown', tangent);
    return () => window.removeEventListener('keydown', tangent);
  }, [oppen]);

  useEffect(() => {
    if (!panel) return;
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (minskad) { setInne(true); return; }
    const id = requestAnimationFrame(() => setInne(true));
    return () => cancelAnimationFrame(id);
  }, [panel]);

  // Alla symbolers utseende per nyckel — Redigera visar dockans platser och kategoriernas symboler med samma cirklar.
  const symbolPerNyckel = new Map<string, PlusPostVy>();
  for (const k of data.symboler) for (const p of k.poster) symbolPerNyckel.set(p.nyckel, p);
  const dockPosterNu: PlusPost[] = startaRedigering(dockNu.map((p) => nyckelTillPost(p.nyckel)).filter((p): p is PlusPost => !!p));

  // Klickvakten (långtryckets släpp) räknas från varje öppning — även när samma instans öppnas igen.
  useEffect(() => { if (oppen) monterad.current = Date.now(); }, [oppen]);
  const stangBakgrund = () => { if (Date.now() - monterad.current < 450) return; onStang(); };

  // ── Arkets höjd: halv eller hel, dras på gripen ──
  const fonsterH = () => (typeof window !== 'undefined' ? window.innerHeight : 800);
  const gripDown = (e: React.PointerEvent) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ }
    drag.current = { y0: e.clientY, h0: arkRef.current?.getBoundingClientRect().height ?? fonsterH() / 2, flyttat: false };
  };
  const gripMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dy = e.clientY - d.y0;
    if (Math.abs(dy) > DRAG_START_PX) d.flyttat = true;
    if (d.flyttat) setDragPx(dragHojd(d.h0, dy, fonsterH()));
  };
  const gripUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    setDragPx(null);
    if (!d) return;
    if (d.flyttat) setDetent(valjDetent(detent, e.clientY - d.y0));
    else setDetent(detent === 'halv' ? 'hel' : 'halv');
  };

  // ── Redigera ──
  const startaRedigera = () => { setLista(dockPosterNu); setMedd(null); setRedigerar(true); };
  const klar = () => {
    if (arAndrad(dockPosterNu, lista)) onSparaDocka(lista.map(postNyckel));
    setRedigerar(false);
  };
  // Återställ: alla platser automatiska igen. Finns inga fasta platser har knappen inget att göra (inaktiv). Sidan frågar först.
  const harFasta = dockNu.some((p) => p.fast);
  const aterstall = () => onAterstall(() => { setRedigerar(false); setLista([]); });
  const visaMedd = (t: string) => {
    setMedd(t);
    if (meddTimer.current) clearTimeout(meddTimer.current);
    meddTimer.current = setTimeout(() => setMedd(null), 2400);
  };
  const laggTill = (p: PlusPostVy) => {
    const post = nyckelTillPost(p.nyckel); if (!post) return;
    const r = laggTillPlats(lista, post);
    if (r.ok) { setLista(r.lista); return; }
    if (r.skal === 'full') visaMedd(`Dockan är full (${MAX_FASTA}/${MAX_FASTA}) — ta bort en först`);
  };

  // Dra för att ändra ordning (bara dockkortet i Redigera). DOM-ordningen ligger fast under draget — platserna flyttas med transform,
  // så fingret behåller sin pekarfångst.
  // Platserna ligger i en rad på bred skärm och i tre kolumner × två rader på smal (annars får namnen inte plats).
  const kolumner = bred ? MAX_FASTA : 3;
  const slotRad = useRef<HTMLDivElement>(null);
  const [slotDrag, setSlotDrag] = useState<{ fran: number; till: number; dx: number; dy: number; x0: number; y0: number; flyttat: boolean } | null>(null);
  /** cellens mått och radens läge (höjden = första platsens + radavståndet; offsetHeight påverkas inte av dragets transform) */
  const slotMatt = () => {
    const rad = slotRad.current;
    if (!rad) return { w: 0, h: 0, left: 0, top: 0 };
    const r = rad.getBoundingClientRect();
    const forsta = rad.children[0] as HTMLElement | undefined;
    return { w: r.width / kolumner, h: forsta ? forsta.offsetHeight + AVSTAND.s : 0, left: r.left, top: r.top };
  };
  const slotDown = (i: number) => (e: React.PointerEvent) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ }
    setSlotDrag({ fran: i, till: i, dx: 0, dy: 0, x0: e.clientX, y0: e.clientY, flyttat: false });
  };
  const slotMove = (e: React.PointerEvent) => {
    setSlotDrag((d) => {
      if (!d) return d;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      const flyttat = d.flyttat || Math.hypot(dx, dy) > DRAG_START_PX;
      if (!flyttat) return d;
      const m = slotMatt();
      const mittar = lista.map((_, k) => ({ x: m.left + ((k % kolumner) + 0.5) * m.w, y: m.top + Math.floor(k / kolumner) * m.h + m.h / 2 }));
      return { ...d, dx, dy, flyttat, till: Math.max(0, platsUnderFinger(e.clientX, e.clientY, mittar)) };
    });
  };
  const slotUp = () => {
    const d = slotDrag; setSlotDrag(null);
    if (d && d.flyttat && d.till !== d.fran) setLista((l) => flyttaPlats(l, d.fran, d.till));
  };

  // ── Delar ──
  const flikRad = (
    <div role="tablist" aria-label="Plus" data-testid="plus-ark-flikar" style={{ display: 'flex', gap: AVSTAND.xs / 2, padding: AVSTAND.xs / 2, background: FARG.upphojt, borderRadius: RADIE.knapp, minWidth: 0 }}>
      {FLIKAR.map((f) => {
        const vald = f.id === flik;
        return (
          <button key={f.id} type="button" role="tab" aria-selected={vald} aria-disabled={redigerar && !vald} data-testid={`plus-ark-flik-${f.id}`}
            onClick={() => { if (!redigerar) onFlik(f.id); }}
            style={{ flex: bred ? '0 0 auto' : 1, minWidth: 0, minHeight: FLIK_HOJD + AVSTAND.s, padding: `0 ${bred ? AVSTAND.l + AVSTAND.s : AVSTAND.xs}px`, border: 'none', borderRadius: RADIE.rad, cursor: redigerar && !vald ? 'default' : 'pointer',
              background: vald ? FARG.fyllning : 'transparent', color: vald ? FARG.text : FARG.text2, opacity: redigerar && !vald ? 0.4 : 1, fontFamily: 'inherit',
              ...TYP.listtitel, whiteSpace: 'nowrap', touchAction: 'manipulation' }}>
            {f.etikett}
          </button>
        );
      })}
    </div>
  );
  const redigeraKnapp = flik === 'symboler' ? (
    <button type="button" data-testid={redigerar ? 'plus-ark-klar' : 'plus-ark-redigera'} onClick={redigerar ? klar : startaRedigera}
      style={{ minHeight: 44, minWidth: 44, padding: 0, border: 'none', background: 'none', color: FARG.bla, fontFamily: 'inherit', cursor: 'pointer', ...TYP.text, fontWeight: redigerar ? 700 : 400 }}>
      {redigerar ? 'Klar' : 'Redigera'}
    </button>
  ) : <span />;
  const stangKnapp = (
    <button type="button" aria-label="Stäng" data-testid="plus-alla-stang" onClick={onStang}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: RADIE.cirkel, border: 'none', background: FARG.upphojt, cursor: 'pointer', justifySelf: 'end' }}>
      <Kryss />
    </button>
  );

  // En symbolruta i kategorierna. Normalt: tryck = samma flöde som från dockan. I Redigera: tryck = lägg i dockan (grönt plus) / ligger redan (grå bock).
  const symbolRuta = (p: PlusPostVy) => {
    const post = nyckelTillPost(p.nyckel);
    const iDockan = !!post && ligger(lista, post);
    const kanLaggas = p.fastbar !== false;
    const bad = !redigerar ? null : !kanLaggas ? null : iDockan
      ? { bg: FARG.text3, fg: FARG.text, glyf: <Bock farg={FARG.text} />, label: `${p.etikett} ligger i dockan` }
      : { bg: FARG.gron, fg: FARG.bg, glyf: <span style={{ ...TYP.rubrik, lineHeight: `${BADGE_PX}px` }}>+</span>, label: `Lägg ${p.etikett} i dockan` };
    return (
      <button key={p.nyckel} type="button" data-testid={`plus-alla-${p.nyckel}`} data-idockan={iDockan ? '1' : '0'} data-fastbar={kanLaggas ? '1' : '0'}
        aria-label={bad ? bad.label : p.etikett} aria-disabled={redigerar && (!kanLaggas || iDockan)} className="press-scale"
        onClick={() => { if (!redigerar) onPost(p.nyckel); else if (kanLaggas && !iDockan) laggTill(p); }}
        style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, width: '100%', maxWidth: TILE_PX, margin: '0 auto', padding: `${AVSTAND.xs}px 0`, border: 'none', background: 'transparent',
          color: FARG.text, fontFamily: 'inherit', cursor: 'pointer', touchAction: 'manipulation', WebkitTouchCallout: 'none', userSelect: 'none', opacity: redigerar && !kanLaggas ? 0.45 : 1 }}>
        <Cirkel p={p} />
        <span style={{ ...TYP.meta, textAlign: 'center', lineHeight: 1.2, maxWidth: '100%', overflowWrap: 'anywhere' }}>{p.etikett}</span>
        {bad && (
          <span aria-hidden="true" data-testid={`plus-ark-badge-${p.nyckel}`} style={{ position: 'absolute', top: 0, right: `calc(50% - ${CIRKEL_PX / 2 + AVSTAND.s}px)`, width: BADGE_PX, height: BADGE_PX, borderRadius: RADIE.cirkel, background: bad.bg, color: bad.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            {bad.glyf}
          </span>
        )}
      </button>
    );
  };

  // Dockkortet i Redigera: sex platser med rött minus, dra för att ändra ordning
  const dockKort = () => {
    const forhandsvisning = slotDrag && slotDrag.flyttat ? flyttaPlats(lista, slotDrag.fran, slotDrag.till) : lista;
    const m = slotMatt();
    return (
      <div data-testid="plus-ark-dockkort" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.l}px ${AVSTAND.s}px`, background: FARG.upphojt, borderRadius: RADIE.sheet, marginBottom: AVSTAND.l }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: AVSTAND.m, alignItems: 'baseline' }}>
          <span style={{ ...TYP.micro, color: FARG.text2 }}>Din docka · <span data-testid="plus-ark-dockantal" style={TNUM}>{lista.length} av {MAX_FASTA}</span></span>
          <span data-testid="plus-ark-dockmedd" style={{ ...TYP.meta, color: medd ? FARG.orange : FARG.text2, textAlign: 'right' }}>{medd ?? 'Dra för att ändra ordning'}</span>
        </div>
        <div ref={slotRad} style={{ display: 'grid', gridTemplateColumns: `repeat(${kolumner}, minmax(0, 1fr))`, columnGap: 0, rowGap: AVSTAND.s, alignItems: 'start', maxWidth: bred ? MAX_FASTA * TILE_PX : undefined }}>
          {Array.from({ length: MAX_FASTA }, (_, i) => {
            const post = lista[i];
            const vy = post ? symbolPerNyckel.get(postNyckel(post)) : undefined;
            if (!post || !vy) {
              return (
                <div key={`tom-${i}`} data-testid={`plus-ark-slot-${i}`} data-tom="1" aria-label="Tom plats — fylls efter användning" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, padding: `${AVSTAND.xs}px 0` }}>
                  <span aria-hidden="true" style={{ width: CIRKEL_PX, height: CIRKEL_PX, borderRadius: RADIE.cirkel, boxSizing: 'border-box', border: `2px dashed ${FARG.text3}` }} />
                  <span style={{ ...TYP.meta, color: FARG.text3, textAlign: 'center' }}>Tom</span>
                </div>
              );
            }
            const minDrag = slotDrag && slotDrag.fran === i && slotDrag.flyttat;
            const nyIdx = forhandsvisning.findIndex((q) => postNyckel(q) === postNyckel(post));
            const dx = minDrag ? slotDrag!.dx : ((nyIdx % kolumner) - (i % kolumner)) * m.w;
            const dy = minDrag ? slotDrag!.dy : (Math.floor(nyIdx / kolumner) - Math.floor(i / kolumner)) * m.h;
            return (
              <div key={postNyckel(post)} data-testid={`plus-ark-slot-${i}`} data-nyckel={postNyckel(post)} onPointerDown={slotDown(i)} onPointerMove={slotMove} onPointerUp={slotUp} onPointerCancel={() => setSlotDrag(null)}
                style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: AVSTAND.xs + AVSTAND.xs / 2, padding: `${AVSTAND.xs}px 0`, touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none', cursor: minDrag ? 'grabbing' : 'grab',
                  transform: `translate(${dx}px, ${dy}px)${minDrag ? ' scale(1.08)' : ''}`, transition: minDrag ? 'none' : `transform ${RORELSE.byte}ms ${RORELSE.kurva}`, zIndex: minDrag ? 2 : 1 }}>
                <div style={{ position: 'relative', width: CIRKEL_PX, height: CIRKEL_PX }}>
                  <Cirkel p={vy} px={CIRKEL_PX} />
                  {/* Rött minus i cirkelns övre vänstra hörn; träffytan är 44 px runt det */}
                  <button type="button" data-testid={`plus-ark-minus-${postNyckel(post)}`} aria-label={`Ta bort ${vy.etikett} ur dockan`} onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setLista((l) => taBortPlats(l, postNyckel(post)))}
                    style={{ position: 'absolute', top: AVSTAND.xs - BADGE_TRAFF_PX / 2, left: AVSTAND.xs - BADGE_TRAFF_PX / 2, width: BADGE_TRAFF_PX, height: BADGE_TRAFF_PX, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span aria-hidden="true" style={{ width: BADGE_PX, height: BADGE_PX, borderRadius: RADIE.cirkel, background: FARG.rod, color: FARG.text, display: 'flex', alignItems: 'center', justifyContent: 'center', ...TYP.rubrik, lineHeight: 1 }}>−</span>
                  </button>
                </div>
                <span style={{ ...TYP.meta, textAlign: 'center', lineHeight: 1.2, maxWidth: '100%', overflowWrap: 'anywhere' }}>{vy.etikett}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const gruppRubrik = (t: string) => <div style={{ ...TYP.micro, color: FARG.text2, margin: `0 ${AVSTAND.xs}px ${AVSTAND.s}px` }}>{t}</div>;

  const symbolerFlik = (
    <div data-testid="plus-ark-symboler">
      {/* Smal skärm: flikarna och krysset delar översta raden, så Redigera/Klar sitter uppe till vänster i själva Symboler-fliken. */}
      {!bred && <div style={{ display: 'flex', marginBottom: AVSTAND.xs }}>{redigeraKnapp}</div>}
      {redigerar && dockKort()}
      <div style={{ display: 'grid', gridTemplateColumns: bred ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', gap: `${AVSTAND.l}px ${AVSTAND.xxl + AVSTAND.s}px` }}>
        {data.symboler.map((k) => (
          <section key={k.id} data-testid={`plus-sektion-${k.id}`}>
            {gruppRubrik(k.rubrik)}
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${TILE_PX - AVSTAND.s}px, 1fr))`, rowGap: AVSTAND.s }}>{k.poster.map(symbolRuta)}</div>
          </section>
        ))}
      </div>
      {redigerar && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: AVSTAND.xl }}>
          <button type="button" data-testid="plus-ark-aterstall" disabled={!harFasta} onClick={aterstall}
            style={{ ...KNAPP.destruktiv, padding: `0 ${AVSTAND.l}px`, ...(harFasta ? null : INAKTIV) }}>Återställ</button>
        </div>
      )}
    </div>
  );

  // RITA & MÄT: stora rutor, ett tryck. Ikonerna är tecknade som i kanvasen (bild 14). Alla ritverktyg bor här (inga i objektinfon).
  const ritaFlik = (
    <div data-testid="plus-ark-rita" style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${bred ? 200 : 150}px, 1fr))`, gap: AVSTAND.l }}>
      {data.rita.map((k) => (
        <button key={k.id} type="button" data-testid={`plus-rita-${k.id}`} className="press-scale" onClick={k.onTryck}
          style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-start', minHeight: bred ? RITA_KORT_PX : RITA_KORT_PX - AVSTAND.xl, padding: AVSTAND.xl, textAlign: 'left',
            border: 'none', borderRadius: RADIE.sheet, background: FARG.upphojt, color: FARG.text, fontFamily: 'inherit', cursor: 'pointer', touchAction: 'manipulation' }}>
          <RitaIkon id={k.ikon} />
          <span style={{ ...TYP.rubrik, overflowWrap: 'anywhere' }}>{k.titel}</span>
        </button>
      ))}
    </div>
  );

  // En rad i Lager: liten förhandsbild, namn (+ ev. under), strömbrytare / bock / pil till höger
  // Raden själv (knappen). Utan reglage är markupen EXAKT den gamla (kanten på knappen); med reglage bär omslaget kanten så att reglaget ligger innanför raden.
  // En avstängd rad (lagret finns inte här) visar alltid "av", går inte att trycka på och är grå — `under` säger varför.
  const lagerKnapp = (r: LagerRad, gid: string, kantUnder: boolean) => (
    <button key={r.id} type="button" data-testid={`plus-lager-${gid}-${r.id}`} data-pa={r.typ === 'knapp' ? undefined : r.pa && !r.avstangd ? '1' : '0'} data-typ={r.typ}
      data-avstangd={r.avstangd ? '1' : undefined} aria-disabled={r.avstangd ? true : undefined}
      role={r.typ === 'vaxel' ? 'switch' : undefined} aria-checked={r.typ === 'vaxel' ? !!r.pa && !r.avstangd : undefined}
      onClick={r.avstangd ? undefined : r.onTryck}
      style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, width: '100%', minHeight: BILD_H + AVSTAND.l + AVSTAND.s, padding: `${AVSTAND.s}px ${AVSTAND.m}px`, textAlign: 'left', border: 'none', borderBottom: kantUnder ? `1px solid ${FARG.linje}` : 'none', background: 'transparent',
        color: r.avstangd ? FARG.text3 : FARG.text, fontFamily: 'inherit', cursor: r.avstangd ? 'default' : 'pointer', touchAction: 'manipulation' }}>
      {r.bild && <span aria-hidden="true" style={{ flexShrink: 0, width: BILD_B, height: BILD_H, borderRadius: RADIE.rad - AVSTAND.xs / 2, background: r.bild, boxShadow: `inset 0 0 0 1px ${FARG.linje}`, opacity: r.avstangd ? 0.4 : 1 }} />}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', ...TYP.text }}>{r.namn}</span>
        {r.under && <span style={{ display: 'block', ...TYP.meta, color: r.avstangd ? FARG.text3 : FARG.text2 }}>{r.under}</span>}
      </span>
      {r.typ === 'vaxel' && <span style={{ display: 'flex', opacity: r.avstangd ? 0.4 : 1 }}><Brytare pa={!!r.pa && !r.avstangd} /></span>}
      {r.typ === 'val' && <span style={{ width: BADGE_PX, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>{r.pa && <Bock farg={FARG.bla} />}</span>}
      {r.typ === 'knapp' && <Pil />}
    </button>
  );

  // En rad i Lager: liten förhandsbild, namn (+ ev. under), strömbrytare / bock / pil till höger — och, när raden är på/vald och har ett reglage, reglaget under.
  // Ett val av få direkt på raden: namnet (+ ev. under) överst och en rad med lika breda knappar under — den valda är fylld. Ett tryck = ett val, ingen sparknapp.
  const segmentRad = (r: LagerRad, sist: boolean, gid: string) => {
    const sg = r.segment!;
    return (
      <div key={r.id} data-testid={`plus-lagerpost-${gid}-${r.id}`} data-typ="segment" style={{ padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderBottom: sist ? 'none' : `1px solid ${FARG.linje}` }}>
        <span style={{ display: 'block', ...TYP.text, color: FARG.text }}>{r.namn}</span>
        {r.under && <span style={{ display: 'block', ...TYP.meta, color: FARG.text2 }}>{r.under}</span>}
        <div role="radiogroup" aria-label={r.namn} style={{ display: 'flex', gap: AVSTAND.s, marginTop: AVSTAND.s }}>
          {sg.alternativ.map((a) => {
            const vald = a.id === sg.varde;
            return (
              <button key={a.id} type="button" role="radio" aria-checked={vald} data-testid={`plus-segment-${gid}-${r.id}-${a.id}`} data-vald={vald ? '1' : '0'}
                onClick={() => { if (!vald) sg.onVal(a.id); }}
                style={{ flex: 1, minWidth: 0, minHeight: TRAFFYTA.min, borderRadius: RADIE.knapp, border: 'none', cursor: 'pointer', fontFamily: 'inherit', ...TYP.text, fontWeight: vald ? 600 : 400,
                  background: vald ? FARG.text : FARG.kort, color: vald ? FARG.bg : FARG.text, touchAction: 'manipulation' }}>
                {a.namn}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const lagerRad = (r: LagerRad, sist: boolean, gid: string) => {
    if (r.typ === 'segment' && r.segment) return segmentRad(r, sist, gid);
    if (!r.reglage || !r.pa || r.typ === 'knapp') return lagerKnapp(r, gid, !sist);
    const rg = r.reglage;
    return (
      <div key={r.id} data-testid={`plus-lagerpost-${gid}-${r.id}`} style={{ borderBottom: sist ? 'none' : `1px solid ${FARG.linje}` }}>
        {lagerKnapp(r, gid, false)}
        <div data-testid={`plus-reglage-${gid}-${r.id}`} style={{ padding: `0 ${AVSTAND.m}px ${AVSTAND.s}px` }}>
          <input type="range" aria-label={`${r.namn}: ${rg.vanster} – ${rg.hoger}`} data-testid={`plus-reglage-input-${gid}-${r.id}`}
            min={rg.min} max={rg.max} step={rg.steg} value={rg.varde}
            onChange={(e) => rg.onAndra(Number(e.target.value))}
            style={{ display: 'block', width: '100%', height: TRAFFYTA.min, margin: 0, accentColor: FARG.text, touchAction: 'pan-y', cursor: 'pointer' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: AVSTAND.m, ...TYP.meta, color: FARG.text2 }}>
            <span>{rg.vanster}</span><span>{rg.hoger}</span>
          </div>
        </div>
      </div>
    );
  };

  const grupp = (g: LagerGrupp) => (
    <section key={g.id} data-testid={`plus-lagergrupp-${g.id}`}>
      {g.rubrik && gruppRubrik(g.rubrik)}
      <div style={{ background: FARG.upphojt, borderRadius: RADIE.sheet, overflow: 'hidden' }}>{g.rader.map((r, i) => lagerRad(r, i === g.rader.length - 1, g.id))}</div>
    </section>
  );

  const lagerFlik = (
    <div data-testid="plus-ark-lager" style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${bred ? 320 : 280}px, 1fr))`, gap: `${AVSTAND.l}px ${AVSTAND.xl}px`, alignItems: 'start' }}>
      {data.lager.map(grupp)}
    </div>
  );

  // Procent av fönstret (arket är position: fixed) — fungerar överallt, till skillnad från dvh som äldre iOS saknar.
  const hojd = dragPx != null ? `${dragPx}px` : detent === 'hel' ? `calc(100% - env(safe-area-inset-top, 0px) - ${AVSTAND.s}px)` : '50%';

  // Rubrikraden (flikar, Redigera, kryss) och innehållet är DETSAMMA i arket och panelen — en uppsättning, två ramar.
  const rubrikRad = (
    <div style={{ flexShrink: 0, display: 'grid', alignItems: 'center', gap: `${AVSTAND.xs}px ${AVSTAND.m}px`, padding: `0 ${AVSTAND.l}px ${AVSTAND.s}px`,
      ...(bred && !bara
        ? { gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', gridTemplateAreas: '"redigera flikar stang"' }
        : { gridTemplateColumns: 'minmax(0, 1fr) auto', gridTemplateAreas: '"flikar stang"' }) }}>
      {bred && !bara && <div style={{ gridArea: 'redigera', justifySelf: 'start' }}>{redigeraKnapp}</div>}
      <div style={{ gridArea: 'flikar', minWidth: 0 }}>{bara === 'lager'
        ? <span data-testid="plus-ark-rubrik" style={{ display: 'block', ...TYP.rubrik, color: FARG.text }}>Lager</span>
        : flikRad}</div>
      <div style={{ gridArea: 'stang', justifySelf: 'end' }}>{stangKnapp}</div>
    </div>
  );

  const innehallRad = (
    <div role="tabpanel" data-testid="plus-ark-innehall" data-flik={flik} style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', padding: `${AVSTAND.s}px ${AVSTAND.l}px`, paddingBottom: medSafeBotten(AVSTAND.xl) }}>
      {flik === 'symboler' && symbolerFlik}
      {flik === 'rita' && ritaFlik}
      {flik === 'lager' && lagerFlik}
    </div>
  );

  // ── PANEL (≥ 900 px): från höger, samma sida som plusknappen. Full höjd med marginal, samma mörka stil och rundade hörn som arket. ──
  // Ingen mörk bakgrund — bara en osynlig fångst så ett tryck på kartan stänger (som arket). Glider på RORELSE.byte, ingen studs.
  if (panel) {
    const glidInne = oppen && inne;
    const minskadRorelse = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return (
      <>
        {oppen && <div data-testid="plus-bakgrund" onClick={stangBakgrund} style={{ position: 'fixed', inset: 0, zIndex: zIndex - 10 }} />}
        <div ref={arkRef} role="dialog" aria-label={bara ? 'Lager' : 'Alla'} data-testid="plus-alla-panel" data-lage="panel" data-oppen={oppen ? '1' : '0'} data-redigerar={redigerar ? '1' : '0'}
          aria-hidden={oppen ? undefined : true}
          style={{ position: 'fixed', top: `calc(env(safe-area-inset-top, 0px) + ${AVSTAND.s}px)`, right: AVSTAND.s, bottom: `calc(env(safe-area-inset-bottom, 0px) + ${AVSTAND.s}px)`,
            width: `min(${PANEL_BREDD_PX}px, calc(100vw - ${2 * AVSTAND.s}px))`, zIndex, boxSizing: 'border-box', background: FARG.kort, color: FARG.text, fontFamily: 'inherit',
            display: 'flex', flexDirection: 'column', overscrollBehavior: 'contain', paddingTop: AVSTAND.l, borderRadius: RADIE.sheet, border: `1px solid ${FARG.linje}`,
            transform: glidInne ? 'translateX(0)' : `translateX(calc(100% + ${2 * AVSTAND.s}px))`, pointerEvents: oppen ? 'auto' : 'none',
            transition: minskadRorelse ? 'none' : `transform ${RORELSE.byte}ms ${RORELSE.kurva}` }}>
          {dockRad && (
            <div role="group" lang="sv" aria-label="Dockan" data-testid="plus-panel-docka" style={{ flexShrink: 0, display: 'grid', gridTemplateColumns: `repeat(${MAX_FASTA}, minmax(0, 1fr))`, alignItems: 'start', gap: 0,
              margin: `0 0 ${AVSTAND.s}px`, padding: `0 0 ${AVSTAND.s}px`, borderBottom: `1px solid ${FARG.linje}` }}>
              {dockRad}
            </div>
          )}
          {rubrikRad}
          {innehallRad}
        </div>
      </>
    );
  }

  // ── ARK (< 900 px): nerifrån, exakt som förut ──
  return (
    <>
      <div data-testid="plus-bakgrund" onClick={stangBakgrund} style={{ position: 'fixed', inset: 0, zIndex: zIndex - 10 }} />
      <div ref={arkRef} role="dialog" aria-label={bara ? 'Lager' : 'Alla'} data-testid="plus-alla-panel" data-detent={detent} data-redigerar={redigerar ? '1' : '0'}
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex, boxSizing: 'border-box', background: FARG.kort, color: FARG.text, fontFamily: 'inherit', display: 'flex', flexDirection: 'column', overscrollBehavior: 'contain',
          borderRadius: `${RADIE.sheet}px ${RADIE.sheet}px 0 0`, borderTop: `1px solid ${FARG.linje}`, height: hojd, maxHeight: '100%',
          transition: dragPx != null ? 'none' : `height ${RORELSE.sheet}ms ${RORELSE.kurva}` }}>
        <button type="button" aria-label={detent === 'halv' ? 'Dra upp arket' : 'Dra ned arket'} data-testid="plus-ark-grepp"
          onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={() => { drag.current = null; setDragPx(null); }}
          style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: GREPP_HOJD_PX, padding: 0, border: 'none', background: 'transparent', cursor: 'grab', touchAction: 'none' }}>
          <span style={{ width: AVSTAND.xxl + AVSTAND.s, height: AVSTAND.xs, borderRadius: AVSTAND.xs, background: FARG.text3 }} />
        </button>
        {rubrikRad}
        {innehallRad}
      </div>
    </>
  );
}
