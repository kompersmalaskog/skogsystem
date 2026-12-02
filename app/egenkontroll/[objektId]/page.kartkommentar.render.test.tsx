// @vitest-environment jsdom
// PLANERARENS KOMMENTARER PÅ RUNDVYNS KARTA, renderat för riktigt (2026-12-01, Martin: "och kommentaren också allt hur ska
// vi annars kunna kolla så det stämmer"). Kartan är en stubb som visar exakt vad sidan gav den och kan skicka tillbaka ett
// tryck på en bubbla; kortet är den RIKTIGA komponenten.
//
// Det som får gå sönder tyst:
//  - kartan får inga nycklar (inga bubblor alls — ser ut som "planeraren skrev ingenting"),
//  - Viktigt-nycklarna uteblir (bubblan blir vit i stället för orange),
//  - ett tryck på en bubbla öppnar inget, eller öppnar ett TOMT kort,
//  - kortet visar en annan markerings text (nyckeln och uppslaget glider isär),
//  - en läsning som FALLER blir tyst (inga bubblor, inget besked),
//  - kortet går inte att stänga.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { utforandeKatalog } from '@/lib/egenkontroll';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RUNDA = { id: 'runda-1', objekt_id: 'ob1', status: 'pagaende', startad: '2026-10-17T07:00:00Z', klar: null, vader: null, maskiner: null, objekt_typ: 'gallring', utford_av: 'Martin', kommentar: null };
const rad = (id: string, over: Record<string, any> = {}) => ({
  id, egenkontroll_id: 'runda-1', ordning: 1, del: 'plan', grupp: 'Hänsyn', kalla: 'markering', markering_id: null,
  markering_marker_id: null, punkt_typ: 'wet', rubrik: `Punkt ${id}`, antal_planerat: null,
  geometri_snapshot: { x: 0, y: 0 }, plan_kommentar: null, status: null, avvikelse_typ: null, kommentar: null,
  varde_foreslaget: null, varde_bekraftat: null, lat: null, lng: null, besvarad: null, ...over,
});
const utforande = () => utforandeKatalog('gallring').map((m, i) => rad(`u${i}`, { ordning: 10 + i, del: 'utforande', kalla: 'fast', grupp: null, punkt_typ: m.slug, rubrik: m.rubrik, geometri_snapshot: null }));

const KOMMENTAR = (over: Record<string, any> = {}) => ({
  id: 'k1', objekt_id: 'ob1', yta_nyckel: 'marker:m-evighet', text: 'Spara lönnen vid stenen', viktigt: null,
  skapad_av: 'u1', skapad_at: '2026-12-01T09:40:00Z', andrad_at: null, namn: 'Martin Lindqvist', vantar: false, aldre: false, ...over,
});

let kommentarer: any[] = [];
let kommentarKastar = false;
let vyn: any;
let kontext: any[] = [];

vi.mock('@/lib/egenkontrollKoKopplad', async () => (await import('@/lib/testStod/egenkontrollKoTest')).egenkontrollKoMock());
vi.mock('next/navigation', () => ({ useParams: () => ({ objektId: 'ob1' }) }));
vi.mock('@/lib/hooks/useVagavstand', () => ({ useVagavstand: () => ({}) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children) }));
vi.mock('@/lib/egenkontroll', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontroll')>();
  return {
    ...verklig,
    hamtaRunda: async () => vyn,
    kompletteraRunda: async () => ({ tillagda: [] }),
    kompletteraVader: async () => ({ fyllt: false, skal: 'test' }),
    hamtaFoton: async () => [],
    hamtaProvytor: async () => [],
    hamtaNoteringar: async () => [],
    hamtaKartkommentarer: async () => {
      if (kommentarKastar) throw new Error('nät');
      return kommentarer;
    },
    hamtaKontextmarkeringar: async () => kontext,
    hamtaVidaGrans: async () => ({ typ: 'saknas' }),
    hamtaAvverkadeStammar: async () => [],
    hamtaStammoln: async () => ({ punkter: [], antal: 0 }),
    hamtaHyttspar: async () => [],
  };
});
vi.mock('@/lib/egenkontrollfoto', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontrollfoto')>();
  return { ...verklig, signeraFoto: async (s: string) => `https://signerad/${s}` };
});
vi.mock('@/lib/markeringFoto', () => ({ signeraMarkeringFoto: async (s: string) => `https://signerad/${s}` }));
vi.mock('@/lib/hooks/useMapLayers', () => ({
  useMapLayers: () => [{}, () => {}],
  useStringSetting: (_k: string, standard: string) => [standard, () => {}],
}));
vi.mock('../useMinPosition', () => ({ useLevandePosition: () => ({ status: 'ok', position: { lat: 56.0501, lng: 14.0502, noggrannhet: 6 }, skal: null, senasteNoggrannhet: 6, forsokIgen: () => {} }) }));
// Kartan: visar vad sidan gav den, och kan skicka tillbaka ett tryck pa en bubbla.
vi.mock('../RundKarta', () => ({
  default: (p: any) => createElement('div', {
    'data-testid': 'karta',
    'data-nycklar': Array.from(p.kommentarNycklar ?? []).sort().join('|'),
    'data-viktigt': Array.from(p.viktigtNycklar ?? []).sort().join('|'),
    'data-valj': p.onValjKommentar ? '1' : '',
  }, Array.from(p.kommentarNycklar ?? []).map((n: any) => createElement('button', {
    key: n, 'data-testid': `bubbla-${n}`, onClick: () => p.onValjKommentar?.(n),
  }, `bubbla:${n}`))),
}));
vi.mock('../AvvikelseSheet', () => ({ default: () => null }));
vi.mock('../Forutsattningar', () => ({ default: () => null }));
vi.mock('../GaTillYta', () => ({ default: () => null }));

import Sida from './page';

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const montera = async () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(Sida)); });
  await vantaTills(() => !!document.querySelector('[data-testid=karta]'));
};
const avmontera = async () => {
  if (root) await act(async () => { root!.unmount(); });
  host?.remove();
  root = null; host = null;
};
async function vantaTills(villkor: () => boolean, ms = 3000) {
  const slut = Date.now() + ms;
  while (!villkor() && Date.now() < slut) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  expect(villkor()).toBe(true);
}
const klick = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
const karta = () => document.querySelector('[data-testid=karta]')!;
const kort = () => document.querySelector('[data-testid=ek-kommentar-kort]');
const text = (sel: string) => (document.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
const bubbla = async (n: string) => { await vantaTills(() => !!document.querySelector(`[data-testid="bubbla-${n}"]`)); await klick(document.querySelector(`[data-testid="bubbla-${n}"]`)!); };

const kartObjekt = { lat: 56.05, lng: 14.05, vo_nummer: '1', kartbild_url: null, kartbild_bounds: [[56.0, 14.0], [56.1, 14.1]] };

beforeEach(() => {
  localStorage.clear();
  kommentarKastar = false;
  kommentarer = [KOMMENTAR()];
  kontext = [{ marker_id: 'm-evighet', data: { type: 'eternitytree', x: 2, y: 2 } }];
  vyn = { objektNamn: 'Bondeskog', objektStatus: 'pagaende', kartObjekt, egenkontroll: RUNDA, punkter: [rad('p1'), ...utforande()], observationer: [] };
});
afterEach(async () => { await avmontera(); vi.clearAllMocks(); });

describe('nycklarna når kartan', () => {
  it('varje kommentars nyckel skickas vidare, och Viktigt-nycklarna för sig (orange bubbla)', async () => {
    kommentarer = [KOMMENTAR(), KOMMENTAR({ id: 'k2', yta_nyckel: 'hansyn:3', text: 'Kör inte in', viktigt: 'Blött innanför' })];
    await montera();
    await vantaTills(() => karta().getAttribute('data-nycklar') === 'hansyn:3|marker:m-evighet');
    expect(karta().getAttribute('data-viktigt')).toBe('hansyn:3');
    expect(karta().getAttribute('data-valj')).toBe('1');
  });

  it('en läsning som FALLER säger det — inga bubblor ser annars ut som "planeraren skrev ingenting"', async () => {
    kommentarKastar = true;
    await montera();
    await vantaTills(() => !!document.querySelector('[data-testid=ek-kommentar-fel]'));
    expect(text('[data-testid=ek-kommentar-fel]')).toContain('kunde inte läsas');
    expect(karta().getAttribute('data-nycklar')).toBe('');
  });
});

describe('kortet — texten går att läsa på plats', () => {
  it('ett tryck på bubblan öppnar markeringens namn, författaren och texten; ✕ stänger', async () => {
    await montera();
    expect(kort()).toBeNull();
    await bubbla('marker:m-evighet');
    await vantaTills(() => !!kort());
    expect(text('[data-testid=ek-kommentar-rubrik]')).toBe('Evighetsträd');
    expect(kort()!.textContent).toContain('Spara lönnen vid stenen');
    expect(kort()!.textContent).toContain('Martin');
    await klick(kort()!.querySelector('button[aria-label="Stäng"]')!);
    await vantaTills(() => !kort());
  });

  it('Viktigt-raden står överst i kortet, i orange', async () => {
    kommentarer = [KOMMENTAR({ viktigt: 'Kör inte över muren' })];
    await montera();
    await bubbla('marker:m-evighet');
    await vantaTills(() => !!kort());
    expect(text('[data-testid=viktigt-text]')).toBe('Kör inte över muren');
  });

  it('kortet visar SIN markerings text, aldrig en annans', async () => {
    kommentarer = [KOMMENTAR(), KOMMENTAR({ id: 'k2', yta_nyckel: 'marker:m-mur', text: 'Muren går fram till diket' })];
    kontext = [
      { marker_id: 'm-evighet', data: { type: 'eternitytree', x: 2, y: 2 } },
      { marker_id: 'm-mur', data: { lineType: 'stonewall', path: [{ x: 0, y: 0 }, { x: 9, y: 9 }] } },
    ];
    await montera();
    await bubbla('marker:m-mur');
    await vantaTills(() => !!kort());
    expect(text('[data-testid=ek-kommentar-rubrik]')).toBe('Stenmur');
    expect(kort()!.textContent).toContain('Muren går fram till diket');
    expect(kort()!.textContent).not.toContain('Spara lönnen');
  });

  it('en kontrollpunkts kommentar hittas också (markeringen är då en punkt, inte kontext)', async () => {
    kommentarer = [KOMMENTAR({ yta_nyckel: 'marker:m-basvag', text: 'Risa första 50 m' })];
    kontext = [];
    vyn.punkter = [rad('b1', { punkt_typ: 'mainRoad', rubrik: 'Basväg 1', markering_marker_id: 'm-basvag', geometri_snapshot: { lineType: 'mainRoad', path: [{ x: 0, y: 0 }, { x: 9, y: 9 }] } }), ...utforande()];
    await montera();
    await bubbla('marker:m-basvag');
    await vantaTills(() => !!kort());
    expect(text('[data-testid=ek-kommentar-rubrik]')).toBe('Basväg');
    expect(kort()!.textContent).toContain('Risa första 50 m');
  });

  it('en nyckel UTAN något att läsa öppnar inget kort (ett tomt kort är värre än inget)', async () => {
    kommentarer = [KOMMENTAR({ text: '   ', viktigt: null })];
    await montera();
    await bubbla('marker:m-evighet');
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(kort()).toBeNull();
  });

  it('Vidas egna objekt bär sitt eget namn i rubriken', async () => {
    kommentarer = [KOMMENTAR({ yta_nyckel: 'hansyn:3', text: 'Lämna hela kantzonen' })];
    await montera();
    await bubbla('hansyn:3');
    await vantaTills(() => !!kort());
    expect(text('[data-testid=ek-kommentar-rubrik]')).toBe('Hänsyn 3');
  });
});
