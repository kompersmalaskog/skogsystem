import { describe, it, expect } from 'vitest';
import { byggKvarPerTimme, arKomplettManad, manadSpann, type KvarIn, type ManadEkonomi } from './kvarPerTimme';

const man = (intakter: number, loner: number, drivmedel = 0, drift_service = 0, ovrigt = 0, avskrivning = 0): ManadEkonomi => ({
  intakter,
  kostnader: { drivmedel, drift_service, loner, avskrivning, ovrigt, total: drivmedel + drift_service + loner + avskrivning + ovrigt },
});

// toLocaleString('sv-SE') ger hårt mellanslag mellan tusental.
const mellan = (s: string | null) => s?.replace(/\u00a0/g, ' ') ?? null;

const maskin = (over: Partial<KvarIn>): KvarIn => ({
  maskin_id: 'M', namn: 'M', typ: 'Forwarder', perManad: {}, g15PerManad: {},
  vardeminskning: { vardeminskning_kr_per_g15h: 200, sald: false, sald_datum: null },
  ...over,
});

describe('arKomplettManad', () => {
  it('kräver intäkt, lön och timmar', () => {
    expect(arKomplettManad(man(100, 50), 10)).toBe(true);
    expect(arKomplettManad(man(100, 0), 10)).toBe(false);   // lönen inte bokförd än
    expect(arKomplettManad(man(0, 50), 10)).toBe(false);    // fakturan inte bokförd än
    expect(arKomplettManad(man(100, 50), 0)).toBe(false);   // inga körda timmar
    expect(arKomplettManad(undefined, 10)).toBe(false);
  });
});

describe('manadSpann', () => {
  it('sammanhängande, en månad och luckor', () => {
    expect(manadSpann(['2026-01', '2026-02', '2026-03'])).toBe('jan–mar');
    expect(manadSpann(['2026-05'])).toBe('maj');
    expect(manadSpann(['2026-01', '2026-03', '2026-04'])).toBe('3 mån, jan–apr');
    expect(manadSpann([])).toBe('');
  });
});

describe('byggKvarPerTimme', () => {
  it('räknar bara månader där både fakturor och lön är bokförda — timmarna efter räknas inte', () => {
    // Facit-liknande Wisent: sep har faktura men ingen lön, nov har timmar men ingenting bokfört.
    const r = byggKvarPerTimme([maskin({
      namn: 'Wisent',
      perManad: {
        '2026-07': man(105_000, 33_100, 17_500, 7_300),
        '2026-08': man(105_000, 33_100, 17_500, 7_300),
        '2026-09': man(105_000, 0, 17_500),
      },
      g15PerManad: { '2026-07': 100, '2026-08': 100, '2026-09': 100, '2026-11': 120 },
    })], 2026);
    const w = r.rader[0];
    expect(w.status).toBe('ok');
    expect(w.manader).toEqual(['2026-07', '2026-08']);
    expect(w.timmar).toBe(200);
    expect(w.perTimme).toEqual({ intakt: 1050, lon: 331, diesel: 175, drift: 73, ovrigt: 0, vardeminskning: 200 });
    expect(w.kvar).toBe(271);
  });

  it('kvar är summan av de avrundade raderna (kontrollräknas med miniräknare)', () => {
    const r = byggKvarPerTimme([maskin({
      perManad: { '2026-03': man(1000.4, 300.4, 100.4) },
      g15PerManad: { '2026-03': 1 },
      vardeminskning: { vardeminskning_kr_per_g15h: null },
    })], 2026);
    const p = r.rader[0].perTimme!;
    expect(r.rader[0].kvar).toBe(p.intakt - p.lon - p.diesel - p.drift - p.ovrigt - p.vardeminskning);
  });

  it('bokförd avskrivning (78xx) räknas aldrig — värdeminskningen är kalkylen', () => {
    const r = byggKvarPerTimme([maskin({
      perManad: { '2026-03': man(10_000, 2_000, 0, 0, 0, 5_000) },
      g15PerManad: { '2026-03': 10 },
    })], 2026);
    expect(r.rader[0].perTimme!.vardeminskning).toBe(200);
    expect(r.rader[0].kvar).toBe(1000 - 200 - 200);
  });

  it('såld maskin och saknat kr/tim: ingen värdeminskning, och det sägs', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'S', namn: 'Såld', perManad: { '2026-03': man(10_000, 2_000) }, g15PerManad: { '2026-03': 10 },
        vardeminskning: { vardeminskning_kr_per_g15h: 300, sald: true, sald_datum: '2026-08-01' } }),
      maskin({ maskin_id: 'N', namn: 'Utan kr', perManad: { '2026-03': man(10_000, 2_000) }, g15PerManad: { '2026-03': 10 },
        vardeminskning: { vardeminskning_kr_per_g15h: null } }),
    ], 2026);
    const per = Object.fromEntries(r.rader.map(x => [x.maskin_id, x]));
    expect(per.S.utanVardeminskning).toBe('sald');
    expect(per.N.utanVardeminskning).toBe('saknas');
    expect(per.S.perTimme!.vardeminskning).toBe(0);
  });

  it('maskin utan timmar och maskin där inget är bokfört får ingen siffra, och hamnar sist', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'A', namn: '810E', perManad: { '2026-03': man(50_000, 4_000) }, g15PerManad: {} }),
      maskin({ maskin_id: 'B', namn: 'Ny', perManad: {}, g15PerManad: { '2026-11': 80 } }),
      maskin({ maskin_id: 'C', namn: 'Giant', perManad: { '2026-03': man(10_000, 2_000) }, g15PerManad: { '2026-03': 10 } }),
    ], 2026);
    expect(r.rader.map(x => [x.namn, x.status, x.kvar])).toEqual([
      ['Giant', 'ok', 600],
      ['810E', 'inga_timmar', null],
      ['Ny', 'ej_bokfort', null],
    ]);
  });

  it('sorterar bäst först och snittet är SUM/SUM, aldrig snitt av snitt', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'L', namn: 'Liten', perManad: { '2026-03': man(2_000, 1_000) }, g15PerManad: { '2026-03': 1 },
        vardeminskning: { vardeminskning_kr_per_g15h: null } }),
      maskin({ maskin_id: 'S', namn: 'Stor', perManad: { '2026-03': man(30_000, 20_000) }, g15PerManad: { '2026-03': 100 },
        vardeminskning: { vardeminskning_kr_per_g15h: null } }),
    ], 2026);
    expect(r.rader.map(x => x.kvar)).toEqual([1000, 100]);
    // (1 000 + 10 000) / 101 = 109, inte (1000 + 100) / 2 = 550
    expect(r.snitt).toEqual({ kvar: 109, timmar: 101 });
  });

  it('skälet pekar på den del som skiljer mest mot bästa maskinen av samma typ', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'E', namn: 'Elefant', perManad: { '2026-03': man(190_000, 33_000, 17_000, 7_000) }, g15PerManad: { '2026-03': 100 } }),
      maskin({ maskin_id: 'W', namn: 'Wisent', perManad: { '2026-03': man(105_000, 33_000, 17_500, 7_300) }, g15PerManad: { '2026-03': 100 } }),
      maskin({ maskin_id: 'G', namn: 'Giant', typ: 'Harvester', perManad: { '2026-03': man(230_000, 38_000) }, g15PerManad: { '2026-03': 100 } }),
    ], 2026);
    const per = Object.fromEntries(r.rader.map(x => [x.maskin_id, x]));
    expect(mellan(per.W.skal)).toBe('Lägre intäkt per timme än Elefant: 1 050 kr mot 1 900 kr');
    expect(per.E.skal).toBeNull();   // bäst bland skotarna
    expect(per.G.skal).toBeNull();   // ensam skördare — inget att jämföra med
  });

  it('skälet kan vara en kostnad', () => {
    const r = byggKvarPerTimme([
      maskin({ maskin_id: 'A', namn: 'A', perManad: { '2026-03': man(100_000, 30_000, 10_000, 5_000) }, g15PerManad: { '2026-03': 100 } }),
      maskin({ maskin_id: 'B', namn: 'B', perManad: { '2026-03': man(100_000, 30_000, 10_000, 25_000) }, g15PerManad: { '2026-03': 100 } }),
    ], 2026);
    expect(mellan(r.rader.find(x => x.maskin_id === 'B')!.skal)).toBe('Mer reparationer och service per timme än A: 250 kr mot 50 kr');
  });
});
