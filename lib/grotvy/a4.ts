// RIS KVAR ATT SKOTA — på A4 och som digital sida (Martin 2026-12-06: "alla grot objekt som ligger som inte är skotade på ett a4",
// förenklad samma kväll: "så enkel att ett barn förstår direkt").
//
// Ren: bygger bara innehållet ur SAMMA lista som GROT-arket i Översikten (byggGrotLista), med samma två grupper — papperet och
// skärmen (GrotSida) läser samma rader och kan aldrig säga olika saker. Ritningen är appens gemensamma A4 (lib/arbetsmiljo/pdf.ts).
//
// TALET ÄR RISET, INTE VIRKET: Skogforsk-schablonen (lib/grot, samma som "Ris att skota" i Uppföljning) på skördad volym, avrundat
// till 10 och märkt "ca". Listan har bara trakter där inget risjobb kört (byggGrotLista), så schablonen är hela riset — inget lass
// ska dras av. Summan överst är summan av de avrundade raderna, så den går att räkna ihop.
//
// EN RAD PER TRAKT: namnet, riset till höger, och EN rad under. Har markägaren ett datum står det (orange + "försenad" när det
// passerat); annars avverkningsdagen. Dålig bärighet står på samma rad i orange. Inget mer.

import type { Dokument, DokRad, DokSektion } from '@/lib/arbetsmiljo/dokument';
import { uppskattaGrotM3fub } from '@/lib/grot';
import { avverkatText, FORSENAD_TEXT, markBegransningText, senastText, tusental } from './format';
import { arForsenad, type GrotLista, type GrotRad } from './lista';

const MANAD_LANG = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

export const RIS_TITEL = 'Ris kvar att skota';

/** Uppskattat ris på trakten i m³fub, avrundat till 10. Ingen skördad volym → null (aldrig 0). */
export function risM3(r: GrotRad): number | null {
  const v = uppskattaGrotM3fub(r.skordatM3);
  return v == null ? null : Math.round(v / 10) * 10;
}

export function risText(m3: number | null): string {
  return m3 == null ? 'volym saknas' : `ca ${tusental(m3)} m³`;
}

/** Summan av radernas avrundade ris. */
export function risSumma(lista: GrotLista): number {
  return lista.alla.reduce((s, r) => s + (risM3(r) ?? 0), 0);
}

/** "3 trakter · 1 försenad" — raden under det stora talet. */
export function grotUnder(lista: GrotLista): { text: string; forsenad: string | null } {
  const n = lista.alla.length;
  const sena = lista.alla.filter(arForsenad).length;
  return { text: `${n} ${n === 1 ? 'trakt' : 'trakter'}`, forsenad: sena ? `${sena} ${sena === 1 ? 'försenad' : 'försenade'}` : null };
}

/** Hela svaret på en rad (PDF:en): "ca 1 450 m³ · 3 trakter · 1 försenad" / "Inget ris ligger kvar". */
export function grotSvar(lista: GrotLista): string {
  if (!lista.alla.length) return 'Inget ris ligger kvar';
  const u = grotUnder(lista);
  return [risText(risSumma(lista)), u.text, u.forsenad].filter(Boolean).join(' · ');
}

export interface RadDel { text: string; orange: boolean }

/** Raden under namnet, i delar så skärmen kan färga bara det som kräver något. */
export function grotRadDelar(r: GrotRad, idag: string): RadDel[] {
  const delar: RadDel[] = [];
  if (r.senast) {
    const sen = arForsenad(r);
    delar.push({ text: senastText(r.senast, idag), orange: sen });
    if (sen) delar.push({ text: FORSENAD_TEXT, orange: true });
  } else {
    delar.push({ text: avverkatText(r.avverkat, idag).replace(/ · \d+ dgr$/, ''), orange: false });
  }
  const mark = markBegransningText(r.barighet);
  if (mark) delar.push({ text: mark, orange: true });
  return delar;
}

export function grotDokRad(r: GrotRad, idag: string): DokRad {
  const delar = grotRadDelar(r, idag);
  return {
    titel: r.namn,
    status: risText(risM3(r)),
    ton: delar.some((d) => d.orange) ? 'brist' : 'dampad',
    text: delar.map((d) => d.text).join(' · '),
  };
}

export const GRUPP_RUBRIK = { markagaren: 'Markägaren vill ha det bort', passar: 'När det passar · äldst först' } as const;

export function grotDokument(lista: GrotLista, idag: string): Dokument {
  const sektioner: DokSektion[] = [];
  if (lista.markagaren.length) sektioner.push({ rubrik: GRUPP_RUBRIK.markagaren, rader: lista.markagaren.map((r) => grotDokRad(r, idag)) });
  if (lista.passar.length) sektioner.push({ rubrik: GRUPP_RUBRIK.passar, rader: lista.passar.map((r) => grotDokRad(r, idag)) });
  return {
    titel: RIS_TITEL,
    filnamn: `ris-kvar-${idag}`,
    fakta: [{ etikett: 'Datum', varde: `${Number(idag.slice(8, 10))} ${MANAD_LANG[Number(idag.slice(5, 7)) - 1]} ${idag.slice(0, 4)}` }],
    svar: grotSvar(lista),
    svarTon: lista.alla.some(arForsenad) ? 'brist' : undefined,
    sektioner,
  };
}
