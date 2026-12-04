// Stämmer datan? — vaktar det som kan gå sönder tyst: ett tal som står
// "helt" fast lass eller avstånd saknas, och ett "ca" som kommer av något som
// inte ändrar talet (flytten, handsatt tid).
import { describe, expect, it } from 'vitest';
import type { MaskinDel, ObjektRad } from './objektJamforelse';
import { stammerDatan, antalSomStammer, VOLYM_GLAPP_M3 } from './stammerDatan';
import { TACKNING_KRAV } from '@/lib/faktura/fattas';

const del = (roll: MaskinDel['roll'], volym: number, extra: Partial<MaskinDel> = {}): MaskinDel => ({
  maskin_id: roll === 'skördare' ? 'GIANT' : 'ELEFANT', roll, volym, ackord: 0, timpeng: 0, timmar: 10,
  timpris: 1000, forestlinkKr: 0, manuellTid: false, ...extra,
});
const skog = (maskiner: MaskinDel[], avst: Partial<NonNullable<ObjektRad['detalj']>['avstand']> = {}, extra: Partial<ObjektRad> = {}, skotadManuell = false): ObjektRad => ({
  objekt_id: 'x', namn: 'X', volym: 1000, medelstam: 0.5, klass: 0.5, ackord: 0, timpeng: 0, diff: 0, krPerM3: null,
  egenSkotning: false, ejJamforbarOrsak: null, grund: [], maskiner,
  detalj: {
    voNummer: 'x', avraknad: '2026-11-13', stammar: 0, tillagg: [],
    avstand: { manuellM: null, lassM: 400, lassVolym: 1000, lassAntal: 60, regel: { grundavstand_m: 200, kr_per_100m: 4 }, ...avst },
    skotadManuell, terrangKr: 0, dieselBas: null, massa3mKr: null,
  },
  ...extra,
});
const namn = (id: string) => (id === 'GIANT' ? 'Giant' : 'Elefant 26');

describe('stämmer datan', () => {
  it('allt finns: inget ca, inget problem', () => {
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)]), namn, { flyttar: 1 });
    expect(d.ca).toBe(false);
    expect(d.problem).toEqual([]);
    expect(d.kort).toBeNull();
    expect(d.info.map(r => r.titel)).toEqual(['1 flytt hit registrerad']);
  });

  it('lass saknas: skotat under skördat mer än glappet ger ca', () => {
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 900)]), namn);
    expect(d.ca).toBe(true);
    expect(d.problem[0].titel.replace(/\s/g, ' ')).toBe('Lass saknas? Skotat 900 m³fub av 1 000 m³fub');
    expect(d.kort).toBe('Lass saknas');
  });

  it('glappet: inom 3 % eller 10 m³ är ingen skillnad', () => {
    expect(stammerDatan(skog([del('skördare', 1000), del('skotare', 971)]), namn).ca).toBe(false);
    expect(stammerDatan(skog([del('skördare', 1000), del('skotare', 969)]), namn).ca).toBe(true);
    // Liten trakt: 10 m³ gäller, inte 3 %.
    expect(stammerDatan(skog([del('skördare', 100), del('skotare', 100 - VOLYM_GLAPP_M3)], { lassVolym: 100 }), namn).ca).toBe(false);
    expect(stammerDatan(skog([del('skördare', 100), del('skotare', 100 - VOLYM_GLAPP_M3 - 1)], { lassVolym: 100 }), namn).ca).toBe(true);
  });

  it('skotat mer än skördat sägs också', () => {
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 1100)]), namn);
    expect(d.kort).toBe('Skotat mer än skördat');
  });

  it('ingen skotare alls: inga lass', () => {
    expect(stammerDatan(skog([del('skördare', 1000)]), namn).kort).toBe('Inga lass');
  });

  it('handsatt skotad volym: Färdigskotad (= skördat) sägs inte; en annan volym är info, aldrig ca', () => {
    expect(stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)], {}, {}, true), namn).info).toEqual([]);
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 700)], {}, {}, true), namn);
    expect(d.ca).toBe(false);
    expect(d.info[0].titel.replace(/\s/g, ' ')).toBe('Skotad volym satt för hand · 700 m³fub av 1 000 m³fub');
  });

  it('egen skotning och GROT: ingen kontroll av lass eller avstånd', () => {
    expect(stammerDatan(skog([del('skördare', 1000)], { lassM: null }, { egenSkotning: true }), namn).ca).toBe(false);
    expect(stammerDatan(skog([del('skotare', 300)], { lassM: null }), namn).ca).toBe(false);
  });

  it('avstånd saknas: ca', () => {
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)], { lassM: null, lassVolym: 0, lassAntal: 0 }), namn);
    expect(d.ca).toBe(true);
    expect(d.kort).toBe('Avstånd saknas');
  });

  it('avstånd delvis mätt: fakturans 80 %-regel, med körspåren i appen', () => {
    const tack = (v: number) => stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)], { lassVolym: v, lassAntal: 2 }), namn, {
      cykel: { lass: 85, medCykel: 70, volym: 0, volymMedCykel: 0, cykelM: 0, enkelVagM: 0, hemMedLassM: null, vidAvlaggetM: null, ytterstM: null, utan: {} },
    });
    expect(tack(TACKNING_KRAV * 1000).ca).toBe(false);
    const d = tack(190);
    expect(d.ca).toBe(true);
    expect(d.problem[0].titel).toBe('Skotningsavstånd mätt på 19 % av virket');
    expect(d.problem[0].under).toContain('Körspår saknas för 15 av 85 lass i appen.');
  });

  it('handsatt avstånd: info, inget ca', () => {
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)], { manuellM: 450, lassM: null, lassVolym: 0 }), namn);
    expect(d.ca).toBe(false);
    expect(d.info[0].titel).toBe('Skotningsavstånd satt för hand · 450 m');
  });

  it('ingen avståndsregel i prislistan: inget att kontrollera', () => {
    expect(stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)], { lassM: null, regel: null }), namn).ca).toBe(false);
  });

  it('flytten ändrar aldrig talet: aldrig ca, läsfel är fel', () => {
    const s = skog([del('skördare', 1000), del('skotare', 1000)]);
    expect(stammerDatan(s, namn, { flyttar: 'laser' }).info).toEqual([]);
    expect(stammerDatan(s, namn, { flyttar: 0 }).ca).toBe(false);
    expect(stammerDatan(s, namn, { flyttar: 0 }).info[0].titel).toBe('Ingen flytt registrerad hit');
    const f = stammerDatan(s, namn, { flyttar: null });
    expect(f.ca).toBe(false);
    expect(f.fel.map(r => r.titel)).toEqual(['Flyttarna kunde inte läsas']);
  });

  it('handsatt tid: info per maskin, inget ca', () => {
    const d = stammerDatan(skog([del('skördare', 1000), del('skotare', 1000, { manuellTid: true })]), namn);
    expect(d.ca).toBe(false);
    expect(d.info.map(r => r.titel)).toContain('Tiden satt för hand · Elefant 26');
  });

  it('antal som stämmer', () => {
    const ok = stammerDatan(skog([del('skördare', 1000), del('skotare', 1000)]), namn);
    const ca = stammerDatan(skog([del('skördare', 1000), del('skotare', 500)]), namn);
    expect(antalSomStammer([ok, ca, ok])).toEqual({ stammer: 2, av: 3 });
  });
});
