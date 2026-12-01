'use client';

// KOMPASSEN på körvyns karta — finns BARA medan kartan är vriden för hand (två fingrar) i maskinläget (Daniel, Elefanten, 2026-12-01).
// Nålen visar var norr är. Ett tryck sätter tillbaka kartan till det läge föraren valt (Följ riktning eller Norr uppåt) och kompassen försvinner.
// Ingen symbol finns på kartan i övrigt: ingen norrpil, ingen kompass i något av lägena så länge kartan inte vridits för hand.

import React from 'react';
import { FARG } from '@/lib/design/tokens';
import GlasStil from '@/components/design/GlasStil';

/** Rakt ovanför Centrera-knappen (44 px + 8 px luft). */
export const KOMPASS_BOTTEN_STANDARD = 'calc(env(safe-area-inset-bottom, 0px) + 128px)';

export function KartKompass({ bearing, onTryck, bottom = KOMPASS_BOTTEN_STANDARD }: { bearing: number; onTryck: () => void; bottom?: string }) {
  // Kartan vriden `bearing` grader medurs → norr ligger `-bearing` grader från skärmens uppsida.
  return (
    <>
      <GlasStil />
      <button type="button" data-testid="kart-kompass" aria-label="Kompass – tryck för att vrida tillbaka kartan" onClick={onTryck}
        className="press-scale glas glas-ikon"
        style={{ position: 'fixed', bottom, right: '16px', width: '44px', height: '44px', borderRadius: '50%', color: FARG.text, cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 260, touchAction: 'manipulation' }}>
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)`, transition: 'none' }}>
          {/* nålen: norra halvan ljus, södra halvan dämpad; N överst */}
          <polygon points="14,3 18.5,14 9.5,14" fill={FARG.text} />
          <polygon points="14,25 18.5,14 9.5,14" fill={FARG.text3} />
          <circle cx="14" cy="14" r="1.6" fill={FARG.kort} />
        </svg>
      </button>
    </>
  );
}
