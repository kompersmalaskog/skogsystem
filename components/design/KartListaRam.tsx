'use client';

// RAMEN för en lista ovanpå en karta — samma ark och panel som planeringsvyns objektlista (components/planering/ObjektLista): ett ark nerifrån
// under 900 px och en panel från höger från 900 px (lib/plusArk.plusLage via useSkarmLage), samma mått, samma rörelse, samma grepp.
// Används av egenkontrollens lista (app/egenkontroll/page.tsx); planeringens lista har kvar sin egen kopia (den ägs av planeringsspåret).
//
//   Telefon: arket öppnas på halv höjd. Greppet: tryck växlar halv ↔ hel, lågt → halv. Ett drag VAR SOM HELST på arket lyfter/sänker det
//   (listan rullar först när arket är helt uppe, lib/plusArk.arketTarDraget). Ett halvt ark som dras ned sjunker till en smal list (greppet +
//   rubriken) så bara kartan syns; tryck på listen eller dra upp tar tillbaka listan. Ramen går inte att stänga — den är sidan.
//   Dator/iPad liggande: en panel till höger, full höjd, inget grepp.
//
// Ingen egen data: rubriken, en valfri knapp till vänster (tillbaka i en underlista) och innehållet kommer från anroparen.

import React, { useEffect, useRef, useState } from 'react';
import { AVSTAND, FARG, RADIE, RORELSE, TYP, medSafeBotten } from '@/lib/design/tokens';
import { PANEL_BREDD_PX, arketTarDraget, dragHojd, valjListdetent, type ListDetent } from '@/lib/plusArk';
import { useSkarmLage } from '@/lib/hooks/useSkarmLage';
import { ARK_HOJD_PROCENT } from '@/lib/objektKarta';

const GREPP_HOJD_PX = AVSTAND.xl + AVSTAND.xs;               // arkets grepp (samma mått som objektlistans)
const LAG_HOJD_PX = GREPP_HOJD_PX + AVSTAND.xl + AVSTAND.s;    // lågt läge: greppet + rubrikraden
const DRAG_START_PX = 8;                                      // kortare än så är ett tryck, inte ett drag

export interface KartListaRamProps {
  rubrik: string;
  /** Till vänster om rubriken (t.ex. tillbaka i en underlista) */
  vanster?: React.ReactNode;
  children: React.ReactNode;
  testid?: string;
  /** Byter när innehållet byts (underlista ↔ huvudlista): listan rullar upp till toppen. */
  innehallNyckel?: string;
}

export default function KartListaRam({ rubrik, vanster, children, testid = 'kart-lista', innehallNyckel }: KartListaRamProps) {
  const lage = useSkarmLage(true);
  const ark = lage === 'ark';
  const [inne, setInne] = useState(false);
  const [detent, setDetent] = useState<ListDetent>('halv');
  const [dragPx, setDragPx] = useState<number | null>(null);
  const drag = useRef<{ y0: number; h0: number; flyttat: boolean } | null>(null);
  const arkRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // In från kanten vid första visningen (ingen rörelse vid "minska rörelser").
  useEffect(() => {
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (minskad) { setInne(true); return; }
    const id = requestAnimationFrame(() => setInne(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => { if (listRef.current) listRef.current.scrollTop = 0; }, [innehallNyckel]);

  // DRA VAR SOM HELST (telefon): egna touch-lyssnare, inte passiva — annars kan rullningen inte hejdas när arket ska följa fingret.
  const detentNu = useRef(detent);
  detentNu.current = detent;
  const nyssDraget = useRef(0);
  useEffect(() => {
    const el = arkRef.current;
    if (!el || !ark) return;
    let d: { y0: number; x0: number; h0: number; tar: boolean | null; flyttat: boolean } | null = null;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1 || (e.target as HTMLElement | null)?.closest?.(`[data-testid="${testid}-grepp"]`)) { d = null; return; }
      d = { y0: e.touches[0].clientY, x0: e.touches[0].clientX, h0: el.getBoundingClientRect().height, tar: null, flyttat: false };
    };
    const flytta = (e: TouchEvent) => {
      if (!d || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - d.y0, dx = e.touches[0].clientX - d.x0;
      if (d.tar === null) {
        if (Math.abs(dx) > Math.abs(dy)) { d.tar = false; return; }
        if (dy === 0) return;
        d.tar = arketTarDraget(detentNu.current, listRef.current?.scrollTop ?? 0, dy);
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
      const nasta = valjListdetent(detentNu.current, y - g.y0, false);
      if (nasta !== 'stang') setDetent(nasta);
    };
    // Ett drag som slutar på en rad får inte räknas som ett tryck på raden.
    const klick = (e: MouseEvent) => { if (Date.now() - nyssDraget.current < 350) { e.preventDefault(); e.stopPropagation(); } };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', flytta, { passive: false });
    el.addEventListener('touchend', slut);
    el.addEventListener('touchcancel', slut);
    el.addEventListener('click', klick, true);
    return () => {
      el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', flytta);
      el.removeEventListener('touchend', slut); el.removeEventListener('touchcancel', slut); el.removeEventListener('click', klick, true);
    };
  }, [ark, testid]);

  const fonsterH = () => (typeof window !== 'undefined' ? window.innerHeight : 800);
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
    if (!d.flyttat) { setDetent(detent === 'halv' ? 'hel' : 'halv'); return; }
    const nasta = valjListdetent(detent, e.clientY - d.y0, false);
    if (nasta !== 'stang') setDetent(nasta);
  };

  const arkHojd = dragPx != null ? `${dragPx}px`
    : detent === 'hel' ? `calc(100% - env(safe-area-inset-top, 0px) - ${AVSTAND.s}px)`
    : detent === 'lag' ? `calc(${LAG_HOJD_PX}px + env(safe-area-inset-bottom, 0px))`
    : ARK_HOJD_PROCENT;
  const ram: React.CSSProperties = ark
    ? {
        left: 0, right: 0, bottom: 0, height: arkHojd, maxHeight: '100%', paddingTop: 0, borderRadius: `${RADIE.sheet}px ${RADIE.sheet}px 0 0`, borderTop: `1px solid ${FARG.linje}`,
        transform: inne ? 'translateY(0)' : 'translateY(100%)',
      }
    : {
        top: `calc(env(safe-area-inset-top, 0px) + ${AVSTAND.s}px)`, right: AVSTAND.s, bottom: `calc(env(safe-area-inset-bottom, 0px) + ${AVSTAND.s}px)`,
        width: `min(${PANEL_BREDD_PX}px, calc(100vw - ${2 * AVSTAND.s}px))`, paddingTop: AVSTAND.l, borderRadius: RADIE.sheet, border: `1px solid ${FARG.linje}`,
        transform: inne ? 'translateX(0)' : `translateX(calc(100% + ${2 * AVSTAND.s}px))`,
      };
  const minskadRorelse = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const overgang = minskadRorelse ? 'none'
    : dragPx != null ? `transform ${RORELSE.byte}ms ${RORELSE.kurva}`
    : `transform ${RORELSE.byte}ms ${RORELSE.kurva}, height ${RORELSE.sheet}ms ${RORELSE.kurva}`;

  return (
    <div
      role="dialog"
      aria-label={rubrik}
      data-testid={testid}
      data-lage={lage}
      data-detent={ark ? detent : undefined}
      ref={arkRef}
      onClick={ark && detent === 'lag' ? () => setDetent('halv') : undefined}
      style={{ position: 'fixed', zIndex: 650, overflow: ark ? 'hidden' : undefined, boxSizing: 'border-box', background: FARG.kort, color: FARG.text, fontFamily: 'inherit',
        display: 'flex', flexDirection: 'column', overscrollBehavior: 'contain', transition: overgang, ...ram }}
    >
      {ark && (
        <button type="button" aria-label={detent === 'hel' ? 'Dra ned listan' : 'Dra upp listan'} data-testid={`${testid}-grepp`}
          onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={() => { drag.current = null; setDragPx(null); }}
          style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: GREPP_HOJD_PX, padding: 0, border: 'none', background: 'transparent', cursor: 'grab', touchAction: 'none' }}>
          <span style={{ width: AVSTAND.xxl + AVSTAND.s, height: AVSTAND.xs, borderRadius: AVSTAND.xs, background: FARG.text3 }} />
        </button>
      )}
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: AVSTAND.s, padding: `0 ${AVSTAND.l}px ${AVSTAND.s}px` }}>
        {vanster}
        <h2 data-testid={`${testid}-rubrik`} style={{ flex: 1, margin: 0, ...TYP.rubrik, color: FARG.text, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rubrik}</h2>
      </div>
      <div ref={listRef} data-testid={`${testid}-innehall`}
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', padding: `0 ${AVSTAND.l}px`, paddingBottom: medSafeBotten(AVSTAND.l),
          // Halvt ark: ett drag var som helst lyfter arket (listan rullar först när arket är uppe).
          touchAction: ark && detent !== 'hel' ? 'pan-x' : undefined }}>
        {children}
      </div>
    </div>
  );
}
