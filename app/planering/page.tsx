import PlaneringsVy from '@/components/planering/PlaneringsVy';

// /planering är vyn för den som planerar (enheter utan vald maskin). Allt som hör till vyn bor i PlaneringsVy; kartan och verktygen (kärnan) delas med /maskin.
export default function PlaneringPage() {
  return <PlaneringsVy />;
}
