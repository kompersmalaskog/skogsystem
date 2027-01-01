'use client';

// PlaneringsVy = vyn på /planering (app/planering/page.tsx är bara ett skal som renderar den): telefon, planerare och vanlig dator,
// alltså enheter UTAN vald maskin. En maskinenhet som öppnar /planering skickas till /maskin INNAN något monteras (SidaVakt, lib/maskinAdress).
// Kartan och verktygen (kärnan) delas med MaskinVy: components/planering/PlannerKarna.tsx.

import { useEffect } from 'react';
import PlannerPage from '@/components/planering/PlannerKarna';
import SidaVakt from '@/components/maskin/SidaVakt';
import { PLANERING_SIDA } from '@/lib/maskinAdress';
import { FORLADDA_EFTER_MS, forladdaPlaneringsDelar } from '@/lib/planeringsDelar';

export default function PlaneringsVy() {
  // Planeringens egna delar (objektlistan, volympanelen, Redigera linjer) laddas lazy av kärnan; hämta dem i bakgrunden så de finns när man öppnar dem.
  useEffect(() => {
    const t = setTimeout(forladdaPlaneringsDelar, FORLADDA_EFTER_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <SidaVakt sokvag={PLANERING_SIDA}>
      <PlannerPage />
    </SidaVakt>
  );
}
