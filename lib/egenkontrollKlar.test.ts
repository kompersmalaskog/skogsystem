import { describe, expect, it } from 'vitest';
import { hansynBild, inteBra, klarTal, klarUnderrad, type KlarPunkt } from './egenkontrollKlar';

const p = (o: Partial<KlarPunkt> & { id: string }): KlarPunkt => ({
  del: 'utforande', grupp: null, punkt_typ: null, rubrik: o.id, status: null, avvikelse_typ: null, kommentar: null, ...o,
});

describe('klarTal — samma räkning som rapporten', () => {
  it('bra och ok är Bra, godkänt för sig, bättre och avvikelse var för sig', () => {
    expect(klarTal([
      p({ id: 'a', status: 'bra' }), p({ id: 'b', status: 'ok', del: 'plan' }), p({ id: 'c', status: 'godkant' }),
      p({ id: 'd', status: 'battre' }), p({ id: 'e', status: 'avvikelse', del: 'plan' }), p({ id: 'f', status: null }),
    ])).toEqual({ bra: 2, godkant: 1, battre: 1, avvikelse: 1 });
  });
});

describe('inteBra', () => {
  it('avvikelser först, observationer med typens namn, kommentar och foto', () => {
    const r = inteBra(
      [p({ id: 'u1', rubrik: 'Stubbhöjder', status: 'battre', kommentar: ' Höga ' }), p({ id: 'p1', rubrik: 'Stenmur', del: 'plan', status: 'avvikelse' }), p({ id: 'u2', status: 'bra' })],
      [p({ id: 'o1', rubrik: 'x', status: 'avvikelse', avvikelse_typ: 'korspar', kommentar: 'Djupt spår' }), p({ id: 'o2', status: 'bra', avvikelse_typ: 'hansyn' })],
      { o1: ['url'] },
    );
    expect(r.map((x) => [x.namn, x.allvar, x.text, x.harFoto])).toEqual([
      ['Stenmur', 'avvikelse', null, false],
      ['Körspår', 'avvikelse', 'Djupt spår', true],
      ['Stubbhöjder', 'battre', 'Höga', false],
    ]);
  });
});

describe('hansynBild', () => {
  const ev = p({ id: 'e1', del: 'plan', grupp: 'Naturvård', rubrik: 'Evighetsträd', status: 'ok' });
  const ev2 = p({ id: 'e2', del: 'plan', grupp: 'Naturvård', rubrik: 'Evighetsträd', status: 'ok' });
  const hs = p({ id: 'h1', del: 'plan', grupp: 'Naturvård', rubrik: 'Högstubbar', status: 'ok' });
  const nu = p({ id: 'n1', punkt_typ: 'naturhansyn_utforande', status: 'bra' });

  it('hänsyn utan bild → påminnelse med vad som finns, utan dubbletter', () => {
    expect(hansynBild([ev, ev2, hs, nu], [], {})).toEqual({ saknas: true, vad: ['Evighetsträd', 'Högstubbar'] });
  });
  it('bara utförandefrågan → påminnelse utan lista', () => {
    expect(hansynBild([nu], [], {})).toEqual({ saknas: true, vad: [] });
  });
  it('en bild på någon hänsynspunkt räcker', () => {
    expect(hansynBild([ev, nu], [], { n1: ['u'] }).saknas).toBe(false);
    expect(hansynBild([ev, nu], [], { e1: ['u'] }).saknas).toBe(false);
  });
  it('en Natur-observation med bild räcker, en annan observation gör det inte', () => {
    expect(hansynBild([ev], [p({ id: 'o', avvikelse_typ: 'hansyn' })], { o: ['u'] }).saknas).toBe(false);
    expect(hansynBild([ev], [p({ id: 'o', avvikelse_typ: 'korspar' })], { o: ['u'] }).saknas).toBe(true);
  });
  it('ingen hänsyn på trakten → ingen påminnelse; bild på annan punkt räknas inte', () => {
    expect(hansynBild([p({ id: 'x', del: 'plan', grupp: 'Väg och avlägg' })], [], {}).saknas).toBe(false);
    expect(hansynBild([ev, p({ id: 'x' })], [], { x: ['u'] }).saknas).toBe(true);
  });
});

describe('klarUnderrad', () => {
  it('ental och flertal', () => {
    expect(klarUnderrad('Rävemåla', 9)).toBe('Rävemåla · alla 9 punkter bedömda');
    expect(klarUnderrad('Rävemåla', 1)).toBe('Rävemåla · den enda punkten bedömd');
  });
});
