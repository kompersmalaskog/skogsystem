import { describe, it, expect } from 'vitest';
import { ackordDokument, nyAckordslista, ackordKvot, basmanadFor, type AckordPris } from './ackordIndex';
import type { IndexDel } from './prisindex';

const mellan = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const DELAR: IndexDel[] = [
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'diesel', varde: 52.6, andel: 13.8 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'lon', varde: 111.3, andel: 34.6 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'avskrivning', varde: 112.6, andel: 22.1 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'reparation', varde: 109.1, andel: 15.6 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'ranta', varde: 90.6, andel: 3.9 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'dack', varde: 99.6, andel: 1.6 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'administration', varde: 108.6, andel: 8.5 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'diesel', varde: 103.8, andel: 23.4 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'lon', varde: 115.0, andel: 30.7 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'avskrivning', varde: 117.1, andel: 19.8 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'reparation', varde: 112.2, andel: 13.8 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'ranta', varde: 90.2, andel: 3.3 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'dack', varde: 100.1, andel: 1.4 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'administration', varde: 112.2, andel: 7.6 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'diesel', varde: 52.8, andel: 13.7 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'lon', varde: 111.3, andel: 38.8 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'avskrivning', varde: 115.6, andel: 22.0 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'reparation', varde: 109.1, andel: 11.2 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'ranta', varde: 90.6, andel: 3.9 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'dack', varde: 97.2, andel: 3.2 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'administration', varde: 108.6, andel: 7.3 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'diesel', varde: 103.5, andel: 23.2 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'lon', varde: 115.0, andel: 34.6 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'avskrivning', varde: 120.8, andel: 19.8 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'reparation', varde: 112.2, andel: 9.9 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'ranta', varde: 90.2, andel: 3.3 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'dack', varde: 97.6, andel: 2.8 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'administration', varde: 112.2, andel: 6.5 },
];
const V = [
  { serie: 'T23_skordare', manad: '2025-06-01', varde: 95.3 }, { serie: 'T23_skordare', manad: '2026-11-01', varde: 110.8 },
  { serie: 'T23_skotare', manad: '2025-06-01', varde: 95.8 }, { serie: 'T23_skotare', manad: '2026-11-01', varde: 111.2 },
];
// Prislistan i prod 2026-12-14 (acord_priser, giltig från 2025-06-03).
const P: AckordPris[] = [
  [0.2, 81, 49], [0.25, 75, 48], [0.3, 70, 47], [0.35, 67, 46], [0.4, 62, 45], [0.45, 60, 44], [0.5, 59, 44], [0.55, 57, 44], [0.6, 56, 44],
].map(([medelstam, pris_skordare, pris_skotare]) => ({ medelstam, pris_skordare, pris_skotare, giltig_fran: '2025-06-03' }));

describe('ackordslistan med index', () => {
  it('basmånad = månaden prislistan började gälla', () => {
    expect(basmanadFor(P)).toBe('2025-06-01');
  });
  it('skördarens och skotarens del räknas upp var för sig; totalen = summan av delarna', () => {
    const r = nyAckordslista(P, ackordKvot('T23_skordare', '2025-06-01', V)!, ackordKvot('T23_skotare', '2025-06-01', V)!);
    expect(r[0]).toEqual({ medelstam: 0.2, skordare: 81, skotare: 49, total: 130, nySkordare: 94, nySkotare: 57, nyTotal: 151 });
    expect(r.at(-1)).toMatchObject({ nySkordare: 65, nySkotare: 51, nyTotal: 116 });
    for (const x of r) expect(x.nyTotal).toBe(x.nySkordare + x.nySkotare);
  });
  it('dokumentet: lista, tillägg, och vad som blivit dyrare för båda maskintyperna', () => {
    const d = ackordDokument(P, {
      avstand: { grundavstand_m: 200, kr_per_100m: 4 },
      massa3m: 10,
      traktstorlek: [{ fran_m3fub: 0, till_m3fub: 200, tillagg_kr_per_m3fub: 5 }, { fran_m3fub: 800, till_m3fub: 1500, tillagg_kr_per_m3fub: 0 }, { fran_m3fub: 2500, till_m3fub: null, tillagg_kr_per_m3fub: -2 }],
      terrang: [{ namn: 'Normal', tillagg_kr_per_m3fub: 0 }, { namn: 'Svår', tillagg_kr_per_m3fub: 4 }],
      sortiment: { grundantal: 6, kr_per_extra_sortiment: 2 },
    }, V, DELAR, '1 december 2026')!;
    expect(mellan(d.svar)).toBe('Skördarens del +16,3 %, skotarens del +16,1 %');
    expect(d.sektioner.map(s => s.rubrik)).toEqual(['Ny prislista per medelstam', 'Tillägg', 'Vad har blivit dyrare? – skördare', 'Vad har blivit dyrare? – skotare']);
    expect(mellan(d.sektioner[0].rader[0].status!)).toBe('151 kr');
    const t = d.sektioner[1].rader.map(r => [mellan(r.titel), mellan(r.status!)]);
    expect(t).toEqual([
      ['Skotningsavstånd över 200 m', '4,64 kr per 100 m'],
      ['Massaved 3 m, skotning', '11,61 kr'],
      ['Traktstorlek 0–200 m³fub', '5,81 kr'],
      ['Traktstorlek över 2 500 m³fub', '−2,32 kr'],
      ['Terräng: svår', '4,65 kr'],
      ['Fler än 6 sortiment', '2,32 kr'],
    ]);
    expect(d.not).toMatch(/ingen dieselklausul ovanpå/);
  });
  it('saknas ett indexvärde: ingen lista', () => {
    expect(ackordDokument(P, {}, V.filter(v => v.serie === 'T23_skordare'), DELAR, '1 december 2026')).toBeNull();
  });
});
