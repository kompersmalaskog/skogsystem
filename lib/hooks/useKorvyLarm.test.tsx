// @vitest-environment jsdom
// Larmet i körvyn (lib/hooks/useKorvyLarm) i React: samma hook som sidan kör, mot en låtsasdatabas för kvitteringarna.
// Det som avgörs i lib/larm (grupp × kvitterad × annan förare) provas där; här provas kopplingen: markeringar → larm, ljud, och att kvitteringen
// skrivs under RÄTT förare och bara tystar den föraren.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLarm, type KorvyLarmIn, type KorvyLarmUt } from './useKorvyLarm';
import { vidaNycklar } from '../vidaNycklar';
import { innehallHash } from '../larm/larm';
import { gpsMed } from '@/lib/testStod/gpsMed';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const M = 1 / 111320;
const POS = { lat: 56.5, lon: 14.7 };
const norr = (m: number) => POS.lat + m * M;

type Rad = { objekt_id: string; marker_id: string; forare_id: string; innehall_hash: string; kvitterad_at: string };
function fakeDb(rader: Rad[]) {
  const upserts: any[] = [];
  const db = {
    upserts,
    from: () => {
      const eq: Record<string, string> = {};
      const q: any = {
        select: () => q,
        eq: (k: string, v: string) => { eq[k] = v; return q; },
        upsert: async (rad: any) => { upserts.push(rad); rader.push({ ...rad }); return { error: null }; },
        then: (res: any, rej: any) => Promise.resolve({ data: rader.filter((r) => Object.entries(eq).every(([k, v]) => (r as any)[k] === v)), error: null }).then(res, rej),
      };
      return q;
    },
  };
  return db;
}

function ljudCtx() {
  const toner: number[] = [];
  const ctx: any = {
    currentTime: 0, state: 'running', destination: {},
    createOscillator: () => ({ type: '', frequency: { setValueAtTime: (f: number) => toner.push(f), exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }),
    createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
  };
  return { ctx, toner };
}

let root: Root; let cont: HTMLDivElement; let ut: KorvyLarmUt;
function mount(inp: KorvyLarmIn) {
  function H({ p }: { p: KorvyLarmIn }) { ut = useKorvyLarm(p); return null; }
  cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont);
  act(() => { root.render(<H p={inp} />); });
  return (p: KorvyLarmIn) => act(() => { root.render(<H p={p} />); });
}
const tom = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

function bas(over: Partial<KorvyLarmIn> = {}): KorvyLarmIn {
  return {
    aktiv: true, gps: gpsMed(POS), markers: [], svgToLatLon: (x, y) => ({ lat: x, lon: y }), typNamn: (t) => ({ powerline: 'El-ledning', culturemonument: 'Kulturminne', manualfelling: 'Manuell fällning', landing: 'Avlägg', wet: 'Blött' } as any)[t ?? ''] ?? 'Markering',
    egna: new Set(), vida: null, objektId: 'o1', forare: { id: 'A', namn: 'Stefan' }, db: fakeDb([]), ljudCtx: () => null, ...over,
  };
}
const sym = (id: number, type: string, metersNorr: number, extra: any = {}) => ({ id, isMarker: true, type, x: norr(metersNorr), y: POS.lon, ...extra });

// Klockan styrs av testet: ljudfönstret (flera nya larm inom ~2 s = ett ljud) räknas mot Date.now().
let klocka = 1_000_000;
beforeEach(() => { document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ } klocka += 60_000; vi.spyOn(Date, 'now').mockImplementation(() => klocka); });
afterEach(() => { vi.restoreAllMocks(); });

describe('useKorvyLarm — flera larm samtidigt', () => {
  const typNamn = (t?: string) => ({ powerline: 'El-ledning', warning: 'Varning', eternitytree: 'Evighetsträd', naturecorner: 'Naturhörna', culturemonument: 'Kulturminne' } as Record<string, string>)[t ?? ''] ?? 'Markering';

  it('två röda (Kraftledning-lik El-ledning 13 m, Varning 18 m): ETT stort kort på det närmaste, det andra i raden, pulsen på det stora', async () => {
    mount(bas({ markers: [sym(1, 'powerline', 13), sym(2, 'warning', 18, { comment: 'Hängande trädtopp' })], typNamn })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'El-ledning' });
    expect(ut.fler).toHaveLength(1);
    expect(ut.fler[0]).toMatchObject({ namn: 'Varning', text: 'Hängande trädtopp' });
    expect(ut.puls?.id).toBe('1');
    expect(ut.puls?.geometri.type).toBe('Point');
  });

  it('röd + grön: röd är stor, pulsen följer den; ringen för den gröna är "nasta" (lyser, pulserar inte)', async () => {
    mount(bas({ markers: [sym(3, 'naturecorner', 5), sym(4, 'warning', 30)], typNamn })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Varning', grupp: 'fara' });
    expect(ut.puls?.id).toBe('4');
    expect(ut.ringar.find((r) => r.id === '3')?.roll).toBe('nasta');
    expect(ut.ringar.find((r) => r.id === '4')?.roll).toBe('stor');
  });

  it('tre samtidigt: ETT kort och "+2 till" (fler.length 2)', async () => {
    mount(bas({ markers: [sym(1, 'warning', 10), sym(2, 'naturecorner', 15), sym(3, 'culturemonument', 25)], typNamn })); await tom();
    expect(ut.kort?.namn).toBe('Varning');
    expect(ut.fler).toHaveLength(2);
  });

  it('Sett gäller det stora och nästa okvitterade flyttar upp DIREKT (inte först vid nästa GPS-punkt); pulsen flyttar med', async () => {
    const db = fakeDb([]);
    mount(bas({ markers: [sym(1, 'naturecorner', 10), sym(2, 'culturemonument', 25)], typNamn, db })); await tom();
    expect(ut.kort?.namn).toBe('Naturhörna');
    expect(ut.puls?.id).toBe('1');
    await act(async () => { ut.kvittera(); });
    await tom();
    expect(ut.kort?.namn).toBe('Kulturminne');
    expect(ut.puls?.id).toBe('2');
    expect(ut.fler).toEqual([]);
    expect(ut.settRad).toMatchObject({ id: '2', namn: 'Kulturminne' });
  });

  it('en linje (Stenmur, brun) i stort kort: pulsen bär hela linjens geometri till sidan, som klipper sträckan närmast maskinen', async () => {
    const linje = { id: 'sm', isLine: true, lineType: 'stonewall', path: [{ x: norr(25), y: POS.lon - 200 * M * 1.8 }, { x: norr(25), y: POS.lon + 200 * M * 1.8 }] };
    mount(bas({ markers: [linje], typNamn })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Stenmur', grupp: 'kultur' });
    expect(ut.puls?.geometri.type).toBe('LineString');
    expect(ut.puls?.farg).toBe(ut.kort?.farg);
  });

  it('ljud: två nya larm i samma GPS-punkt = ETT ljud; ett nytt larm 5 s senare = ett till; två inom 2 s = bara ett', async () => {
    const { ctx, toner } = ljudCtx();
    const rerender = mount(bas({ markers: [sym(1, 'naturecorner', 30), sym(2, 'culturemonument', 28)], typNamn, ljudCtx: () => ctx })); await tom();
    expect(toner).toHaveLength(2);                                      // ett tvåtonsmärke för båda
    toner.length = 0;
    klocka += 500;                                                      // ett tredje larm 0,5 s senare: tystas
    rerender(bas({ markers: [sym(1, 'naturecorner', 30), sym(2, 'culturemonument', 28), sym(3, 'eternitytree', 20), sym(5, 'naturecorner', 30)], typNamn, ljudCtx: () => ctx })); await tom();
    expect(toner).toHaveLength(0);
    klocka += 5000;
    rerender(bas({ markers: [sym(1, 'naturecorner', 30), sym(2, 'culturemonument', 28), sym(3, 'eternitytree', 20), sym(5, 'naturecorner', 30), sym(6, 'culturemonument', 35)], typNamn, ljudCtx: () => ctx })); await tom();
    expect(toner).toHaveLength(2);                                      // efter fönstret: ett ljud för den nya
  });
});

describe('useKorvyLarm — El-ledning som linje och vår kommentar på Vidas objekt', () => {
  const M_LON = 1 / (111320 * Math.cos(POS.lat * Math.PI / 180));
  const c = (nord: number, ost: number): [number, number] => [POS.lon + ost * M_LON, POS.lat + nord * M];

  it('en ritad El-ledning (linje) larmar Röd på avstånd till närmaste punkt på linjen; pulsen bär hela linjen', async () => {
    const el = { id: 'el', isLine: true, lineType: 'powerline', path: [{ x: norr(25), y: POS.lon - 200 * M_LON }, { x: norr(25), y: POS.lon + 200 * M_LON }] };
    mount(bas({ markers: [el] })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'El-ledning', grupp: 'fara' });
    expect(ut.kort!.avstandM).toBeCloseTo(25, 0);                        // inte avståndet till en ändpunkt (200 m)
    expect(ut.puls?.geometri.type).toBe('LineString');
  });

  it('vår kommentar på Vidas Kraftledning står i larmkortet; ändras den gäller en gammal kvittens inte längre', async () => {
    const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { _typ: 'linje', _lager: 'L_TILLAGGSLINJER', FLBESKR: 'Kraftledning' }, geometry: { type: 'LineString', coordinates: [c(20, -200), c(20, 200)] } }] };
    const rerender = mount(bas({ vida: fc as any, kommentarer: { [vidaNycklar(fc.features)[0]!]: 'Hänger lågt vid vägen' } })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Kraftledning', grupp: 'fara', text: 'Hänger lågt vid vägen' });
    rerender(bas({ vida: fc as any, kommentarer: {} })); await tom();
    expect(ut.kort?.text ?? null).toBeNull();
  });
});

describe('useKorvyLarm — kommentarer på egna markeringar', () => {
  it('larmkortet visar senaste kommentaren med namn ("Daniel: Stolpe lutar"); den ersätter markeringens äldre kommentarfält', async () => {
    const m = sym(7, 'warning', 12, { comment: 'Gammal text' });
    const typNamn = (t?: string) => (t === 'warning' ? 'Varning' : 'Markering');
    mount(bas({ markers: [m], typNamn, kommentarer: { 'marker:7': 'Daniel: Stolpe lutar' } })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Varning', text: 'Daniel: Stolpe lutar' });
  });
  it('utan ny kommentar gäller det äldre kommentarfältet, utan namn', async () => {
    const typNamn = (t?: string) => (t === 'warning' ? 'Varning' : 'Markering');
    mount(bas({ markers: [sym(7, 'warning', 12, { comment: 'Gammal text' })], typNamn })); await tom();
    expect(ut.kort).toMatchObject({ text: 'Gammal text' });
  });
});

describe('useKorvyLarm — kommentaren i larmet (Martin 2026-11-30)', () => {
  const typNamn = (t?: string) => (t === 'warning' ? 'Varning' : 'Markering');
  it('en EGEN YTA med kommentar: kortet bär kommentaren (förut föll den bort på ytor)', async () => {
    const ring = { id: 9, isZone: true, zoneType: 'protected', path: [{ x: norr(-30), y: POS.lon - 30 * M * 2 }, { x: norr(-30), y: POS.lon + 30 * M * 2 }, { x: norr(30), y: POS.lon + 30 * M * 2 }, { x: norr(30), y: POS.lon - 30 * M * 2 }] };
    mount(bas({ markers: [ring], kommentarer: { 'marker:9': 'Martin: Kör inte i hänsynsytan' }, kommentarLista: { 'marker:9': ['Martin: Kör inte i hänsynsytan', 'Joacim: Äldre'] } })); await tom();
    expect(ut.kort).toMatchObject({ kalla: 'yta', kommentar: 'Martin: Kör inte i hänsynsytan', kommentarer: ['Martin: Kör inte i hänsynsytan', 'Joacim: Äldre'] });
  });
  it('alla kommentarer på en symbol följer med (den senaste först)', async () => {
    mount(bas({ markers: [sym(7, 'warning', 12)], typNamn, kommentarer: { 'marker:7': 'Ny' }, kommentarLista: { 'marker:7': ['Ny', 'Äldre'] } })); await tom();
    expect(ut.kort).toMatchObject({ kommentar: 'Ny', kommentarer: ['Ny', 'Äldre'] });
  });
  it('Vidas Kraftledning: kommentarlistan hittas via Vidas nyckel', async () => {
    const cc = (nord: number, ost: number): [number, number] => [POS.lon + ost * (M / Math.cos(POS.lat * Math.PI / 180)), POS.lat + nord * M];
    const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { _typ: 'linje', _lager: 'L_TILLAGGSLINJER', FLBESKR: 'Kraftledning' }, geometry: { type: 'LineString', coordinates: [cc(20, -200), cc(20, 200)] } }] };
    const nyckel = vidaNycklar(fc.features)[0]!;
    mount(bas({ vida: fc as any, kommentarer: { [nyckel]: 'Hänger lågt' }, kommentarLista: { [nyckel]: ['Hänger lågt', 'Före'] } })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Kraftledning', kommentar: 'Hänger lågt', kommentarer: ['Hänger lågt', 'Före'] });
  });
});

describe('useKorvyLarm — kopplingen till sidan', () => {
  it('Brun (Kulturminne) 30 m bort: kort med namn och meter, ETT ljud, "Sett"-rad; Sett tystar och sparar under förarens id', async () => {
    const { ctx, toner } = ljudCtx(); const db = fakeDb([]);
    mount(bas({ markers: [sym(1, 'culturemonument', 30)], db, ljudCtx: () => ctx }));
    await tom();
    expect(ut.kort).toMatchObject({ namn: 'Kulturminne', grupp: 'kultur', pulserar: false });
    expect(ut.kort!.avstandM).toBeCloseTo(30, 0);
    expect(toner).toHaveLength(2);                                   // ETT ljud = tvåtonsmärket (inte tre pip)
    expect(ut.settRad).toMatchObject({ id: '1', namn: 'Kulturminne' });
    await act(async () => { ut.kvittera(); });
    expect(ut.settRad).toBeNull();
    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0]).toMatchObject({ objekt_id: 'o1', marker_id: '1', forare_id: 'A', forare_namn: 'Stefan', grupp: 'kultur' });
  });

  it('TESTLÄGE (torr): Sett tystar i minnet men skriver ingenting i databasen', async () => {
    const db = fakeDb([]);
    mount(bas({ markers: [sym(1, 'culturemonument', 30)], db, torr: true })); await tom();
    expect(ut.settRad).toMatchObject({ id: '1', namn: 'Kulturminne' });
    await act(async () => { ut.kvittera(); });
    expect(ut.settRad).toBeNull();
    expect(db.upserts).toHaveLength(0);
  });

  it('en annan förare får fullt larm trots att Stefan kvitterat; Stefan själv får inget kort efter kvittering', async () => {
    const rader: Rad[] = [{ objekt_id: 'o1', marker_id: '1', forare_id: 'A', innehall_hash: '', kvitterad_at: 't' }];
    // hashen måste stämma: läs den ur en första körning
    const db0 = fakeDb([]);
    const rerender = mount(bas({ markers: [sym(1, 'culturemonument', 30)], db: db0 }));
    await tom(); await act(async () => { ut.kvittera(); });
    rader[0].innehall_hash = db0.upserts[0].innehall_hash;
    // Stefan igen (ny montering, kvittensen läses): inget kort
    document.body.innerHTML = '';
    mount(bas({ markers: [sym(1, 'culturemonument', 30)], db: fakeDb(rader) })); await tom();
    expect(ut.kort).toBeNull(); expect(ut.settRad).toBeNull();
    expect(ut.ringar.map((r) => r.id)).toEqual(['1']);               // ringen i gruppens färg finns kvar när man är nära
    // Annan förare B: fullt larm
    document.body.innerHTML = '';
    mount(bas({ markers: [sym(1, 'culturemonument', 30)], db: fakeDb(rader), forare: { id: 'B', namn: 'Oskar' } })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Kulturminne' });
    void rerender;
  });

  it('Röd (El-ledning) har ingen Sett: ingen rad, knappen skriver inget, kortet står kvar tills man passerat och larmar igen nästa närmande', async () => {
    const db = fakeDb([]); const { ctx, toner } = ljudCtx();
    const rerender = mount(bas({ markers: [sym(2, 'powerline', 30)], db, ljudCtx: () => ctx })); await tom();
    expect(ut.kort).toMatchObject({ grupp: 'fara' });
    expect(ut.settRad).toBeNull();                                   // Martin 2026-10-22: ingen Sett på fara
    await act(async () => { ut.kvittera(); });
    expect(db.upserts).toHaveLength(0);                              // inget skrivs: det finns inget att kvittera
    expect(ut.kort).toMatchObject({ grupp: 'fara' });                // kortet står kvar
    // lämna (200 m bort) och kom tillbaka: nytt ljud
    toner.length = 0;
    klocka += 5000;   // utanför ljudfönstret
    rerender(bas({ markers: [sym(2, 'powerline', 30)], db, ljudCtx: () => ctx, gps: gpsMed({ lat: POS.lat - 200 * M, lon: POS.lon }) })); await tom();
    expect(ut.kort).toBeNull();
    rerender(bas({ markers: [sym(2, 'powerline', 30)], db, ljudCtx: () => ctx })); await tom();
    expect(ut.kort).toMatchObject({ grupp: 'fara' });
    expect(ut.settRad).toBeNull();
    expect(toner.length).toBeGreaterThan(0);
  });

  it('en gammal Sett-post på en Röd (sparad före 2026-10-22) rörs inte och har ingen verkan: larmet kommer som om den inte fanns', async () => {
    const o = sym(2, 'powerline', 30);
    const rad: Rad = { objekt_id: 'o1', marker_id: '2', forare_id: 'A', innehall_hash: innehallHash({ type: 'powerline', comment: '' }), kvitterad_at: '2026-10-20T08:00:00Z' };
    const db = fakeDb([rad]); const { ctx } = ljudCtx();
    mount(bas({ markers: [o], db, ljudCtx: () => ctx })); await tom();
    expect(ut.kort).toMatchObject({ grupp: 'fara', okvitterad: true });
    expect(ut.settRad).toBeNull();
    expect(db.upserts).toHaveLength(0);
  });

  it('inom 15 m pulserar Röd och ett tydligare ljud (en enda ton) spelas', async () => {
    const { ctx, toner } = ljudCtx();
    const rerender = mount(bas({ markers: [sym(2, 'powerline', 30)], ljudCtx: () => ctx })); await tom();
    toner.length = 0;
    rerender(bas({ markers: [sym(2, 'powerline', 10)], ljudCtx: () => ctx })); await tom();
    expect(ut.kort).toMatchObject({ pulserar: true });
    expect(toner).toEqual([520]);
  });

  it('Manuell fällning (Lila) och Avlägg (Mörk) larmar aldrig', async () => {
    mount(bas({ markers: [sym(3, 'manualfelling', 5), sym(4, 'landing', 5)] })); await tom();
    expect(ut.kort).toBeNull(); expect(ut.settRad).toBeNull(); expect(ut.ringar).toEqual([]);
  });

  it('en symbol föraren själv just satt larmar inte; Högstubbe och Evighetsträd larmar aldrig (inte heller planerarens); Naturhörna gör det', async () => {
    mount(bas({ markers: [sym(5, 'culturemonument', 5)], egna: new Set(['5']) })); await tom();
    expect(ut.kort).toBeNull();
    for (const typ of ['highstump', 'eternitytree']) {
      document.body.innerHTML = '';
      mount(bas({ markers: [sym(6, typ, 5)] })); await tom();
      expect(ut.kort, typ).toBeNull(); expect(ut.settRad, typ).toBeNull(); expect(ut.ringar, typ).toEqual([]);
    }
    document.body.innerHTML = '';
    mount(bas({ markers: [sym(7, 'naturecorner', 5)] })); await tom();
    expect(ut.kort).toMatchObject({ grupp: 'natur' });
  });

  it('Stenmur larmar på avstånd till närmaste punkt på linjen (Kultur, 40 m)', async () => {
    const linje = { id: 'sm', isLine: true, lineType: 'stonewall', path: [{ x: norr(25), y: POS.lon - 20 * M * 1.8 }, { x: norr(25), y: POS.lon + 20 * M * 1.8 }] };
    mount(bas({ markers: [linje] })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Stenmur', grupp: 'kultur' });
    expect(ut.kort!.avstandM).toBeLessThan(40);
    expect(ut.ringar[0].geometri?.type).toBe('LineString');
  });

  it('inkörning i Vidas Hänsynsyta: "kör inte här" första gången — efter Sett bara den lilla raden', async () => {
    const o = 0.0006; // ~ 67 m
    const vida = { features: [{ type: 'Feature', properties: { _typ: 'hänsynsyta', _lager: 'L_TILLAGGSYTOR' }, geometry: { type: 'Polygon', coordinates: [[[POS.lon - o, POS.lat - o], [POS.lon + o, POS.lat - o], [POS.lon + o, POS.lat + o], [POS.lon - o, POS.lat + o], [POS.lon - o, POS.lat - o]]] } }] };
    const db = fakeDb([]);
    mount(bas({ vida, db })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Hänsyn', forbjuden: true, text: 'Du är inne i ytan, kör inte här', avstandM: null });
    await act(async () => { ut.kvittera(); }); await tom();
    expect(ut.kort).toBeNull();
    expect(ut.passage).toMatchObject({ sedd: true });
  });

  it('Risa på basväg räknas som Blött (in vid 12 m, ut först vid 16 m)', async () => {
    const bv = { id: 'bv', isLine: true, lineType: 'mainRoad', path: [{ x: norr(-50), y: POS.lon }, { x: norr(50), y: POS.lon }], risaPath: [{ x: norr(-50), y: POS.lon }, { x: norr(50), y: POS.lon }] };
    const rerender = mount(bas({ markers: [bv] })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Risa', grupp: 'blott' });
    rerender(bas({ markers: [bv], gps: gpsMed({ lat: POS.lat, lon: POS.lon + 14 * M * 1.8 }) })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Risa' });                // 14 m: kvar (hysteres)
    rerender(bas({ markers: [bv], gps: gpsMed({ lat: POS.lat, lon: POS.lon + 20 * M * 1.8 }) })); await tom();
    expect(ut.kort).toBeNull();
  });

  it('inaktiv körvy ger inget larm; läsfel på kvittensen ger fullt larm', async () => {
    mount(bas({ aktiv: false, markers: [sym(2, 'powerline', 10)] })); await tom();
    expect(ut.kort).toBeNull();
    document.body.innerHTML = '';
    const felDb: any = { from: () => { const q: any = { select: () => q, eq: () => q, then: (r: any) => Promise.resolve({ data: null, error: { message: 'nät' } }).then(r) }; return q; } };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount(bas({ markers: [sym(1, 'culturemonument', 30)], db: felDb })); await tom();
    expect(ut.kort).toMatchObject({ namn: 'Kulturminne' });
  });

  describe('stenmur ritad i flera bitar är EN mur (Stefan, Lidhem 12 nov)', () => {
    const O = 1 / (111320 * Math.cos((POS.lat * Math.PI) / 180));   // en meter i longitud
    const mur = (id: string, norrM: number, franM: number, tillM: number, comment?: string) => ({ id, isLine: true, lineType: 'stonewall', comment, path: [{ x: norr(norrM), y: POS.lon + franM * O }, { x: norr(norrM), y: POS.lon + tillM * O }] });

    it('ett Sett kvitterar alla bitar som hänger ihop — men inte en mur långt bort', async () => {
      const db = fakeDb([]);
      const markers = [mur('m1', 20, -30, 0), mur('m2', 20, 3, 40), mur('m3', 20, 44, 80), mur('fjarran', 400, 0, 40)];
      const rerender = mount(bas({ markers, db })); await tom();
      expect(ut.kort).toMatchObject({ namn: 'Stenmur' });
      await act(async () => { ut.kvittera(); }); await tom();
      expect(db.upserts.map((u) => u.marker_id).sort()).toEqual(['m1', 'm2', 'm3']);
      expect(ut.kort).toBeNull();                 // nästa bit av samma mur frågar inte
      expect(ut.settRad).toBeNull();
      // … men muren 400 m bort gör det när man kommer dit
      rerender(bas({ markers, db, gps: gpsMed({ lat: norr(390), lon: POS.lon }) })); await tom();
      expect(ut.kort).toMatchObject({ namn: 'Stenmur', id: 'fjarran' });
    });

    it('en bit med egen kommentar läses för sig', async () => {
      const db = fakeDb([]);
      mount(bas({ markers: [mur('m1', 20, -30, 0), mur('m2', 20, 3, 40, 'Öppning här, kör igenom')], db })); await tom();
      await act(async () => { ut.kvittera(); }); await tom();
      expect(db.upserts).toHaveLength(1);
      expect(ut.kort).toMatchObject({ namn: 'Stenmur' });   // den andra biten väntar på sitt eget Sett
    });
  });

  describe('EN varning per hinder (Martin 2026-11-16)', () => {
    const bort = { lat: norr(-300), lon: POS.lon };
    it('kortet visas, föraren kör därifrån UTAN att trycka Sett: nästa gång kommer inget kort — och ingenting skrivs som kvitterat', async () => {
      const db = fakeDb([]); const markers = [sym(1, 'culturemonument', 30)];
      const rerender = mount(bas({ markers, db })); await tom();
      expect(ut.kort).toMatchObject({ namn: 'Kulturminne' });
      rerender(bas({ markers, db, gps: gpsMed(bort) })); await tom();
      rerender(bas({ markers, db })); await tom();
      expect(ut.kort).toBeNull(); expect(ut.settRad).toBeNull();
      expect(ut.ringar.map((r) => r.id)).toEqual(['1']);   // ringen lyser fortfarande
      expect(db.upserts).toHaveLength(0);                  // Sett-tabellen är beviset på att föraren själv tryckt
    });

    it('minnet finns kvar efter omstart av appen, och gäller bara den föraren', async () => {
      const markers = [sym(1, 'culturemonument', 30)];
      const rerender = mount(bas({ markers })); await tom();
      rerender(bas({ markers, gps: gpsMed(bort) })); await tom();
      document.body.innerHTML = '';
      mount(bas({ markers })); await tom();
      expect(ut.kort).toBeNull();
      document.body.innerHTML = '';
      mount(bas({ markers, forare: { id: 'B', namn: 'Oskar' } })); await tom();
      expect(ut.kort).toMatchObject({ namn: 'Kulturminne' });
    });

    it('står han kvar intill (arbetar längs muren) släpper kortet efter en halv minut', async () => {
      const markers = [sym(1, 'culturemonument', 30)];
      const rerender = mount(bas({ markers })); await tom();
      expect(ut.kort).not.toBeNull();
      klocka += 20_000; rerender(bas({ markers, gps: gpsMed({ lat: norr(1), lon: POS.lon }) })); await tom();
      expect(ut.kort).not.toBeNull();
      klocka += 11_000; rerender(bas({ markers, gps: gpsMed({ lat: norr(2), lon: POS.lon }) })); await tom();
      expect(ut.kort).toBeNull();
    });

    it('ändrad kommentar: varnar en gång till', async () => {
      const m = (c?: string) => [sym(1, 'culturemonument', 30, { comment: c })];
      const rerender = mount(bas({ markers: m() })); await tom();
      rerender(bas({ markers: m(), gps: gpsMed(bort) })); await tom();
      rerender(bas({ markers: m('Kolbotten – kör runt') })); await tom();
      expect(ut.kort).toMatchObject({ namn: 'Kulturminne' });
    });

    it('Fara larmar varje gång, hur många gånger den än visats', async () => {
      const markers = [sym(2, 'powerline', 30)];
      const rerender = mount(bas({ markers })); await tom();
      for (let i = 0; i < 3; i++) {
        rerender(bas({ markers, gps: gpsMed(bort) })); await tom();
        klocka += 60_000; rerender(bas({ markers })); await tom();
        expect(ut.kort).toMatchObject({ namn: 'El-ledning' });
      }
    });

    it('förbjuden yta: kort första inkörningen, vid nästa bara raden "Du är i …" — inget kort', async () => {
      const o = 0.0006;
      const vida = { features: [{ type: 'Feature', properties: { _typ: 'hänsynsyta', _lager: 'L_TILLAGGSYTOR' }, geometry: { type: 'Polygon', coordinates: [[[POS.lon - o, POS.lat - o], [POS.lon + o, POS.lat - o], [POS.lon + o, POS.lat + o], [POS.lon - o, POS.lat + o], [POS.lon - o, POS.lat - o]]] } }] };
      const rerender = mount(bas({ vida })); await tom();
      expect(ut.kort).toMatchObject({ forbjuden: true });
      klocka += 120_000; rerender(bas({ vida, gps: gpsMed({ lat: norr(5), lon: POS.lon }) })); await tom();
      expect(ut.kort).toMatchObject({ forbjuden: true });   // står kvar så länge han är inne första gången
      rerender(bas({ vida, gps: gpsMed(bort) })); await tom();
      rerender(bas({ vida })); await tom();
      expect(ut.kort).toBeNull();
      expect(ut.passage).toMatchObject({ sedd: true });
    });

    it('testläget minns bara i minnet: ingenting sparas på enheten', async () => {
      const markers = [sym(1, 'culturemonument', 30)];
      const rerender = mount(bas({ markers, torr: true })); await tom();
      rerender(bas({ markers, torr: true, gps: gpsMed(bort) })); await tom();
      expect(Object.keys(localStorage).filter((k) => k.startsWith('larm_visat'))).toEqual([]);
    });
  });
});
