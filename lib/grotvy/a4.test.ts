import { describe, it, expect } from 'vitest';
import { byggGrotLista, type GrotDim, type GrotRaw } from './lista';
import { grotDokument, grotRadDelar, grotSvar, risM3, risSumma } from './a4';

const IDAG = '2026-12-06';
function dim(id: string, over: Partial<GrotDim> = {}): GrotDim {
  return {
    objekt_id: id, object_name: `Trakt ${id}`, vo_nummer: id, areal_ha: 4, latitude: 56.5, longitude: 14.7,
    huvudtyp: 'Slutavverkning', atgard: 'Slutavverkning', grot_anpassad: true, grot_hamtad: null, grot_senast: null,
    exkludera: false, risskotning: false, skordning_avslutad: '2026-10-01', skotning_avslutad: null, ...over,
  };
}
const raw = (d: GrotDim[], m3: number[], barighet: (string | null)[] = []): GrotRaw => ({
  dim: d, risjobb: [], kopplingar: [],
  objekt: d.map((x, i) => ({ id: `o${x.objekt_id}`, dim_objekt_id: x.objekt_id, vo_nummer: x.vo_nummer, barighet: barighet[i] ?? null })) as GrotRaw['objekt'],
  prod: d.map((x, i) => ({ objekt_id: x.objekt_id, volym_m3sub: m3[i], sista_datum: '2026-10-01' })),
});

describe('Ris kvar att skota — riset, inte virket', () => {
  it('riset är schablonen på skördat, avrundat till 10; summan är radernas summa', () => {
    const l = byggGrotLista(raw([dim('1', { grot_senast: '2026-11-30' }), dim('2')], [1200, 400]), { idag: IDAG });
    expect(l.alla.map(risM3)).toEqual([420, 140]);
    expect(risSumma(l)).toBe(560);
    expect(grotSvar(l)).toBe('ca 560 m³ · 2 trakter · 1 försenad');
    expect(grotSvar(byggGrotLista(raw([], []), { idag: IDAG }))).toBe('Inget ris ligger kvar');
  });
  it('två avsnitt i arkets ordning, tomt avsnitt finns inte, ingen not om skördat', () => {
    const d = grotDokument(byggGrotLista(raw([dim('1', { grot_senast: '2026-12-20' }), dim('2'), dim('3')], [100, 200, 300]), { idag: IDAG }), IDAG);
    expect(d.titel).toBe('Ris kvar att skota');
    expect(d.not).toBeUndefined();
    expect(d.sektioner.map((s) => s.rubrik)).toEqual(['Markägaren vill ha det bort', 'När det passar · äldst först']);
    expect(d.sektioner[0].rader[0].text).toBe('senast 20 dec');
    const bara = grotDokument(byggGrotLista(raw([dim('2')], [200]), { idag: IDAG }), IDAG);
    expect(bara.sektioner.map((s) => s.rubrik)).toEqual(['När det passar · äldst först']);
  });
  it('EN rad under namnet: datum (orange + försenad när passerat) annars avverkat; dålig bärighet på samma rad', () => {
    const l = byggGrotLista(raw([dim('1', { grot_senast: '2026-11-01' }), dim('2')], [500, 300], ['dalig', null]), { idag: IDAG });
    const sen = l.alla.find((r) => r.id === l.markagaren[0].id)!;
    expect(grotRadDelar(sen, IDAG)).toEqual([
      { text: 'senast 1 nov', orange: true }, { text: 'försenad', orange: true }, { text: 'dålig bärighet', orange: true },
    ]);
    const rad = grotDokument(l, IDAG).sektioner[0].rader[0];
    expect(rad.ton).toBe('brist');
    expect(rad.status).toBe('ca 180 m³');
    expect(rad.text).toBe('senast 1 nov · försenad · dålig bärighet');
    expect(grotRadDelar(l.passar[0], IDAG)).toEqual([{ text: 'avverkat 1 okt', orange: false }]);
    expect(grotDokument(l, IDAG).sektioner[1].rader[0].ton).toBe('dampad');
  });
});
