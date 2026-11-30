'use client';

// Besked från admin till förarna (Info › Till förarna). Ligger överst på startsidan tills föraren tryckt Uppfattat —
// att bara se det räknas inte. Läser själv; inget att visa (eller ett läsfel) = ingenting ritas.

import { useCallback, useEffect, useState } from 'react';
import Ikon from '@/components/design/Ikon';
import { AVSTAND, FARG, IKON, KNAPP, RADIE, TYP } from '@/lib/design/tokens';
import { mittUtskickUnder, type MittUtskick } from '@/lib/info/utskick';
import { idagStockholm } from '@/lib/grotvy/format';

export default function MinaUtskick() {
  const [lista, setLista] = useState<MittUtskick[]>([]);
  const [tryckt, setTryckt] = useState<Set<string>>(new Set());

  const hamta = useCallback(async () => {
    try {
      const r = await fetch('/api/info/mina', { cache: 'no-store' });
      const b = await r.json();
      if (r.ok && b.ok && Array.isArray(b.utskick)) setLista(b.utskick);
    } catch { /* inget att visa */ }
  }, []);

  useEffect(() => {
    hamta();
    const vid = () => { if (document.visibilityState === 'visible') hamta(); };
    document.addEventListener('visibilitychange', vid);
    return () => document.removeEventListener('visibilitychange', vid);
  }, [hamta]);

  async function uppfattat(id: string) {
    setTryckt(s => new Set(s).add(id));
    try {
      const r = await fetch(`/api/info/mina/${id}`, { method: 'POST' });
      if (!r.ok) throw new Error();
    } catch {
      // Kom inte fram: kortet kommer tillbaka så att föraren kan trycka igen.
      setTryckt(s => { const n = new Set(s); n.delete(id); return n; });
    }
  }

  const visas = lista.filter(u => !tryckt.has(u.id));
  if (visas.length === 0) return null;
  const idag = idagStockholm();

  return (
    <section aria-label="Besked till dig" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.m, marginBottom: AVSTAND.xl }}>
      {visas.map(u => (
        <div key={u.id} data-mitt-utskick={u.id}
          style={{ background: FARG.kort, borderRadius: RADIE.kort, padding: AVSTAND.l, borderLeft: `4px solid ${FARG.orange}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s, ...TYP.meta, color: FARG.text2, marginBottom: AVSTAND.s }}>
            <Ikon namn="campaign" storlek={IKON.text} farg={FARG.orange} />
            {mittUtskickUnder(u, idag)}
          </div>
          <p style={{ ...TYP.rubrik, color: FARG.text, margin: `0 0 ${AVSTAND.l}px`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{u.text}</p>
          <button type="button" onClick={() => uppfattat(u.id)} data-testid="utskick-uppfattat" style={KNAPP.primar}>Uppfattat</button>
        </div>
      ))}
    </section>
  );
}
