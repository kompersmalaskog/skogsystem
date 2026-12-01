'use client';
// Larm som visats i körvyn på trakten (larm_visat) med förarens namn. Förare ser bara sina egna rader (RLS), admin alla. Ett läsfel ger fel, aldrig "inga larm".
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { hamtaVisningsnamn } from '@/lib/medarbetarNamn';
import { DIM_MASKIN_NAMN_KOLUMNER, maskinNamnMap } from '@/lib/maskinNamn';
import { byggLarmVisade, type LarmVisadRad, type LarmVisadVy } from '../lib/larmVisade';

export type LarmVisadLage = { status: 'laddar' } | { status: 'fel' } | { status: 'ok'; vy: LarmVisadVy };

const KOLUMNER = 'id, visad_at, sett_at, forare_id, forare_namn, utford_av, maskin_id, marker_type, marker_name, grupp, avstand_m';

export function useLarmVisade(voNummer: string | null | undefined): LarmVisadLage {
  const [lage, setLage] = useState<LarmVisadLage>({ status: 'laddar' });
  useEffect(() => {
    setLage({ status: 'laddar' });
    if (!voNummer) return;
    let avbruten = false;
    (async () => {
      try {
        const obj = await supabase.from('objekt').select('id').eq('vo_nummer', voNummer).limit(2);
        // Inget eller två objekt med numret: vi vet inte vilken trakt det är — då visas ingenting, inte en gissning.
        if (obj.error) throw obj.error;
        if (!obj.data || obj.data.length !== 1) { if (!avbruten) setLage({ status: 'ok', vy: byggLarmVisade([], new Map(), {}) }); return; }
        const rader: LarmVisadRad[] = [];
        for (let fran = 0; ; fran += 1000) {
          const { data, error } = await supabase.from('larm_visat').select(KOLUMNER).eq('objekt_id', obj.data[0].id).order('visad_at', { ascending: false }).order('id').range(fran, fran + 999);
          if (error) throw error;
          rader.push(...((data ?? []) as LarmVisadRad[]));
          if (!data || data.length < 1000) break;
        }
        const [namn, maskiner] = await Promise.all([
          hamtaVisningsnamn(rader.flatMap((r) => [r.utford_av, r.forare_id])),
          supabase.from('dim_maskin').select(DIM_MASKIN_NAMN_KOLUMNER),
        ]);
        if (avbruten) return;
        setLage({ status: 'ok', vy: byggLarmVisade(rader, namn, maskinNamnMap((maskiner.data ?? []) as any)) });
      } catch (e) {
        console.error('[uppfoljning] larm visade', e);
        if (!avbruten) setLage({ status: 'fel' });
      }
    })();
    return () => { avbruten = true; };
  }, [voNummer]);
  return lage;
}
