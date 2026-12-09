// SKICKA BILDEN TILL FÖRAREN (skiss tavla 9–10, 2026-12-06).
// Efter Spara visar fotoarket "✓ Sparat": vem som körde här (ur körspåret i hytten), vädret då och knappen "Skicka till Daniel".
// Föraren får en notis med texten och bilden. Servern avgör mottagaren (lib/egenkontrollSkicka.server.ts) — det här är bara orden.
//
// RENT — ingen React, ingen databas.

import type { ObservationTyp } from './egenkontrollObservation';
import type { OrsakKontext } from './egenkontrollOrsak';
import type { FotoOmdome } from './egenkontrollFotoObs';

export type KordeMaskin = OrsakKontext['maskiner'][number];

/** Vilken roll som oftast ligger bakom det fotot gäller. Samma tanke som orsaksförslaget: körspår och avlägg är skotaren, resten skördaren. */
const ROLL_FOR_TYP: Partial<Record<ObservationTyp, 'skordare' | 'skotare'>> = {
  korspar: 'skotare',
  avlagg: 'skotare',
  stubbhojd: 'skordare',
  upplagg: 'skordare',
  toppar: 'skordare',
  risning: 'skordare',
  hansyn: 'skordare',
  grans: 'skordare',
};

/**
 * Maskinen som körde HÄR och som fotot gäller: rollen ur fotots ämne om den maskinen var här, annars den som var här senast.
 * Ingen maskin inom 15 m = null (då finns ingen att skicka till — aldrig en gissning).
 */
export function valjKordeMaskin(typ: ObservationTyp | null, kontext: OrsakKontext | null): KordeMaskin | null {
  const m = kontext?.maskiner ?? [];
  if (m.length === 0) return null;
  const roll = typ ? ROLL_FOR_TYP[typ] : undefined;
  const senast = (lista: KordeMaskin[]) => [...lista].sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0))[0];
  const iRoll = roll ? m.filter((x) => x.roll === roll) : [];
  return senast(iRoll.length > 0 ? iRoll : m);
}

const DAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const MANAD = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** "tor 6 nov" ur "2026-11-06". */
export function dagText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!a || !m || !d) return null;
  const v = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DAG[v]} ${d} ${MANAD[m - 1]}`;
}

/** "Elefant 26 · Daniel · tor 6 nov". Det som saknas står inte. */
export function vemKordeText(m: KordeMaskin): string {
  return [m.namn ?? 'Okänd maskin', m.forare, dagText(m.datum)].filter(Boolean).join(' · ');
}

/** "Regn 18 mm dagen innan" / "Inget regn dagen innan". Inget väder = null. */
export function vaderText(regn: OrsakKontext['regn']): string | null {
  if (!regn) return null;
  return regn.mm < 0.5 ? 'Inget regn dagen innan' : `Regn ${Math.round(regn.mm)} mm dagen innan`;
}

/** Från 10 mm är marken blöt — det står under vädret så att det inte behöver räknas ut. */
export const BLOT_MM = 10;

export type SkickaKrav = { kan: true; till: string } | { kan: false; varfor: string };

/**
 * Får bilden skickas? Det krävs en känd förare och en rad text — en bild utan ord pekar ut föraren utan att säga varför
 * (Martin 2026-12-06). Det gäller också ett Bra foto: "Snyggt sparade utvecklingsträd" är hela poängen.
 */
export function skickaKrav(i: { maskin: KordeMaskin | null; text: string }): SkickaKrav {
  if (!i.maskin) return { kan: false, varfor: 'Ingen av våra maskiner körde här enligt körspåret.' };
  if (!i.maskin.forare) return { kan: false, varfor: 'Vet inte vem som körde maskinen då.' };
  if (i.text.trim() === '') return { kan: false, varfor: 'Skriv en rad till föraren.' };
  return { kan: true, till: i.maskin.forare };
}

/** Notisen föraren får. Rubrik = avsändaren och raden; under: trakten, var och när han körde, och regnet om det fanns. */
export function skickaNotisText(i: {
  avsandare: string;
  text: string;
  omdome: FotoOmdome;
  objektNamn: string | null;
  kordeDatum: string | null;
  regnMm: number | null;
}): { title: string; body: string } {
  const title = `${i.avsandare}: ${i.text.trim()}`;
  const trakt = i.objektNamn?.trim() || 'Egenkontrollen';
  if (i.omdome === 'bra') return { title, body: `${trakt} · Bra` };
  const dag = dagText(i.kordeDatum);
  const regn = i.regnMm != null && i.regnMm >= 0.5 ? `, efter ${Math.round(i.regnMm)} mm regn` : '';
  const dar = dag ? ` · där du körde ${dag}${regn}` : '';
  return { title, body: `${trakt}${dar}. Tryck för att se bilden.` };
}

/** Adressen notisen öppnar. */
export const bildUrl = (skickadId: string) => `/egenkontroll-bild/${skickadId}`;

export type SkickadRad = {
  id: string;
  punkt_id: string;
  maskin_namn: string | null;
  korde_datum: string | null;
  regn_mm: number | null;
  objekt_namn: string | null;
  omdome: 'bra' | 'battre' | 'avvikelse';
  text: string;
  skickad_av: string;
  skickad_at: string;
  sett_at: string | null;
};

/** Raderna under bilden på förarens sida: trakten, var och när han körde, och regnet om det fanns. */
export function bildSidaRader(r: SkickadRad): string[] {
  const ut: string[] = [];
  ut.push([r.objekt_namn?.trim() || 'Egenkontrollen', r.omdome === 'bra' ? 'Bra' : r.omdome === 'battre' ? 'Kan bli bättre' : 'Dåligt'].join(' · '));
  const dag = dagText(r.korde_datum);
  if (dag) ut.push([r.maskin_namn, `du körde här ${dag}`].filter(Boolean).join(' · '));
  if (r.regn_mm != null) ut.push(r.regn_mm < 0.5 ? 'Inget regn dagen innan' : `${Math.round(r.regn_mm)} mm regn dagen innan`);
  return ut;
}
