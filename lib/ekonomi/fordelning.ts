// Intäkt som saknar kostnadsställe i Fortnox men som vi VET vilken maskin den hör till.
// Martin 2026-12-11: rätta "bara i appen" — Fortnox rörs inte, resultatvyn räknar som om
// raden hade haft kostnadsstället.
//
// Regler (ren funktion, inga påhittade tal):
//   * En fördelning pekar på EN verifikation (serie + nummer + dag) och ett konto.
//   * Den flyttar ett belopp från verifikationens rader UTAN kostnadsställe till ett kostnadsställe.
//     Företagets totala resultat ändras aldrig: samma belopp dras från "utan" och läggs på maskinen.
//   * Hittas inte verifikationen i perioden, eller är summan som ska flyttas större än det som
//     faktiskt står utan kostnadsställe på verifikationen, tillämpas INGET för den verifikationen
//     (aldrig en halv flytt) — och den räknas som ej tillämpad så vyn kan säga det.

export type VerRad = {
  account: string;
  debit: number;
  credit: number;
  costcenter: string | null;
  transaction_date: string;
  voucher_series?: string | null;
  voucher_number?: number | null;
};

export type Fordelning = {
  voucher_series: string;
  voucher_number: number;
  transaction_date: string;
  account: string;
  costcenter: string;
  /** Intäkt i kr (positiv) som flyttas till kostnadsstället. */
  belopp: number;
};

export type FordelningResultat = {
  rader: VerRad[];
  /** Summa kr som flyttats (bara tillämpade). */
  flyttatKr: number;
  tillampade: number;
  ejTillampade: { voucher: string; orsak: string }[];
};

const ORE = 0.005;
const nyckel = (serie: string, nr: number, dag: string, konto: string) => `${serie}|${nr}|${dag}|${konto}`;

export function tillampaFordelning(rader: VerRad[], fordelningar: Fordelning[]): FordelningResultat {
  // Hur mycket intäkt står utan kostnadsställe per verifikation + konto?
  const utan = new Map<string, number>();
  for (const r of rader) {
    if (r.costcenter || !r.voucher_series || r.voucher_number == null) continue;
    const k = nyckel(r.voucher_series, Number(r.voucher_number), r.transaction_date, r.account);
    utan.set(k, (utan.get(k) || 0) + (r.credit - r.debit));
  }

  // Gruppera fördelningarna per verifikation + konto — allt eller inget per grupp.
  const grupper = new Map<string, Fordelning[]>();
  for (const f of fordelningar) {
    const k = nyckel(f.voucher_series, f.voucher_number, f.transaction_date, f.account);
    grupper.set(k, [...(grupper.get(k) || []), f]);
  }

  const nya: VerRad[] = [...rader];
  let flyttatKr = 0;
  let tillampade = 0;
  const ejTillampade: FordelningResultat['ejTillampade'] = [];
  for (const [k, fs] of grupper) {
    const f0 = fs[0];
    const namn = `${f0.voucher_series}${f0.voucher_number}`;
    const finns = utan.get(k);
    const summa = fs.reduce((s, f) => s + f.belopp, 0);
    if (finns === undefined) { ejTillampade.push({ voucher: namn, orsak: 'Verifikationen finns inte i perioden' }); continue; }
    if (fs.some(f => !(f.belopp > 0))) { ejTillampade.push({ voucher: namn, orsak: 'Belopp måste vara större än 0' }); continue; }
    if (summa > finns + ORE) { ejTillampade.push({ voucher: namn, orsak: 'Mer än det som saknar kostnadsställe' }); continue; }
    for (const f of fs) {
      const bas = { account: f.account, transaction_date: f.transaction_date, voucher_series: f.voucher_series, voucher_number: f.voucher_number };
      nya.push({ ...bas, costcenter: null, debit: f.belopp, credit: 0 });          // ut ur "utan kostnadsställe"
      nya.push({ ...bas, costcenter: f.costcenter, debit: 0, credit: f.belopp });  // in på maskinen
      flyttatKr += f.belopp;
      tillampade++;
    }
  }
  return { rader: nya, flyttatKr, tillampade, ejTillampade };
}
