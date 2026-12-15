// "LARM VISADE" (läses bara av admin; föraren skriver men läser aldrig): varje gång ett larmkort visas i körvyn sparas det — förare (eller maskinkonto), maskin, objekt, markör, typ, avstånd och tid — OCH om föraren tryckte Sett
// (tabellen `larm_visat`, migration 20261201175817). Så går det att svara på "varnades föraren?" också när ingen tryckt Sett (Fara har aldrig Sett).
//
// En visning är sparad när den ligger i den lokala kön (localStorage), inte när servern svarat: kön skickar när nätet kommer, när appen öppnas och med jämna mellanrum,
// en post i taget i ordning. Id:t skapas i klienten, så ett omförsök aldrig ger en dubblett (23505 = redan skickad). Ett fel som aldrig blir bättre ger upp posten.
// Tiden på raden är enhetens (kön kan skickas timmar senare); servern kläms den till [nu − 7 dygn, nu]. Ett fel här får aldrig röra larmet.

import { MATT_KOLUMNER, SYNLIGHET_KOLUMNER, type LarmMatt, type LarmSynlighet } from './synlighet';

export const VISAT_KO_NYCKEL = 'larm_visat_ko_v1';
export const VISAT_KO_MAX = 500;
/** Samma markör visas högst en gång per så här lång tid i loggen (kortet som växlar fram och tillbaka mellan två objekt räknas som en varning, inte tjugo). */
export const VISAT_DUBBLETT_MS = 20_000;

export type VisatRad = {
  id: string; objekt_id: string; marker_id: string; forare_id: string; forare_namn: string | null; maskin_id: string | null;
  marker_type: string | null; marker_name: string | null; grupp: string | null; avstand_m: number | null; okvitterad: boolean; visad_at: string;
} & Partial<LarmSynlighet> & Partial<LarmMatt>;
export interface VisatPost { rad: VisatRad; radSkickad: boolean; sett_at: string | null; settSkickad: boolean; forsok: number }

interface Db { from: (tabell: string) => any; rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data?: unknown; error: any }> }
export type Lagring = { getItem(k: string): string | null; setItem(k: string, v: string): void };

const lagring = (): Lagring | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
let minne: VisatPost[] = [];

export function lasVisatKo(l: Lagring | null = lagring()): VisatPost[] {
  if (!l) return minne;
  try {
    const x = JSON.parse(l.getItem(VISAT_KO_NYCKEL) || '[]');
    return Array.isArray(x) ? x.filter((p) => p && p.rad && typeof p.rad.id === 'string') : [];
  } catch { return minne; }
}
function skriv(ko: VisatPost[], l: Lagring | null): void {
  minne = ko;
  if (!l) return;
  try { l.setItem(VISAT_KO_NYCKEL, JSON.stringify(ko)); } catch { /* minnet är reserven */ }
}

export function nyttVisatId(): string {
  try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch { /* */ }
  const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
}

/** Lägger en visning i kön. Äldsta slängs över taket (en kö som aldrig tömts är ett problem, men den ska inte fylla lagringen). */
export function laggVisad(rad: VisatRad, l: Lagring | null = lagring()): void {
  const ko = lasVisatKo(l);
  if (ko.some((p) => p.rad.id === rad.id)) return;
  ko.push({ rad, radSkickad: false, sett_at: null, settSkickad: false, forsok: 0 });
  skriv(ko.length > VISAT_KO_MAX ? ko.slice(ko.length - VISAT_KO_MAX) : ko, l);
}

const OPPNA_NYCKEL = 'larm_visat_oppna_v1';
const OPPNA_MAX = 60;
/** Visningar som redan nått servern men ännu inte fått Sett: kvar så att ett Sett som trycks senare ändå hittar sin rad. */
function lasOppna(l: Lagring | null): string[] {
  if (!l) return minneOppna;
  try { const x = JSON.parse(l.getItem(OPPNA_NYCKEL) || '[]'); return Array.isArray(x) ? x.filter((i) => typeof i === 'string') : []; } catch { return minneOppna; }
}
let minneOppna: string[] = [];
function skrivOppna(ids: string[], l: Lagring | null): void {
  minneOppna = ids;
  if (!l) return;
  try { l.setItem(OPPNA_NYCKEL, JSON.stringify(ids)); } catch { /* */ }
}

/** Föraren tryckte Sett på just den här visningen: i kön om den väntar där, annars (redan skickad) som en egen liten uppdatering. Okänd visning: ingenting. */
export function laggSett(id: string, tid: string, l: Lagring | null = lagring()): void {
  const ko = lasVisatKo(l);
  const p = ko.find((x) => x.rad.id === id);
  if (p) { if (!p.sett_at) { p.sett_at = tid; p.settSkickad = false; skriv(ko, l); } return; }
  const oppna = lasOppna(l);
  if (!oppna.includes(id)) return;
  skrivOppna(oppna.filter((x) => x !== id), l);
  ko.push({ rad: { id } as VisatRad, radSkickad: true, sett_at: tid, settSkickad: false, forsok: 0 });
  skriv(ko, l);
}

const arDubblett = (e: any) => String(e?.code ?? '') === '23505';
/** Fel som aldrig blir bättre av att försöka igen (behörighet, constraint, okänd kolumn/tabell): posten ges upp. */
const arVaranFel = (e: any) => ['42501', '23514', '23503', '22P02', '42703', 'PGRST204', 'PGRST205', '42P01'].includes(String(e?.code ?? ''));

/** Databasen saknar synlighetskolumnerna (migrationen inte körd än): visningen skickas då utan dem — den får aldrig tappas för det. */
const arKolumnSaknas = (e: any) => ['PGRST204', '42703'].includes(String(e?.code ?? ''));
let utanSynlighet = false;
let utanMatt = false;   // mätkolumnerna (dokument_synligt, rad_ritad, ram_ritad) saknas men de äldre synlighetskolumnerna finns
/** Bara för tester: glöm att databasen saknade kolumnerna. */
export function nollstallKolumnflagga(): void { utanSynlighet = false; utanMatt = false; }
const utanSynlighetKolumner = (rad: VisatRad): VisatRad => { const r: any = { ...rad }; for (const k of SYNLIGHET_KOLUMNER) delete r[k]; return r; };
const utanMattKolumner = (rad: VisatRad): VisatRad => { const r: any = { ...rad }; for (const k of MATT_KOLUMNER) delete r[k]; return r; };
const radFor = (rad: VisatRad): VisatRad => (utanSynlighet ? utanSynlighetKolumner(rad) : utanMatt ? utanMattKolumner(rad) : rad);

/** Mätningen efter ritningen: lägger resultatet på en visning som ännu väntar i kön. Redan skickad (eller okänd) visning: ingenting. */
export function patchaVisad(id: string, patch: Partial<VisatRad>, l: Lagring | null = lagring()): boolean {
  const ko = lasVisatKo(l);
  const p = ko.find((x) => x.rad.id === id);
  if (!p || p.radSkickad) return false;
  p.rad = { ...p.rad, ...patch };
  skriv(ko, l);
  return true;
}

let pagar = false;
/** Skickar kön, en post i taget i ordning. Stannar vid första felet som kan bli bättre (inget nät). Returnerar antal kvar. */
export async function skickaVisatKo(db: Db, l: Lagring | null = lagring()): Promise<number> {
  if (pagar) return lasVisatKo(l).length;
  pagar = true;
  try {
    for (;;) {
      const ko = lasVisatKo(l);
      const p = ko[0];
      if (!p) return 0;
      let fel: any = null;
      if (!p.radSkickad) {
        let { error } = await db.from('larm_visat').insert(radFor(p.rad));
        // Mätkolumnerna saknas men de äldre finns: ta bara bort de nya. Saknas också de gamla: ta bort alla.
        if (error && !utanSynlighet && !utanMatt && arKolumnSaknas(error)) { utanMatt = true; ({ error } = await db.from('larm_visat').insert(radFor(p.rad))); }
        if (error && !utanSynlighet && arKolumnSaknas(error)) { utanSynlighet = true; ({ error } = await db.from('larm_visat').insert(radFor(p.rad))); }
        if (error && !arDubblett(error)) fel = error; else p.radSkickad = true;
      }
      if (!fel && p.sett_at && !p.settSkickad) {
        // Via funktionen: föraren får inte läsa raden (bara admin), och en vanlig UPDATE med WHERE skulle då räkna 0 rader utan fel.
        const { error } = db.rpc ? await db.rpc('larm_visat_sett', { p_id: p.rad.id, p_tid: p.sett_at }) : { error: null };   // en klient utan rpc kan inte skicka Sett: inget att vänta på
        if (error) fel = error; else p.settSkickad = true;
      }
      if (fel && !arVaranFel(fel)) { p.forsok += 1; skriv(ko, l); return ko.length; }
      if (fel) console.error('[Körvy larm] visad, ges upp:', fel);
      // Skickad (eller uppgiven): ut ur kön. En visning utan Sett ligger kvar i "öppna" så ett senare Sett hittar den.
      if (!fel && !p.sett_at) skrivOppna([...lasOppna(l).filter((x) => x !== p.rad.id), p.rad.id].slice(-OPPNA_MAX), l);
      skriv(ko.slice(1), l);
    }
  } finally { pagar = false; }
}
