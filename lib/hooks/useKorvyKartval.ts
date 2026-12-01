// Förarens två kartval per maskin (maskinläget): körspårens tjocklek och kartans riktning. Värdena läses SYNKRONT när maskinen blir känd (inte i en effekt
// efteråt), så en första ritning aldrig hinner använda fel värde. Se lib/korsparTjocklek och lib/korvyKartlage.
import { useCallback, useMemo, useState } from 'react';
import { hamtaTjocklek, sparaTjocklek, type SparRollTj, type SparTjocklek, type Tjocklek } from '../korsparTjocklek';
import { hamtaKartlage, sparaKartlage, type Kartlage } from '../korvyKartlage';

export function useKorvyTjocklek(maskinId: string | null | undefined) {
  const nyckel = maskinId || null;
  const [sparad, setSparad] = useState<{ maskin: string | null; v: SparTjocklek } | null>(null);
  const franLagring = useMemo(() => hamtaTjocklek(maskinId), [maskinId]);
  const tjocklek = sparad && sparad.maskin === nyckel ? sparad.v : franLagring;
  const sattRoll = useCallback((roll: SparRollTj, t: Tjocklek) => {
    const nu = { ...tjocklek, [roll]: t } as SparTjocklek;
    sparaTjocklek(maskinId, nu);
    setSparad({ maskin: nyckel, v: nu });
  }, [maskinId, nyckel, tjocklek]);
  return { tjocklek, sattRoll };
}

export function useKorvyKartlage(maskinId: string | null | undefined) {
  const nyckel = maskinId || null;
  const [sparad, setSparad] = useState<{ maskin: string | null; v: Kartlage } | null>(null);
  const franLagring = useMemo(() => hamtaKartlage(maskinId), [maskinId]);
  const lage = sparad && sparad.maskin === nyckel ? sparad.v : franLagring;
  const sattLage = useCallback((v: Kartlage) => { sparaKartlage(maskinId, v); setSparad({ maskin: nyckel, v }); }, [maskinId, nyckel]);
  return { lage, sattLage };
}
