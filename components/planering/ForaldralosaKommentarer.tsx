'use client';

// "Kommentarer utan symbol" (Martin 2026-12-05): kommentarer som pekar på en symbol som raderats. Per kommentar: text, vem och när, och vad raderingsloggen vet om
// symbolen (typ, när, vem raderade, från vilken vy). Två val: "Återställ symbolen" (läggs tillbaka exakt där den satt, kommentaren följer med) eller "Ta bort kommentaren".
// Bara planeraren (admin) ser listan — loggen säger vem som raderade. All text och alla val byggs av rena funktioner i lib/markeringSkydd.

import React from 'react';
import Ark from '@/components/design/Ark';
import { KNAPP, TYP, AVSTAND, FARG } from '@/lib/design/tokens';
import { KommentarVisning } from './KommentarRuta';
import { forfattarText, kanRaderaKommentar } from '@/lib/kartkommentar';
import { markeringUrLogg, raderadText, raderadTypNamn, type ForaldralosKommentar, type RaderingsLogg } from '@/lib/markeringSkydd';

export interface ForaldralosaProps {
  grupper: readonly ForaldralosKommentar[];
  /** Raderingsloggen per markering. null = läses fortfarande; 'fel' = gick inte att läsa (symbolerna kan då inte läggas tillbaka). */
  logg: readonly RaderingsLogg[] | null | 'fel';
  minId: string | null;
  arAdmin: boolean;
  onAterstall: (grupp: ForaldralosKommentar, logg: RaderingsLogg) => void;
  onTaBort: (grupp: ForaldralosKommentar) => void;
  onStang: () => void;
}

export default function ForaldralosaKommentarer({ grupper, logg, minId, arAdmin, onAterstall, onTaBort, onStang }: ForaldralosaProps) {
  const loggFor = (g: ForaldralosKommentar): RaderingsLogg | null => (Array.isArray(logg) ? (logg as readonly RaderingsLogg[]).find((l) => l.marker_id === g.markerId) ?? null : null);
  return (
    <Ark rubrik="Kommentarer utan symbol" onStang={onStang} stang="Klar">
      {grupper.length === 0 && <div data-testid="foraldralos-tom" style={{ ...TYP.text, color: FARG.text2 }}>Inga kommentarer saknar symbol.</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l }}>
        {grupper.map((g) => {
          const l = loggFor(g);
          const kanAterstalla = !!l && !!markeringUrLogg(l);
          const kanTaBort = g.kommentarer.every((k) => kanRaderaKommentar(k, minId, arAdmin));
          return (
            <div key={g.nyckel} data-testid="foraldralos-grupp" data-nyckel={g.nyckel} style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
              <div style={{ ...TYP.listtitel, color: FARG.text }}>{l ? raderadTypNamn(l) : 'Symbol som raderats'}</div>
              <div data-testid="foraldralos-raderad" style={{ ...TYP.meta, color: FARG.text2 }}>
                {logg === null ? 'Läser raderingsloggen …' : logg === 'fel' ? 'Raderingsloggen kunde inte läsas' : raderadText(l)}
              </div>
              {g.kommentarer.map((k) => <KommentarVisning key={k.id} text={k.text} viktigt={k.viktigt ?? null} forfattare={forfattarText(k.namn, k.skapad_at)} />)}
              <div style={{ display: 'flex', gap: AVSTAND.s, flexWrap: 'wrap' }}>
                {kanAterstalla && <button type="button" data-testid="foraldralos-aterstall" onClick={() => onAterstall(g, l!)} style={KNAPP.primar}>Återställ symbolen</button>}
                {kanTaBort && <button type="button" data-testid="foraldralos-ta-bort" onClick={() => onTaBort(g)} style={KNAPP.destruktiv}>Ta bort kommentaren</button>}
              </div>
            </div>
          );
        })}
      </div>
    </Ark>
  );
}
