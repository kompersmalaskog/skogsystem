// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B) — ordagrant, ingen ändring av innehållet.
import { supabase } from '@/lib/supabase';
import type { HamtaObjektSvar } from '../hooks/usePlaneringsObjekt';

/** Ett objekt per id för planeringsvyns start/adress/bakåt (lib/hooks/usePlaneringsObjekt). Fel (nätet) ≠ saknas: bara "saknas" rensar minnet. */
export async function hamtaPlaneringsObjekt(id: string): Promise<HamtaObjektSvar<any>> {
  const { data, error } = await supabase.from('objekt').select('*').eq('id', id).maybeSingle();
  if (error) return { typ: 'fel' };
  return data ? { typ: 'hittad', objekt: data } : { typ: 'saknas' };
}
