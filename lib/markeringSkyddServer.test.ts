import { describe, it, expect } from 'vitest';
import { LOGG_MAX_IDN, lasRaderingsLogg } from './markeringSkyddServer';

// En liten låtsasdatabas: tabell → rader, med eq/in/order/select som kedjar. Loggar frågornas kolumner.
function db(tabeller: Record<string, any[]>, o: { saknarNyaKolumner?: boolean } = {}) {
  const frågor: { tabell: string; kolumner: string; filter: Record<string, any> }[] = [];
  return {
    frågor,
    from: (tabell: string) => {
      const filter: Record<string, any> = {};
      let kolumner = '';
      const kedja: any = {
        select: (k: string) => { kolumner = k; return kedja; },
        eq: (k: string, v: any) => { filter[k] = v; return kedja; },
        in: (k: string, v: any[]) => { filter[k] = v; return kedja; },
        order: () => kedja,
        then: (res: (v: any) => void) => {
          frågor.push({ tabell, kolumner, filter: { ...filter } });
          if (o.saknarNyaKolumner && /raderad_vy/.test(kolumner)) return res({ data: null, error: { code: '42703', message: 'column "raderad_vy" does not exist' } });
          let rader = (tabeller[tabell] ?? []).filter((r) => Object.entries(filter).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)));
          if (!o.saknarNyaKolumner || tabell !== 'markering_delete_logg') rader = rader.map((r) => r);
          else rader = rader.map(({ raderad_medarbetare, raderad_maskin, raderad_vy, ...ar }) => ar);
          return res({ data: rader, error: null });
        },
      };
      return kedja;
    },
  };
}
const OBJ = '11111111-1111-1111-1111-111111111111';
const logg = [
  { objekt_id: OBJ, marker_id: '5', typ: 'symbol', data: { type: 'highstump' }, raderad_at: '2026-11-23T18:00:00Z', raderad_medarbetare: 'm1', raderad_maskin: 'R64428', raderad_vy: 'korvy' },
  { objekt_id: OBJ, marker_id: '5', typ: 'symbol', data: { type: 'highstump', ny: true }, raderad_at: '2026-11-25T18:00:00Z', raderad_medarbetare: 'm2', raderad_maskin: null, raderad_vy: 'planering' },
  { objekt_id: OBJ, marker_id: '6', typ: 'linje', data: {}, raderad_at: '2026-11-20T10:00:00Z', raderad_medarbetare: null, raderad_maskin: null, raderad_vy: null },
  { objekt_id: '22222222-2222-2222-2222-222222222222', marker_id: '5', typ: 'symbol', data: { annan: true }, raderad_at: '2026-11-26T10:00:00Z' },
];
// order('raderad_at', desc) görs i databasen; låtsasdatabasen ger raderna i listans ordning, så vi lägger den nyaste först.
const nyastForst = [...logg].sort((a, b) => b.raderad_at.localeCompare(a.raderad_at));
const med = [{ id: 'm1', namn: 'Stefan Karlsson' }, { id: 'm2', namn: 'Martin Hjert' }];

describe('lasRaderingsLogg', () => {
  it('senaste raderingen per markering, bara för objektet, med namnet på den som raderade', async () => {
    const r = await lasRaderingsLogg(db({ markering_delete_logg: nyastForst, medarbetare: med }), OBJ, ['5', '6']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fem = r.rader.find((x) => x.marker_id === '5')!;
    expect(fem.raderad_av_namn).toBe('Martin Hjert');            // den nyaste raderingen
    expect(fem.raderad_vy).toBe('planering'); expect(fem.data).toEqual({ type: 'highstump', ny: true });
    expect(r.rader.find((x) => x.marker_id === '6')!.raderad_av_namn).toBeNull();   // äldre rad utan vem
    expect(r.rader).toHaveLength(2);
  });
  it('en annan trakts logg läcker inte', async () => {
    const r = await lasRaderingsLogg(db({ markering_delete_logg: nyastForst, medarbetare: med }), OBJ, ['5']);
    expect(r.ok && r.rader.every((x) => !(x.data as any)?.annan)).toBe(true);
  });
  it('migrationen inte körd: läser det som finns (utan vem/maskin/vy) i stället för att fela', async () => {
    const r = await lasRaderingsLogg(db({ markering_delete_logg: nyastForst, medarbetare: med }, { saknarNyaKolumner: true }), OBJ, ['5']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rader[0].raderad_av_namn).toBeNull(); expect(r.rader[0].raderad_vy).toBeNull(); expect(r.rader[0].data).toEqual({ type: 'highstump', ny: true });
  });
  it('id:n städas: bara säkra tecken, dubbletter bort, högst så många som tillåts; inga id → ingen fråga', async () => {
    const d = db({ markering_delete_logg: nyastForst, medarbetare: med });
    await lasRaderingsLogg(d, OBJ, ['5', '5', "6'; drop table x;--", 'a b']);
    expect(d.frågor[0].filter.marker_id).toEqual(['5']);
    const d2 = db({});
    expect(await lasRaderingsLogg(d2, OBJ, [])).toEqual({ ok: true, rader: [] });
    expect(d2.frågor).toHaveLength(0);
    const manga = Array.from({ length: LOGG_MAX_IDN + 50 }, (_, i) => String(i));
    const d3 = db({ markering_delete_logg: [] });
    await lasRaderingsLogg(d3, OBJ, manga);
    expect(d3.frågor[0].filter.marker_id).toHaveLength(LOGG_MAX_IDN);
  });
  it('ett läsfel är ett fel, aldrig en tom lista', async () => {
    const trasig = { from: () => { const k: any = { select: () => k, eq: () => k, in: () => k, order: () => k, then: (r: any) => r({ data: null, error: { code: 'XX000', message: 'nere' } }) }; return k; } };
    expect(await lasRaderingsLogg(trasig, OBJ, ['5'])).toEqual({ ok: false, fel: 'Kunde inte läsa raderingsloggen' });
  });
});
