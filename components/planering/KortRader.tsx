'use client';

// Källans egna textrader på trakt-kortet (Vida/SKS/RAÄ): en etikett och en text per rad. En lång text (RAÄ-lämningens beskrivning) visas kort med "Visa mer" för resten,
// och kortet kan ha en länk till källans egen sida (RAÄ). Tryckytor 44 px (KNAPP.tertiar). Texten bär betydelsen; ingen färg.

import { useState } from 'react';
import { AVSTAND, FARG, KNAPP, TYP } from '@/lib/design/tokens';

export interface KortRad { etikett?: string; text: string; mer?: string }

function Rad({ rad }: { rad: KortRad }) {
  const [oppen, setOppen] = useState(false);
  return (
    <div data-testid="kort-rad">
      {rad.etikett && <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.xs }}>{rad.etikett}</div>}
      <div style={{ ...TYP.text, color: FARG.text, whiteSpace: 'pre-wrap' }}>
        {rad.text}
        {rad.mer ? (oppen ? <>{' '}{rad.mer}</> : '…') : null}
      </div>
      {rad.mer ? (
        <button type="button" data-testid="kort-visa-mer" onClick={() => setOppen((o) => !o)} aria-expanded={oppen} style={{ ...KNAPP.tertiar, marginTop: AVSTAND.xs }}>
          {oppen ? 'Visa mindre' : 'Visa mer'}
        </button>
      ) : null}
    </div>
  );
}

export default function KortRader({ rader, lank, lankText = 'Öppna hos RAÄ', onLank }: { rader: KortRad[]; lank?: string | null; lankText?: string; onLank: (url: string) => void }) {
  if (rader.length === 0 && !lank) return null;
  return (
    <div style={{ marginBottom: AVSTAND.l, display: 'flex', flexDirection: 'column', gap: AVSTAND.m }}>
      {rader.map((r, i) => <Rad key={i} rad={r} />)}
      {lank ? (
        <a href={lank} target="_blank" rel="noopener noreferrer" data-testid="kort-lank"
          onClick={(e) => { e.preventDefault(); onLank(lank); }}
          style={{ ...KNAPP.tertiar, textDecoration: 'none', alignSelf: 'flex-start' }}>
          {lankText} ›
        </a>
      ) : null}
    </div>
  );
}
