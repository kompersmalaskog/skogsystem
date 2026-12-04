// Ackord – STÄMMER DATAN? En rad per skog som säger om talet går att lita på.
//
// Appen byggs fortfarande upp: lass saknas, körspår saknas, avstånd är satt
// för hand. Talet räknas ändå — men då ska det stå "ca" och vad som saknas,
// annars ser ett halvt tal ut som ett helt.
//
// Ren: ingen läsning, inga nya tal. Allt kommer ur samma ObjektRad som talet
// (och fakturans täckningsregel), så kontrollen och talet kan aldrig tala om
// olika saker.
//
// TRE SORTERS RADER
//  - problem (orange): något saknas som ändrar talet. Då står kronorna "ca".
//  - info (grå): något är satt för hand eller saknas utan att ändra talet
//    (flytten är inte med i jämförelsen alls). Talet är fortfarande helt.
//  - fel: något gick inte att läsa. Sägs, med Försök igen — aldrig "stämmer".

import type { ObjektRad } from './objektJamforelse';
import type { CykelSammanstallning } from '@/lib/faktura/lassCykel';
import { TACKNING_KRAV } from '@/lib/faktura/fattas';
import { SKOTAT_OVER_M3 } from '@/lib/skotarLass/kvar';

/** Skotat och skördat får skilja så här mycket (m³fub, och andel) innan det sägs. Samma som Färdigskotad. */
export const VOLYM_GLAPP_M3 = SKOTAT_OVER_M3;
export const VOLYM_GLAPP_ANDEL = 0.03;

export type DataRad = { nyckel: string; titel: string; under?: string };
export type StammerDatan = {
  /** Något saknas som ändrar talet — kronorna står "ca". */
  ca: boolean;
  problem: DataRad[];
  info: DataRad[];
  /** Något gick inte att läsa. */
  fel: DataRad[];
  /** Det viktigaste problemet kort, för listan. null = inget problem. */
  kort: string | null;
};

const heltal = (n: number) => Math.round(n).toLocaleString('sv-SE');
const m3 = (n: number) => `${heltal(n)} m³fub`;

export function stammerDatan(
  o: ObjektRad,
  namn: (maskin_id: string) => string,
  matt: { cykel?: CykelSammanstallning | null; flyttar?: number | null | 'laser' } = {},
): StammerDatan {
  const problem: (DataRad & { kort: string })[] = [];
  const info: DataRad[] = [];
  const fel: DataRad[] = [];
  const det = o.detalj;
  const skordare = o.maskiner.filter(d => d.roll === 'skördare');
  const skotare = o.maskiner.filter(d => d.roll === 'skotare');
  const skordat = skordare.reduce((s, d) => s + d.volym, 0);
  const skotat = skotare.reduce((s, d) => s + d.volym, 0);
  // Utan skördat (GROT) finns inget att jämföra skotningen mot.
  const viSkotar = !o.egenSkotning && skordat > 0;

  // ── Lassen: är allt skotat med? ──
  if (viSkotar) {
    if (skotare.length === 0) {
      problem.push({ nyckel: 'lass', titel: 'Inga lass registrerade', under: 'Skotarens del saknas i talet.', kort: 'Inga lass' });
    } else {
      const glapp = Math.max(VOLYM_GLAPP_M3, VOLYM_GLAPP_ANDEL * skordat);
      if (det?.skotadManuell) {
        // Färdigskotad sätter skotat = skördat — det är det vanliga slutet och
        // säger ingenting. Bara en handsatt volym som skiljer sig sägs.
        if (Math.abs(skordat - skotat) > glapp) {
          info.push({ nyckel: 'lass', titel: `Skotad volym satt för hand · ${m3(skotat)} av ${m3(skordat)}` });
        }
      } else if (skordat - skotat > glapp) {
        problem.push({
          nyckel: 'lass', titel: `Lass saknas? Skotat ${m3(skotat)} av ${m3(skordat)}`,
          under: 'Skotarens ackord räknas på det skotade.', kort: 'Lass saknas',
        });
      } else if (skotat - skordat > glapp) {
        problem.push({
          nyckel: 'lass', titel: `Skotat mer än skördat · ${m3(skotat)} mot ${m3(skordat)}`,
          under: 'En av volymerna stämmer inte.', kort: 'Skotat mer än skördat',
        });
      }
    }
  }

  // ── Skotningsavståndet: mätt på tillräckligt av virket? ──
  // Samma täckningsregel som fakturan (TACKNING_KRAV): lassen med mätt sträcka
  // ska bära minst 80 % av den skördade volymen.
  const a = det?.avstand;
  if (viSkotar && skotare.length > 0 && a?.regel) {
    if (a.manuellM != null) {
      info.push({ nyckel: 'avstand', titel: `Skotningsavstånd satt för hand · ${heltal(a.manuellM)} m` });
    } else if (a.lassM == null) {
      problem.push({
        nyckel: 'avstand', titel: 'Skotningsavstånd saknas',
        under: 'Inget lass har mätt sträcka – tillägget blir 0 kr.', kort: 'Avstånd saknas',
      });
    } else {
      const tackning = skordat > 0 ? a.lassVolym / skordat : 0;
      if (tackning < TACKNING_KRAV) {
        const c = matt.cykel;
        const korspar = c && c.medCykel < c.lass ? ` Körspår saknas för ${c.lass - c.medCykel} av ${c.lass} lass i appen.` : '';
        problem.push({
          nyckel: 'avstand', titel: `Skotningsavstånd mätt på ${Math.round(tackning * 100)} % av virket`,
          under: `${a.lassAntal === 1 ? 'Ett lass' : `${a.lassAntal} lass`} bär ${m3(a.lassVolym)} av ${m3(skordat)}.${korspar}`,
          kort: 'Avstånd delvis mätt',
        });
      }
    }
  }

  // ── Tiden satt för hand ──
  for (const d of o.maskiner) {
    if (d.manuellTid) info.push({ nyckel: `tid:${d.maskin_id}`, titel: `Tiden satt för hand · ${namn(d.maskin_id)}` });
  }

  // ── Flytten: inte med i talet, men ska finnas i datan ──
  const f = matt.flyttar;
  if (f === undefined || f === 'laser') { /* inte läst än — ingen rad */ }
  else if (f == null) fel.push({ nyckel: 'flytt', titel: 'Flyttarna kunde inte läsas' });
  else if (f === 0) info.push({ nyckel: 'flytt', titel: 'Ingen flytt registrerad hit', under: 'Rätt om maskinen körde hit själv.' });
  else info.push({ nyckel: 'flytt', titel: `${f} ${f === 1 ? 'flytt' : 'flyttar'} hit registrerad${f === 1 ? '' : 'e'}` });

  return {
    ca: problem.length > 0,
    problem: problem.map(({ kort: _k, ...r }) => r),
    info, fel,
    kort: problem[0]?.kort ?? null,
  };
}

/** Hur många skogar som stämmer — för listans rubrik. */
export function antalSomStammer(skogar: StammerDatan[]): { stammer: number; av: number } {
  return { stammer: skogar.filter(s => !s.ca).length, av: skogar.length };
}
