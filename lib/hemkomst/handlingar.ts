// Vad varje tryck (eller iPhone-appens zon) gör med ett pass. Ren modul — reglerna på ett ställe, testade i handlingar.test.ts.
import { forlangd, nastaKontroll, sallskapKontroll, type Pass } from './regler';

export const HANDLINGAR = ['hemma', 'forlang', 'allt_bra', 'sallskap', 'borta', 'riskjobb', 'motorsag', 'tillbaka'] as const;
export type Handling = (typeof HANDLINGAR)[number];

/** Ändringen en handling gör på passet. Ren, så reglerna går att läsa på ett ställe. */
export function andringFor(handling: Handling, pass: Pass, nu: number): Record<string, unknown> {
  const nuIso = new Date(nu).toISOString();
  switch (handling) {
    case 'hemma': return { avslutad_tid: nuIso, kontroll_orsak: null, kontroll_start: null, kontroll_senast: null };
    case 'forlang': return { hem_senast: forlangd(pass.hem_senast, nu) };
    case 'allt_bra': return pass.kontroll_orsak ? { kontroll_senast: nastaKontroll(nu, pass.kontroll_orsak) } : {};
    case 'sallskap': return pass.kontroll_orsak ? { kontroll_senast: sallskapKontroll(nu) } : {};
    case 'borta':
      // Ett farligt jobb pågår redan: det går före (samma frågor, tydligare orsak i larmet).
      return pass.kontroll_orsak ? {} : { kontroll_orsak: 'borta', kontroll_start: nuIso, kontroll_senast: nastaKontroll(nu, 'borta') };
    case 'riskjobb': case 'motorsag': return { kontroll_orsak: handling, kontroll_start: nuIso, kontroll_senast: nastaKontroll(nu, handling) };
    case 'tillbaka': return { kontroll_orsak: null, kontroll_start: null, kontroll_senast: null };
  }
}

