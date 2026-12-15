import { describe, it, expect } from 'vitest';
import { byggKvarPerTimme, beraknaSatser, lonPerForartimmeGemensam, dieselKrPerLiter, type KvarIn, type ManadEkonomi } from './kvarPerTimme';

// toLocaleString('sv-SE') ger hårt mellanslag mellan tusental.
const mellan = (s: string | null) => s?.replace(/ /g, ' ') ?? null;

const man = (intakter: number, loner: number, drivmedel = 0, drift_service = 0, ovrigt = 0): ManadEkonomi => ({
  intakter,
  kostnader: { drivmedel, drift_service, loner, avskrivning: 0, ovrigt, total: drivmedel + drift_service + loner + ovrigt },
});

const maskin = (over: Partial<KvarIn>): KvarIn => ({
  maskin_id: 'M', namn: 'M', typ: 'Forwarder',
  intakt: 0, g15: 0, liter: 0, forartimmar: 0,
  satser: { lonPerForartimme: 0, driftPerG15h: 0 },
  vardeminskning: { vardeminskning_kr_per_g15h: null },
  ...over,
});

describe('beraknaSatser', () => {
  it('lön per förartimme parar lönen med förarnas timmar MÅNADEN INNAN', () => {
    const s = beraknaSatser(
      { '2026-02': man(0, 60_000), '2026-03': man(0, 50_000) },
      {},
      { '2026-01': 200, '2026-02': 100, '2026-03': 999 },
    );
    // (60 000 + 50 000) / (200 + 100); mars timmar räknas inte (lönen för dem är inte bokförd)
    expect(s.lonPerForartimme).toBeCloseTo(366.67, 1);
  });

  it('lön i januari paras med decembers timmar året innan', () => {
    const s = beraknaSatser({ '2026-01': man(0, 30_000) }, {}, { '2025-12': 100 });
    expect(s.lonPerForartimme).toBe(300);
  });

  it('reparationer per G15-timme räknas på timmarna t.o.m. sista bokförda månaden', () => {
    const s = beraknaSatser(
      { '2026-01': man(0, 0, 0, 10_000, 2_000), '2026-02': man(0, 0, 0, 8_000) },
      { '2026-01': 100, '2026-02': 100, '2026-11': 500 },
      {},
    );
    expect(s.driftPerG15h).toBe(100);   // 20 000 / 200 — november räknas inte
  });

  it('inget bokfört ger null, aldrig en nolla', () => {
    expect(beraknaSatser({}, { '2026-01': 100 }, { '2026-01': 100 })).toEqual({ lonPerForartimme: null, driftPerG15h: null });
  });
});

describe('dieselKrPerLiter', () => {
  it('bokförd diesel delat med liter, bara månader som har båda', () => {
    expect(dieselKrPerLiter([
      { perManad: { '2026-01': man(0, 0, 18_000), '2026-02': man(0, 0, 9_000) }, literPerManad: { '2026-01': 1_000, '2026-03': 5_000 } },
      { perManad: { '2026-01': man(0, 0, 20_000) }, literPerManad: { '2026-01': 1_000 } },
    ])).toBe(19);
    expect(dieselKrPerLiter([])).toBeNull();
  });
});

describe('byggKvarPerTimme', () => {
  it('räknar ALLA körda timmar — H8E -26 facit 1 425 h', () => {
    const r = byggKvarPerTimme([maskin({
      namn: 'H8E -26', typ: 'Harvester', intakt: 1_795_328, g15: 1_425, liter: 20_000, forartimmar: 1_500,
      satser: { lonPerForartimme: 330, driftPerG15h: 100 },
      vardeminskning: { vardeminskning_kr_per_g15h: 300, sald: false },
    })], 18, 2026);
    const h = r.rader[0];
    expect(h.status).toBe('ok');
    expect(h.timmar).toBe(1_425);
    expect(h.perTimme).toEqual({ intakt: 1260, lon: 347, diesel: 253, drift: 100, vardeminskning: 300 });
    expect(h.kvar).toBe(1260 - 347 - 253 - 100 - 300);
  });

  it('kvar är summan av de avrundade raderna', () => {
    const r = byggKvarPerTimme([maskin({ intakt: 1000.4, g15: 1, liter: 1, forartimmar: 1, satser: { lonPerForartimme: 300.4, driftPerG15h: 50.4 } })], 100.4, 2026);
    const p = r.rader[0].perTimme!;
    expect(r.rader[0].kvar).toBe(p.intakt - p.lon - p.diesel - p.drift - p.vardeminskning);
  });

  it('en sats som saknas sägs, och räknas inte som noll i det tysta', () => {
    const r = byggKvarPerTimme([maskin({ intakt: 10_000, g15: 10, liter: 100, forartimmar: 10, satser: { lonPerForartimme: null, driftPerG15h: 0 } })], null, 2026);
    expect(r.rader[0].saknas).toEqual(['lon', 'diesel']);
  });

  it('såld maskin och saknat kr/tim: ingen värdeminskning, och det sägs', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'S', intakt: 10_000, g15: 10, vardeminskning: { vardeminskning_kr_per_g15h: 300, sald: true, sald_datum: '2026-08-01' } }),
      maskin({ maskin_id: 'N', intakt: 10_000, g15: 10, vardeminskning: { vardeminskning_kr_per_g15h: null } }),
    ], 18, 2026);
    const per = Object.fromEntries(r.rader.map(x => [x.maskin_id, x]));
    expect(per.S.utanVardeminskning).toBe('sald');
    expect(per.N.utanVardeminskning).toBe('saknas');
  });

  it('maskin utan timmar och maskin utan intäkt i appen får ingen siffra och hamnar sist', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'A', namn: '810E', intakt: 0, g15: 0 }),
      maskin({ maskin_id: 'B', namn: 'Ny', intakt: 0, g15: 80 }),
      maskin({ maskin_id: 'C', namn: 'Giant', intakt: 10_000, g15: 10 }),
    ], 18, 2026);
    expect(r.rader.map(x => [x.namn, x.status])).toEqual([
      ['Giant', 'ok'], ['810E', 'inga_timmar'], ['Ny', 'ingen_intakt'],
    ]);
  });

  it('snittet är SUM/SUM, aldrig snitt av snitt', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'L', intakt: 2_000, g15: 1 }),
      maskin({ maskin_id: 'S', intakt: 10_000, g15: 100 }),
    ], 18, 2026);
    expect(r.rader.map(x => x.kvar)).toEqual([2000, 100]);
    expect(r.snitt).toEqual({ kvar: 119, timmar: 101 });   // 12 000 / 101
  });

  it('skälet pekar på den del som skiljer mest mot bästa av samma typ', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'E', namn: 'Elefant', intakt: 190_000, g15: 100 }),
      maskin({ maskin_id: 'W', namn: 'Wisent', intakt: 105_000, g15: 100 }),
      maskin({ maskin_id: 'G', namn: 'Giant', typ: 'Harvester', intakt: 230_000, g15: 100 }),
    ], 18, 2026);
    const per = Object.fromEntries(r.rader.map(x => [x.maskin_id, x]));
    expect(mellan(per.W.skal)).toBe('Lägre intäkt per timme än Elefant: 1 050 kr mot 1 900 kr');
    expect(per.E.skal).toBeNull();
    expect(per.G.skal).toBeNull();
  });
});

describe('lonPerForartimmeGemensam', () => {
  it('delar all lön med alla förartimmar månaden innan, över maskinerna', () => {
    // -23 körde i mars, lönen för det bokades i april på kostnadsstället som nu är -26
    const sats = lonPerForartimmeGemensam(
      [{ '2026-04': 120_000 }, { '2026-05': 80_000 }],
      [{ '2026-03': 150 }, { '2026-03': 150, '2026-04': 200, '2026-05': 999 }],
    );
    expect(sats).toBe(400); // 200 000 / 500; maj-timmarna har ingen lön bokförd än
  });
  it('null när ingen lön är bokförd', () => {
    expect(lonPerForartimmeGemensam([{}], [{ '2026-01': 10 }])).toBeNull();
  });
});
