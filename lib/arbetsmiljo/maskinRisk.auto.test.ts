// Riskbedömningen för oljor och kemikalier räknas ur säkerhetsbladen: en rad per fara, produkterna som har den, och en ny
// produkt med en farligare kod gör godkännandet ogiltigt av sig själv.
import { describe, it, expect } from 'vitest';
import type { Kemikalie } from './kemikalier';
import { TOM, autoRisker, hamtaBedomningar, lage, lista, sattAllvarlig, taBort, underlag, type Bedomning } from './maskinRisk';

const k = (namn: string, hKoder: string[] | null, extra: Partial<Kemikalie> = {}): Kemikalie =>
  ({ id: namn, namn, varFinns: null, sdbSokvag: hKoder ? 'x.pdf' : null, sdbTid: null, etikettSokvag: null, hKoder, ...extra });
const nu = new Date('2026-12-09T12:00:00Z');

describe('risker ur säkerhetsbladen', () => {
  it('en rad per fara med produkterna, allvarligast först; brand och vatten är mindre allvarliga', () => {
    const r = autoRisker([k('Biohyd 46', ['H317', 'H412']), k('Sågkedjeolja', ['H317']), k('Alkylatbensin', ['H225', 'H411'])]);
    expect(r.map(x => x.nyckel)).toEqual(['auto:allergi', 'auto:brand', 'auto:miljo']);
    expect(r[0]).toMatchObject({ risk: 'Kan ge allergi: Biohyd 46, Sågkedjeolja', allvarlig: true });
    expect(r[0].atgard).toContain('Handskar');
    expect(r[1]).toMatchObject({ risk: 'Brandfarlig: Alkylatbensin', allvarlig: false });
    expect(r[2].risk).toBe('Farlig för vatten och fisk: Alkylatbensin');
  });

  it('cancer med H350 bär de särskilda reglerna; produkter utan läst blad ger "inte känd", aldrig tystnad', () => {
    const r = autoRisker([k('Rostlösare', ['H350']), k('Okänd spray', null), k('Ofarlig', [])]);
    expect(r[0].nyckel).toBe('auto:cancer');
    expect(r[0].atgard).toContain('AFS 2023:10');
    expect(r.at(-1)).toMatchObject({ nyckel: 'auto:okand', risk: 'Faran är inte känd: Okänd spray', allvarlig: true });
    expect(r).toHaveLength(2);
  });

  it('inga produkter = inga rader; raderna står bara i kemikaliernas lista', () => {
    expect(autoRisker([])).toEqual([]);
    const b: Bedomning = { ...TOM, auto: autoRisker([k('Biohyd 46', ['H317'])]) };
    expect(lista('kemikalier', b)[0]).toMatchObject({ nyckel: 'auto:allergi', auto: true, egen: false });
    expect(lista('skotare', b).some(r => r.auto)).toBe(false);
  });

  it('en ny produkt med farligare kod gör godkännandet ogiltigt av sig själv', () => {
    const fore: Bedomning = { ...TOM, auto: autoRisker([k('Biohyd 46', ['H317'])]) };
    const godkand: Bedomning = { ...fore, godkandUnderlag: underlag(lista('kemikalier', fore)), godkandTid: '2026-12-01T08:00:00Z', godkandAv: 'm' };
    expect(lage('kemikalier', godkand, nu)).toBe('godkand');
    const ny: Bedomning = { ...godkand, auto: autoRisker([k('Biohyd 46', ['H317']), k('Rostlösare', ['H350'])]) };
    expect(lage('kemikalier', ny, nu)).toBe('andrad');
    const sammaIgen: Bedomning = { ...godkand, auto: autoRisker([k('Biohyd 46', ['H317'])]) };
    expect(lage('kemikalier', sammaIgen, nu)).toBe('godkand');
  });

  it('admin kan inte ta bort en rad ur bladen eller ändra dess allvar', () => {
    const b: Bedomning = { ...TOM, auto: autoRisker([k('Biohyd 46', ['H317'])]) };
    expect(taBort(b, 'auto:allergi')).toBe(b);
    expect(sattAllvarlig(b, 'auto:allergi', false)).toBe(b);
  });

  it('kan kemikalierna inte läsas är hela bedömningen ett läsfel, aldrig en lista utan bladen', async () => {
    const sb = (kemFel: boolean) => ({
      from: (t: string) => ({
        select: () => t === 'am_riskbedomning'
          ? Promise.resolve({ data: [], error: null })
          : { eq: () => Promise.resolve(kemFel ? { data: null, error: { code: 'X', message: 'nej' } } : { data: [{ id: '1', namn: 'Biohyd 46', var_finns: null, sdb_sokvag: 'a', sdb_tid: null, h_koder: ['H317'] }], error: null }) },
      }),
    });
    expect(await hamtaBedomningar(sb(true) as never)).toBeNull();
    const ok = await hamtaBedomningar(sb(false) as never);
    expect(ok!.kemikalier.auto!.map(a => a.nyckel)).toEqual(['auto:allergi']);
    expect(ok!.skotare.auto).toBeUndefined();
  });
});
