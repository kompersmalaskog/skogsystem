// @vitest-environment jsdom
// MaskinVy/PlaneringsVy (steg 4N-3b/c, flyttat ordagrant ur components/planering/PlannerKarna.tsx): maskindator-start, "Ja" på startkortet, löpande avstämning mot GPS,
// "Inget objekt här"-frågan, vädret och GPS-notisen i hytten samt planeringens "N kvar"-ögonblicksbild. Tillstånd och refar ägs av sidan; testet speglar det.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

const db = vi.hoisted(() => ({ updates: [] as any[], inserts: [] as any[], updateFel: null as any, rad: { id: 'o2', namn: 'Trakt två' } as any, vidLasning: null as null | (() => void) }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (tabell: string) => ({
      update: (v: any) => ({ eq: async (k: string, id: string) => { db.updates.push({ tabell, v, k, id }); return { error: db.updateFel }; } }),
      insert: async (v: any) => { db.inserts.push({ tabell, v }); return { error: null }; },
      select: () => {
        const kedja: any = new Proxy(() => {}, { get: (_t, k) => (k === 'then' ? (res: any) => res({ data: [], error: null }) : k === 'maybeSingle' ? async () => { db.vidLasning?.(); return { data: db.rad, error: null }; } : () => kedja) });
        return kedja;
      },
    }),
  },
}));
const kand = vi.hoisted(() => ({ laddningar: 0, stopp: 0, vid: null as null | ((r: any) => void) }));
vi.mock('../objektKandidater', () => ({
  hamtaKandidatSvar: async () => ({}),
  startaKandidatLaddning: (a: any) => { kand.laddningar++; kand.vid = a.vid; return () => { kand.stopp++; }; },
}));
const senaste = vi.hoisted(() => ({ satt: [] as any[] }));
vi.mock('../senasteObjekt', () => ({ hamtaSenasteObjekt: () => null, sattSenasteObjekt: (m: string, id: string) => { senaste.satt.push([m, id]); }, rensaSenasteObjekt: () => {} }));
const avst = vi.hoisted(() => ({ svar: { atgard: 'inget', traff: null, minne: { annatId: null, sedanMs: null, antal: 0 } } as any, anrop: [] as any[] }));
vi.mock('../objektAvstamning', async (orig) => ({ ...(await orig<any>()), stegaAvstamning: (a: any) => { avst.anrop.push(a); return avst.svar; } }));
const vader = vi.hoisted(() => ({ arg: [] as any[] }));
vi.mock('./useVaderHytt', () => ({ useVaderHytt: (a: any) => { vader.arg.push(a); return { kort: null }; } }));
const gpsLang = vi.hoisted(() => ({ arg: [] as any[] }));
vi.mock('./useGpsSaknasLang', () => ({ useGpsSaknasLang: (a: any) => { gpsLang.arg.push(a); return false; } }));

import { useMaskindatorJa, useMaskindatorStart, useMaskindatorAvstamning, useIngetObjektFraga, useMaskinVader, useMaskinGpsLang } from './useMaskinVy';
import { usePlaneringsKvarSpar } from './usePlaneringsVy';
import { skapaGpsLive } from '../gpsLive';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T08:00:00Z'));
  db.updates = []; db.inserts = []; db.updateFel = null; db.vidLasning = null; db.rad = { id: 'o2', namn: 'Trakt två' };
  kand.laddningar = 0; kand.stopp = 0; senaste.satt = []; avst.anrop = []; avst.svar = { atgard: 'inget', traff: null, minne: { annatId: null, sedanMs: null, antal: 0 } };
  vader.arg = []; gpsLang.arg = [];
});
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); });

function montera(Harness: () => any) {
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const h: { ut: any } = { ut: null };
  const C = () => { h.ut = Harness(); return null; };
  act(() => { root.render(<C />); });
  return { h, rita: () => act(() => { root.render(<C />); }) };
}
const ref = <T,>(v: T) => ({ current: v });

describe('useMaskindatorJa — "Ja" på startkortet', () => {
  const kort = { objektId: 'o1', namn: 'Trakt ett', roll: 'skordare' };
  function kor(over: any = {}) {
    const i: any = { enhetMaskinId: 'R64428', maskindatorKort: kort, maskindatorObjektRef: ref([{ id: 'o1', status: 'planerad' }]), maskindatorSparar: false, setMaskindatorKort: vi.fn(), setMaskindatorSparar: vi.fn(), setValtObjekt: vi.fn(), testlageAktivRef: ref(false), visaBesked: vi.fn(), ...over };
    const m = montera(() => useMaskindatorJa(i));
    return { i, ja: () => act(async () => { await m.h.ut(); }) };
  }
  it('tilldelar maskinen i rollens fält, sätter pågående, loggar och stänger kortet', async () => {
    const { i, ja } = kor();
    await ja();
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0]).toMatchObject({ tabell: 'objekt', k: 'id', id: 'o1' });
    expect(db.updates[0].v).toMatchObject({ skordare_maskin_id: 'R64428', status: 'pagaende' });
    expect(db.inserts[0]).toMatchObject({ tabell: 'maskin_logg' });
    expect(db.inserts[0].v.atgard).toMatch(/^Började på Trakt ett \d\d:\d\d$/);
    expect(senaste.satt).toEqual([['R64428', 'o1']]);
    expect(i.maskindatorObjektRef.current[0]).toMatchObject({ status: 'pagaende', skordare_maskin_id: 'R64428' });
    expect(i.setMaskindatorKort).toHaveBeenCalledWith(null);
    expect(i.setMaskindatorSparar.mock.calls.map((a: any[]) => a[0])).toEqual([true, false]);
  });
  it('skotare skriver i skotarfältet', async () => {
    const { ja } = kor({ maskindatorKort: { ...kort, roll: 'skotare' } });
    await ja();
    expect(Object.keys(db.updates[0].v)).toContain('skotare_maskin_id');
  });
  it('TESTLÄGE: ingen skrivning i databasen och inget startobjekt sparas — men kortet stängs', async () => {
    const { i, ja } = kor({ testlageAktivRef: ref(true) });
    await ja();
    expect(db.updates).toHaveLength(0); expect(db.inserts).toHaveLength(0); expect(senaste.satt).toHaveLength(0);
    expect(i.setMaskindatorKort).toHaveBeenCalledWith(null);
  });
  it('ett databasfel visar beskedet, stänger inte kortet och släpper "sparar"', async () => {
    db.updateFel = { message: 'nej' };
    const { i, ja } = kor();
    await ja();
    expect(i.visaBesked).toHaveBeenCalledWith('Kunde inte starta: nej');
    expect(i.setMaskindatorKort).not.toHaveBeenCalled();
    expect(i.setMaskindatorSparar.mock.calls.map((a: any[]) => a[0])).toEqual([true, false]);
  });
  it('gör inget utan kort, utan maskin eller medan en sparning pågår', async () => {
    for (const over of [{ maskindatorKort: null }, { enhetMaskinId: null }, { maskindatorSparar: true }]) {
      const { i, ja } = kor(over);
      await ja();
      expect(i.setMaskindatorSparar).not.toHaveBeenCalled();
    }
    expect(db.updates).toHaveLength(0);
  });
});

describe('useMaskindatorStart — grinden och ett skott per laddning', () => {
  function kor(over: any = {}) {
    const i: any = {
      autoValjGjordRef: ref(false), dimMaskiner: [{ maskin_id: 'R64428', maskin_typ: 'Harvester', klarar_typ: null }], enhetMaskinId: 'R64428', gps: skapaGpsLive(),
      kandidatStoppRef: ref(null), maskindatorFragatRef: ref(new Set()), maskindatorKmInneRef: ref({ km: 0, last: null }), maskindatorObjektRef: ref([]),
      maskindatorStartGjordRef: ref(false), maskinlage: true, oppnaKorvyPa: vi.fn(), setMaskindatorGeoKlar: vi.fn(), setStartIngenKarta: vi.fn(), setStartPosMs: vi.fn(),
      startPosRef: ref(null), testlageAktivRef: ref(false), valtObjekt: null, visaMaskindatorKort: vi.fn(), ...over,
    };
    const m = montera(() => { useMaskindatorStart(i); return null; });
    return { i, m };
  }
  it('startar när maskinläge, maskin och maskinregister finns och inget objekt är valt: laddar kandidaterna och tar skottet', () => {
    const { i } = kor();
    expect(i.maskindatorStartGjordRef.current).toBe(true);
    expect(i.autoValjGjordRef.current).toBe(true);
    expect(kand.laddningar).toBe(1);
  });
  it.each([
    ['utan maskinläge', { maskinlage: false }],
    ['utan vald maskin', { enhetMaskinId: null }],
    ['med ett objekt redan valt', { valtObjekt: { id: 'x' } }],
    ['innan maskinregistret laddats', { dimMaskiner: [] }],
    ['när skottet redan är taget', { maskindatorStartGjordRef: ref(true) }],
  ])('startar inte %s', (_n, over) => {
    const { i } = kor(over);
    expect(kand.laddningar).toBe(0);
    expect(i.autoValjGjordRef.current).toBe(false);
  });
  it('en gammal laddare stoppas innan en ny startas, och kandidaterna sätter klar-flaggan bara vid ett lyckat försök', () => {
    const stopp = vi.fn();
    const { i } = kor({ kandidatStoppRef: ref(stopp) });
    expect(stopp).toHaveBeenCalledTimes(1);
    act(() => { kand.vid!({ ok: false, orsak: 'tidsgrans', kandidater: [] }); });
    expect(i.setMaskindatorGeoKlar).not.toHaveBeenCalled();
    act(() => { kand.vid!({ ok: true, kandidater: [{ id: 'k' }] }); });
    expect(i.setMaskindatorGeoKlar).toHaveBeenCalledWith(true);
    expect(i.maskindatorObjektRef.current).toEqual([{ id: 'k' }]);
  });
});

describe('useMaskindatorStart — vad starten gör', () => {
  const flush = async () => { await act(async () => { for (let n = 0; n < 8; n++) await Promise.resolve(); }); };
  function kor(over: any = {}) {
    const i: any = {
      autoValjGjordRef: ref(false), dimMaskiner: [{ maskin_id: 'R64428', maskin_typ: 'Harvester', klarar_typ: null }], enhetMaskinId: 'R64428', gps: skapaGpsLive(),
      kandidatStoppRef: ref(null), maskindatorFragatRef: ref(new Set()), maskindatorKmInneRef: ref({ km: 0, last: null }), maskindatorObjektRef: ref([]),
      maskindatorStartGjordRef: ref(false), maskinlage: true, oppnaKorvyPa: vi.fn(), setMaskindatorGeoKlar: vi.fn(), setStartIngenKarta: vi.fn(), setStartPosMs: vi.fn(),
      startPosRef: ref(null), testlageAktivRef: ref(true), valtObjekt: null, visaMaskindatorKort: vi.fn(), ...over,
    };
    montera(() => { useMaskindatorStart(i); return null; });
    return i;
  }
  it('inga kandidater och ingen position → förarlistan (svart släpps), körvyn öppnas inte', async () => {
    const i = kor();
    await act(async () => { kand.vid!({ ok: true, kandidater: [] }); });
    await flush();
    expect(i.setStartIngenKarta).toHaveBeenCalledWith(true);
    expect(i.oppnaKorvyPa).not.toHaveBeenCalled();
  });
  it('ett objekt tilldelat maskinen → körvyn öppnas på objektets HELA rad med rollen ur maskinregistret', async () => {
    const i = kor();
    await act(async () => { kand.vid!({ ok: true, kandidater: [{ id: 'o2', status: 'planerad', skordare_maskin_id: 'R64428', skotare_maskin_id: null, lat: 56.5, lng: 14.8 }] }); });
    await flush();
    expect(i.oppnaKorvyPa).toHaveBeenCalledWith(db.rad, 'skordare');
    expect(i.visaMaskindatorKort).not.toHaveBeenCalled();
    expect(senaste.satt).toHaveLength(0);   // testfliken minns aldrig
  });
  it('kastar något mitt i starten släpps svart och listan visas (aldrig en sekvens som väntar på en karta som inte kommer)', async () => {
    const i = kor({ dimMaskiner: [{ get maskin_id() { throw new Error('boom'); } }] });
    await flush();
    expect(i.setStartIngenKarta).toHaveBeenCalledWith(true);
  });
});

describe('useMaskindatorAvstamning — 200 m-regeln och löpande avstämning', () => {
  const pos = { lat: 56.5, lon: 14.8 };
  function kor(over: any = {}, p: any = pos) {
    const gps = skapaGpsLive(); if (p) gps.satt({ pos: p, fixAt: Date.now() });
    const i: any = {
      avstamningPagarRef: ref(false), avstamningsMinneRef: ref({ annatId: null, sedanMs: null, antal: 0 }), enhetMaskinId: 'R64428', enhetRollRef: ref('skordare'), gps,
      maskindatorFragatRef: ref(new Set()), maskindatorGeoKlar: true, maskindatorJa: vi.fn(), maskindatorKmInneRef: ref({ km: 0, last: null }), maskindatorKort: null,
      maskindatorObjektRef: ref([]), oppnaKorvyPa: vi.fn(), setMaskindatorBesked: vi.fn(), testlageAktivRef: ref(false), valtObjekt: { id: 'o1' }, visaMaskindatorKort: vi.fn(), ...over,
    };
    montera(() => { useMaskindatorAvstamning(i); return null; });
    return i;
  }
  const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }); };

  it('gör inget utan position eller utan vald maskin', () => {
    kor({}, null); kor({ enhetMaskinId: null });
    expect(avst.anrop).toHaveLength(0);
  });
  it('(b) anropar stegaAvstamning med det ÖPPNA objektet och kandidaterna', () => {
    const i = kor({ maskindatorObjektRef: ref([{ id: 'k1' }]) });
    expect(avst.anrop).toHaveLength(1);
    expect(avst.anrop[0]).toMatchObject({ pos: { lat: 56.5, lng: 14.8 }, oppetObjektId: 'o1', maskinId: 'R64428', kandidater: [{ id: 'k1' }] });
    expect(i.avstamningPagarRef.current).toBe(false);
  });
  it.each([
    ['i testfliken', { testlageAktivRef: ref(true) }],
    ['utan öppet objekt', { valtObjekt: null }],
    ['innan kandidaterna laddats OK', { maskindatorGeoKlar: false }],
    ['medan ett byte hämtas', { avstamningPagarRef: ref(true) }],
    ['utan roll ur maskinregistret', { enhetRollRef: ref(null) }],
  ])('(b) körs inte %s', (_n, over) => { kor(over); expect(avst.anrop).toHaveLength(0); });
  it('(a) >200 m körda INNE i kort-objektet = implicit ja; utanför objektet räknas inget', () => {
    const gps = skapaGpsLive();
    const kortObj = { id: 'o1', lat: 56.5, lng: 14.8 };
    const i: any = {
      avstamningPagarRef: ref(false), avstamningsMinneRef: ref({ annatId: null, sedanMs: null, antal: 0 }), enhetMaskinId: 'R64428', enhetRollRef: ref('skordare'), gps,
      maskindatorFragatRef: ref(new Set()), maskindatorGeoKlar: true, maskindatorJa: vi.fn(), maskindatorKmInneRef: ref({ km: 0, last: { lat: 56.5, lng: 14.8 } }),
      maskindatorKort: { objektId: 'o1', namn: 'T', roll: 'skordare' }, maskindatorObjektRef: ref([kortObj]), oppnaKorvyPa: vi.fn(), setMaskindatorBesked: vi.fn(),
      testlageAktivRef: ref(false), valtObjekt: { id: 'o1' }, visaMaskindatorKort: vi.fn(),
    };
    montera(() => { useMaskindatorAvstamning(i); return null; });
    act(() => { gps.satt({ pos: { lat: 56.5009, lon: 14.8 }, fixAt: Date.now() }); });   // ≈100 m
    expect(i.maskindatorJa).not.toHaveBeenCalled();
    expect(i.maskindatorKmInneRef.current.km).toBeGreaterThan(90);
    act(() => { gps.satt({ pos: { lat: 56.5, lon: 14.8 }, fixAt: Date.now() }); });      // ≈100 m tillbaka → över 200 m totalt
    expect(i.maskindatorJa).toHaveBeenCalledTimes(1);
    const km = i.maskindatorKmInneRef.current.km;
    act(() => { gps.satt({ pos: { lat: 56.6, lon: 14.8 }, fixAt: Date.now() }); });      // 11 km bort, utanför objektet
    expect(i.maskindatorKmInneRef.current.km).toBe(km);
  });
  it('(a) medan kortet visas görs inget A4-byte', () => {
    kor({ maskindatorKort: { objektId: 'o1', namn: 'T', roll: 'skordare' }, maskindatorObjektRef: ref([]) });
    expect(avst.anrop).toHaveLength(0);
  });
  it('ej tilldelat → bekräftelsekortet öppnar körvyn, och flaggan släpps i finally', async () => {
    avst.svar = { atgard: 'fraga', traff: { id: 'o2', namn: 'Trakt två' }, minne: { annatId: null, sedanMs: null, antal: 0 } };
    const i = kor();
    await flush();
    expect(i.oppnaKorvyPa).toHaveBeenCalledWith(db.rad, 'skordare');
    expect(i.visaMaskindatorKort).toHaveBeenCalledWith(db.rad, 'skordare');
    expect(i.maskindatorKmInneRef.current).toEqual({ km: 0, last: { lat: 56.5, lng: 14.8 } });
    expect(i.avstamningPagarRef.current).toBe(false);
  });
  it('tilldelat → byte med notis och startobjektet minns; i testfliken minns inget', async () => {
    avst.svar = { atgard: 'byt', traff: { id: 'o2', namn: 'Trakt två' }, minne: { annatId: null, sedanMs: null, antal: 0 } };
    const i = kor();
    await flush();
    expect(i.oppnaKorvyPa).toHaveBeenCalledWith(db.rad, 'skordare');
    expect(i.setMaskindatorBesked).toHaveBeenCalledWith('Bytte till Trakt två');
    expect(senaste.satt).toEqual([['R64428', 'o2']]);
    expect(i.visaMaskindatorKort).not.toHaveBeenCalled();
  });
  it('avstämningsminnet (hur länge/hur många fixar maskinen stått i ett annat objekt) sparas mellan fixarna', () => {
    avst.svar = { atgard: 'inget', traff: null, minne: { annatId: 'o2', sedanMs: 1234, antal: 2 } };
    const i = kor();
    expect(i.avstamningsMinneRef.current).toEqual({ annatId: 'o2', sedanMs: 1234, antal: 2 });
  });
  it('byte: startobjektet minns inte om testfliken slås på medan objektet hämtas (avstämningen gäller bara en riktig fix)', async () => {
    avst.svar = { atgard: 'byt', traff: { id: 'o2', namn: 'Trakt två' }, minne: { annatId: null, sedanMs: null, antal: 0 } };
    const testRef = ref(false);
    db.vidLasning = () => { testRef.current = true; };
    kor({ testlageAktivRef: testRef });
    await flush();
    expect(senaste.satt).toHaveLength(0);
  });
  it('"redan frågat" kommer ur sessionens mängd', () => {
    kor({ maskindatorFragatRef: ref(new Set(['o9'])) });
    expect(avst.anrop[0].redanFragat('o9')).toBe(true);
    expect(avst.anrop[0].redanFragat('o8')).toBe(false);
  });
});

describe('useIngetObjektFraga — bara på en riktig, färsk fix och med laddade kandidater', () => {
  const pos = { lat: 56.5, lon: 14.8 };
  function kor(over: any = {}, p: any = pos) {
    const gps = skapaGpsLive(); if (p) gps.satt({ pos: p, fixAt: Date.now() });
    const i: any = {
      enhetMaskinId: 'R64428', enhetRollRef: ref('skotare'), gps, gpsFixFarsk: true, ingetObjektFragatRef: ref(false), ingetObjektKort: null, maskindatorGeoKlar: true,
      maskindatorObjektRef: ref([]), maskinlage: true, setIngetObjektKort: vi.fn(), setUtanObjektLogg: vi.fn(), startIngenKarta: true, testlageAktivRef: ref(false), valtObjekt: null, ...over,
    };
    montera(() => { useIngetObjektFraga(i); return null; });
    return i;
  }
  it('ingen träff → frågar en gång, loggar spåret utan objekt och minns att den frågat', () => {
    const i = kor();
    expect(i.setIngetObjektKort).toHaveBeenCalledWith({ lat: 56.5, lng: 14.8, roll: 'skotare' });
    expect(i.setUtanObjektLogg).toHaveBeenCalledWith({ roll: 'skotare' });
    expect(i.ingetObjektFragatRef.current).toBe(true);
  });
  it.each([
    ['redan frågat', { ingetObjektFragatRef: ref(true) }],
    ['kortet redan öppet', { ingetObjektKort: { lat: 1 } }],
    ['objekt valt', { valtObjekt: { id: 'x' } }],
    ['starten gav inte förarlista', { startIngenKarta: false }],
    ['testfliken', { testlageAktivRef: ref(true) }],
    ['utan maskinläge', { maskinlage: false }],
    ['utan vald maskin', { enhetMaskinId: null }],
    ['kandidaterna inte laddade OK', { maskindatorGeoKlar: false }],
    ['fixen är inte färsk', { gpsFixFarsk: false }],
    ['utan roll', { enhetRollRef: ref(null) }],
  ])('frågar inte: %s', (_n, over) => { const i = kor(over); expect(i.setIngetObjektKort).not.toHaveBeenCalled(); });
  it('frågar inte utan position', () => { const i = kor({}, null); expect(i.setIngetObjektKort).not.toHaveBeenCalled(); });
});

describe('useMaskinVader och useMaskinGpsLang — trådar bara rätt aktiv-flagga vidare', () => {
  it('vädret är aktivt i skördarens maskinläge, inte för skotare och inte utanför maskinläget; torr i testläget', () => {
    montera(() => useMaskinVader({ instruktionerAktiv: true, skotarKorvy: false, besokMaskinId: 'R64428', testlage: null }));
    montera(() => useMaskinVader({ instruktionerAktiv: true, skotarKorvy: true, besokMaskinId: 'A130743', testlage: null }));
    montera(() => useMaskinVader({ instruktionerAktiv: false, skotarKorvy: false, besokMaskinId: null, testlage: 'R64428' }));
    expect(vader.arg).toEqual([
      { aktiv: true, maskinId: 'R64428', torr: false },
      { aktiv: false, maskinId: 'A130743', torr: false },
      { aktiv: false, maskinId: null, torr: true },
    ]);
  });
  it('GPS-notisen är aktiv bara i maskinläget med notiserna på och aldrig i testläget', () => {
    montera(() => useMaskinGpsLang({ instruktionerAktiv: true, hyttNotiserPa: true, testlage: null }));
    montera(() => useMaskinGpsLang({ instruktionerAktiv: true, hyttNotiserPa: false, testlage: null }));
    montera(() => useMaskinGpsLang({ instruktionerAktiv: false, hyttNotiserPa: true, testlage: null }));
    montera(() => useMaskinGpsLang({ instruktionerAktiv: true, hyttNotiserPa: true, testlage: 'R64428' }));
    expect(gpsLang.arg).toEqual([true, false, false, false]);
  });
});

describe('usePlaneringsKvarSpar — "N kvar" som ögonblicksbild, bara i planering', () => {
  function kor(over: any = {}) {
    const spara = vi.fn();
    const i: any = { klarDataKlart: true, klarFalt: { klarKvarAntal: 3 }, klarGaller: true, klarHook: { spara }, klarStatus: { antalKvar: 5 }, testlage: null, ...over };
    const m = montera(() => { usePlaneringsKvarSpar(i); return null; });
    return { spara, i, m };
  }
  it('sparar det nya antalet efter 1,5 s (ögonblicksbild, tyst)', () => {
    const { spara } = kor();
    expect(spara).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1499); }); expect(spara).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2); });
    expect(spara).toHaveBeenCalledWith({ klarKvarAntal: 5 }, true);
  });
  it.each([
    ['inte planering (klarGaller false)', { klarGaller: false }],
    ['data inte läst', { klarDataKlart: false }],
    ['testläget', { testlage: 'A130743' }],
    ['samma antal redan sparat', { klarFalt: { klarKvarAntal: 5 } }],
  ])('sparar inget: %s', (_n, over) => {
    const { spara } = kor(over);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(spara).not.toHaveBeenCalled();
  });
  it('en ny siffra inom 1,5 s ersätter den gamla (timern städas)', () => {
    const spara = vi.fn(); const st = { antalKvar: 5 };
    const m = montera(() => { usePlaneringsKvarSpar({ klarDataKlart: true, klarFalt: { klarKvarAntal: 3 }, klarGaller: true, klarHook: { spara }, klarStatus: st, testlage: null }); return null; });
    act(() => { vi.advanceTimersByTime(1000); });
    st.antalKvar = 4; m.rita();
    act(() => { vi.advanceTimersByTime(1499); }); expect(spara).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2); });
    expect(spara).toHaveBeenCalledTimes(1); expect(spara).toHaveBeenCalledWith({ klarKvarAntal: 4 }, true);
  });
});
