// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { GPS_TAKT, STANDARD_TAKT, nyttTakt, stegaTakt, spolaTakt, arDubblett, avstandM, hamtaTaktKonfig, type TaktFix, type TaktTillstand } from './gpsTakt';

// En maskin som kör rakt norrut. 1 m ≈ 1/111320 grader latitud.
const M = 1 / 111_320;
const punkt = (norrM: number, ostM = 0): TaktFix => ({ lat: 56.6 + norrM * M, lon: 14.8 + ostM * M / Math.cos(56.6 * Math.PI / 180) });

/** Kör en ström av fixar genom grinden. Returnerar vilka som släpptes (index) och skälen. */
function kor(hz: number, sek: number, fart: number, startNu = 1_000_000, brus = 0) {
  let t: TaktTillstand = nyttTakt();
  const tagna: number[] = [];
  const skal: Record<string, number> = { tagen: 0, dubblett: 0, for_tidigt: 0, litet_steg: 0 };
  const n = Math.round(hz * sek);
  let slump = 12345;
  const rnd = () => { slump = (slump * 1664525 + 1013904223) % 4294967296; return slump / 4294967296 - 0.5; };
  for (let i = 0; i < n; i++) {
    const nu = startNu + Math.round((i * 1000) / hz);
    const f = punkt((fart * i) / hz + rnd() * brus, rnd() * brus);
    const s = stegaTakt(t, f, nu);
    t = s.tillstand;
    skal[s.skal]++;
    if (s.ta) tagna.push(i);
  }
  return { tagna, skal, n, t };
}

describe('GPS-takten: högst ~2 fixar i sekunden, den nyaste, ingen gammal', () => {
  it('första fixen behandlas alltid', () => {
    const s = stegaTakt(nyttTakt(), punkt(0), 1000);
    expect(s.ta).toBe(true); expect(s.skal).toBe('tagen');
  });

  it('8 Hz (Giant) → högst 2 per sekund, och rörelsen avbryts aldrig av grinden', () => {
    const r = kor(8, 60, 2.5);   // 9 km/h
    expect(r.tagna.length).toBeLessThanOrEqual(2 * 60 + 1);
    expect(r.tagna.length).toBeGreaterThanOrEqual(2 * 60 - 2);
    // mellanrummet mellan två behandlade fixar är aldrig under intervallet
    for (let i = 1; i < r.tagna.length; i++) expect(((r.tagna[i] - r.tagna[i - 1]) * 1000) / 8).toBeGreaterThanOrEqual(GPS_TAKT.MIN_INTERVALL_MS);
  });

  it('23 Hz (H8 via Eltima) → fortfarande högst 2 per sekund', () => {
    const r = kor(23, 60, 2.5);
    expect(r.tagna.length).toBeLessThanOrEqual(2 * 60 + 1);
    // var 12:e fix (522 ms) på 23 Hz → ~1,9 per sekund: under taket, aldrig över
    expect(r.tagna.length).toBeGreaterThanOrEqual(1.8 * 60);
  });

  it('telefon (1 Hz) släpps igenom helt — grinden rör inte en källa som redan är lugn', () => {
    const r = kor(1, 120, 1.4);
    expect(r.tagna.length).toBe(r.n);
  });

  it('en dubblett (exakt samma position en gång till) kastas, också efter intervallet', () => {
    let t = nyttTakt();
    const f = punkt(5);
    t = stegaTakt(t, f, 1000).tillstand;
    const d = stegaTakt(t, { ...f }, 5000);   // 4 s senare men samma position: samma mening levererad igen, ingen ny information
    expect(d.ta).toBe(false); expect(d.skal).toBe('dubblett');
  });

  it('en dubblett skriver inte över den väntande (nyare) fixen', () => {
    let t = nyttTakt();
    t = stegaTakt(t, punkt(0), 1000).tillstand;
    const nyare = punkt(1);
    t = stegaTakt(t, nyare, 1100).tillstand;   // för tidigt → väntar
    expect(t.vantar).toEqual(nyare);
    t = stegaTakt(t, { ...nyare }, 1150).tillstand;   // samma igen → dubblett
    expect(t.vantar).toEqual(nyare);
  });

  it('hjärtslaget är fast: över intervallet men under telefonens 1 Hz — oberoende av konstanten som testas', () => {
    expect(GPS_TAKT.MIN_INTERVALL_MS).toBe(500);
    expect(GPS_TAKT.HJARTSLAG_MS).toBeGreaterThanOrEqual(GPS_TAKT.MIN_INTERVALL_MS);
    expect(GPS_TAKT.HJARTSLAG_MS).toBeLessThanOrEqual(1000);
    expect(GPS_TAKT.MIN_STEG_M).toBeLessThanOrEqual(1);
  });

  it('en stillastående maskin behandlas ändå ungefär en gång i sekunden (hjärtslaget) — "GPS saknas" utlöses aldrig av grinden', () => {
    const r = kor(23, 30, 0, 1_000_000, 0.05);   // står still, brus 5 cm
    const perSek = 1000 / GPS_TAKT.HJARTSLAG_MS;   // 1,25 per sekund
    expect(r.tagna.length).toBeGreaterThanOrEqual(30 * perSek * 0.9);
    expect(r.tagna.length).toBeLessThanOrEqual(30 * perSek + 2);
    expect(r.tagna.length).toBeLessThan(r.n / 10);   // och långt färre än strömmen (690)
    // aldrig längre än hjärtslaget + en fix-period mellan två behandlade
    for (let i = 1; i < r.tagna.length; i++) expect(((r.tagna[i] - r.tagna[i - 1]) * 1000) / 23).toBeLessThanOrEqual(GPS_TAKT.HJARTSLAG_MS + 1000 / 23 + 1);
  });

  it('ett steg över gränsen släpps direkt efter intervallet, även före hjärtslaget', () => {
    let t = nyttTakt();
    t = stegaTakt(t, punkt(0), 0).tillstand;
    const s = stegaTakt(t, punkt(GPS_TAKT.MIN_STEG_M + 0.3), GPS_TAKT.MIN_INTERVALL_MS + 10);
    expect(s.ta).toBe(true);
  });

  it('ett steg under gränsen väntar tills hjärtslaget gått', () => {
    let t = nyttTakt();
    t = stegaTakt(t, punkt(0), 0).tillstand;
    const fore = stegaTakt(t, punkt(GPS_TAKT.MIN_STEG_M - 0.2), GPS_TAKT.MIN_INTERVALL_MS + 10);
    expect(fore.ta).toBe(false); expect(fore.skal).toBe('litet_steg');
    const efter = stegaTakt(fore.tillstand, punkt(GPS_TAKT.MIN_STEG_M - 0.1), GPS_TAKT.HJARTSLAG_MS + 10);
    expect(efter.ta).toBe(true);
  });

  it('SENASTE fixen gäller: spolaTakt släpper den nyaste som kom, aldrig en äldre', () => {
    let t = nyttTakt();
    t = stegaTakt(t, punkt(0), 0).tillstand;
    t = stegaTakt(t, punkt(1), 100).tillstand;   // för tidigt
    t = stegaTakt(t, punkt(2), 200).tillstand;   // för tidigt, nyare
    t = stegaTakt(t, punkt(3), 300).tillstand;   // för tidigt, nyast
    const innan = spolaTakt(t, 400);
    expect(innan.fix).toBeNull();   // intervallet har inte gått
    const sen = spolaTakt(t, 600);
    expect(sen.fix).toEqual(punkt(3));
    expect(sen.tillstand.vantar).toBeNull();
    expect(spolaTakt(sen.tillstand, 700).fix).toBeNull();   // inget kvar att släppa
  });

  it('spolaTakt släpper inget ett litet steg förrän hjärtslaget gått', () => {
    let t = nyttTakt();
    t = stegaTakt(t, punkt(0), 0).tillstand;
    t = stegaTakt(t, punkt(0.2), 600).tillstand;   // litet steg
    expect(spolaTakt(t, 700).fix).toBeNull();
    expect(spolaTakt(t, GPS_TAKT.HJARTSLAG_MS + 5).fix).toEqual(punkt(0.2));
  });

  it('klockan som hoppar bakåt fastnar inte: nästa fix släpps', () => {
    let t = nyttTakt();
    t = stegaTakt(t, punkt(0), 100_000).tillstand;
    const s = stegaTakt(t, punkt(5), 50_000);
    expect(s.ta).toBe(true);
  });

  it('avstånd och dubblettjämförelse', () => {
    expect(avstandM(punkt(0), punkt(10))).toBeCloseTo(10, 1);
    expect(avstandM(punkt(0, 0), punkt(0, 7))).toBeCloseTo(7, 1);
    expect(arDubblett(punkt(3), punkt(3))).toBe(true);
    expect(arDubblett(punkt(3), punkt(3.01))).toBe(false);
    expect(arDubblett(null, punkt(3))).toBe(false);
  });
});

describe('konfigurerbar per enhet', () => {
  beforeEach(() => { try { localStorage.removeItem('gps_takt_v1'); } catch { /* */ } });

  it('standard utan eget val', () => { expect(hamtaTaktKonfig()).toEqual(STANDARD_TAKT); });

  it('eget val läses och klamras till något rimligt', () => {
    localStorage.setItem('gps_takt_v1', JSON.stringify({ intervallMs: 250, stegM: 1, hjartslagMs: 2000 }));
    expect(hamtaTaktKonfig()).toEqual({ intervallMs: 250, stegM: 1, hjartslagMs: 2000 });
    localStorage.setItem('gps_takt_v1', JSON.stringify({ intervallMs: 99999, stegM: -3, hjartslagMs: 1 }));
    const k = hamtaTaktKonfig();
    expect(k.intervallMs).toBe(5000); expect(k.stegM).toBe(0); expect(k.hjartslagMs).toBe(5000);   // hjärtslaget kan aldrig vara kortare än intervallet
  });

  it('trasigt värde → standard', () => {
    localStorage.setItem('gps_takt_v1', '{inte json');
    expect(hamtaTaktKonfig()).toEqual(STANDARD_TAKT);
  });

  it('med ett eget intervall används det', () => {
    let t = nyttTakt();
    const k = { intervallMs: 100, stegM: 0, hjartslagMs: 100 };
    t = stegaTakt(t, punkt(0), 0, k).tillstand;
    expect(stegaTakt(t, punkt(1), 120, k).ta).toBe(true);
  });
});
