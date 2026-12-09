// @vitest-environment jsdom
// RUNDAN UTAN TÄCKNING (2026-12-09): det rundvyn läser sparas i telefonen (lib/egenkontrollSparad), så en runda som öppnats en gång går att
// öppna igen ute på hygget. Sidan renderad för riktigt; läsningarna kastar som utan nät, lagret är ett riktigt lager i minnet.
//
// Det som får gå sönder tyst:
//  - utan nät visas felrutan i stället för rundan man redan haft öppen,
//  - kopian visas utan att sidan säger det (ser färsk ut),
//  - en runda som ALDRIG öppnats visas som tom i stället för ett fel,
//  - kopian står kvar efter att nätet kommit tillbaka.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RUNDA = { id: 'runda-1', objekt_id: 'ob1', status: 'pagaende', startad: '2026-10-17T07:00:00Z', klar: null, vader: null, maskiner: null, objekt_typ: 'slutavverkning', utford_av: 'Martin' };

const punkt = (id: string, over: Record<string, any> = {}) => ({
  id, egenkontroll_id: 'runda-1', ordning: 1, del: 'plan', grupp: 'Hänsyn', kalla: 'markering', markering_id: null,
  markering_marker_id: null, punkt_typ: 'wet', rubrik: `Punkt ${id}`, antal_planerat: null,
  geometri_snapshot: { x: 0, y: 0 }, plan_kommentar: null, status: null, avvikelse_typ: null, kommentar: null,
  varde_foreslaget: null, varde_bekraftat: null, lat: null, lng: null, besvarad: null, ...over,
});

const notering = (id: string, over: Record<string, any> = {}) => ({
  id, egenkontroll_id: 'runda-1', underlag: 'karta', foto_id: null, typ: 'punkt', pil: false, etikett: 'Stenmur', avsikt: 'blev',
  koordinater: [[14.05, 56.05]], etikett_dx: null, etikett_dy: null, skapad: '2026-10-21T08:00:00Z', andrad: '2026-10-21T08:00:00Z', ...over,
});

let vyn: any;
let noteringarSvar: any[] = [];
let utanNat = false;
const natFel = () => { throw new Error('TypeError: Failed to fetch'); };
const hamtaRunda = vi.fn(async () => { if (utanNat) natFel(); return vyn; });
const hamtaNoteringar = vi.fn(async () => { if (utanNat || noteringarFel) natFel(); return noteringarSvar; });
const skapaNotering = vi.fn(async (i: any) => ({ ...notering(i.id), etikett: i.etikett, avsikt: i.avsikt }));
const andraNotering = vi.fn(async (_id: string, _n: any) => null as any);
const taBortNotering = vi.fn(async (_id: string) => {});
let kartProps: any = null;
let rapportModell: any = null;
let noteringarFel = false;

vi.mock('@/lib/egenkontrollKoKopplad', async () => (await import('@/lib/testStod/egenkontrollKoTest')).egenkontrollKoMock());
// Telefonens lager: ett riktigt lager i minnet (IndexedDB finns inte i jsdom). Samma lager över omladdningar i testet.
const sparadMinne = new Map<string, { data: unknown; sparad: number }>();
vi.mock('@/lib/egenkontrollSparad', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontrollSparad')>();
  const lager = {
    las: async (k: string) => sparadMinne.get(k) ?? null,
    skriv: async (k: string, data: unknown, sparad: number) => { sparadMinne.set(k, { data: structuredClone(data), sparad }); },
    rensaObjekt: async () => {},
  };
  return { ...verklig, sparadLager: async () => lager };
});
vi.mock('next/navigation', () => ({ useParams: () => ({ objektId: 'ob1' }) }));
vi.mock('@/lib/hooks/useVagavstand', () => ({ useVagavstand: () => ({}) }));
vi.mock('@/lib/egenkontroll', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontroll')>();
  return {
    ...verklig,
    hamtaRunda: () => hamtaRunda(),
    kompletteraRunda: async () => ({ tillagda: [] }),
    kompletteraVader: async () => ({ fyllt: false, skal: 'test' }),
    hamtaFoton: async () => [],
    hamtaProvytor: async () => [],
    hamtaNoteringar: () => hamtaNoteringar(),
    skapaNotering: (i: any) => skapaNotering(i),
    andraNotering: (id: string, n: any) => andraNotering(id, n),
    taBortNotering: (id: string) => taBortNotering(id),
    hamtaKartkommentarer: async () => [],
    hamtaKontextmarkeringar: async () => { if (utanNat) natFel(); return [{ id: 'k1' }]; },
    hamtaVidaGrans: async () => (utanNat ? { typ: 'fel' as const, meddelande: 'nät' } : { typ: 'ok' as const, gran: [[56.0, 14.0], [56.1, 14.1]] }),
    hamtaStammoln: async () => ({ punkter: [{ lat: 56.05, lng: 14.05 }], antal: 1 }),
    hamtaHyttspar: async () => [],
    hamtaAvverkadeStammar: async () => [],
  };
});
vi.mock('@/lib/egenkontrollfoto', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontrollfoto')>();
  return { ...verklig, signeraFoto: async (s: string) => `https://signerad/${s}` };
});
vi.mock('@/lib/hooks/useMapLayers', () => ({
  useMapLayers: () => [{}, () => {}],
  useStringSetting: (_k: string, standard: string) => [standard, () => {}],
}));
vi.mock('../useMinPosition', () => ({
  useLevandePosition: () => ({
    status: 'ok', position: { lat: 56.0501, lng: 14.0502, noggrannhet: 6 }, skal: null, senasteNoggrannhet: 6, forsokIgen: () => {},
  }),
}));
// Kartan: en stubb som tar emot tryck SOM DEN RIKTIGA: bara nar sidan ger den `rita` blir ett tryck ett ritartryck (onRitaTryck).
vi.mock('../RundKarta', () => ({
  default: (p: any) => {
    kartProps = p;
    const tryck = (lng: number, lat: number, tid: number, x: number, y: number) => () => { if (p.rita) p.onRitaTryck?.([lng, lat], tid, { x, y }); };
    return createElement('div', { 'data-testid': 'karta', 'data-rita': p.rita ? p.rita.verktyg : '', 'data-ritpunkter': String(p.rita?.tryck.length ?? ''), 'data-noteringar': String(p.noteringar.length) },
      createElement('button', { 'data-testid': 'tryck-1', onClick: tryck(14.05, 56.05, 1000, 100, 100) }, 't1'),
      createElement('button', { 'data-testid': 'tryck-1-igen', onClick: tryck(14.05, 56.05, 1100, 101, 100) }, 't1b'),
      createElement('button', { 'data-testid': 'tryck-2', onClick: tryck(14.06, 56.06, 5000, 200, 200) }, 't2'),
      createElement('button', { 'data-testid': 'tryck-3', onClick: tryck(14.07, 56.05, 9000, 300, 100) }, 't3'),
      p.noteringar.map((n: any) => createElement('button', {
        key: n.id, 'data-testid': `karta-not-${n.id}`, onClick: () => p.onValjNotering?.(n.id), disabled: !p.onValjNotering,
      }, `karta:${n.id}`)));
  },
}));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children) }));
vi.mock('../Forutsattningar', () => ({ default: () => null }));
vi.mock('../RapportDela', () => ({ default: (p: any) => { rapportModell = p.modell; return createElement('div', { 'data-testid': 'rapport-dela' }); } }));
vi.mock('../GaTillYta', () => ({ default: () => null }));
vi.mock('@/components/KartLagerMeny', () => ({ default: () => null }));

import Sida from './page';


let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function montera() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(Sida)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
async function avmontera() {
  if (root) await act(async () => { root!.unmount(); });
  host?.remove();
  root = null;
  host = null;
}
const id = (t: string) => document.querySelector(`[data-testid="${t}"]`) as HTMLElement | null;

const kartObjekt = { lat: 56.05, lng: 14.05, vo_nummer: '1', kartbild_url: null, kartbild_bounds: [[56.0, 14.0], [56.1, 14.1]] };

beforeEach(() => {
  try { window.localStorage.clear(); } catch { /* */ }
  sparadMinne.clear();
  utanNat = false;
  noteringarSvar = [notering('n1')];
  noteringarFel = false;
  kartProps = null;
  vyn = { objektNamn: 'Ravemåla', objektStatus: 'pagaende', kartObjekt, egenkontroll: RUNDA, punkter: [punkt('p1')], observationer: [] };
});

afterEach(async () => { await avmontera(); vi.clearAllMocks(); });

describe('rundan utan täckning (2026-12-09)', () => {
  it('en runda som öppnats en gång öppnas igen utan nät: kartan, punkterna och noteringarna — och sidan säger att det är en kopia', async () => {
    await montera();
    expect(id('karta')).not.toBeNull();
    expect(id('ek-sparad')).toBeNull(); // färskt: ingen rad
    await avmontera();

    utanNat = true;
    await montera();
    expect(id('karta')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Kunde inte');
    expect(kartProps.noteringar.map((n: any) => n.id)).toEqual(['n1']);
    expect(id('ek-sparad')!.textContent).toMatch(/^Ingen täckning · visar rundan som den var \d\d:\d\d\. Det du gör sparas i telefonen\.$/);
  });

  it('aldrig öppnad och inget nät: ett fel, aldrig en tom runda', async () => {
    utanNat = true;
    await montera();
    expect(id('karta')).toBeNull();
    expect(document.body.textContent).toContain('Failed to fetch');
  });

  it('kommer nätet tillbaka läses rundan om och raden försvinner', async () => {
    await montera();
    await avmontera();
    utanNat = true;
    await montera();
    expect(id('ek-sparad')).not.toBeNull();
    utanNat = false;
    await act(async () => { window.dispatchEvent(new Event('online')); await new Promise((r) => setTimeout(r, 30)); });
    expect(id('ek-sparad')).toBeNull();
  });

  it('en kopia kompletteras inte (inga skrivningar utan nät)', async () => {
    await montera();
    await avmontera();
    utanNat = true;
    vi.clearAllMocks();
    await montera();
    expect(hamtaRunda).toHaveBeenCalledTimes(1);
  });
});
