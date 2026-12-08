// Gemensamt för golden-testet av kartans grund (steg 2B-4): en inspelande låtsaskarta. Varje anrop mot kartan loggas i ordning, tillstånd (lager, källor, bilder) följs.
// Bilder sammanfattas som storlek (ingen canvas i jsdom). De fyra baslagren finns redan (de kommer ur stilen, inte ur kartans grund).
export function sammanfatta(v: any): any {
  if (v == null || typeof v !== 'object') return typeof v === 'function' ? '[fn]' : v;
  if (typeof ImageData !== 'undefined' && v instanceof ImageData) return { bild: [v.width, v.height] };
  if (typeof HTMLCanvasElement !== 'undefined' && v instanceof HTMLCanvasElement) return { canvas: [v.width, v.height] };
  if (Array.isArray(v)) return v.map((x) => sammanfatta(x));
  if (v.data && v.width && v.height && ArrayBuffer.isView(v.data)) return { bild: [v.width, v.height] };
  const o: any = {}; for (const k of Object.keys(v)) o[k] = sammanfatta(v[k]); return o;
}

export function inspelandeKarta() {
  const logg: any[] = [];
  const lager = new Set<string>(['bg', 'osm-layer', 'satellite-layer', 'lm-layer', 'terrain-layer']);
  const kallor = new Set<string>(); const bilder = new Set<string>();
  const map: any = new Proxy({}, { get: (_t, p: string) => {
    if (p === 'then') return undefined;
    return (...a: any[]) => {
      if (p === 'addSource') { kallor.add(a[0]); logg.push(['addSource', a[0], sammanfatta(a[1])]); return map; }
      if (p === 'addLayer') { lager.add(a[0].id); logg.push(['addLayer', sammanfatta(a[0]), a[1] ?? null]); return map; }
      if (p === 'addImage') { bilder.add(a[0]); logg.push(['addImage', a[0], sammanfatta(a[1]), sammanfatta(a[2] ?? null)]); return map; }
      if (p === 'hasImage') return bilder.has(a[0]);
      if (p === 'getLayer') return lager.has(a[0]) ? { id: a[0] } : undefined;
      if (p === 'getSource') return kallor.has(a[0]) ? { setData() {} } : undefined;
      if (p === 'getStyle') return { layers: [], sources: {} };
      if (p === 'getLayersOrder') return [...lager];
      if (p === 'getCanvas') return { style: {}, width: 800, height: 600, addEventListener() {}, removeEventListener() {} };
      if (p === 'isStyleLoaded' || p === 'loaded') return true;
      logg.push([p, sammanfatta(a)]); return undefined;
    };
  } });
  return { map, logg };
}

/** Låtsasbild som ersätter kartikonerna (ingen canvas i jsdom) — samma i inspelningen och i testet. */
export const FALSK_IKONBILD = { width: 64, height: 64, data: new Uint8Array(4) };

/** Kör en funktion som lägger kartans grund mot den inspelande kartan och väntar in de asynkrona lagren (ikonerna laddas först). */
export async function korGrund(fn: (map: any, mapType: string) => void, mapType: string) {
  const { map, logg } = inspelandeKarta();
  fn(map, mapType);
  await new Promise((r) => setTimeout(r, 300));
  return logg;
}

/** Vad minikartans stilregler gör med lagren som grunden + stilen ger (lagerid → spec efter MiniStil). */
export function miniAvLager(logg: any[], stilLager: any[], MiniStil: any) {
  const l: any[] = [...stilLager, ...logg.filter((x) => x[0] === 'addLayer').map((x) => x[1])].map((x) => ({ layout: {}, paint: {}, filter: undefined as any, ...JSON.parse(JSON.stringify(x)) }));
  const h = (id: string) => l.find((x) => x.id === id)!;
  new MiniStil().tillampa({
    lagerIds: () => l.map((x) => x.id), typ: (id: string) => h(id)?.type ?? null,
    las: (id: string, s: string, p: string) => (s === 'filter' ? h(id).filter : (h(id) as any)[s][p]),
    satt: (id: string, s: string, p: string, v: any) => { if (s === 'filter') h(id).filter = v ?? undefined; else if (v === undefined) delete (h(id) as any)[s][p]; else (h(id) as any)[s][p] = v; },
  });
  return Object.fromEntries(l.map((x) => [x.id, JSON.parse(JSON.stringify(x))]));
}
