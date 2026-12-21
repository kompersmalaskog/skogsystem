'use client';

// Klockan uppe till höger på startsidan: öppnar Notiser, och siffran säger hur många som inte öppnats.
// Läser själv; ett läsfel = ingen siffra (aldrig en gissad 0).

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Ikon from '@/components/design/Ikon';
import { AVSTAND, FARG, RADIE, TRAFFYTA, TYP, VIKT } from '@/lib/design/tokens';
import { byggNotisVy, type Notis } from '@/lib/notiser/vy';

export default function NotisKnapp() {
  const [olasta, setOlasta] = useState<number | null>(null);

  const hamta = useCallback(async () => {
    try {
      const r = await fetch('/api/notiser', { cache: 'no-store' });
      const b = await r.json();
      if (r.ok && b.ok && Array.isArray(b.notiser)) setOlasta(byggNotisVy(b.notiser as Notis[]).olasta);
    } catch { /* ingen siffra */ }
  }, []);

  useEffect(() => {
    hamta();
    const vid = () => { if (document.visibilityState === 'visible') hamta(); };
    document.addEventListener('visibilitychange', vid);
    return () => document.removeEventListener('visibilitychange', vid);
  }, [hamta]);

  const etikett = olasta ? `Notiser: ${olasta} ${olasta === 1 ? 'ny' : 'nya'}` : 'Notiser';
  return (
    <Link href="/notiser" aria-label={etikett} data-testid="notis-knapp"
      style={{ position: 'relative', width: TRAFFYTA.min, height: TRAFFYTA.min, borderRadius: RADIE.cirkel, background: FARG.upphojt, color: FARG.text, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, textDecoration: 'none' }}>
      <Ikon namn="notifications" farg={FARG.text} />
      {olasta != null && olasta > 0 && (
        <span data-testid="notis-knapp-antal" aria-hidden="true"
          style={{ position: 'absolute', top: -AVSTAND.xs, right: -AVSTAND.xs, minWidth: 22, height: 22, padding: `0 ${AVSTAND.s - 2}px`, boxSizing: 'border-box', borderRadius: RADIE.rad + 1, background: FARG.rod, color: FARG.text, ...TYP.meta, fontWeight: VIKT.fet, lineHeight: '22px', textAlign: 'center', border: `2px solid ${FARG.bg}` }}>
          {olasta > 99 ? '99+' : olasta}
        </span>
      )}
    </Link>
  );
}
