// @vitest-environment jsdom
// VIKTIGT-LARMET PÅ VÄGEN DIT (2026-12-04): facit-testet i useKorvyLarm.viktigt.test.tsx ställde maskinen rakt vid EN markering i taget, med kall start, utan Vidas ytor och punkter runt omkring
// och med svg-enheter räknade som meter. Det fångade inte det som händer i en riktig körning: maskinen kommer från 150 m bort genom Vidas hänsynsytor, fornlämningar och andra symboler, korten
// konkurrerar om det stora kortet (förbjuden yta före symbol), och varje hinder varnar EN gång. Här körs hooken med Brokamålas RIKTIGA Vida-geometri och markeringar (prod 2026-11-23/12-04),
// svg → lat/lng med sidans egen formel, och maskinen närmar sig varje Viktigt-markering steg för steg från fyra håll — med föraren som trycker Uppfattat på det som kommer först.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLarm, type KorvyLarmIn, type KorvyLarmUt } from './useKorvyLarm';
import { arInnePolygon, avstandTillYtaM } from '../larm/geo';
import { vidaNycklar } from '../vidaNycklar';
import { skapaGpsLive } from '../gpsLive';
import { taAllt } from '../fart/fartLogg';
import fixTryck from '../__fixtures__/brokamala_tryck_2026-11-23.json';
import fixViktigt from '../__fixtures__/brokamala_viktigt_2026-12-04.json';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// SIDANS EGEN omräkning (components/planering/PlannerKarna.tsx svgToLatLon): meter per svg-enhet = 156543,03392·cos(lat)/2^16 vid origo; här ca 1,32 m — inte 1 m.
const C = fixTryck.origo as { lat: number; lng: number };
const SKALA = 156543.03392 * Math.cos(C.lat * Math.PI / 180) / Math.pow(2, 16);
const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos(C.lat * Math.PI / 180));
const svgToLatLon = (x: number, y: number) => ({ lat: C.lat - (y * SKALA) / 111320, lon: C.lng + (x * SKALA) / (111320 * Math.cos(C.lat * Math.PI / 180)) });

function fakeDb() { const q: any = { select: () => q, eq: () => q, upsert: async () => ({ error: null }), then: (res: any, rej: any) => Promise.resolve({ data: [], error: null }).then(res, rej) }; return { from: () => q }; }

// Markeringarna som sidan har dem: prod-markeringarna (tryck-fixturen) + de Viktigt-markeringar fixturen från 12-04 bär (nyare än 11-23).
const MARKORER: any[] = (() => {
  const ut = new Map<string, any>();
  for (const m of fixTryck.markeringar as any[]) {
    if (m.typ === 'symbol') ut.set(String(m.id), { id: m.id, isMarker: true, type: m.type, x: m.x, y: m.y });
    else if (m.typ === 'linje') ut.set(String(m.id), { id: m.id, isLine: true, lineType: m.lineType, path: m.path });
    else if (m.typ === 'zon') ut.set(String(m.id), { id: m.id, isZone: true, zoneType: m.zoneType, path: m.path });
  }
  for (const r of fixViktigt.rader as any[]) ut.set(String(r.m.id), r.m);
  return [...ut.values()];
})();
const RADER = fixViktigt.rader as any[];
const VIKTIGT = new Map<string, string>(RADER.map((r) => [`marker:${r.nyckel}`, r.viktigt]));
const VIDA = { features: fixTryck.features as any[] };

let root: Root; let cont: HTMLDivElement; let ut: KorvyLarmUt; let klocka = 9_000_000;
const gps = skapaGpsLive();
function mount(extra: Partial<KorvyLarmIn> = {}) {
  const inp: KorvyLarmIn = {
    aktiv: true, gps, markers: MARKORER, svgToLatLon, typNamn: (t) => t ?? 'Markering', egna: new Set(), vida: VIDA, viktigt: VIKTIGT, objektId: 'brokamala', forare: { id: 'F', namn: 'Martin' },
    db: fakeDb(), ljudCtx: () => null, ...extra,
  };
  function H({ p }: { p: KorvyLarmIn }) { ut = useKorvyLarm(p); return null; }
  cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont);
  act(() => { root.render(<H p={inp} />); });
}
const tom = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function flytta(lat: number, lon: number) { klocka += 1500; await act(async () => { gps.satt({ pos: { lat, lon }, noggrannhet: 5, kurs: null, fixAt: klocka }); }); await tom(); }
beforeEach(() => { document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ } klocka += 120_000; vi.spyOn(Date, 'now').mockImplementation(() => klocka); taAllt(); gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null }); });
afterEach(() => { try { if (root) act(() => root.unmount()); } catch { /* */ } vi.restoreAllMocks(); });

/** Punkten maskinen ska nå: symbolens plats, linjens första punkt, en punkt inne i ytan. */
function mal(m: any): { lat: number; lon: number } {
  if (m.isMarker) return svgToLatLon(m.x, m.y);
  if (m.isLine) return svgToLatLon(m.path[0].x, m.path[0].y);
  const ring = m.path.map((p: any) => svgToLatLon(p.x, p.y));
  const xs = m.path.map((p: any) => p.x), ys = m.path.map((p: any) => p.y);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) { const p = svgToLatLon(x, y); if (arInnePolygon(p, [ring])) return p; }
  throw new Error('ingen punkt inne i ytan');
}
const HAK: [string, number, number][] = [['norr', 1, 0], ['öst', 0, 1], ['söder', -1, 0], ['väst', 0, -1]];
const STEG_M = [150, 100, 70, 50, 35, 25, 15, 8, 3];

/** Kör mot målet från ett håll. Föraren trycker Uppfattat på det stora kortet så snart det inte är målet. Returnerar vad som setts längs vägen. */
async function kor(m: any, hak: [string, number, number]) {
  const id = String(m.id); const p = mal(m);
  const sett = { stor: false, fler: false, uppfattat: 0, kortIds: [] as string[] };
  for (const meter of STEG_M) {
    await flytta(p.lat + hak[1] * meter * M_LAT, p.lon + hak[2] * meter * M_LON);
    // Allt som syns FÖRE trycket räknas (målet i "+"-raden är synligt för föraren), sedan trycker föraren Uppfattat på det som INTE är målet.
    for (let f = 0; f < 8; f++) {
      if (ut.kort?.id === id) sett.stor = true;
      if (ut.fler.some((x) => x.id === id)) sett.fler = true;
      if (!(ut.kort && ut.kort.id !== id && ut.settRad && ut.settRad.id !== id)) break;
      sett.kortIds.push(ut.kort.id); act(() => ut.kvittera()); sett.uppfattat++; await tom();
    }
    if (ut.kort?.id === id) sett.stor = true;
    if (ut.fler.some((x) => x.id === id)) sett.fler = true;
  }
  return sett;
}

describe('Brokamåla: varje Viktigt-markering nås på vägen dit, med Vidas ytor och punkter runt omkring', () => {
  it('fixturerna hänger ihop: 12 Viktigt-markeringar, alla med en markering i listan', () => {
    expect(RADER).toHaveLength(12);
    for (const r of RADER) expect(MARKORER.some((m) => String(m.id) === String(r.m.id)), String(r.nyckel)).toBe(true);
    expect((VIDA.features as any[]).length).toBeGreaterThan(40);
  });

  it.each(RADER.map((r) => [`${r.m.type ?? r.m.lineType ?? r.m.zoneType} · ${r.viktigt}`, r] as const))('%s: syns som kort eller i "+"-raden från minst ett håll, och är det stora kortet när korten framför trycks bort', async (_n, r) => {
    const sa = { stor: false, fler: false, kort: [] as string[] };
    for (const hak of HAK) {
      document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ }
      mount(); await tom();
      const s = await kor(r.m, hak);
      sa.stor = sa.stor || s.stor; sa.fler = sa.fler || s.fler; sa.kort.push(...s.kortIds);
      act(() => root.unmount());
    }
    // Hinder som ligger i en yta eller intill en Fara kan hamna bakom det kortet i "+"-raden — men ALDRIG osynliga.
    expect(sa.stor || sa.fler, `${r.viktigt}: varken stort kort eller +-rad. Korten som kom först: ${[...new Set(sa.kort)].join(', ')}`).toBe(true);
    // Med Uppfattat på det som kommer först blir markeringen det stora kortet — utom linjer/ytor som bara larmar inne i sig själva på en annan nivå.
    if (r.m.isMarker) expect(sa.stor, `${r.viktigt} blev aldrig det stora kortet`).toBe(true);
  });
});

describe('Varje hinder varnar EN gång — och testläget glömmer det när maskinen lämnat radien', () => {
  const manual = RADER.find((r) => r.m.type === 'manualfelling')!.m;
  const lang = (p: { lat: number; lon: number }) => ({ lat: p.lat + 300 * M_LAT, lon: p.lon });

  it('RIKTIG KÖRNING: efter att kortet visats och maskinen kört ifrån kommer inget nytt kort vid nästa närmande (EN varning per hinder) — och loggen säger varför', async () => {
    mount(); await tom();
    const a = await kor(manual, HAK[0]); expect(a.stor).toBe(true);
    for (let i = 0; i < 3; i++) await flytta(lang(mal(manual)).lat + i * M_LAT, mal(manual).lon);
    taAllt();
    const b = await kor(manual, HAK[1]);
    expect(b.stor).toBe(false); expect(b.fler).toBe(false);
    const rad = taAllt().filter((x) => x.namn === 'larm:hinder' && (x.detalj as any)?.id === String(manual.id)).map((x) => (x.detalj as any).beslut);
    expect(rad).toContain('tyst:varnad');
  });

  it('TESTLÄGE (torr): maskinen lämnar radien och kommer tillbaka — kortet kommer igen, varje gång', async () => {
    mount({ torr: true }); await tom();
    for (let varv = 0; varv < 3; varv++) {
      const s = await kor(manual, HAK[varv % 4]);
      const hl = taAllt().filter((x) => x.namn === 'larm:hinder' && (x.detalj as any)?.id === String(manual.id)).map((x) => JSON.stringify(x.detalj));
      expect(s.stor || s.fler, `varv ${varv + 1}: ${JSON.stringify(s)} LOGG ${hl.join(' | ')}`).toBe(true);
      for (let i = 0; i < 3; i++) await flytta(lang(mal(manual)).lat + i * M_LAT, mal(manual).lon);
    }
  });

  it('TESTLÄGE: ett hinder maskinen står kvar vid förblir varnat (kortet kommer inte tillbaka medan den är kvar) — glömskan gäller bara när radien lämnats', async () => {
    mount({ torr: true }); await tom();
    const p = mal(manual);
    for (const m of [150, 60, 25, 10, 3]) await flytta(p.lat + m * M_LAT, p.lon);
    for (let f = 0; f < 4 && ut.kort && ut.kort.id !== String(manual.id) && ut.settRad; f++) { act(() => ut.kvittera()); await tom(); }
    expect(ut.kort?.id).toBe(String(manual.id));
    act(() => ut.kvittera()); await tom();
    expect(ut.kort?.id).not.toBe(String(manual.id));
    await flytta(p.lat + 4 * M_LAT, p.lon); await flytta(p.lat + 3 * M_LAT, p.lon);
    expect(ut.kort?.id).not.toBe(String(manual.id));
  });

  it('UPPFATTAT PÅ HINDRET SJÄLVT: testläget glömmer även kvittensen när maskinen lämnat radien (riktig körning gör det inte)', async () => {
    for (const torr of [true, false]) {
      document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ }
      gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null });   // varje varv börjar utan position (annars står maskinen kvar vid målet från förra varvet)
      mount({ torr }); await tom();
      const p = mal(manual);
      for (const m of [150, 60, 25, 10]) await flytta(p.lat + m * M_LAT, p.lon);
      for (let f = 0; f < 6 && ut.kort && ut.kort.id !== String(manual.id) && ut.settRad && ut.settRad.id !== String(manual.id); f++) { act(() => ut.kvittera()); await tom(); }
      expect(ut.kort?.id, `torr=${torr}: målet blev aldrig stort kort`).toBe(String(manual.id));
      act(() => ut.kvittera()); await tom();                                           // föraren trycker Uppfattat på just manuell fällning
      expect(ut.kort?.id).not.toBe(String(manual.id));
      for (let i = 0; i < 3; i++) await flytta(lang(p).lat + i * M_LAT, p.lon);       // kör ifrån (>40 m) — "glöm" gäller bara i testläget
      for (const m of [150, 60, 25, 10]) await flytta(p.lat + m * M_LAT, p.lon);
      const syns = ut.kort?.id === String(manual.id) || ut.fler.some((x) => x.id === String(manual.id));
      expect(syns, `torr=${torr}`).toBe(torr);
      act(() => root.unmount());
    }
  });

  it('loggen "larm:hinder" säger kort / fler / tyst:orsak för hinder med Viktigt-rad inom 50 m, en rad per ändrat beslut', async () => {
    mount(); await tom();
    taAllt();
    await kor(manual, HAK[0]);
    const rader = taAllt().filter((x) => x.namn === 'larm:hinder' && (x.detalj as any)?.id === String(manual.id)).map((x) => (x.detalj as any).beslut);
    expect(rader.length).toBeGreaterThan(0);
    expect(rader.every((b: string) => /^(kort|fler|tyst:[a-z]+)$/.test(b))).toBe(true);
    expect(rader).toContain('kort');
    expect(new Set(rader).size).toBe(rader.length === 0 ? 0 : new Set(rader).size);
    for (let i = 1; i < rader.length; i++) expect(rader[i]).not.toBe(rader[i - 1]);
  });
});


// ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// YTOR MED VIKTIGT (Martin 2026-12-05): "Kör inte in i hänsynsområdet" kom inte — ytor räknades bara när maskinen var INNE i dem, så fart_logg hade bara symboler. Nu larmar en yta med Viktigt-rad
// vid närmande till KANTEN utifrån (som en symbol), och här körs varje Brokamåla-yta med Viktigt från UTSIDAN i steg, från fyra håll: kortet ska komma INNAN maskinen är inne.
// ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const YTOR = RADER.filter((r) => r.m.isZone);
const UT_STEG_M = [150, 100, 70, 50, 38, 30, 20, 12, 6, 2];          // meter UTANFÖR kanten
const ringAv = (m: any) => m.path.map((p: any) => svgToLatLon(p.x, p.y));
const ringVida = (f: any) => f.geometry.coordinates[0].map((c: [number, number]) => ({ lat: c[1], lon: c[0] }));

/** Kanten i riktning `hak` från en punkt inne i ytan: går ut från insidan tills positionen är utanför, steg 0,25 m. */
function kantPunkt(ring: { lat: number; lon: number }[], inre: { lat: number; lon: number }, hak: [string, number, number]) {
  let p = inre;
  for (let i = 0; i < 4000 && arInnePolygon(p, [ring]); i++) p = { lat: p.lat + hak[1] * 0.25 * M_LAT, lon: p.lon + hak[2] * 0.25 * M_LON };
  return p;
}
function inrePunkt(ring: { lat: number; lon: number }[]) {
  const la = ring.map((p: any) => p.lat), lo = ring.map((p: any) => p.lon);
  const [a, b, c, d] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  for (let y = a; y <= b; y += 0.5 * M_LAT) for (let x = c; x <= d; x += 0.5 * M_LON) if (arInnePolygon({ lat: y, lon: x }, [ring])) return { lat: y, lon: x };
  throw new Error('ingen punkt inne i ytan');
}

/** Närmar sig ytan utifrån, steg för steg. Föraren trycker Uppfattat på det stora kortet så länge det är något annat än målet (och målet inte är det som står på tur att kvitteras). */
async function narma(id: string, ring: { lat: number; lon: number }[], hak: [string, number, number]) {
  const kant = kantPunkt(ring, inrePunkt(ring), hak);
  // `kantM` = det VERKLIGA avståndet till ytans närmaste kant (en yta med smal hals eller konkav form kan ligga närmare än sträckan längs riktningen).
  const ut = { forstaSynligt: null as number | null, forstaStor: null as number | null, innanInne: false, stor: false, forstaSynligtKant: null as number | null, tystNara: [] as number[] };
  for (const meter of UT_STEG_M) {
    const pos = { lat: kant.lat + hak[1] * meter * M_LAT, lon: kant.lon + hak[2] * meter * M_LON };
    await flytta(pos.lat, pos.lon);
    expect(arInnePolygon(pos, [ring]), `testets egen kontroll: ${meter} m utanför kanten ska vara utanför`).toBe(false);
    const kantM = avstandTillYtaM(pos, [ring]);
    let sag = false;
    for (let f = 0; f < 8; f++) {
      const stor = ut_kort() === id, fler = ut_fler().includes(id);
      if (stor || fler) { sag = true; ut.innanInne = true; ut.forstaSynligt = ut.forstaSynligt ?? meter; ut.forstaSynligtKant = ut.forstaSynligtKant ?? kantM; }
      if (stor) { ut.stor = true; ut.forstaStor = ut.forstaStor ?? meter; }
      if (!(ut_kort() && ut_kort() !== id && ut_sett() && ut_sett() !== id)) break;
      act(() => ut_kvittera()); await tom();
    }
    // Inom 38 m från kanten (utanför) ska ytan synas — kortet får inte vänta tills maskinen är inne.
    if (!sag && kantM <= 38) ut.tystNara.push(Math.round(kantM));
  }
  return ut;
}
const ut_kort = () => ut.kort?.id;
const ut_fler = () => ut.fler.map((x) => x.id);
const ut_sett = () => ut.settRad?.id;
const ut_kvittera = () => ut.kvittera();

describe('YTOR MED VIKTIGT: kortet kommer INNAN maskinen är inne (Brokamålas egna ytor, fyra håll)', () => {
  it('fixturen har fem Viktigt-ytor: fyra hänsyn och en "Fäll inte ut här"', () => {
    expect(YTOR.map((r) => r.viktigt).sort()).toEqual([
      'Allt i detta hänsynsområde ska vara kvar', 'Kör inte i hänsynsytan,', 'Lämna allt innanför snitslarna', 'Mycket död ved så här ska vi fälla ut manuellt', 'Ta inga träd innanför hänsynsbanden,(Kantzon mot gyl)',
    ].sort());
  });

  it.each(YTOR.map((r) => [r.viktigt as string, r] as const))('%s: syns som kort eller "+"-rad medan maskinen är UTANFÖR, från alla fyra håll — och inte längre bort än 40 m', async (_t, r) => {
    for (const hak of HAK) {
      document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ }
      gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null });
      mount(); await tom();
      const u = await narma(String(r.m.id), ringAv(r.m), hak);
      act(() => root.unmount());
      expect(u.innanInne, `${r.viktigt} från ${hak[0]}: aldrig synlig innan maskinen var inne`).toBe(true);
      expect(u.forstaSynligtKant!, `${r.viktigt} från ${hak[0]}: kom redan ${Math.round(u.forstaSynligtKant!)} m från kanten (radien är 40 m)`).toBeLessThanOrEqual(40);
      expect(u.tystNara, `${r.viktigt} från ${hak[0]}: utanför ytan och inom 38 m från kanten utan kort (m): ${u.tystNara.join(', ')}`).toEqual([]);
    }
  });

  it('är det stora kortet utifrån i minst ett håll (med Uppfattat på det som kommer före)', async () => {
    for (const r of YTOR) {
      let stor = false;
      for (const hak of HAK) {
        document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ }
        gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null });
        mount(); await tom();
        stor = (await narma(String(r.m.id), ringAv(r.m), hak)).stor || stor;
        act(() => root.unmount());
      }
      expect(stor, `${r.viktigt}: blev aldrig det stora kortet utifrån`).toBe(true);
    }
  });

  it('VIDAS hänsynsyta (Hänsyn 1) med Viktigt larmar också från utsidan', async () => {
    const i = 23; const f = (VIDA.features as any[])[i];
    const nyckel = vidaNycklar(VIDA.features as any[])[i]!;
    const id = `vida:${f.properties._lager}:${i}`;
    for (const hak of HAK) {
      document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ }
      gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null });
      mount({ viktigt: new Map([...VIKTIGT, [nyckel, 'Kör inte in i Hänsyn 1']]) }); await tom();
      const u = await narma(id, ringVida(f), hak);
      act(() => root.unmount());
      expect(u.innanInne, `Vidas yta från ${hak[0]}`).toBe(true);
      expect(u.forstaSynligtKant!).toBeLessThanOrEqual(40);
      expect(u.tystNara).toEqual([]);
    }
  });

  it('LOGGEN larm:hinder bär ytor: avstånd till kanten, ute/inne — "ute" före "inne", kort från ≤ 40 m', async () => {
    const r = YTOR.find((x) => x.viktigt === 'Kör inte i hänsynsytan,')!;
    mount(); await tom(); taAllt();
    await narma(String(r.m.id), ringAv(r.m), HAK[0]);
    // kortets egen räkning av avståndet (kortet uppdaterar meterna själv): till kanten medan maskinen är utanför
    const ute = ut.avstandNu(String(r.m.id));
    expect(ute, 'avstandNu för en yta utanför').not.toBeNull();
    expect(ute!).toBeGreaterThan(0); expect(ute!).toBeLessThan(10);
    // och sedan in i ytan
    const ring = ringAv(r.m);
    await flytta(inrePunkt(ring).lat, inrePunkt(ring).lon);
    const rader = taAllt().filter((x) => x.namn === 'larm:hinder' && (x.detalj as any)?.id === String(r.m.id)).map((x) => x.detalj as any);
    expect(rader.length).toBeGreaterThan(0);
    for (const d of rader) { expect(d.kalla).toBe('yta'); expect(['ute', 'inne']).toContain(d.lage); }
    const forstaUte = rader.find((d) => d.lage === 'ute');
    expect(forstaUte, `ingen rad för yta med lage=ute: ${JSON.stringify(rader)}`).toBeTruthy();
    expect(forstaUte.avstand).toBeLessThanOrEqual(50);
    expect(forstaUte.avstand).toBeGreaterThan(0);
    expect(rader.findIndex((d) => d.lage === 'ute')).toBeLessThan(rader.findIndex((d) => d.lage === 'inne'));
    expect(rader.find((d) => d.lage === 'inne')?.avstand).toBe(0);
    expect(ut.avstandNu(String(r.m.id)), 'inne i ytan finns inget avstånd att visa').toBeNull();
    expect(rader.some((d) => d.beslut === 'kort' || d.beslut === 'fler')).toBe(true);
  });
});
