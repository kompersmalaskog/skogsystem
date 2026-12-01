// En fast röd kant runt skärmen medan maskinen är inne i en fara-yta (brant, ej framkomlig). Kortet visas bara en gång per inkörning (lib/larm/larm, `faraYtaInne`);
// kanten är det som ligger kvar. Ingen puls, inget ljud, tar inga tryck — Röd är faran och ska synas utan att tjata.
import { FARG } from '@/lib/design/tokens';

export const FARA_YTA_KANT_PX = 4;

export function FaraYtaKant() {
  return (
    <div data-testid="fara-yta-kant" aria-hidden="true"
      style={{ position: 'fixed', inset: 0, zIndex: 570, pointerEvents: 'none', boxSizing: 'border-box', border: `${FARA_YTA_KANT_PX}px solid ${FARG.rod}`, opacity: 0.9 }} />
  );
}
