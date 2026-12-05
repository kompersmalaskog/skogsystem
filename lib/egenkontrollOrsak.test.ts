import { describe, expect, it } from 'vitest';
import { ATGARD_MAX, foreslaOrsaker, kontextRader, lasKontext, rensaAtgard, vaxlaOrsak, type OrsakKontext } from './egenkontrollOrsak';

// Svaret från egenkontroll_orsak_kontext i prod (rollback-körning 2026-12-04, runda b33ba2c6…), regnet höjt för att pröva vädret.
const PROD: OrsakKontext = {
  maskiner: [
    { roll: 'skordare', maskin_id: 'PONS20SDJAA270231', namn: 'Giant', forare: 'Stefan', datum: '2026-11-06' },
    { roll: 'skotare', maskin_id: 'A130743', namn: 'Elefant 26', forare: 'Daniel', datum: '2026-11-25' },
  ],
  regn: { datum: '2026-11-24', mm: 0 },
};
const BLOTT: OrsakKontext = { ...PROD, regn: { datum: '2026-11-24', mm: 18 } };

describe('foreslaOrsaker', () => {
  it('körspår föreslår skotaren, och vädret bara efter ett riktigt regn', () => {
    expect(foreslaOrsaker('korspar', PROD)).toEqual(['skotare']);
    expect(foreslaOrsaker('korspar', BLOTT)).toEqual(['skotare', 'vader_annat']);
    expect(foreslaOrsaker('korspar', { ...PROD, regn: { datum: '2026-11-24', mm: 9.9 } })).toEqual(['skotare']);
    expect(foreslaOrsaker('korspar', { ...PROD, regn: { datum: '2026-11-24', mm: 10 } })).toEqual(['skotare', 'vader_annat']);
  });
  it('skördarens ämnen föreslår skördaren; regn påverkar inte stubbhöjd', () => {
    for (const t of ['stubbhojd', 'upplagg', 'toppar', 'hansyn'] as const) expect(foreslaOrsaker(t, BLOTT)).toEqual(['skordare']);
    expect(foreslaOrsaker('risning', BLOTT)).toEqual(['skordare', 'vader_annat']);
  });
  it('gräns föreslår planeringen, avlägg skotaren, annat ingenting', () => {
    expect(foreslaOrsaker('grans', PROD)).toEqual(['planering']);
    expect(foreslaOrsaker('avlagg', PROD)).toEqual(['skotare']);
    expect(foreslaOrsaker('annat', BLOTT)).toEqual([]);
    expect(foreslaOrsaker(null, BLOTT)).toEqual([]);
  });
  it('utan kontext föreslås rollen ändå, aldrig vädret', () => {
    expect(foreslaOrsaker('korspar', null)).toEqual(['skotare']);
  });
});

describe('kontextRader', () => {
  it('regnet först, sedan maskin · förare · datum', () => {
    expect(kontextRader(PROD)).toEqual(['Inget regn dagen innan', 'Giant · Stefan · 6 nov', 'Elefant 26 · Daniel · 25 nov']);
    expect(kontextRader(BLOTT)[0]).toBe('18 mm regn dagen innan');
  });
  it('saknas något står det inte', () => {
    expect(kontextRader(null)).toEqual([]);
    expect(kontextRader({ maskiner: [{ roll: 'skotare', maskin_id: 'x', namn: null, forare: null, datum: '2026-11-25' }], regn: null }))
      .toEqual(['Okänd maskin · 25 nov']);
  });
});

describe('lasKontext', () => {
  it('läser prods svar och kastar det som inte ser rätt ut', () => {
    expect(lasKontext(JSON.parse(JSON.stringify(PROD)))).toEqual(PROD);
    expect(lasKontext(null)).toBeNull();
    expect(lasKontext('x')).toBeNull();
    expect(lasKontext({ maskiner: [{ roll: 'flisare', maskin_id: 'x', datum: 'd' }], regn: { datum: 'd', mm: 'mycket' } }))
      .toEqual({ maskiner: [], regn: null });
  });
});

describe('val och text', () => {
  it('vaxlaOrsak slår av och på och behåller ordningen', () => {
    expect(vaxlaOrsak(['skotare'], 'planering')).toEqual(['planering', 'skotare']);
    expect(vaxlaOrsak(['planering', 'skotare'], 'skotare')).toEqual(['planering']);
  });
  it('rensaAtgard gör en rad och kapar', () => {
    expect(rensaAtgard('Kör\nrunt\t svackan')).toBe('Kör runt svackan');
    expect(rensaAtgard('x'.repeat(400))).toHaveLength(ATGARD_MAX);
  });
});
