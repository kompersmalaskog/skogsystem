// Körpilarna glider UTAN att kartan får ny data (lib/korPilAnim, lib/korordning pilFaser). Bevisen:
//   1. platserna: vid varje fas syns EXAKT de platser den gamla klockan skrev (pilPunkter) — inom en rutas bredd (en fas = ~0,96 m)
//   2. kartan skrivs en gång: setData EN gång när vägen byts, därefter bara feature-state — aldrig mer data
//   3. rörelsen: samma hastighet (PIL.HASTIGHET_MS), samma takt, samma antal pilar
//   4. kartan lämnas ren när klockan stannar; en väg utanför bilden väcker ingenting
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PIL, PIL_ANIM, langdM, pilFasVid, pilFaser, pilPunkter, type LngLat } from './korordning';
import { KorPilAnim, SYNLIG_VAR_N_TICK, type PilKarta } from './korPilAnim';
import { KOR_PIL_ANIM_KALLA } from './korordningKarta';

const fix = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/__fixtures__/korordning_arvidstorp_2026-10-25.json'), 'utf8'));
const vagar: Array<{ id: string; coords: LngLat[] }> = fix.vagar.filter((v: any) => v.coords.length >= 3);
// En lång, krokig väg (~600 m) så att flera pilar och många faser provas.
const lang: LngLat[] = Array.from({ length: 60 }, (_, i) => [15.36 + i * 0.00012, 56.288 + Math.sin(i / 6) * 0.0004] as LngLat);
const alla = [...vagar, { id: 'lang', coords: lang }];

const meter = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => Math.hypot((a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 111320);

/** En låtsaskarta som loggar allt klockan gör. */
function karta(opt: { synlig?: boolean } = {}) {
  const l = { setData: [] as any[], fs: [] as Array<{ id: number; syn: boolean }>, borttagna: 0, bounds: opt.synlig === false ? { w: 0, e: 0.001, s: 0, n: 0.001 } : { w: 14, e: 16, s: 55, n: 57 } };
  const k: PilKarta = {
    getSource: () => ({ setData: (d: any) => { l.setData.push(d); } }),
    setFeatureState: (f, st) => { l.fs.push({ id: f.id, syn: !!(st as any).syn }); },
    removeFeatureState: () => { l.borttagna++; },
    getBounds: () => ({ getWest: () => l.bounds.w, getEast: () => l.bounds.e, getSouth: () => l.bounds.s, getNorth: () => l.bounds.n }),
  };
  return { k, l };
}
/** Vilka punkt-id:n som syns nu (läst ur loggen av feature-state). */
const synliga = (fs: Array<{ id: number; syn: boolean }>) => { const s = new Set<number>(); for (const e of fs) { if (e.syn) s.add(e.id); else s.delete(e.id); } return s; };

describe('pilFaser — alla platser en pil kan ha', () => {
  it('en punkt var ~0,96 m, fas = nummer % faser, lika många pilar per fas som antal pilar', () => {
    for (const v of alla) {
      const f = pilFaser(v.coords, false)!;
      expect(f).not.toBeNull();
      expect(f.punkter.length).toBe(f.antal * f.faser);
      for (let k = 0; k < f.faser; k++) expect(f.punkter.filter((p) => p.fas === k).length, `${v.id} fas ${k}`).toBe(f.antal);
      f.punkter.forEach((p, j) => expect(p.fas).toBe(j % f.faser));
      expect(f.steg / f.faser).toBeGreaterThan(0.9);
      expect(f.steg / f.faser).toBeLessThan(1.05);
    }
  });
  it('för kort väg: inga pilar (som pilPunkter)', () => {
    const kort: LngLat[] = [[15, 56], [15.00001, 56.00001]];
    expect(pilFaser(kort, false)).toBeNull();
    expect(pilPunkter(kort, false, 0)).toEqual([]);
  });
  it('vid varje fas syns exakt de platser den gamla klockan skrev (inom en rutas bredd) — också bakifrån körda vägar', () => {
    for (const v of alla) for (const bak of [false, true]) {
      const f = pilFaser(v.coords, bak)!;
      for (const tMs of [0, 200, 1000, 2600, 4999, 7777, 12345, 61000]) {
        const k = pilFasVid(tMs, f.steg, f.faser);
        const nya = f.punkter.filter((p) => p.fas === k);
        const gamla = pilPunkter(v.coords, bak, tMs, false);
        expect(nya.length, `${v.id} t=${tMs}`).toBe(gamla.length);
        nya.forEach((n, i) => {
          expect(meter(n, gamla[i]), `${v.id} bak=${bak} t=${tMs} pil ${i}`).toBeLessThan(f.steg / f.faser + 1e-6);
          // Riktningen är vägens riktning där pilen ligger. Ligger ett hörn inom en ruta från platsen kan den ena sidan av hörnet ha hamnat på andra sidan — då får riktningen skilja.
          const narHorn = v.coords.some((c) => meter({ lng: c[0], lat: c[1] }, gamla[i]) < f.steg / f.faser + 0.5);
          if (!narHorn) expect(Math.abs(((n.riktning - gamla[i].riktning + 540) % 360) - 180), 'riktningen').toBeLessThan(1);
        });
      }
    }
  });
  it('hastigheten är PIL.HASTIGHET_MS: ett helt varv (en pilplats framåt) tar steg / 4,8 s', () => {
    for (const v of alla) {
      const f = pilFaser(v.coords, false)!;
      const varvMs = (f.steg / PIL.HASTIGHET_MS) * 1000;
      expect(pilFasVid(0, f.steg, f.faser)).toBe(0);
      expect(pilFasVid(varvMs * 0.999, f.steg, f.faser)).toBe(f.faser - 1);
      expect(pilFasVid(varvMs * 1.0005, f.steg, f.faser)).toBe(0);
      // alltid framåt: fasen växer med tiden inom ett varv
      let prev = -1; for (let t = 0; t < varvMs; t += PIL_ANIM.TICK_MS) { const k = pilFasVid(t, f.steg, f.faser); expect(k).toBeGreaterThanOrEqual(prev); prev = k; }
    }
  });
  it('en mycket lång väg får färre faser (men aldrig färre än MIN_FASER): punkterna håller sig vid taket', () => {
    const fem: LngLat[] = Array.from({ length: 80 }, (_, i) => [15 + i * 0.001, 56] as LngLat);   // ~5 km
    expect(langdM(fem)).toBeGreaterThan(4500);
    const f = pilFaser(fem, false)!;
    expect(f.punkter.length).toBeLessThanOrEqual(PIL_ANIM.MAX_PUNKTER);
    expect(f.faser).toBeLessThan(25);
    expect(f.faser).toBeGreaterThanOrEqual(PIL_ANIM.MIN_FASER);
    // en 12 km lång väg: golvet MIN_FASER går före taket (en väg är aldrig så lång på en trakt)
    const tolv: LngLat[] = Array.from({ length: 200 }, (_, i) => [15 + i * 0.001, 56] as LngLat);
    expect(pilFaser(tolv, false)!.faser).toBe(PIL_ANIM.MIN_FASER);
  });
});

describe('KorPilAnim — kartan skrivs en gång, sedan bara feature-state', () => {
  it('start skriver källan EN gång; hundra tick därefter skriver ingen ny data', () => {
    const { k, l } = karta();
    const a = new KorPilAnim(k, { id: 'lang', coords: lang, bak: false });
    expect(a.start(0)).toBe(true);
    expect(l.setData.length).toBe(1);
    expect(l.setData[0].features.length).toBe(pilFaser(lang, false)!.punkter.length);
    for (let t = 200; t <= 20000; t += PIL_ANIM.TICK_MS) a.tickFram(t);
    expect(l.setData.length).toBe(1);   // ← det här är bevisen: inga fler skrivningar av källan, hur länge pilarna än rör sig
  });
  it('varje tick visar exakt de punkter som fasen säger — och döljer de förra', () => {
    const { k, l } = karta();
    const f = pilFaser(lang, false)!;
    const a = new KorPilAnim(k, { id: 'lang', coords: lang, bak: false });
    a.start(0);
    for (let t = 0; t <= 9000; t += PIL_ANIM.TICK_MS) {
      a.tickFram(t);
      const syn = synliga(l.fs);
      const fas = pilFasVid(t, f.steg, f.faser);
      expect([...syn].sort((x, y) => x - y)).toEqual(f.punkter.map((p, j) => (p.fas === fas ? j : -1)).filter((j) => j >= 0));
    }
  });
  it('en tick utan ny fas skriver ingenting alls', () => {
    const { k, l } = karta();
    const a = new KorPilAnim(k, { id: 'lang', coords: lang, bak: false });
    a.start(0);
    const n = l.fs.length;
    a.tickFram(10); a.tickFram(20);   // samma fas som start (en fas är ~200 ms)
    expect(l.fs.length).toBe(n);
  });
  it('en väg utanför bilden väcker inga pilar; när den kommer tillbaka hoppar de rätt', () => {
    const { k, l } = karta({ synlig: false });
    const a = new KorPilAnim(k, { id: 'lang', coords: lang, bak: false });
    a.start(0);
    const efterStart = l.fs.length;
    for (let t = 200; t <= 6000; t += PIL_ANIM.TICK_MS) a.tickFram(t);
    expect(l.fs.length).toBe(efterStart);
    // bilden flyttas hit: nästa kontroll (var N:e tick) tar upp den
    l.bounds = { w: 14, e: 16, s: 55, n: 57 };
    for (let i = 0; i < SYNLIG_VAR_N_TICK + 1; i++) a.tickFram(7000 + i * PIL_ANIM.TICK_MS);
    expect(l.fs.length).toBeGreaterThan(efterStart);
    const f = pilFaser(lang, false)!;
    const sistaFas = pilFasVid(7000 + SYNLIG_VAR_N_TICK * PIL_ANIM.TICK_MS, f.steg, f.faser);
    expect([...synliga(l.fs)].every((j) => f.punkter[j].fas === sistaFas)).toBe(true);
    expect(synliga(l.fs).size).toBe(f.antal);
  });
  it('stop tömmer källan och tillståndet; start på en annan väg börjar om', () => {
    const { k, l } = karta();
    const a = new KorPilAnim(k, { id: 'lang', coords: lang, bak: false });
    a.start(0); const fore = l.borttagna;
    a.stop();
    expect(l.borttagna).toBe(fore + 1);
    expect(l.setData.at(-1).features).toEqual([]);
    a.tickFram(5000);   // efter stopp: ingenting
    expect(l.setData.length).toBe(2);
  });
  it('för kort väg eller saknad källa: false och ingenting skrivs', () => {
    const { k, l } = karta();
    expect(new KorPilAnim(k, { id: 'x', coords: [[15, 56], [15.00001, 56.00001]], bak: false }).start(0)).toBe(false);
    expect(l.setData.length).toBe(0);
    const utanKalla: PilKarta = { ...k, getSource: () => undefined };
    expect(new KorPilAnim(utanKalla, { id: 'lang', coords: lang, bak: false }).start(0)).toBe(false);
  });
  it('källan heter kor-pil-source', () => { expect(KOR_PIL_ANIM_KALLA).toBe('kor-pil-source'); });
});
