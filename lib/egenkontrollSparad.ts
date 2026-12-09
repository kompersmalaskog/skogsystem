// RUNDAN UTAN TÄCKNING (2026-12-09): det rundvyn läser från servern sparas i telefonen varje gång det läses, och läses därifrån när
// servern inte svarar — så en runda som öppnats en gång går att öppna igen ute på hygget (iOS laddar om appen när man kommer tillbaka
// från Kartor, och då fanns inget att visa). Det man gör under tiden ligger i kön (lib/egenkontrollKo.ts) och läggs ovanpå som vanligt.
//
// REGLER:
//  - Nät först. Det sparade används BARA när läsningen kastar — aldrig i stället för ett svar.
//  - Sidan får veta att det är en sparad kopia (`sparad` = när den sparades) och säger det. Den låtsas aldrig att det är färskt.
//  - Bara de senaste `MAX_OBJEKT` objekten sparas, så telefonen aldrig fylls.
//
// Den rena delen (medSparad) tar lagret utifrån och går att testa utan webbläsare.

export interface SparadLager {
  las(nyckel: string): Promise<{ data: unknown; sparad: number } | null>;
  skriv(nyckel: string, data: unknown, sparad: number): Promise<void>;
  /** Tar bort allt som sparats för ett objekt. */
  rensaObjekt(objektId: string): Promise<void>;
}

export const MAX_OBJEKT = 12;
const ORDNING_NYCKEL = 'egenkontroll_sparad_objekt_v1';

export type MedSparad<T> = { data: T; sparad: number | null };

/**
 * Läser med nät först. Lyckas det sparas svaret (best effort, ett fel i lagret fäller aldrig läsningen). Kastar läsningen används det
 * sparade; finns inget sparat kastas det ursprungliga felet.
 */
export async function medSparad<T>(
  lager: SparadLager | null, objektId: string, namn: string, hamta: () => Promise<T>, nu: () => number = Date.now,
): Promise<MedSparad<T>> {
  const nyckel = `${objektId}|${namn}`;
  try {
    const data = await hamta();
    if (lager) { try { await lager.skriv(nyckel, data, nu()); } catch { /* full eller stängd: läsningen gick ändå */ } }
    return { data, sparad: null };
  } catch (e) {
    if (lager) {
      try {
        const s = await lager.las(nyckel);
        if (s) return { data: s.data as T, sparad: s.sparad };
      } catch { /* inget sparat */ }
    }
    throw e;
  }
}

/** Objektordningen (senast öppnad sist) och vilka som ska bort när ett nytt öppnas. Ren. */
export function nyOrdning(ordning: string[], objektId: string, max = MAX_OBJEKT): { ordning: string[]; bort: string[] } {
  const utan = ordning.filter((id) => id !== objektId);
  const ny = [...utan, objektId];
  const bort = ny.length > max ? ny.slice(0, ny.length - max) : [];
  return { ordning: ny.slice(ny.length - Math.min(ny.length, max)), bort };
}

/** Anropas när en runda öppnas: objektet blir senast öppnat, och de äldsta utöver MAX_OBJEKT rensas. */
export async function noteraOppnat(lager: SparadLager | null, objektId: string): Promise<void> {
  if (!lager || typeof localStorage === 'undefined') return;
  let ordning: string[] = [];
  try { const r = JSON.parse(localStorage.getItem(ORDNING_NYCKEL) ?? '[]'); if (Array.isArray(r)) ordning = r.filter((x) => typeof x === 'string'); } catch { /* */ }
  const { ordning: ny, bort } = nyOrdning(ordning, objektId);
  try { localStorage.setItem(ORDNING_NYCKEL, JSON.stringify(ny)); } catch { /* */ }
  for (const id of bort) { try { await lager.rensaObjekt(id); } catch { /* */ } }
}

/** IndexedDB-lager (egen databas). null = IndexedDB saknas eller går inte att öppna — då är det nät som gäller, som förut. */
export async function skapaIndexedDbSparadLager(
  idb: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB,
): Promise<SparadLager | null> {
  if (!idb) return null;
  const STORE = 'sparad';
  let db: IDBDatabase;
  try {
    db = await new Promise<IDBDatabase>((klar, fel) => {
      const r = idb.open('skogsystem-egenkontroll-sparad', 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'nyckel' }); };
      r.onsuccess = () => klar(r.result);
      r.onerror = () => fel(r.error);
      r.onblocked = () => fel(new Error('blockerad'));
    });
  } catch { return null; }
  const tx = <T,>(lage: IDBTransactionMode, g: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((klar, fel) => {
    const t = db.transaction(STORE, lage);
    const r = g(t.objectStore(STORE));
    t.oncomplete = () => klar(r.result);
    t.onerror = () => fel(t.error);
    t.onabort = () => fel(t.error);
  });
  return {
    las: async (nyckel) => {
      const r = (await tx('readonly', (s) => s.get(nyckel))) as { data: unknown; sparad: number } | undefined;
      return r ? { data: r.data, sparad: r.sparad } : null;
    },
    skriv: async (nyckel, data, sparad) => { await tx('readwrite', (s) => s.put({ nyckel, data, sparad })); },
    rensaObjekt: async (objektId) => { await tx('readwrite', (s) => s.delete(IDBKeyRange.bound(`${objektId}|`, `${objektId}|￿`))); },
  };
}

let lagret: Promise<SparadLager | null> | null = null;
/** Appens lager (ett per flik). */
export function sparadLager(): Promise<SparadLager | null> {
  if (!lagret) lagret = skapaIndexedDbSparadLager().catch(() => null);
  return lagret;
}

/** Texten när rundan visas ur telefonen. */
export function sparadText(sparad: number, nu: number = Date.now()): string {
  const d = new Date(sparad);
  const idag = new Date(nu);
  const klocka = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  const sammaDag = d.toDateString() === idag.toDateString();
  const dag = sammaDag ? klocka : `${d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })} ${klocka}`;
  return `Ingen täckning · visar rundan som den var ${dag}. Det du gör sparas i telefonen.`;
}

/**
 * Ber service workern spara själva sidan (public/sw.js, "ek-cacha"), så rundan går att ÖPPNA utan nät. Best effort och en gång per
 * runda och sidvisning: utan service worker fungerar sidan som förut med nät.
 */
export const EK_CACHA = 'ek-cacha';
export async function sparaSidan(sokvag: string): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.onLine === false) return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.active?.postMessage({ typ: EK_CACHA, sida: sokvag });
  } catch { /* ingen service worker */ }
}
