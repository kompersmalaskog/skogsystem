// GROT PÅ A4 (Martin 2026-12-06: "alla grot objekt som ligger som inte är skotade på ett a4").
//
// Ren: bygger bara innehållet (`Dokument`) ur SAMMA lista som GROT-arket i Översikten (byggGrotLista), med samma två grupper och
// samma ord (senastText, avverkatText, markBegransningText) — papperet och skärmen kan aldrig säga olika saker. Ritningen är appens
// gemensamma A4 (lib/arbetsmiljo/pdf.ts), samma som Lovat markägarna och Ligger i skogen.

import type { Dokument, DokRad, DokSektion } from '@/lib/arbetsmiljo/dokument';
import { avverkatText, FORSENAD_TEXT, markBegransningText, senastText, tusental } from './format';
import { arForsenad, type GrotLista, type GrotRad } from './lista';

const MANAD_LANG = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

/** "12 trakter · 4 820 m³ skördat · 2 försenade" — svaret överst. */
export function grotSvar(lista: GrotLista): string {
  const n = lista.alla.length;
  if (!n) return 'Inget GROT ligger kvar';
  const m3 = lista.alla.reduce((s, r) => s + (r.skordatM3 || 0), 0);
  const delar = [`${n} ${n === 1 ? 'trakt' : 'trakter'}`, `${tusental(m3)} m³ skördat`];
  const sena = lista.alla.filter(arForsenad).length;
  if (sena) delar.push(`${sena} ${sena === 1 ? 'försenad' : 'försenade'}`);
  return delar.join(' · ');
}

/** En rad: namnet, skördad volym till höger, under det markägarens datum, markvillkor, avverkat och vem som står där. */
export function grotDokRad(r: GrotRad, idag: string, hoger: string | null): DokRad {
  const senast = r.senast ? senastText(r.senast, idag) + (arForsenad(r) ? ` · ${FORSENAD_TEXT}` : '') : null;
  return {
    titel: r.namn,
    status: `${tusental(r.skordatM3)} m³`,
    ton: arForsenad(r) || markBegransningText(r.barighet) ? 'brist' : 'dampad',
    text: [senast, markBegransningText(r.barighet) || null, avverkatText(r.avverkat, idag), hoger].filter(Boolean).join('\n'),
  };
}

export function grotDokument(lista: GrotLista, idag: string, hoger: (r: GrotRad) => string | null = () => null): Dokument {
  const sektioner: DokSektion[] = [];
  if (lista.markagaren.length) sektioner.push({ rubrik: 'Markägaren vill ha det bort', rader: lista.markagaren.map((r) => grotDokRad(r, idag, hoger(r))) });
  if (lista.passar.length) sektioner.push({ rubrik: 'När det passar · äldst först', rader: lista.passar.map((r) => grotDokRad(r, idag, hoger(r))) });
  return {
    titel: 'GROT kvar att skota',
    filnamn: `grot-${idag}`,
    fakta: [{ etikett: 'Datum', varde: `${Number(idag.slice(8, 10))} ${MANAD_LANG[Number(idag.slice(5, 7)) - 1]} ${idag.slice(0, 4)}` }],
    svar: grotSvar(lista),
    svarTon: lista.alla.some(arForsenad) ? 'brist' : undefined,
    sektioner,
    not: 'Trakter där skördningen är klar och riset inte är hämtat. Volymen är skördat virke, inte ris.',
  };
}
