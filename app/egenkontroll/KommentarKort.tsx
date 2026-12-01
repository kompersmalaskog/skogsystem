'use client';

// PLANERARENS KOMMENTAR, LÄSBAR PÅ PLATS (2026-12-01, Martin: "och kommentaren också allt hur ska vi annars kunna kolla så
// det stämmer"). Ett tryck på en pratbubbla på kartan öppnar det här kortet: vad kommentaren sitter på, Viktigt-raden i
// orange överst, varje kommentar med vem som skrev den och när, och markeringens foto.
//
// BARA LÄSNING. Besiktaren skriver sina egna ord som en NOTERING eller en OBSERVATION (egna flöden, egna tabeller) —
// planerarens kommentar är underlaget han granskar mot och ändras i planeringsvyn, inte här.
//
// Rutan är `KommentarVisning` — EN kommentarruta för hela appen (components/planering/KommentarRuta), så kortet kan aldrig
// se annorlunda ut än kartkortet och instruktionskortet.

import MarkeringFoto from '../planering/MarkeringFoto';
import { KommentarVisning } from '@/components/planering/KommentarRuta';
import { AVSTAND, FARG, RADIE, TRAFFYTA, TYP, VIKT } from '@/lib/design/tokens';
import type { KommentarKortVy } from '@/lib/egenkontrollKommentar';

export default function KommentarKort({ vy, bottenPx, onStang }: {
  vy: KommentarKortVy;
  /** Dockans höjd — kortet ligger ovanför den, aldrig under. */
  bottenPx: number;
  onStang: () => void;
}) {
  return (
    <div
      data-testid="ek-kommentar-kort"
      style={{
        position: 'absolute', left: AVSTAND.l, right: AVSTAND.l, bottom: bottenPx + AVSTAND.m, zIndex: 6,
        background: FARG.kort, borderRadius: RADIE.kort, padding: AVSTAND.l,
        display: 'flex', flexDirection: 'column', gap: AVSTAND.m,
        maxHeight: '55dvh', overflowY: 'auto', boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: AVSTAND.m }}>
        <div data-testid="ek-kommentar-rubrik" style={{ flex: 1, minWidth: 0, ...TYP.rubrik, fontWeight: VIKT.fet, color: FARG.text, overflowWrap: 'anywhere' }}>
          {vy.rubrik}
        </div>
        <button
          type="button" onClick={onStang} aria-label="Stäng"
          style={{
            flexShrink: 0, width: TRAFFYTA.min, height: TRAFFYTA.min, marginTop: -AVSTAND.s, marginRight: -AVSTAND.s,
            background: 'transparent', border: 'none', color: FARG.text2, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <span className="material-symbols-outlined" aria-hidden>close</span>
        </button>
      </div>

      {vy.rader.map((r) => (
        <KommentarVisning key={r.id} forfattare={r.forfattare} text={r.text} viktigt={r.viktigt} />
      ))}

      {vy.photoPath ? (
        <MarkeringFoto photoPath={vy.photoPath} alt="Foto på markeringen" style={{ width: '100%', borderRadius: RADIE.kort }} />
      ) : null}
    </div>
  );
}
