import MaskinVy from '@/components/maskin/MaskinVy';

// /maskin är maskinenhetens adress: enhet med vald maskin, eller admins testläge (/maskin?som=<maskin_id>).
// Allt som hör till vyn bor i MaskinVy; kartan och körvyn (kärnan) delas med /planering, se components/planering/PlannerKarna.tsx.
export default function MaskinPage() {
  return <MaskinVy />;
}
