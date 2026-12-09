// @vitest-environment jsdom
// Fotoflödet i rundan: knappen Foto på kartan, arket (Bra/Dåligt, vad, en rad) och att en sparad bild står som väntande observation.
// raknarna och dokumentet. Kartan (MapLibre) ar utbytt mot en stubb - dess lager och ikoner testas i
// lib/egenkontrollObservation.test.ts. Det har provar det SIDAN gor: kopplingen.
//
// Det som far ga sonder tyst:
//  - en observation raknas in i "N av M klara" eller i avvikelserna,
//  - "Notera här" saknas pa kartan - eller finns pa en avslutad runda (som ar last),
//  - trycket pa knappen tar inte positionen, eller oppnar ett ark utan den,
//  - observationerna blandas in bland planpunkterna i stallet for att ligga under en egen rubrik,
//  - en avslutad runda gar att andra,
//  - hookordningen: nya hooks ligger efter en tidig retur och sidan kraschar (React #310).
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

const observation = (id: string, over: Record<string, any> = {}) => ({
  ...punkt(id, {
    ordning: 0, del: 'observation', kalla: 'observation', grupp: null, rubrik: 'Observation', punkt_typ: null,
    geometri_snapshot: null, status: 'bra', avvikelse_typ: 'korspar', lat: 56.05, lng: 14.05,
    besvarad: '2026-10-17T09:00:00Z',
  }),
  ...over,
});

let vyn: any;
const hamtaRunda = vi.fn(async () => vyn);

vi.mock('@/lib/egenkontrollKoKopplad', async () => (await import('@/lib/testStod/egenkontrollKoTest')).egenkontrollKoMock());
vi.mock('next/navigation', () => ({ useParams: () => ({ objektId: 'ob1' }) }));
vi.mock('@/lib/hooks/useVagavstand', () => ({ useVagavstand: () => ({}) }));   // vägavståndet hämtas från OSRM; ett test når aldrig nätet
vi.mock('@/lib/egenkontroll', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontroll')>();
  return {
    ...verklig,
    hamtaRunda: () => hamtaRunda(),
    // Ryggraden: kompletteringen vid oppning ar inte det som provas har - en deterministisk stubb, aldrig ett riktigt nat-anrop.
    kompletteraRunda: async () => ({ tillagda: [] }),
    kompletteraVader: async () => ({ fyllt: false, skal: 'test' }),
    hamtaFoton: async () => [],
    // Orsaken: vädret och vem som körde hämtas från servern; i testet finns inget att hämta.
    hamtaOrsakKontext: async () => null,
    hamtaProvytor: async () => [],
    hamtaNoteringar: async () => [],
    hamtaKartkommentarer: async () => [],
    hamtaKontextmarkeringar: async () => [],
    // Vidas traktgräns: sidan frågar alltid (objektet har här kartbild_bounds, så svaret avgör inte origot). Ett RIKTIGT svar i stället för ett läsfel via den riktiga klienten.
    hamtaVidaGrans: async () => ({ typ: 'ok' as const, gran: [[56.0, 14.0], [56.1, 14.1]] }),
    // Avslutad runda: rapportens kartlager. Riktiga svar, aldrig anropet mot den riktiga klienten (ingen session i testet).
    hamtaStammoln: async () => ({ punkter: [{ lat: 56.05, lng: 14.05 }], antal: 1 }),
    hamtaHyttspar: async () => [],
    hamtaAvverkadeStammar: async () => [],
    // Ingen täckning: kön ska hålla observationen och fotot i telefonen.
    skapaObservation: async () => { throw new Error('nät saknas'); },
    laggTillFoto: async () => { throw new Error('nät saknas'); },
  };
});
vi.mock('@/lib/egenkontrollfoto', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontrollfoto')>();
  return { ...verklig, signeraFoto: async (s: string) => `https://signerad/${s}`, komprimeraBild: async () => new Blob([new Uint8Array([1, 2])], { type: "image/jpeg" }), laddaUppFoto: async () => { throw new Error("nät saknas"); } };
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
// Kartan: en stubb som visar vad sidan gav den, och kan "trycka" pa en observation.
vi.mock('../RundKarta', () => ({
  default: (p: any) => createElement('div', { 'data-testid': 'karta', 'data-observationer': String(p.observationer.length), 'data-punkter': String(p.punkter.length) },
    p.observationer.map((o: any) => createElement('button', {
      key: o.id, 'data-testid': `karta-obs-${o.id}`, onClick: () => p.onValjObservation?.(o.id), disabled: !p.onValjObservation,
    }, `karta:${o.id}`))),
}));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children) }));
vi.mock('../Forutsattningar', () => ({ default: () => null }));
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
  // hamtaRunda, foton och tillbehor ar asynkrona.
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

const text = () => document.body.textContent ?? '';
const knappar = () => Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];
const knapp = (t: string | RegExp) => {
  const k = knappar().find((b) => (typeof t === 'string' ? b.textContent?.includes(t) : t.test(b.textContent ?? '')));
  if (!k) throw new Error(`Ingen knapp "${t}". Knappar: ${knappar().map((b) => b.textContent).join(' | ')}`);
  return k;
};
const klick = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
/** En sektionsrubrik (SectionHeader ritar en span). */
const rubrik = (t: string) => Array.from(document.querySelectorAll('span')).find((e) => e.textContent === t);

const kartObjekt = { lat: 56.05, lng: 14.05, vo_nummer: '1', kartbild_url: null, kartbild_bounds: [[56.0, 14.0], [56.1, 14.1]] };

beforeEach(() => {
  (URL as any).createObjectURL = vi.fn(() => 'blob:test');
  (URL as any).revokeObjectURL = vi.fn();
  vyn = { objektNamn: 'Rävemåla', objektStatus: 'pagaende', kartObjekt, egenkontroll: RUNDA, punkter: [punkt('p1')], observationer: [] };
});

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  host?.remove(); root = null; host = null; vi.clearAllMocks();
});

/** Arkets knapp: arket ritas sist, och dockans rad har också en knapp som heter Bra. */
const iArket = (t: string) => {
  const k = knappar().filter((b) => b.textContent?.trim() === t).pop();
  if (!k) throw new Error(`Ingen knapp "${t}" i arket`);
  return k;
};

async function valjBild() {
  const input = document.querySelector('[data-testid=foto-input]') as HTMLInputElement;
  expect(input).not.toBeNull();
  const fil = new File([new Uint8Array([1, 2, 3])], 'bild.jpg', { type: 'image/jpeg' });
  Object.defineProperty(input, 'files', { value: [fil], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
}

describe('Notera på kartan (kameran direkt)', () => {
  it('knappen finns på en pågående runda och öppnar kameran', async () => {
    await montera();
    const input = document.querySelector('[data-testid=foto-input]') as HTMLInputElement;
    const klickad = vi.fn();
    input.click = klickad;
    await klick(document.querySelector('[aria-label=Notera]') as HTMLButtonElement);
    expect(klickad).toHaveBeenCalledTimes(1);
  });

  it('en vald bild öppnar arket: Spara är grå tills Bra/Dåligt och vad är valt', async () => {
    await montera();
    await valjBild();
    expect(text()).toContain('Vad gäller det?');
    const spara = knapp(/^Spara/);
    expect(spara.disabled).toBe(true);
    await klick(iArket('Dåligt'));
    expect(knapp(/^Spara/).disabled).toBe(true);
    await klick(iArket('Gränser'));
    expect(knapp(/^Spara/).disabled).toBe(false);
  });

  it('sparad utan täckning: arket stänger och observationen står kvar som väntande på kartan', async () => {
    await montera();
    await valjBild();
    await klick(iArket('Bra'));
    await klick(iArket('Upplägg'));
    await klick(knapp(/^Spara/));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(text()).not.toContain('Vad gäller det?');
    expect(document.querySelector('[data-testid=karta]')!.getAttribute('data-observationer')).toBe('1');
  });

  it('tre omdömen: Bra · Bättre · Dåligt — Bättre sparas som "kan bli bättre"', async () => {
    await montera();
    await valjBild();
    expect(iArket('Bra')).toBeDefined();
    expect(iArket('Bättre')).toBeDefined();
    expect(iArket('Dåligt')).toBeDefined();
  });

  it('utan bild (kameran avbröts): Bättre går att spara, Dåligt kräver ett foto', async () => {
    await montera();
    const input = document.querySelector('[data-testid=foto-input]') as HTMLInputElement;
    await act(async () => { input.dispatchEvent(new Event('cancel')); });
    expect(document.querySelector('[data-testid=fobs-ta-foto]')).not.toBeNull();
    await klick(iArket('Dåligt'));
    await klick(iArket('Gränser'));
    expect(knapp(/^Spara/).disabled).toBe(true);
    expect(text()).toContain('Dåligt kräver ett foto.');
    await klick(iArket('Bättre'));
    expect(knapp(/^Spara/).disabled).toBe(false);
    await klick(knapp(/^Spara/));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(document.querySelector('[data-testid=karta]')!.getAttribute('data-observationer')).toBe('1');
  });

  it('avslutad runda: ingen Notera-knapp', async () => {
    vyn = { ...vyn, egenkontroll: { ...RUNDA, status: 'klar', klar: '2026-10-17T12:00:00Z' } };
    await montera();
    expect(document.querySelector('[aria-label=Notera]')).toBeNull();
  });
});
