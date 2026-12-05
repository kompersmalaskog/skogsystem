import { describe, it, expect } from 'vitest';
import {
  DUBBEL_M, DUBBEL_MS, avstandM, finnDubblett, foraldralosaKommentarer, markeringUrLogg, raderadText, raderadTypNamn, raderingsVy, type RaderingsLogg,
} from './markeringSkydd';
import { kontextUr, skapaMarkeringSynk, skapaMinnesSynkLager, type SynkDeps } from './markeringSynk';
import type { KommentarVy } from './kartkommentar';

const NU = 1_790_000_000_000;
// En markering på (lat, lon) = (57, 14) + förskjutning i meter (x = öst, y = nord); id = tidpunkten den sattes.
const LL = (m: { x: number; y: number }) => ({ lat: 57 + m.y / 111_320, lon: 14 + m.x / (111_320 * Math.cos(57 * Math.PI / 180)) });
const mk = (id: number, type = 'highstump', x = 0, y = 0) => ({ id, type, x, y, isMarker: true });
const ny = (typ = 'highstump', x = 0, y = 0) => ({ typ, ...LL({ x, y }) });

describe('dubbeltryck: samma symboltyp på samma punkt inom 3 s är EN symbol', () => {
  it('samma typ, samma punkt, 1 s efter → dubblett', () => {
    expect(finnDubblett([mk(NU - 1000)], ny(), NU, LL)?.id).toBe(NU - 1000);
  });
  it('exakt på gränsen (3 s) är fortfarande samma tryck; efter gränsen är det ett nytt', () => {
    expect(finnDubblett([mk(NU - DUBBEL_MS)], ny(), NU, LL)).not.toBeNull();
    expect(finnDubblett([mk(NU - DUBBEL_MS - 1)], ny(), NU, LL)).toBeNull();
  });
  it('fasta gränser: 2 s är samma tryck, 4 s är ett nytt (oberoende av konstanten)', () => {
    expect(finnDubblett([mk(NU - 2000)], ny(), NU, LL)).not.toBeNull();
    expect(finnDubblett([mk(NU - 4000)], ny(), NU, LL)).toBeNull();
  });
  it('en annan typ på samma punkt är ingen dubblett (högstubbe och evighetsträd sitter bredvid varandra)', () => {
    expect(finnDubblett([mk(NU - 500, 'eternitytree')], ny('highstump'), NU, LL)).toBeNull();
  });
  it('inom 2 m är samma punkt, längre bort är ett nytt träd', () => {
    expect(finnDubblett([mk(NU - 500, 'highstump', 1.5, 0)], ny(), NU, LL)).not.toBeNull();
    expect(finnDubblett([mk(NU - 500, 'highstump', DUBBEL_M + 0.6, 0)], ny(), NU, LL)).toBeNull();
    expect(finnDubblett([mk(NU - 500, 'highstump', 0, 3)], ny(), NU, LL)).toBeNull();
  });
  it('en markering vars id inte är en tidpunkt (äldre, importerad) räknas aldrig som dubblett', () => {
    expect(finnDubblett([mk(12345)], ny(), NU, LL)).toBeNull();
    expect(finnDubblett([{ id: 'abc', type: 'highstump' }], ny(), NU, () => LL({ x: 0, y: 0 }))).toBeNull();
  });
  it('ett litet id (inte en tidpunkt) räknas inte som dubblett, även när "nu" är lika litet', () => {
    expect(finnDubblett([mk(12345)], ny(), 12346, LL)).toBeNull();
  });
  it('en markering utan plats rörs aldrig', () => {
    expect(finnDubblett([mk(NU - 500)], ny(), NU, () => null)).toBeNull();
  });
  it('Santhe: sex högstubbar, vart och ett tryck registrerat tre gånger inom sekunder → sex symboler, inte arton', () => {
    const satta: ReturnType<typeof mk>[] = [];
    let t = NU;
    for (let punkt = 0; punkt < 6; punkt++) {
      const x = punkt * 40;                         // sex olika platser, 40 m isär
      for (let tryck = 0; tryck < 3; tryck++) {     // samma tryck registrerat tre gånger när appen frös
        t += 700;
        if (!finnDubblett(satta, ny('highstump', x, 0), t, LL)) satta.push(mk(t, 'highstump', x, 0));
      }
      t += 8000;
    }
    expect(satta).toHaveLength(6);
  });
  it('avstånd räknas i meter', () => {
    expect(Math.round(avstandM(LL({ x: 0, y: 0 }), LL({ x: 30, y: 40 })))).toBe(50);
  });
});

const kv = (id: string, nyckel: string, skapad = '2026-11-23T10:00:00Z'): KommentarVy => ({ id, objekt_id: 'o1', yta_nyckel: nyckel, text: 'Här kör vi inte', viktigt: null, skapad_av: 'm1', namn: 'Martin', skapad_at: skapad, andrad_at: skapad, vantar: false });

describe('föräldralösa kommentarer', () => {
  it('en kommentar på en markering som finns är inte föräldralös; en på en raderad är det', () => {
    const r = foraldralosaKommentarer([kv('a', 'marker:111'), kv('b', 'marker:222')], new Set(['111']));
    expect(r.map((g) => g.nyckel)).toEqual(['marker:222']);
    expect(r[0].markerId).toBe('222');
  });
  it('Vidas nycklar (hänsyn, linje, traktdel) är aldrig föräldralösa — de har ingen egen markering', () => {
    expect(foraldralosaKommentarer([kv('a', 'hansyn:3'), kv('b', 'linje:abc'), kv('c', 'traktdel:5:0')], new Set())).toEqual([]);
  });
  it('områdets kommentarer (omrade:) räknas som markeringens', () => {
    expect(foraldralosaKommentarer([kv('a', 'omrade:77')], new Set(['77']))).toEqual([]);
    expect(foraldralosaKommentarer([kv('a', 'omrade:77')], new Set()).map((g) => g.nyckel)).toEqual(['omrade:77']);
  });
  it('flera kommentarer på samma raderade symbol är EN grupp, äldst först', () => {
    const r = foraldralosaKommentarer([kv('b', 'marker:9', '2026-11-24T10:00:00Z'), kv('a', 'marker:9', '2026-11-23T10:00:00Z')], new Set());
    expect(r).toHaveLength(1);
    expect(r[0].kommentarer.map((k) => k.id)).toEqual(['a', 'b']);
  });
  it('en ID-skillnad i typ (tal mot text) spelar ingen roll: markeringens id jämförs som text', () => {
    expect(foraldralosaKommentarer([kv('a', 'marker:1795700000000')], new Set(['1795700000000']))).toEqual([]);
  });
});

const logg = (o: Partial<RaderingsLogg> = {}): RaderingsLogg => ({
  marker_id: '1795700000000', typ: 'symbol', data: { id: 1795700000000, type: 'culturemonument', isMarker: true, x: 12.5, y: -7, comment: '', andradTs: 5 },
  raderad_at: '2026-11-23T18:48:00Z', raderad_av_namn: 'Stefan', raderad_maskin: 'H8E -26', raderad_vy: 'korvy', ...o,
});

describe('raderingsloggen visas', () => {
  it('texten säger vem, när, från vilken vy och maskin', () => {
    const t = raderadText(logg(), new Date('2026-11-24T08:00:00Z'));
    expect(t).toContain('av Stefan'); expect(t).toContain('från körvyn'); expect(t).toContain('H8E -26'); expect(t).toMatch(/^Raderad /);
  });
  it('äldre loggrader utan vem/vy säger inget om dem — gissar aldrig', () => {
    const t = raderadText(logg({ raderad_av_namn: null, raderad_vy: null, raderad_maskin: null }), new Date('2026-11-24T08:00:00Z'));
    expect(t).not.toContain(' av '); expect(t).not.toContain('från'); expect(t).toMatch(/^Raderad /);
  });
  it('typen heter som i appen (Kulturlämning, Område, Linje)', () => {
    expect(raderadTypNamn(logg())).not.toBe('Symbol');
    expect(raderadTypNamn(logg({ typ: 'linje', data: { lineType: 'boundary' } }))).toBe('Område');
    expect(raderadTypNamn(logg({ typ: 'linje', data: { lineType: 'mainRoad' } }))).toBe('Linje');
    expect(raderadTypNamn(null)).toBe('Symbol');
  });
  it('återställningen ger samma id och samma plats, utan sin gamla ändringsstämpel', () => {
    const m = markeringUrLogg(logg())!;
    expect(m.id).toBe(1795700000000); expect(m.x).toBe(12.5); expect(m.y).toBe(-7); expect(m.type).toBe('culturemonument'); expect(m).not.toHaveProperty('andradTs');
  });
  it('utan data i loggen går symbolen inte att lägga tillbaka', () => {
    expect(markeringUrLogg(logg({ data: null }))).toBeNull();
    expect(markeringUrLogg(null)).toBeNull();
  });
});

describe('vilken vy en radering görs från', () => {
  const b = { testlage: false, maskinlage: false, korvyActive: false, skotarKorvy: false };
  it('planering, körvy, maskinläge (skördare/skotare) och testläge', () => {
    expect(raderingsVy(b)).toBe('planering');
    expect(raderingsVy({ ...b, korvyActive: true })).toBe('korvy');
    expect(raderingsVy({ ...b, maskinlage: true, korvyActive: true })).toBe('maskin-skordare');
    expect(raderingsVy({ ...b, maskinlage: true, korvyActive: true, skotarKorvy: true })).toBe('maskin-skotare');
    expect(raderingsVy({ ...b, testlage: true, maskinlage: true })).toBe('test');
  });
});

describe('köns radering bär vy och maskin till servern', () => {
  const bygg = () => {
    const lager = skapaMinnesSynkLager();
    const skrivna: { objekt: string; id: string; kontext: any }[] = [];
    const deps: SynkDeps = {
      lager, nu: () => 1000,
      lasInfo: async () => new Map(),
      skrivUpsert: async () => true,
      skrivDelete: async (objekt, id, kontext) => { skrivna.push({ objekt, id, kontext }); return true; },
    };
    return { ko: skapaMarkeringSynk(deps), skrivna, lager };
  };
  it('en radering med kontext skickas med vy och maskin', async () => {
    const { ko, skrivna } = bygg();
    await ko.laggDelete('o1', '55', { vy: 'korvy', maskin: 'R64428' });
    await ko.kor(true);
    expect(skrivna).toEqual([{ objekt: 'o1', id: '55', kontext: { vy: 'korvy', maskin: 'R64428' } }]);
  });
  it('en radering utan kontext (äldre kö-post) skickas som förut: kontext null', async () => {
    const { ko, skrivna } = bygg();
    await ko.laggDelete('o1', '56');
    await ko.kor(true);
    expect(skrivna[0].kontext).toBeNull();
  });
  it('kontextUr läser en väntande post, och tål skräp', () => {
    expect(kontextUr({ data: { raderad: { vy: 'planering', maskin: null } } })).toEqual({ vy: 'planering', maskin: null });
    expect(kontextUr({ data: null })).toBeNull();
    expect(kontextUr({ data: { raderad: { maskin: 'x' } } })).toBeNull();
  });
});
