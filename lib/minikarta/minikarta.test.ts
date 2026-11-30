import { describe, expect, it } from 'vitest';
import { franLokal, M_PER_GRAD, rutaFor, rutaNV, rutorFor, tillLokal, valjZoom, riktning, ZOOM_MAX, ZOOM_MIN } from './projektion';
import { nyRorelse, RORELSE, stegaRorelse, type RorelseState } from './rorelse';
import { byggBana, nySim, simPosition, stegaSim } from './simulering';
import { laggRitning, nyMatning, sammanfatta, SPARA_MS } from './matning';
import { Logg, LOGG_NYCKEL, LOGG_MAX } from './logg';
import { forenklaGeometri, mittAv } from './forenkla';

const MITT = { lat: 56.4, lng: 15.2 };

describe('projektion', () => {
  it('lokala meter går att vända tillbaka (centimeter)', () => {
    const p = franLokal(MITT, { x: 123.4, y: -87.6 });
    const l = tillLokal(MITT, p);
    expect(l.x).toBeCloseTo(123.4, 3); expect(l.y).toBeCloseTo(-87.6, 3);
  });
  it('en grad norrut är M_PER_GRAD meter, öster skalas med cos(lat)', () => {
    expect(tillLokal(MITT, { lat: MITT.lat + 1, lng: MITT.lng }).y).toBeCloseTo(M_PER_GRAD, 3);
    expect(tillLokal(MITT, { lat: MITT.lat, lng: MITT.lng + 1 }).x).toBeCloseTo(M_PER_GRAD * Math.cos((MITT.lat * Math.PI) / 180), 3);
  });
  it('riktning: norr 0, öster 90, söder 180, väster 270', () => {
    expect(riktning(MITT, franLokal(MITT, { x: 0, y: 50 }))).toBeCloseTo(0, 5);
    expect(riktning(MITT, franLokal(MITT, { x: 50, y: 0 }))).toBeCloseTo(90, 5);
    expect(riktning(MITT, franLokal(MITT, { x: 0, y: -50 }))).toBeCloseTo(180, 5);
    expect(riktning(MITT, franLokal(MITT, { x: -50, y: 0 }))).toBeCloseTo(270, 5);
  });
  it('rutans nordvästra hörn ligger i rutan själv och rutan norr/väster om punkten är en lägre x/y', () => {
    const z = 17; const r = rutaFor(z, MITT);
    const nv = rutaNV(z, r.x, r.y); const so = rutaNV(z, r.x + 1, r.y + 1);
    expect(MITT.lat).toBeLessThanOrEqual(nv.lat); expect(MITT.lat).toBeGreaterThan(so.lat);
    expect(MITT.lng).toBeGreaterThanOrEqual(nv.lng); expect(MITT.lng).toBeLessThan(so.lng);
  });
  it('zoomen klamras till 15–18 och ökar med skärmtätheten', () => {
    expect(valjZoom(0.001, MITT.lat)).toBe(ZOOM_MIN);
    expect(valjZoom(1000, MITT.lat)).toBe(ZOOM_MAX);
    expect(valjZoom(2, MITT.lat)).toBeGreaterThanOrEqual(valjZoom(1, MITT.lat));
  });
  it('rutorna täcker cirkeln och är aldrig fler än taket', () => {
    const z = 17; const r = rutorFor(MITT, 100, z);
    expect(r.length).toBeGreaterThanOrEqual(1);
    expect(r.some((t) => t.x === rutaFor(z, MITT).x && t.y === rutaFor(z, MITT).y)).toBe(true);
    expect(rutorFor(MITT, 50_000, 18, 36).length).toBe(36);
  });
});

describe('rörelse (kör / står still med fördröjning)', () => {
  const kor = (s: RorelseState, fart: number, fran: number, till: number) => { let x = s; for (let t = fran; t <= till; t += 1000) x = stegaRorelse(x, fart, t); return x; };
  it('står still först efter 20 s — ett kort stopp krymper inte', () => {
    let s = nyRorelse('kor', 0);
    s = kor(s, 0, 0, 19_000); expect(s.lage).toBe('kor');
    s = kor(s, 0, 20_000, 20_000); expect(s.lage).toBe('still');
  });
  it('ett stopp på 10 s avbryts när maskinen rör sig igen', () => {
    let s = nyRorelse('kor', 0);
    s = kor(s, 0, 0, 10_000); s = kor(s, 3, 11_000, 14_000);
    expect(s.lage).toBe('kor'); expect(s.kandidat).toBeNull();
    s = kor(s, 0, 15_000, 30_000); expect(s.lage).toBe('kor');   // klockan startar om från 15 s
    s = kor(s, 0, 31_000, 36_000); expect(s.lage).toBe('still');
  });
  it('kör först efter 5 s över 1 km/h', () => {
    let s = nyRorelse('still', 0);
    s = kor(s, 3, 0, 4_000); expect(s.lage).toBe('still');
    s = kor(s, 3, 5_000, 5_000); expect(s.lage).toBe('kor');
  });
  it('GPS-brus under 1 km/h räknas som stilla och en fart över räknas som kör', () => {
    expect(RORELSE.korFartKmh).toBe(1);
    const a = kor(nyRorelse('kor', 0), 0.8, 0, 21_000); expect(a.lage).toBe('still');
    const b = kor(nyRorelse('still', 0), 1.2, 0, 6_000); expect(b.lage).toBe('kor');
  });
  it('okänd fart ändrar ingenting', () => {
    const s = nyRorelse('kor', 0);
    expect(stegaRorelse(s, null, 99_999)).toBe(s);
    expect(stegaRorelse(s, NaN, 99_999)).toBe(s);
  });
});

describe('simulering', () => {
  const ring: [number, number][] = [[15.2, 56.4], [15.202, 56.4], [15.202, 56.401], [15.2, 56.401], [15.2, 56.4]];
  it('banan är sluten och ett varv är ett helt varv', () => {
    const b = byggBana([ring], MITT);
    const a = simPosition(b, 0), c = simPosition(b, b.langd);
    expect(c.pos.lat).toBeCloseTo(a.pos.lat, 7); expect(c.pos.lng).toBeCloseTo(a.pos.lng, 7);
  });
  it('utan geometri blir banan en cirkel med omkrets ≈ 2π·60 m', () => {
    const b = byggBana([], MITT);
    expect(b.langd).toBeGreaterThan(370); expect(b.langd).toBeLessThan(378);
  });
  it('sträckan räknas ur klockan: ett strypt tick (30 s) ger 30 s körning, och stillastående ger noll', () => {
    let s = nySim(); s = stegaSim(s, 0, 4); s = stegaSim(s, 30_000, 4);
    expect(s.strackaM).toBeCloseTo((4 / 3.6) * 30, 5);
    s = { ...s, kor: false }; const fore = s.strackaM; s = stegaSim(s, 90_000, 4);
    expect(s.strackaM).toBe(fore);
  });
  it('kursen följer banans sida', () => {
    const b = byggBana([ring], MITT);
    expect(simPosition(b, 10).kurs).toBeCloseTo(90, 0);   // första sidan går österut
  });
});

describe('mätning', () => {
  it('sammanfattar bara fönstret och kan skilja med och utan flygfoto', () => {
    const m = nyMatning(0);
    for (let i = 0; i < 30; i++) laggRitning(m, { t: 1000 * i, ms: 4, flyg: true });
    for (let i = 30; i < 60; i++) laggRitning(m, { t: 1000 * i, ms: 1, flyg: false });
    const a = sammanfatta(m, 59_999, 60_000); expect(a.antal).toBe(60);
    const med = sammanfatta(m, 59_999, 60_000, true), utan = sammanfatta(m, 59_999, 60_000, false);
    expect(med.antal).toBe(30); expect(med.medelMs).toBe(4); expect(utan.medelMs).toBe(1);
    expect(med.andelProcent).toBeCloseTo((30 * 4) / 60_000 * 100, 5);
    expect(sammanfatta(m, 200_000, 60_000).antal).toBe(0);
  });
  it('gamla ritningar rensas', () => {
    const m = nyMatning(0);
    laggRitning(m, { t: 0, ms: 1, flyg: true }); laggRitning(m, { t: SPARA_MS + 5, ms: 1, flyg: true });
    expect(m.ritningar.length).toBe(1);
  });
});

describe('logg', () => {
  const minne = () => { const d: Record<string, string> = {}; return { getItem: (k: string) => d[k] ?? null, setItem: (k: string, v: string) => { d[k] = v; }, removeItem: (k: string) => { delete d[k]; }, d }; };
  it('sparas i minnet och läses tillbaka av nästa körning', () => {
    const mn = minne();
    const a = new Logg(mn); a.start([]); a.add('hej', 1000); a.add('då', 2000);
    const b = new Logg(mn); const fore = b.laddaFran();
    expect(fore.map((r) => r.text)).toEqual(['hej', 'då']);
  });
  it('håller högst LOGG_MAX rader och tål trasig lagring', () => {
    const mn = minne(); const l = new Logg(mn); l.start([]);
    for (let i = 0; i < LOGG_MAX + 25; i++) l.add(`r${i}`, i);
    expect(l.rader().length).toBe(LOGG_MAX); expect(l.rader()[0].text).toBe('r25');
    mn.d[LOGG_NYCKEL] = '{trasig'; expect(new Logg(mn).laddaFran()).toEqual([]);
    expect(() => new Logg({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } }).add('ok')).not.toThrow();
  });
});

describe('forenkla geometri', () => {
  const sq = (x: number, y: number, d: number) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  const fc = { features: [
    { properties: { _lager: 'L_TRAKTDEL' }, geometry: { type: 'Polygon', coordinates: [...sq(15.2, 56.4, 0.002), [[15.2005, 56.4005], [15.2007, 56.4005], [15.2007, 56.4007], [15.2005, 56.4005]]] } },
    { properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: '24' }, geometry: { type: 'MultiPolygon', coordinates: [sq(15.201, 56.401, 0.0003), sq(15.2012, 56.4012, 0.0003)] } },
    { properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: '71' }, geometry: { type: 'Polygon', coordinates: sq(15.2, 56.4, 0.0001) } },
    { properties: { _lager: 'SV_FASTIGHET' }, geometry: { type: 'Polygon', coordinates: sq(15.1, 56.3, 0.1) } },
    { properties: { _lager: 'L_RAA_POINT_101' }, geometry: { type: 'Point', coordinates: [15.2, 56.4] } },
  ] };
  it('tar traktgräns och hänsyn (yttre ringar), inte Övrigt, fastighet eller punkter', () => {
    const f = forenklaGeometri(fc);
    expect(f.grans.length).toBe(1); expect(f.grans[0].length).toBe(5);
    expect(f.ytor.length).toBe(2); expect(f.ytor.every((y) => y.typ === 'hansyn')).toBe(true);
  });
  it('tål null och tom geometri', () => {
    expect(forenklaGeometri(null)).toEqual({ grans: [], ytor: [] });
    expect(forenklaGeometri({ features: null })).toEqual({ grans: [], ytor: [] });
    expect(mittAv([])).toBeNull();
  });
  it('mitten ligger inne i gränsen', () => {
    const m = mittAv(forenklaGeometri(fc).grans)!;
    expect(m.lng).toBeGreaterThan(15.2); expect(m.lng).toBeLessThan(15.202);
  });
});
