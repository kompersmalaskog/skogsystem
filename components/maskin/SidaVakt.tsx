'use client';

// Vakten som skickar enheten till rätt adress INNAN kartvyn monteras (lib/maskinAdress):
//   maskinenhet på /planering → /maskin, icke-maskin på /maskin (utan ?som=) → /planering.
// Barnen (PlannerPage) monteras först när beslutet är taget, så en omdirigerad sida aldrig startar sin GPS, sina köer
// eller sin karta två gånger. Medan beslutet tas visas helsvart (samma skärm som resten av maskinens start).

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { StartSvartSkarm } from '@/components/maskin/StartSkarmar';
import { hamtaEnhetMaskin } from '@/lib/enhetMaskin';
import { beslutaSida } from '@/lib/maskinAdress';
import { MASKIN_SOM_PARAM } from '@/lib/maskinSom';

export default function SidaVakt({ sokvag, children }: { sokvag: string; children: ReactNode }) {
  const router = useRouter();
  const [klar, setKlar] = useState(false);
  useEffect(() => {
    const { search, hash } = window.location;
    const b = beslutaSida({
      sokvag,
      enhetMaskinId: hamtaEnhetMaskin(),
      som: new URLSearchParams(search).get(MASKIN_SOM_PARAM),
    });
    if (b.typ === 'till') { router.replace(`${b.sokvag}${search}${hash}`); return; }
    setKlar(true);
  }, [sokvag, router]);
  if (!klar) return <StartSvartSkarm />;
  return <>{children}</>;
}
