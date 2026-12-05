// "LOVAT MARKÄGARNA" — A4 med alla krav som inte är klara, uppdelat per kategori och månad (Martin 2026-12-03:
// "ett a4 med alla trakter som är lovade en viss tid … uppdelat på alla kategorier och månader").
//
// Ren: bygger bara innehållet (`Dokument`); ritningen är appens gemensamma A4 (lib/arbetsmiljo/pdf.ts), samma som Ligger i skogen.
// Orden och läget är EXAKT kalenderns (lage, mening, vemVar) — papperet och skärmen kan inte säga olika saker.
//
//   Kategori (Slutavverkning · Gallring · GROT · Energiklippning) → månad (kravets sista dag, tidigast-krav på sin dag) → rader.
//   Inom månaden: tiden gått först, sedan det som närmar sig, sedan dagen. Klara och avbockade krav är inte med — det är en lista
//   över det som är kvar att hålla.

import type { Dokument, DokRad, DokSektion } from '@/lib/arbetsmiljo/dokument';
import { VAD, MANAD_LANG, lage, narText, vemVar, fonster, type Tidskrav, type TidskravTrakt, type TidskravTon, type TidskravLage } from './tidskrav';

const ORDNING: Record<TidskravTon, number> = { rod: 0, orange: 1, tyst: 2, klar: 3 };

/** Månaden kravet hör till på papperet: sista dagen, annars (tidigast) första. 'YYYY-MM'. */
export function kravManad(k: Pick<Tidskrav, 'nar_typ' | 'datum'>): string {
  const f = fonster(k);
  return (f.till ?? f.fran ?? k.datum).slice(0, 7);
}

const manadRubrik = (ym: string, idag: string) => {
  const namn = MANAD_LANG[Number(ym.slice(5, 7)) - 1];
  return `${namn[0].toUpperCase()}${namn.slice(1)}${ym.slice(0, 4) === idag.slice(0, 4) ? '' : ` ${ym.slice(0, 4)}`}`;
};

function narTextKort(k: Pick<Tidskrav, 'nar_typ' | 'datum'>, idag: string): string {
  const t = k.nar_typ === 'manad' ? `hela ${narText(k, idag).slice(2)}` : narText(k, idag);
  return t[0].toUpperCase() + t.slice(1);
}

export interface LovatRad { krav: Tidskrav; lage: TidskravLage; namn: string; maskin: string | null; nar: string }
export interface LovatSektion { nyckel: string; rubrik: string; rader: LovatRad[] }
export interface LovatUnderlag {
  krav: readonly Tidskrav[];
  trakt: (id: string) => TidskravTrakt | null;
  traktNamn: (id: string) => string | null;
  /** Vem som har trakten: "Giant · nästa", "Elefant 26 · som nr 2", "Giant står här" — samma rad som Trakter-listan. null = ingen. */
  maskin: (id: string) => string | null;
  idag: string;
}

/**
 * Det som är lovat, per kategori och månad — EN gruppering för A4:n och skärmen "Lovat markägarna", så de aldrig ordnar olika.
 * Klara och avbockade är inte med.
 */
export function lovat(a: LovatUnderlag): { sektioner: LovatSektion[]; antal: number; rod: number; orange: number } {
  const { idag } = a;
  const oppna = a.krav
    .map((k) => ({ k, l: lage(k, k.objekt_id ? a.trakt(k.objekt_id) : null, idag) }))
    .filter((x) => x.l.ton !== 'klar');
  const sektioner: LovatSektion[] = [];
  for (const [vad, vadText] of VAD) {
    const iKat = oppna.filter((x) => x.k.vad === vad);
    const manader = [...new Set(iKat.map((x) => kravManad(x.k)))].sort();
    for (const ym of manader) {
      const rader = iKat.filter((x) => kravManad(x.k) === ym)
        .sort((x, y) => ORDNING[x.l.ton] - ORDNING[y.l.ton] || x.k.datum.localeCompare(y.k.datum) || vemVar(x.k, null).localeCompare(vemVar(y.k, null), 'sv'))
        .map(({ k, l }): LovatRad => {
          const namn = k.objekt_id ? a.traktNamn(k.objekt_id) : null;
          return { krav: k, lage: l, namn: vemVar(k, namn), maskin: k.objekt_id ? (a.maskin(k.objekt_id) ?? 'Ingen maskin') : 'Ingen trakt än', nar: narTextKort(k, idag) + (namn && k.markagare ? ` · ${k.markagare}` : '') };
        });
      sektioner.push({ nyckel: `${vad}|${ym}`, rubrik: `${vadText} · ${manadRubrik(ym, idag)}`, rader });
    }
  }
  return { sektioner, antal: oppna.length, rod: oppna.filter((x) => x.l.ton === 'rod').length, orange: oppna.filter((x) => x.l.ton === 'orange').length };
}

/** "6 löften · 1 över tiden · 1 närmar sig" — svaret överst på A4:n och på skärmen. */
export function lovatSvar(l: { antal: number; rod: number; orange: number }): string {
  if (!l.antal) return 'Inga löften kvar att hålla';
  const delar = [`${l.antal} ${l.antal === 1 ? 'löfte' : 'löften'}`];
  if (l.rod) delar.push(`${l.rod} över tiden`);
  if (l.orange) delar.push(`${l.orange} närmar sig`);
  return delar.join(' · ');
}

export function tidskravDokument(a: LovatUnderlag): Dokument {
  const { idag } = a;
  const l = lovat(a);
  const rad = (r: LovatRad): DokRad => ({
    titel: r.namn, status: r.lage.text || undefined, ton: r.lage.ton === 'rod' || r.lage.ton === 'orange' ? 'brist' : 'dampad',
    text: [r.nar, r.maskin, r.krav.anteckning ? `"${r.krav.anteckning}"` : null].filter(Boolean).join('\n'),
  });
  const sektioner: DokSektion[] = l.sektioner.map((s) => ({ rubrik: s.rubrik, rader: s.rader.map(rad) }));
  return {
    titel: 'Lovat markägarna',
    filnamn: `lovat-markagarna-${idag}`,
    fakta: [{ etikett: 'Datum', varde: `${Number(idag.slice(8, 10))} ${MANAD_LANG[Number(idag.slice(5, 7)) - 1]} ${idag.slice(0, 4)}` }],
    svar: lovatSvar(l),
    svarTon: l.rod || l.orange ? 'brist' : undefined,
    sektioner,
    not: 'Per kategori och månad. Klara och avbockade är inte med. Läget räknas ur trakten (skördat, skotat) samma dag som papperet skrivs.',
  };
}
