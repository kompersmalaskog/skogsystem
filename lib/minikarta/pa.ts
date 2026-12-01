// MINIKARTA (steg 2): vilka maskiner som har den, förarens inställningar och det enheten minns. Ren logik utan React — lagringen får aldrig kasta.
//
// BRYTAREN: H8E -26 (R64428) och Giant/Scorpion (PONS20SDJAA270231, Martin 2026-12-01 efter Oskars test) tills Martin säger annat. Lägg en maskin till här (en rad) för att slå på minikartan för den; ingen databas, ingen migration.
// Testläget (/maskin?som=<id>, bara admin) är undantaget: där går minikartan att prova som VILKEN maskin som helst (t.ex. Giant: /maskin?som=PONS20SDJAA270231), så Martin kan testa på en trakt där H8E-26 inte kör.

export const MINIKARTA_MASKINER: readonly string[] = ['R64428', 'PONS20SDJAA270231'];
export const arMinikartaMaskin = (maskinId: string | null | undefined): boolean => !!maskinId && MINIKARTA_MASKINER.includes(maskinId);
/** Är minikartan möjlig för den här maskinen? Listan gäller på riktigt; testläget (admin som maskin) får prova vilken maskin som helst. */
export const arMiniMojlig = (maskinId: string | null | undefined, testlage: boolean): boolean => !!maskinId && (arMinikartaMaskin(maskinId) || testlage);

/** "Alltid uppe": fönstret ligger kvar. "Följer maskinen": kartan visas när maskinen rör sig och går undan när den stått still en stund. */
export type MiniLage = 'alltid' | 'foljer';
export const MINI_LAGEN: readonly MiniLage[] = ['alltid', 'foljer'];
export const MINI_LAGE_TEXT: Record<MiniLage, { namn: string; under: string }> = {
  alltid: { namn: 'Alltid uppe', under: 'Kartan ligger kvar hela tiden' },
  foljer: { namn: 'Följer maskinen', under: 'Visas när maskinen rör sig, går undan när den stått still en stund' },
};

type Minne = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const lagring = (): Minne | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const session = (): Minne | null => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } };

const LAGE_NYCKEL = (maskin: string) => `minikarta_lage_v1:${maskin}`;
export function lasMiniLage(maskin: string | null | undefined, m: Minne | null = lagring()): MiniLage {
  try { const v = m?.getItem(LAGE_NYCKEL(maskin ?? 'okand')); return v === 'foljer' ? 'foljer' : 'alltid'; } catch { return 'alltid'; }
}
export function sparaMiniLage(maskin: string | null | undefined, lage: MiniLage, m: Minne | null = lagring()): void {
  try { m?.setItem(LAGE_NYCKEL(maskin ?? 'okand'), lage); } catch { /* */ }
}

// ── Fönstrets storlek: vi minns den och ber Chrome om den nästa gång (platsen: se nästa avsnitt) ──
export const PIP_STANDARD = { b: 360, h: 300 };
export const PIP_MIN = { b: 240, h: 200 };
export const PIP_MAX = { b: 720, h: 640 };
export interface PipStorlek { b: number; h: number }
const STORLEK_NYCKEL = (maskin: string) => `minikarta_storlek_v1:${maskin}`;
export const klamStorlek = (s: { b: number; h: number }): PipStorlek => ({
  b: Math.round(Math.min(PIP_MAX.b, Math.max(PIP_MIN.b, s.b))),
  h: Math.round(Math.min(PIP_MAX.h, Math.max(PIP_MIN.h, s.h))),
});
export function lasPipStorlek(maskin: string | null | undefined, m: Minne | null = lagring()): PipStorlek {
  try {
    const v = JSON.parse(m?.getItem(STORLEK_NYCKEL(maskin ?? 'okand')) ?? 'null');
    if (v && Number.isFinite(v.b) && Number.isFinite(v.h)) return klamStorlek(v);
  } catch { /* */ }
  return { ...PIP_STANDARD };
}
export function sparaPipStorlek(maskin: string | null | undefined, s: { b: number; h: number }, m: Minne | null = lagring()): void {
  // En krympt rad (Följer maskinen) är inte förarens val av storlek: under minimihöjden sparas ingenting.
  if (!(s.b >= PIP_MIN.b && s.h >= PIP_MIN.h)) return;
  try { m?.setItem(STORLEK_NYCKEL(maskin ?? 'okand'), JSON.stringify(klamStorlek(s))); } catch { /* */ }
}

// ── Fönstrets plats (screenX/screenY): vi minns den per maskin och försöker lägga tillbaka fönstret dit (lib/minikarta/plats.ts) ──
export interface PipPlats { x: number; y: number }
const PLATS_NYCKEL = (maskin: string) => `minikarta_plats_v1:${maskin}`;
/** En plats som går att tro på: ändliga tal, inte Windows "minimerad" (−32000) och inte långt utanför varje tänkbar skärm. */
export const arRimligPlats = (p: { x: number; y: number } | null | undefined): p is PipPlats =>
  !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x > -20000 && p.x < 40000 && p.y > -20000 && p.y < 40000;
export function lasPipPlats(maskin: string | null | undefined, m: Minne | null = lagring()): PipPlats | null {
  try {
    const v = JSON.parse(m?.getItem(PLATS_NYCKEL(maskin ?? 'okand')) ?? 'null');
    const p = v ? { x: Math.round(v.x), y: Math.round(v.y) } : null;
    return arRimligPlats(p) ? p : null;
  } catch { return null; }
}
export function sparaPipPlats(maskin: string | null | undefined, p: { x: number; y: number }, m: Minne | null = lagring()): void {
  const r = { x: Math.round(p.x), y: Math.round(p.y) };
  if (!arRimligPlats(r)) return;
  try { m?.setItem(PLATS_NYCKEL(maskin ?? 'okand'), JSON.stringify(r)); } catch { /* */ }
}

// ── "Öppna minikartan igen": fönstret stängs av Chrome när appen laddas om. Flaggan överlever omladdningen (sessionStorage) men inte att fliken stängs. ──
export const VAR_OPPEN_NYCKEL = 'minikarta_var_oppen_v1';
export function markeraVarOppen(oppen: boolean, m: Minne | null = session()): void {
  try { if (oppen) m?.setItem(VAR_OPPEN_NYCKEL, '1'); else m?.removeItem(VAR_OPPEN_NYCKEL); } catch { /* */ }
}
export function varOppen(m: Minne | null = session()): boolean {
  try { return m?.getItem(VAR_OPPEN_NYCKEL) === '1'; } catch { return false; }
}

/** Stödjer webbläsaren fönstret (Chrome 116+ på dator)? Safari på 810E gör det inte och får aldrig posten. */
export function stodjerMinikarta(w: Window | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  return !!w && 'documentPictureInPicture' in w;
}
