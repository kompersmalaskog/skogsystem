/**
 * Räknare för "växer något med tiden?" (H8-mätningen 2026-12-02, se lib/fart/matt). Allt här LÄSER bara och är billigt (ett par tiotal nycklar, en gång per minut).
 * Fasta namn — inga id:n, inga personer. Går något inte att läsa (annan MapLibre-version, ingen lagring) utelämnas värdet i stället för att kasta.
 */

type Rad = Record<string, number | string>;

const ID_DEL = /^([0-9a-f]{8}-[0-9a-f-]{27,}|\d{4,}|[A-Za-z0-9_-]{24,})$/;
/** Nyckelnamn utan id:n: `instruktion_sett_v1:123:ab12…` → `instruktion_sett_v1:id:id`. */
export function nyckelUtanId(nyckel: string): string {
  return nyckel.split(':').map((d) => (ID_DEL.test(d) ? 'id' : d)).join(':').slice(0, 60);
}

/** Antal punkter i en geometri (rekursivt över koordinatlistor). Begränsat djup: skräp får aldrig ge en oändlig loop. */
export function antalPunkter(coords: unknown, djup = 0): number {
  if (!Array.isArray(coords) || djup > 5) return 0;
  if (coords.length >= 2 && typeof coords[0] === 'number' && typeof coords[1] === 'number') return 1;
  let n = 0;
  for (const c of coords) n += antalPunkter(c, djup + 1);
  return n;
}

/**
 * Hur stor är kartans data? Räknar GeoJSON-källornas features och punkter (MapLibre håller dem i minnet, och varje `setData` skickar hela mängden till en worker),
 * antal lager, och de tre största källorna var för sig (`k_<källans id>` = punkter). Läser MapLibres interna `tileManagers[id].getSource()._data` — ändras det i en ny
 * version blir resultatet tomt, aldrig ett fel.
 */
export function kartaStorlek(map: any): Rad {
  const ut: Rad = {};
  try {
    const tm = map?.style?.tileManagers;
    if (tm) {
      let kallor = 0, features = 0, punkter = 0;
      const per: Array<[string, number]> = [];
      for (const id of Object.keys(tm)) {
        let d: any;
        try { d = tm[id]?.getSource?.()?._data; } catch { continue; }
        if (!d) continue;
        let f = 0, p = 0;
        const fc = d.geojson;
        if (fc && Array.isArray(fc.features)) {
          f = fc.features.length;
          for (const ft of fc.features) p += antalPunkter(ft?.geometry?.coordinates);
        } else if (d.updateable && typeof d.updateable.size === 'number') {
          f = d.updateable.size; p = f;
        } else continue;
        kallor++; features += f; punkter += p; per.push([id, p]);
      }
      ut.kallor = kallor; ut.features = features; ut.punkter = punkter;
      per.sort((a, b) => b[1] - a[1]);
      for (const [id, p] of per.slice(0, 3)) ut[`k_${id.slice(0, 40)}`] = p;
    }
    const lager = map?.style?._order?.length;
    if (typeof lager === 'number') ut.lager = lager;
  } catch { /* mätningen får aldrig fälla något */ }
  return ut;
}

/** Hur stor är lagringen på enheten? Summan av alla nycklar + värden (tecken), den största nyckeln (utan id:n) och dess storlek, plus de köer som är kända. */
export function lagringsStorlek(lagring: Pick<Storage, 'length' | 'key' | 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null, kanda: readonly string[] = []): Rad {
  const ut: Rad = {};
  if (!lagring) return ut;
  try {
    let total = 0, storst = 0, storstNamn = '';
    const n = lagring.length;
    for (let i = 0; i < n; i++) {
      const k = lagring.key(i);
      if (!k) continue;
      const l = k.length + (lagring.getItem(k)?.length ?? 0);
      total += l;
      if (l > storst) { storst = l; storstNamn = k; }
    }
    ut.nycklar = n; ut.tecken = total; ut.storst = storst;
    if (storstNamn) ut.storstNyckel = nyckelUtanId(storstNamn);
    for (const k of kanda) { const v = lagring.getItem(k); if (v != null) ut[`k_${k}`] = v.length; }
  } catch { /* lagringen kan vara avstängd */ }
  return ut;
}

/** JS-heapen i MB (bara Chrome, `performance.memory`) och antal DOM-noder i ett dokument. Båda billiga. */
export function minneOchDom(dok: Document | null = typeof document !== 'undefined' ? document : null, pipDok: Document | null = null): Rad {
  const ut: Rad = {};
  try {
    const m = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
    if (m) { ut.heapMb = Math.round(m.usedJSHeapSize / 1048576); ut.heapTotMb = Math.round(m.totalJSHeapSize / 1048576); }
  } catch { /* */ }
  try { if (dok) ut.domHuvud = dok.getElementsByTagName('*').length; } catch { /* */ }
  try { if (pipDok) ut.domPip = pipDok.getElementsByTagName('*').length; } catch { /* */ }
  return ut;
}
