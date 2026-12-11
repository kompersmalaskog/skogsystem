// Datakoll: går resultatets siffror att lita på? (Martin 2026-12-11: "sten koll på varje maskin".)
//
// Resultatvyn kan bara visa det som är BOKFÖRT i Fortnox. Två saker gör talen fel utan att det syns:
//   1. Bokföringen ligger efter — en lön eller en leverantörsfaktura som inte är bokförd är en kostnad som saknas.
//   2. Intäkt utan kostnadsställe — den hamnar på ingen maskin, så maskinernas resultat blir för låga.
// Ren funktion: API:t ger datumen och summorna, vyn ritar bara det som står här.

/** Bokföringen ska vara klar månaden efter. 35 dagar = en månad plus en vecka att bli klar. */
export const GAMMAL_DAGAR = 35;
/** Mer än en tiondel av intäkten utan kostnadsställe flyttar maskinernas resultat märkbart. */
export const UTAN_KS_GRANS = 0.1;

/** Senaste bokförda dag per verifikationsserie (Fortnox standard: B kundfakturor, D leverantörsfakturor, L lön). */
export type SenastBokfort = { kund: string | null; leverantor: string | null; lon: string | null };

export type DatakollIn = {
  /** YYYY-MM-DD, svensk dag. */
  idag: string;
  senast: SenastBokfort;
  /** Periodens intäkt totalt och den del som saknar kostnadsställe (kr, positiva). */
  intakter: number;
  intakterUtanKs: number;
  /** Ej bokförda leverantörsfakturor (lib/ekonomi/levEjBokford). null/utelämnad = inte synkad: ingen rad, aldrig "0". */
  levEjBokford?: { antal: number; kr: number; storst: { namn: string; kr: number } | null } | null;
  /** Intäkt som saknar kostnadsställe i Fortnox men som appen satt på maskin (lib/ekonomi/fordelning). Sägs alltid — det är en rättelse i appen, inte i bokföringen. */
  fordelatIAppen?: number | null;
};

export type DatakollRad = { nyckel: string; titel: string; varde: string; under: string; problem: boolean };
export type Datakoll = { antalProblem: number; svar: string; rader: DatakollRad[] };

const MANAD = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

function dagarMellan(fran: string, till: string): number {
  const a = Date.UTC(+fran.slice(0, 4), +fran.slice(5, 7) - 1, +fran.slice(8, 10));
  const b = Date.UTC(+till.slice(0, 4), +till.slice(5, 7) - 1, +till.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

function kortDatum(d: string, idag: string): string {
  const s = `${Number(d.slice(8, 10))} ${MANAD[Number(d.slice(5, 7)) - 1]}`;
  return d.slice(0, 4) === idag.slice(0, 4) ? s : `${s} ${d.slice(0, 4)}`;
}

function bokfortRad(nyckel: string, titel: string, datum: string | null, idag: string): DatakollRad {
  if (!datum) return { nyckel, titel, varde: '–', under: 'Inget bokfört', problem: true };
  const dagar = Math.max(0, dagarMellan(datum, idag));
  const problem = dagar > GAMMAL_DAGAR;
  return {
    nyckel,
    titel,
    varde: kortDatum(datum, idag),
    under: problem ? `${dagar} dagar sedan — bokför det som kommit efter` : 'Bokfört i tid',
    problem,
  };
}

export function byggDatakoll(d: DatakollIn): Datakoll {
  const rader: DatakollRad[] = [
    bokfortRad('lon', 'Lön', d.senast.lon, d.idag),
    bokfortRad('leverantor', 'Leverantörsfakturor', d.senast.leverantor, d.idag),
    bokfortRad('kund', 'Kundfakturor', d.senast.kund, d.idag),
  ];

  // Fakturor som ligger i Fortnox men inte är bokförda: kostnaden finns men räknas inte än.
  // Står direkt under leverantörsfakturornas datum — de två svarar på samma fråga.
  if (d.levEjBokford) {
    const l = d.levEjBokford;
    const kr = (n: number) => `${Math.round(n).toLocaleString('sv-SE')} kr`;
    rader.splice(2, 0, {
      nyckel: 'lev_ej_bokford',
      titel: 'Fakturor som väntar på bokföring',
      varde: `${l.antal} st`,
      under: l.antal === 0
        ? 'Inga'
        : `${kr(l.kr)} kostnad räknas inte än${l.storst ? `, mest ${l.storst.namn} ${kr(l.storst.kr)}` : ''} — bokför dem`,
      problem: l.antal > 0,
    });
  }

  // Andelen avrundas EN gång och samma tal styr både texten och bedömningen.
  const andel = d.intakter > 0 ? Math.round((d.intakterUtanKs / d.intakter) * 100) : 0;
  const utanProblem = andel > UTAN_KS_GRANS * 100;
  rader.push({
    nyckel: 'utan_ks',
    titel: 'Intäkt utan maskin',
    varde: `${andel} %`,
    under: (utanProblem
      ? `${Math.round(d.intakterUtanKs).toLocaleString('sv-SE')} kr saknar kostnadsställe — sätt maskin på fakturorna`
      : 'Nästan allt har en maskin')
      + (d.fordelatIAppen && d.fordelatIAppen > 0
        ? `. ${Math.round(d.fordelatIAppen).toLocaleString('sv-SE')} kr är satt på maskin här i appen, inte i Fortnox`
        : ''),
    problem: utanProblem,
  });

  const antalProblem = rader.filter(r => r.problem).length;
  const svar = antalProblem === 0
    ? 'Siffrorna är aktuella'
    : `${antalProblem} ${antalProblem === 1 ? 'sak gör' : 'saker gör'} siffrorna osäkra`;
  return { antalProblem, svar, rader };
}
