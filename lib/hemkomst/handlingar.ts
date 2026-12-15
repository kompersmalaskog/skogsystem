// Vad varje tryck (eller iPhone-appens zon) gör med ett pass. Ren modul — reglerna på ett ställe, testade i handlingar.test.ts.
import { forlangd, nastaKontroll, sallskapKontroll, type Pass } from './regler';

export const HANDLINGAR = ['hemma', 'forlang', 'allt_bra', 'sallskap', 'vakt', 'fragat', 'larm', 'borta', 'riskjobb', 'motorsag', 'tillbaka', 'kor'] as const;
export type Handling = (typeof HANDLINGAR)[number];

/** Ändringen en handling gör på passet. Ren, så reglerna går att läsa på ett ställe. */
export function andringFor(handling: Handling, pass: Pass, nu: number): Record<string, unknown> {
  const nuIso = new Date(nu).toISOString();
  switch (handling) {
    case 'hemma': return { avslutad_tid: nuIso, kontroll_orsak: null, kontroll_start: null, kontroll_senast: null };
    case 'forlang': return { hem_senast: forlangd(pass.hem_senast, nu) };
    // 'vakt' = klockans tysta livstecken medan den vaktar; 'allt_bra' = föraren svarade på frågan. Båda flyttar serverns frist.
    case 'vakt': case 'allt_bra': return pass.kontroll_orsak ? { kontroll_senast: nastaKontroll(nu) } : {};
    // Klockan frågade "Allt bra?" (räknas, så att tjat syns). Ändrar inget annat.
    case 'fragat': return { antal_fragor: (pass.antal_fragor ?? 0) + 1 };
    // Klockan såg föraren ligga stilla utan att svara: larm NU (rutten köar det direkt, utan att vänta på cronen).
    case 'larm': return { larm_tid: nuIso, larm_orsak: 'stilla' };
    case 'sallskap': return pass.kontroll_orsak ? { kontroll_senast: sallskapKontroll(nu) } : {};
    case 'borta':
      // Ett farligt jobb pågår redan: det går före (samma frågor, tydligare orsak i larmet).
      return pass.kontroll_orsak ? {} : { kontroll_orsak: 'borta', kontroll_start: nuIso, kontroll_senast: nastaKontroll(nu) };
    case 'riskjobb': case 'motorsag': return { kontroll_orsak: handling, kontroll_start: nuIso, kontroll_senast: nastaKontroll(nu) };
    case 'tillbaka': return { kontroll_orsak: null, kontroll_start: null, kontroll_senast: null };
    // Telefonen märker att föraren åker bil: hen är inte ute ensam i skogen längre, så frågorna slutar.
    // Hem senast flyttas av rutten (den behöver hembasen och positionen, se korHemSenast).
    case 'kor': return pass.kontroll_orsak ? { kontroll_orsak: null, kontroll_start: null, kontroll_senast: null } : {};
  }
}

