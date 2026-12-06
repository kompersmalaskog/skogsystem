'use client';

// FÖRAREN FÅR DET (skiss tavla 10, 2026-12-06): sidan notisen öppnar. Bilden, raden från den som skickade, trakten och var och när
// föraren körde där. Bara läsning — inget att svara på. Föraren läser bara sina egna (RLS); sidan sätter "sett" en gång.

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { signeraFoto } from '@/lib/egenkontrollfoto';
import { hamtaVisningsnamn } from '@/lib/medarbetarNamn';
import { bildSidaRader, type SkickadRad } from '@/lib/egenkontrollSkicka';
import VyKolumn from '@/components/design/VyKolumn';
import { AVSTAND, FARG, RADIE, TYP, VY_ROT, designCss } from '@/lib/design/tokens';

type Lage =
  | { typ: 'laddar' }
  | { typ: 'fel' }
  | { typ: 'saknas' }
  | { typ: 'klar'; rad: SkickadRad; fran: string; bild: string | null };

export default function EgenkontrollBildPage() {
  const { id } = useParams<{ id: string }>();
  const [lage, setLage] = useState<Lage>({ typ: 'laddar' });

  useEffect(() => {
    let aktiv = true;
    (async () => {
      const r = await supabase.from('egenkontroll_foto_skickad')
        .select('id, punkt_id, maskin_namn, korde_datum, regn_mm, objekt_namn, omdome, text, skickad_av, skickad_at, sett_at')
        .eq('id', id).maybeSingle();
      if (!aktiv) return;
      if (r.error) { setLage({ typ: 'fel' }); return; }
      if (!r.data) { setLage({ typ: 'saknas' }); return; }
      const rad = r.data as SkickadRad;
      const [foto, namn] = await Promise.all([
        supabase.from('egenkontroll_foto').select('sokvag').eq('punkt_id', rad.punkt_id).order('tagen', { ascending: true }).limit(1).maybeSingle(),
        hamtaVisningsnamn([rad.skickad_av]).catch(() => new Map<string, string>()),
      ]);
      const bild = await signeraFoto((foto.data as { sokvag?: string } | null)?.sokvag ?? null);
      if (!aktiv) return;
      setLage({ typ: 'klar', rad, fran: namn.get(rad.skickad_av) ?? 'Egenkontrollen', bild });
      if (!rad.sett_at) supabase.rpc('egenkontroll_foto_sett', { p_id: rad.id }).then(() => {}, () => {});
    })().catch(() => { if (aktiv) setLage({ typ: 'fel' }); });
    return () => { aktiv = false; };
  }, [id]);

  return (
    <div style={VY_ROT}>
    <style>{designCss}</style>
    <VyKolumn>
      <div style={{ padding: `${AVSTAND.l}px 0` }}>
        {lage.typ === 'laddar' && <div style={{ ...TYP.text, color: FARG.text2 }}>Hämtar bilden …</div>}
        {lage.typ === 'fel' && <div style={{ ...TYP.text, color: FARG.text2 }}>Kunde inte hämta bilden. Försök igen när du har täckning.</div>}
        {lage.typ === 'saknas' && <div style={{ ...TYP.text, color: FARG.text2 }}>Bilden finns inte, eller så är den inte skickad till dig.</div>}
        {lage.typ === 'klar' && (
          <div data-testid="ek-bild" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.m }}>
            <h1 style={{ margin: 0, ...TYP.rubrik }}>{lage.fran}: {lage.rad.text}</h1>
            {lage.bild
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={lage.bild} alt={lage.rad.text} style={{ width: '100%', borderRadius: RADIE.knapp, display: 'block', background: FARG.kort }} />
              : <div style={{ ...TYP.meta, color: FARG.text2 }}>Bilden kunde inte visas.</div>}
            <div>
              {bildSidaRader(lage.rad).map((t, i) => (
                <div key={i} style={{ ...(i === 0 ? TYP.listtitel : TYP.meta), color: i === 0 ? FARG.text : FARG.text2 }}>{t}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </VyKolumn>
    </div>
  );
}
