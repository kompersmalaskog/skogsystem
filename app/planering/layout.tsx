import type { ReactNode } from 'react';
import SidaVakt from '@/components/maskin/SidaVakt';
import { PLANERING_SIDA } from '@/lib/maskinAdress';

// En maskinenhet (vald maskin) som öppnar /planering skickas till /maskin innan något monteras (lib/maskinAdress).
export default function PlaneringLayout({ children }: { children: ReactNode }) {
  return <SidaVakt sokvag={PLANERING_SIDA}>{children}</SidaVakt>;
}
