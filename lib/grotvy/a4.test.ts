import { describe, it, expect } from 'vitest';
import { byggGrotLista, type GrotDim, type GrotRaw } from './lista';
import { grotDokument, grotSvar } from './a4';

const IDAG = '2026-12-06';
function dim(id: string, over: Partial<GrotDim> = {}): GrotDim {
  return {
    objekt_id: id, object_name: `Trakt ${id}`, vo_nummer: id, areal_ha: 4, latitude: 56.5, longitude: 14.7,
    huvudtyp: 'Slutavverkning', atgard: 'Slutavverkning', grot_anpassad: true, grot_hamtad: null, grot_senast: null,
    exkludera: false, risskotning: false, skordning_avslutad: '2026-10-01', skotning_avslutad: null, ...over,
  };
}
const raw = (d: GrotDim[], m3: number[]): GrotRaw => ({
  dim: d, risjobb: [], kopplingar: [], objekt: [],
  prod: d.map((x, i) => ({ objekt_id: x.objekt_id, volym_m3sub: m3[i], sista_datum: '2026-10-01' })),
});

describe('GROT på A4 — samma lista och samma grupper som arket', () => {
  it('svaret: antal, skördad volym och försenade', () => {
    const l = byggGrotLista(raw([dim('1', { grot_senast: '2026-11-30' }), dim('2')], [1200, 400]), { idag: IDAG });
    expect(grotSvar(l)).toBe('2 trakter · 1 600 m³ skördat · 1 försenad');
    expect(grotSvar(byggGrotLista(raw([], []), { idag: IDAG }))).toBe('Inget GROT ligger kvar');
  });
  it('två avsnitt i arkets ordning, tomt avsnitt finns inte', () => {
    const d = grotDokument(byggGrotLista(raw([dim('1', { grot_senast: '2026-12-20' }), dim('2'), dim('3')], [100, 200, 300]), { idag: IDAG }), IDAG);
    expect(d.sektioner.map((s) => s.rubrik)).toEqual(['Markägaren vill ha det bort', 'När det passar · äldst först']);
    expect(d.sektioner[0].rader[0].titel).toBe('Trakt 1');
    expect(d.sektioner[0].rader[0].text).toContain('senast 20 dec');
    const bara = grotDokument(byggGrotLista(raw([dim('2')], [200]), { idag: IDAG }), IDAG);
    expect(bara.sektioner.map((s) => s.rubrik)).toEqual(['När det passar · äldst först']);
  });
  it('försenad är orange och säger det; vem som står där följer med', () => {
    const l = byggGrotLista(raw([dim('1', { grot_senast: '2026-11-01' })], [500]), { idag: IDAG });
    const r = grotDokument(l, IDAG, () => 'Wisent står här').sektioner[0].rader[0];
    expect(r.ton).toBe('brist');
    expect(r.status).toBe('500 m³');
    expect(r.text).toContain('försenad');
    expect(r.text).toContain('Wisent står här');
    expect(r.text).toContain('avverkat 1 okt');
  });
});
