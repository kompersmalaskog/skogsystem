// @vitest-environment jsdom
// RAMEN renderad för riktigt: kartan som hela vyn, huvudet med "N kvar", arket (börjar sänkt) och FRÅGORNA. Kartan är en stubb.
//
// Ingen brickvägg över kartan längre (2026-12-03): utförandefrågorna besvaras i Frågor-listan (tryck på talet i huvudet) med svaret på
// raden, och Avsluta med något kvar går igenom det som är kvar en fråga i taget. Det som får gå sönder tyst:
//  - en knapp i listan skriver fel svar (Godkänt blir Bra) eller skriver på en avslutad runda,
//  - en rad flyttar sig under fingret när man svarat (grupperna frysts när listan öppnas),
//  - genomgången går inte vidare av sig själv, eller avslutar utan bekräftelsen,
//  - kartan eller markeringen flyttar sig när man svarat på en planpunkt (avsteg 3),
//  - stubbehandlingen eller en observation räknas in i "N kvar",
//  - en runda utan koordinater får ingen karta eller inga frågor,
//  - hookordningen: nya hooks efter en tidig retur kraschar sidan (React #310).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { utforandeKatalog } from '@/lib/egenkontroll';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RUNDA = { id: 'runda-1', objekt_id: 'ob1', status: 'pagaende', startad: '2026-10-17T07:00:00Z', klar: null, vader: null, maskiner: null, objekt_typ: 'slutavverkning', utford_av: 'Martin', kommentar: null };

const rad = (id: string, over: Record<string, any> = {}) => ({
  id, egenkontroll_id: 'runda-1', ordning: 1, del: 'plan', grupp: 'Hänsyn', kalla: 'markering', markering_id: null,
  markering_marker_id: null, punkt_typ: 'wet', rubrik: `Punkt ${id}`, antal_planerat: null,
  geometri_snapshot: { x: 0, y: 0 }, plan_kommentar: null, status: null, avvikelse_typ: null, kommentar: null,
  varde_foreslaget: null, varde_bekraftat: null, lat: null, lng: null, besvarad: null, ...over,
});

/** Katalogens utförandepunkter, id u0..u10, i katalogens ordning. */
const utforande = (typ: 'slutavverkning' | 'gallring' = 'slutavverkning', over: Record<number, Record<string, any>> = {}) =>
  utforandeKatalog(typ).map((m, i) => rad(`u${i}`, { ordning: 10 + i, del: 'utforande', kalla: 'fast', grupp: null, punkt_typ: m.slug, rubrik: m.rubrik, geometri_snapshot: null, ...(over[i] ?? {}) }));

let vyn: any;
/** Fotoraderna hamtaFoton ger (egenkontroll_foto). Tom som standard. */
let foton: any[] = [];
const fotoRad = (id: string, punktId: string, sokvag: string) => ({ id, egenkontroll_id: 'runda-1', punkt_id: punktId, provyta_id: null, sokvag, tackningsgrad: null, lat: null, lng: null, tagen: null, skapad: '2026-10-17T08:00:00Z' });
const hamtaRunda = vi.fn(async () => vyn);
const svaraPaPunkt = vi.fn(async (id: string, status: string, _del: string) => ({ ...vyn.punkter.find((p: any) => p.id === id), status }));
const avslutaRunda = vi.fn(async () => ({ ...RUNDA, status: 'klar' }));
const angraForstaSvaret = vi.fn(async (id: string, _del: string, _svar: string) => {
  const p = vyn.punkter.find((q: any) => q.id === id);
  p.status = null;
  return p;
});
let positionen: any = { status: 'ok', position: { lat: 56.0501, lng: 14.0502, noggrannhet: 6 }, skal: null, senasteNoggrannhet: 6, forsokIgen: () => {} };

vi.mock('@/lib/egenkontrollKoKopplad', async () => (await import('@/lib/testStod/egenkontrollKoTest')).egenkontrollKoMock());
vi.mock('next/navigation', () => ({ useParams: () => ({ objektId: 'ob1' }) }));
vi.mock('@/lib/hooks/useVagavstand', () => ({ useVagavstand: () => ({}) }));   // vägavståndet hämtas från OSRM; ett test når aldrig nätet
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children) }));
vi.mock('@/lib/egenkontroll', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontroll')>();
  return {
    ...verklig,
    hamtaRunda: () => hamtaRunda(),
    kompletteraRunda: async () => ({ tillagda: [] }),
    kompletteraVader: async () => ({ fyllt: false, skal: 'test' }),
    svaraPaPunkt: (id: string, s: string, d: string) => svaraPaPunkt(id, s, d),
    angraForstaSvaret: (id: string, d: string, s: string) => angraForstaSvaret(id, d, s),
    avslutaRunda: () => avslutaRunda(),
    hamtaFoton: async () => foton,
    hamtaProvytor: async () => [],
    hamtaNoteringar: async () => [],
    hamtaKartkommentarer: async () => [],
    hamtaKontextmarkeringar: async () => [],
    hamtaVidaGrans: async () => ({ typ: 'saknas' }),
    hamtaAvverkadeStammar: async () => [],
    hamtaStammoln: async () => ({ punkter: [], antal: 0 }),
    hamtaHyttspar: async () => [],
  };
});
vi.mock('@/lib/egenkontrollfoto', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontrollfoto')>();
  return { ...verklig, signeraFoto: async (s: string) => `https://signerad/${s}`, komprimeraBild: async (f: Blob) => f };
});
vi.mock('@/lib/hooks/useMapLayers', () => ({
  useMapLayers: () => [{}, () => {}],
  useStringSetting: (_k: string, standard: string) => [standard, () => {}],
}));
vi.mock('../useMinPosition', () => ({ useLevandePosition: () => positionen }));
// Kartan: en stubb som visar vad sidan gav den och kan "trycka" på en punkt.
vi.mock('../RundKarta', () => ({
  default: (p: any) => createElement('div', {
    'data-testid': 'karta', 'data-vald': p.valdPunktId ?? '', 'data-origo': JSON.stringify(p.origo), 'data-origotext': p.origoText ?? '',
    'data-centrera': p.centreraPa ? JSON.stringify(p.centreraPa) : '',
  }, p.punkter.filter((q: any) => q.del === 'plan').map((q: any) => createElement('button', { key: q.id, 'data-testid': `karta-punkt-${q.id}`, onClick: () => p.onValjPunkt?.(q.id) }, `karta:${q.id}`))),
}));
vi.mock('../AvvikelseSheet', () => ({
  default: (p: any) => createElement('div', { 'data-testid': 'avv-sheet', 'data-lage': p.lage, 'data-punkt': p.punkt.id }),
}));
// Fotoarket: en stubb som "sparar" med det omdöme och den kategori testet trycker på.
vi.mock('../FotoObservationSheet', () => ({
  default: (p: any) => createElement('div', { 'data-testid': 'foto-sheet' },
    createElement('button', { 'data-testid': 'foto-spara-korspar-bra', onClick: () => p.onSparad('bra', 'korspar') }, 'spara'),
    createElement('button', { 'data-testid': 'foto-spara-annat', onClick: () => p.onSparad('avvikelse', 'annat') }, 'spara annat')),
}));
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
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

const text = () => document.body.textContent ?? '';
const knappar = () => Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];
const klick = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
const raden = () => document.querySelector('[data-testid=bricka-rad]') as HTMLElement | null;
const radKnapp = (svar: string) => document.querySelector(`[data-testid=bricka-rad] [data-svar=${svar}]`) as HTMLButtonElement | null;
const ark = () => document.querySelector('[data-testid=rund-ark]') as HTMLElement;
const huvud = () => document.querySelector('[data-testid=kart-huvud]') as HTMLElement;

const kartObjekt = { lat: 56.05, lng: 14.05, vo_nummer: '1', kartbild_url: null, kartbild_bounds: [[56.0, 14.0], [56.1, 14.1]] };

beforeEach(() => {
  // Standardsvaret på ett skrivet svar (ett test kan ha ersatt det): raden kommer tillbaka med den nya statusen.
  svaraPaPunkt.mockImplementation(async (id: string, status: string, _del: string) => ({ ...vyn.punkter.find((p: any) => p.id === id), status }));
  localStorage.clear();
  foton = [];
  (URL as any).createObjectURL = vi.fn(() => 'blob:test');
  (URL as any).revokeObjectURL = vi.fn();
  positionen = { status: 'ok', position: { lat: 56.0501, lng: 14.0502, noggrannhet: 6 }, skal: null, senasteNoggrannhet: 6, forsokIgen: () => {} };
  vyn = {
    objektNamn: 'Ravemåla', objektStatus: 'pagaende', kartObjekt, egenkontroll: RUNDA,
    punkter: [rad('p1', { ordning: 1 }), rad('p2', { ordning: 2, status: 'ok' }), ...utforande()],
    observationer: [],
  };
});

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  host?.remove();
  root = null;
  host = null;
  vi.clearAllMocks();
});


const visaFragor = () => huvud().querySelector('[aria-label="Visa frågorna"]') as HTMLButtonElement;
const oppnaFragor = async () => { await klick(visaFragor()); };
const fragaRad = (id: string) => document.querySelector(`[data-testid=fraga-rad][data-punkt-id=${id}]`) as HTMLElement;
const svarKnapp = (id: string, svar: string) => fragaRad(id).querySelector(`[data-svar=${svar}]`) as HTMLButtonElement;
const grepp = () => document.querySelector('[data-testid=ark-grepp]') as HTMLElement;
const lage = () => ark().getAttribute('data-lage');

describe('ramen: kartan är hela vyn, med huvud och ark — ingen brickvägg', () => {
  it('sidan monterar (hookordning): karta, huvud med namn och ETT tal, arket börjar SÄNKT, inga brickor över kartan', async () => {
    await montera();
    expect(document.querySelector('[data-testid=karta]')).not.toBeNull();
    expect(huvud().textContent).toContain('Ravemåla');
    expect(lage()).toBe('sankt');
    expect(document.querySelector('[data-testid=bricka]')).toBeNull();
    expect(document.querySelector('[data-testid=fraga-rad]')).toBeNull();   // listan är stängd tills man frågar efter den
  });

  it('LUGN RUNDA: huvudet räknar inte under rundan; listan har bara frågorna', async () => {
    // p1 obesvarad (1) + 11 utförande + stubbehandlingen (mätningen måste göras före avslut) = 13 kvar. p2 är besvarad.
    vyn = {
      ...vyn,
      punkter: [...vyn.punkter, rad('stubbe', { ordning: 40, del: 'matning', kalla: 'fast', grupp: null, punkt_typ: 'stubbehandling', rubrik: 'Stubbehandling', geometri_snapshot: null })],
      observationer: [{ ...rad('o1', { ordning: 0, del: 'observation', kalla: 'observation', grupp: null, status: 'bra', avvikelse_typ: 'korspar', lat: 56.05, lng: 14.05 }) }],
    };
    await montera();
    expect(huvud().textContent).not.toContain('kvar');
    await oppnaFragor();
    expect(document.querySelectorAll('[data-testid=fraga-rad]')).toHaveLength(11);   // utförandet; p1 har en plats och besvaras på kartan
    expect(fragaRad('stubbe')).toBeNull();
  });

  it('Notera, Lager och Centrera ligger vid kartan (EN knapp för foto och notering); kommentaren i arket', async () => {
    await montera();
    expect(knappar().filter((b) => b.getAttribute('aria-label') === 'Notera')).toHaveLength(1);
    expect(knappar().some((b) => b.getAttribute('aria-label') === 'Foto' || b.getAttribute('aria-label') === 'Notera här')).toBe(false);
    expect(knappar().some((b) => b.getAttribute('aria-label') === 'Kartlager')).toBe(true);
    expect(document.querySelector('[data-testid=foto-input]')).not.toBeNull();
    expect(document.querySelector('[data-testid=centrera-knapp]')).not.toBeNull();
    expect(ark().contains(document.querySelector('[data-testid=kommentar-rad]'))).toBe(true);
  });

  it('greppet går vidare ETT läge varje gång: sänkt → dock → hel → sänkt (inget mellanläge)', async () => {
    await montera();
    expect(lage()).toBe('sankt');
    await klick(grepp());
    expect(lage()).toBe('dock');
    await klick(grepp());
    expect(lage()).toBe('hel');
    await klick(grepp());
    expect(lage()).toBe('sankt');
    expect(document.querySelector('[data-lage=halv]')).toBeNull();
  });

  it('sidoknapparna syns i sänkt och dock, och göms i hel', async () => {
    await montera();
    const syns = () => knappar().some((b) => b.getAttribute('aria-label') === 'Notera') && knappar().some((b) => b.getAttribute('aria-label') === 'Kartlager');
    expect(syns()).toBe(true);        // sänkt
    await klick(grepp());
    expect(syns()).toBe(true);        // dock
    await klick(grepp());
    expect(syns()).toBe(false);       // hel
  });

  it('symboltrycket på kartan lyfter sänkt → dock (raden måste gå att nå); hel ligger kvar', async () => {
    await montera();
    expect(lage()).toBe('sankt');
    await klick(document.querySelector('[data-testid=karta-punkt-p1]')!);
    expect(lage()).toBe('dock');
    expect(raden()!.textContent).toContain('Punkt p1');
    await klick(grepp());
    expect(lage()).toBe('hel');
    await klick(document.querySelector('[data-testid=karta-punkt-p2]')!);
    expect(lage()).toBe('hel');
  });
});

describe('FRÅGORNA: tryck på talet, svara på raden', () => {
  it('talet i huvudet öppnar listan; rubriken säger hur många som är kvar och Kvar står före Besvarade', async () => {
    vyn = { ...vyn, punkter: [rad('p1'), ...utforande('slutavverkning', { 0: { status: 'bra' } })] };
    await montera();
    await oppnaFragor();
    expect(text()).toContain('10 kvar');
    const lista = document.querySelector('[data-testid=fragor-lista]')!;
    const ordning = Array.from(lista.querySelectorAll('[data-testid=fraga-rad]')).map((r) => r.getAttribute('data-punkt-id'));
    expect(ordning[ordning.length - 1]).toBe('u0');   // den besvarade står sist, under Besvarade
    expect(svarKnapp('u0', 'bra').getAttribute('aria-pressed')).toBe('true');
  });

  it('varje utförandefråga har Bra · Godkänt · Kan bli bättre på raden, och varje knapp skriver SITT svar', async () => {
    await montera();
    await oppnaFragor();
    expect(Array.from(fragaRad('u0').querySelectorAll('[data-svar]')).map((b) => b.textContent)).toEqual(['Bra', 'Godkänt', 'Kan bli bättre']);
    await klick(svarKnapp('u0', 'bra'));
    expect(svaraPaPunkt).toHaveBeenLastCalledWith('u0', 'bra', 'utforande');
    await klick(svarKnapp('u1', 'godkant'));
    expect(svaraPaPunkt).toHaveBeenLastCalledWith('u1', 'godkant', 'utforande');
    await klick(svarKnapp('u2', 'battre'));
    expect(svaraPaPunkt).toHaveBeenLastCalledWith('u2', 'battre', 'utforande');
  });

  it('ett svar gör knappen ifylld men flyttar inte raden (grupperna frysts medan listan är öppen)', async () => {
    await montera();
    await oppnaFragor();
    const fore = Array.from(document.querySelectorAll('[data-testid=fraga-rad]')).map((r) => r.getAttribute('data-punkt-id'));
    await klick(svarKnapp('u0', 'bra'));
    const efter = Array.from(document.querySelectorAll('[data-testid=fraga-rad]')).map((r) => r.getAttribute('data-punkt-id'));
    expect(efter).toEqual(fore);
    expect(svarKnapp('u0', 'bra').getAttribute('aria-pressed')).toBe('true');
    expect(text()).toContain('10 kvar');   // arkets rubrik — huvudet räknar inte längre
  });

  it('Foto och anteckning på en rad öppnar punktens formulär (arket "foto") — inget svar skrivs', async () => {
    await montera();
    await oppnaFragor();
    await klick(fragaRad('u3').querySelector('[data-testid=fraga-fotonot]')!);
    expect(svaraPaPunkt).not.toHaveBeenCalled();
    const sheet = document.querySelector('[data-testid=avv-sheet]')!;
    expect(sheet.getAttribute('data-lage')).toBe('foto');
    expect(sheet.getAttribute('data-punkt')).toBe('u3');
    expect(document.querySelector('[data-testid=fraga-rad]')).toBeNull();   // listan stängs: inga ark på ark
  });

  it('kommentar och foton syns på raden, och ett foto går att öppna', async () => {
    vyn = { ...vyn, punkter: [rad('p1'), ...utforande('slutavverkning', { 4: { kommentar: 'Kantzonen lämnad' } })] };
    foton = [fotoRad('f1', 'u4', 'runda-1/u4-1.jpg')];
    await montera();
    await oppnaFragor();
    const innehall = fragaRad('u4').querySelector('[data-testid=fraga-innehall]')!;
    expect(innehall.textContent).toContain('Kantzonen lämnad');
    expect(innehall.querySelectorAll('[data-foto-index]')).toHaveLength(1);
    expect(fragaRad('u0').querySelector('[data-testid=fraga-innehall]')).toBeNull();   // ingen tom ruta
  });

  it('planpunkterna med plats står inte i listan — en not säger att de besvaras på kartan', async () => {
    await montera();
    await oppnaFragor();
    expect(fragaRad('p1')).toBeNull();
    expect(document.querySelector('[data-testid=fragor-not]')!.textContent).toContain('1 punkt på kartan');
  });

  it('UTAN NÄT: svaret står kvar på raden (sparat i telefonen) och talet räknar ned', async () => {
    svaraPaPunkt.mockImplementation(async () => { throw new Error('nätverksfel: network error'); });
    await montera();
    await oppnaFragor();
    await klick(svarKnapp('u0', 'bra'));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(svarKnapp('u0', 'bra').getAttribute('aria-pressed')).toBe('true');
    expect(text()).toContain('10 kvar');
  });
});

describe('GENOMGÅNGEN: en fråga per skärm, går vidare av sig själv', () => {
  it('"Gå igenom" visar första obesvarade frågan; ett svar går vidare till nästa, och "Hoppa över" hoppar utan att skriva', async () => {
    await montera();
    await oppnaFragor();
    await klick(document.querySelector('[data-testid=ga-igenom]')!);
    const fraga = () => document.querySelector('[data-testid=genomgang-fraga]')!.textContent;
    const rubriker = utforandeKatalog('slutavverkning').map((m) => m.rubrik);
    expect(fraga()).toBe(rubriker[0]);
    expect(text()).toContain('1 av 11');
    await klick(document.querySelector('[data-testid=genomgang] [data-svar=godkant]')!);
    expect(svaraPaPunkt).toHaveBeenLastCalledWith('u0', 'godkant', 'utforande');
    expect(fraga()).toBe(rubriker[1]);
    expect(text()).toContain('2 av 11');
    await klick(document.querySelector('[data-testid=genomgang-hoppa]')!);
    expect(svaraPaPunkt).toHaveBeenCalledTimes(1);
    expect(fraga()).toBe(rubriker[2]);
  });

  it('i hel heter knappen "Avsluta rundan"; den öppnar EN lista där det man varit vid är förvalt, och avslutar inte', async () => {
    await montera();   // positionen ligger ca 17 m från p1 — man har varit där
    await klick(grepp()); await klick(grepp());
    const knapp = document.querySelector('[data-testid=avsluta-knapp]') as HTMLButtonElement;
    expect(knapp.textContent).toBe('Avsluta rundan');
    await klick(knapp);
    expect(document.querySelector('[data-testid=avslut-lista]')).not.toBeNull();
    expect(svarKnapp('u0', 'bra').getAttribute('data-forvald')).toBe('1');
    expect(svarKnapp('p1', 'ok').getAttribute('data-forvald')).toBe('1');
    expect(svaraPaPunkt).not.toHaveBeenCalled();   // förval är inte ett svar
    expect(avslutaRunda).not.toHaveBeenCalled();
  });

  it('"Resten stämmer" sparar förvalen — utförandet Bra, besökt planpunkt OK — och sedan leder Avsluta till bekräftelsen', async () => {
    await montera();
    await klick(grepp()); await klick(grepp());
    await klick(document.querySelector('[data-testid=avsluta-knapp]')!);
    await klick(document.querySelector('[data-testid=resten-stammer]')!);
    expect(svaraPaPunkt).toHaveBeenCalledWith('u0', 'bra', 'utforande');
    expect(svaraPaPunkt).toHaveBeenCalledWith('u10', 'bra', 'utforande');
    expect(svaraPaPunkt).toHaveBeenCalledWith('p1', 'ok', 'plan');
    expect(svaraPaPunkt).toHaveBeenCalledTimes(12);
    const avsluta = document.querySelector('[data-testid=genomgang-avsluta]') as HTMLButtonElement;
    expect(avsluta).not.toBeNull();
    await klick(avsluta);
    expect(avslutaRunda).not.toHaveBeenCalled();
    expect(document.querySelector('[role=dialog][aria-label="Avsluta rundan"]')).not.toBeNull();
  });

  it('ÄRLIGT: en planpunkt man aldrig var nära har INGET förval, står under "Du var inte vid de här" och sparas inte av "Resten stämmer"', async () => {
    positionen = { ...positionen, position: { lat: 56.06, lng: 14.06, noggrannhet: 6 } };   // över en km bort
    await montera();
    await klick(grepp()); await klick(grepp());
    await klick(document.querySelector('[data-testid=avsluta-knapp]')!);
    expect(text()).toContain('Du var inte vid de här');
    expect(svarKnapp('p1', 'ok').getAttribute('data-forvald')).toBeNull();
    await klick(document.querySelector('[data-testid=resten-stammer]')!);
    expect(svaraPaPunkt).toHaveBeenCalledTimes(11);
    expect(svaraPaPunkt).not.toHaveBeenCalledWith('p1', expect.anything(), expect.anything());
    expect(document.querySelector('[data-testid=genomgang-avsluta]')).toBeNull();   // p1 är kvar
  });
});

describe('ETT FOTO SVARAR PÅ SIN FRÅGA — och går att ångra', () => {
  const taFoto = async () => {
    const input = document.querySelector('[data-testid=foto-input]') as HTMLInputElement;
    const fil = new File(['x'], 'bild.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { configurable: true, value: [fil] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  };

  it('ett Bra-foto på körspår svarar på den obesvarade körspårsfrågan, med Ångra', async () => {
    await montera();
    await taFoto();
    await klick(document.querySelector('[data-testid=foto-spara-korspar-bra]')!);
    const korspar = vyn.punkter.find((p: any) => p.punkt_typ === 'korspar');
    expect(svaraPaPunkt).toHaveBeenCalledWith(korspar.id, 'bra', 'utforande');
    const kvitto = document.querySelector('[data-testid=angra-kvitto]')!;
    expect(kvitto.textContent).toContain(korspar.rubrik);
    await klick(Array.from(kvitto.querySelectorAll('button')).find((b) => b.textContent === 'Ångra')!);
    expect(angraForstaSvaret).toHaveBeenCalledWith(korspar.id, 'utforande', 'bra');
  });

  it('ett foto i kategorin Annat svarar inte på någon fråga och ger inget Ångra', async () => {
    await montera();
    await taFoto();
    await klick(document.querySelector('[data-testid=foto-spara-annat]')!);
    expect(svaraPaPunkt).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid=angra-kvitto]')).toBeNull();
  });
});

describe('planpunkter: markeras på kartan, raden bär OK och Avvikelse', () => {
  it('tryck på en punkt på kartan markerar den, och raden har OK · Avvikelse · Foto · Not', async () => {
    await montera();
    await klick(document.querySelector('[data-testid=karta-punkt-p1]')!);
    expect(document.querySelector('[data-testid=karta]')!.getAttribute('data-vald')).toBe('p1');
    expect(Array.from(raden()!.querySelectorAll('button')).map((b) => b.getAttribute('data-svar'))).toEqual(['ok', 'avvikelse', 'foto-not']);
    expect(svaraPaPunkt).not.toHaveBeenCalled();
  });

  it('OK skriver ok; Avvikelse skrivs ALDRIG rakt av — det öppnar formuläret', async () => {
    await montera();
    await klick(document.querySelector('[data-testid=karta-punkt-p1]')!);
    await klick(radKnapp('avvikelse')!);
    expect(svaraPaPunkt).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid=avv-sheet]')!.getAttribute('data-lage')).toBe('avvikelse');
    await klick(radKnapp('ok')!);
    expect(svaraPaPunkt).toHaveBeenCalledWith('p1', 'ok', 'plan');
  });

  it('AVSTEG 3: att svara flyttar varken markeringen eller kartan', async () => {
    vyn = { ...vyn, punkter: [rad('p1', { ordning: 1 }), rad('p3', { ordning: 3 }), ...utforande()] };
    await montera();
    await klick(document.querySelector('[data-testid=karta-punkt-p1]')!);
    await klick(radKnapp('ok')!);
    const karta = document.querySelector('[data-testid=karta]')!;
    expect(karta.getAttribute('data-vald')).toBe('p1');
    expect(karta.getAttribute('data-centrera')).toBe('');
  });

  it('ingenting markeras av sig självt — inte ens när positionen finns', async () => {
    await montera();
    expect(document.querySelector('[data-testid=karta]')!.getAttribute('data-vald')).toBe('');
    expect(raden()).toBeNull();
  });
});

describe('en avslutad runda är helt läsbar och låst', () => {
  beforeEach(() => {
    vyn = {
      ...vyn,
      egenkontroll: { ...RUNDA, status: 'klar', klar: '2026-10-17T12:00:00Z' },
      punkter: [rad('p1', { status: 'ok' }), ...utforande('slutavverkning', { 0: { status: 'bra', kommentar: 'Rishögarna ligger bra' }, 1: { status: null } })],
    };
  });

  it('huvudet säger Avslutad; listan visar svaret i ORD, kommentaren och inga svarsknappar — och skriver aldrig', async () => {
    foton = [fotoRad('f1', 'u0', 'runda-1/u0-1.jpg')];
    await montera();
    expect(huvud().textContent).toContain('Avslutad');
    await oppnaFragor();
    const r = fragaRad('u0');
    expect(r.textContent).toContain('Bra');
    expect(r.textContent).toContain('Rishögarna ligger bra');
    expect(r.querySelectorAll('[data-foto-index]')).toHaveLength(1);
    expect(document.querySelector('[data-testid=fragor-lista] [data-svar]')).toBeNull();
    expect(document.querySelector('[data-testid=fraga-fotonot]')).toBeNull();
    expect(document.querySelector('[data-testid=ga-igenom]')).toBeNull();
    expect(svaraPaPunkt).not.toHaveBeenCalled();
  });

  it('en planpunkt på kartan visar sin rad med knapparna avstängda', async () => {
    await montera();
    await klick(document.querySelector('[data-testid=karta-punkt-p1]')!);
    for (const b of Array.from(raden()!.querySelectorAll('[data-svar]'))) {
      if (b.getAttribute('data-svar') === 'foto-not') continue;
      expect((b as HTMLButtonElement).disabled).toBe(true);
    }
    expect(svaraPaPunkt).not.toHaveBeenCalled();
  });
});

describe('RUNDA UTAN KOORDINATER: tom kartbakgrund, förklarande rad, frågorna fungerar', () => {
  beforeEach(() => {
    vyn = {
      objektNamn: 'Utan plats', objektStatus: 'pagaende', egenkontroll: RUNDA, observationer: [],
      kartObjekt: { lat: null, lng: null, vo_nummer: null, kartbild_url: null, kartbild_bounds: null },
      punkter: [rad('p1', { geometri_snapshot: null }), ...utforande()],
    };
    positionen = { status: 'saknas', position: null, skal: 'ingen_gps', senasteNoggrannhet: null, forsokIgen: () => {} };
  });

  it('kartan visas ändå (origo null) och förklaringen skickas till kartan', async () => {
    await montera();
    const karta = document.querySelector('[data-testid=karta]')!;
    expect(karta.getAttribute('data-origo')).toBe('null');
    expect(karta.getAttribute('data-origotext')!.length).toBeGreaterThan(10);
    expect(huvud().textContent).toContain('Utan plats');
  });

  it('planpunkten UTAN plats står i listan (annars omöjlig att besvara): OK skrivs, Avvikelse öppnar formuläret', async () => {
    await montera();
    await oppnaFragor();
    expect(fragaRad('p1')).not.toBeNull();
    expect(Array.from(fragaRad('p1').querySelectorAll('[data-svar]')).map((b) => b.getAttribute('data-svar'))).toEqual(['ok', 'avvikelse']);
    await klick(svarKnapp('p1', 'avvikelse'));
    expect(svaraPaPunkt).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid=avv-sheet]')!.getAttribute('data-punkt')).toBe('p1');
  });

  it('utförandefrågorna fungerar som vanligt', async () => {
    await montera();
    await oppnaFragor();
    await klick(svarKnapp('u0', 'bra'));
    expect(svaraPaPunkt).toHaveBeenCalledWith('u0', 'bra', 'utforande');
  });

  it('Centrera är dold utan position, men Notera och Lager finns', async () => {
    await montera();
    expect(document.querySelector('[data-testid=centrera-knapp]')!.getAttribute('aria-hidden')).toBe('true');
    expect(knappar().some((b) => b.getAttribute('aria-label') === 'Notera')).toBe(true);
  });
});

describe('HEL-LÄGET: rundan, inte punkterna', () => {
  const innehall = () => document.querySelector('[data-testid=ark-innehall]') as HTMLElement;
  const oppnaHel = async () => { await klick(grepp()); await klick(grepp()); };

  it('INGEN punkts namn och ingen svarsknapp i hel — frågorna bor i listan', async () => {
    await montera();
    await oppnaHel();
    expect(lage()).toBe('hel');
    const h = innehall();
    for (const p of vyn.punkter) expect(h.textContent, `hel nämner "${p.rubrik}"`).not.toContain(p.rubrik);
    expect(h.querySelector('[data-svar]')).toBeNull();
  });

  it('hel innehåller rundan: objektets namn och åtgärd, kommentaren och knappen längst ner', async () => {
    await montera();
    await oppnaHel();
    const h = innehall();
    const rubrik = h.querySelector('[data-testid=rund-rubrik]')!;
    expect(rubrik.textContent).toContain('Ravemåla');
    expect(rubrik.textContent).toContain('Slutavverkning');
    expect(h.contains(document.querySelector('[data-testid=kommentar-rad]'))).toBe(true);
    expect(h.contains(document.querySelector('[data-testid=avsluta-knapp]'))).toBe(true);
  });

  it('åtgärden följer rundans typ: Gallring på en gallringsrunda', async () => {
    vyn = { ...vyn, egenkontroll: { ...RUNDA, objekt_typ: 'gallring' }, punkter: [rad('p1'), ...utforande('gallring')] };
    await montera();
    await oppnaHel();
    expect(innehall().querySelector('[data-testid=rund-rubrik]')!.textContent).toContain('Gallring');
  });

  it('mätningarna (stubbehandling) ligger kvar i hel', async () => {
    vyn = { ...vyn, punkter: [rad('p1'), ...utforande(), rad('stubbe', { ordning: 40, del: 'matning', kalla: 'fast', grupp: null, punkt_typ: 'stubbehandling', rubrik: 'Stubbehandling', geometri_snapshot: null })] };
    await montera();
    await oppnaHel();
    expect(innehall().textContent).toContain('Mät stubbehandling');
  });
});

describe('arket dras i greppet (offsetHeight stubbad — jsdom har ingen layout)', () => {
  const orig = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.getAttribute('data-testid') === 'rund-ark') return 688;
        if (this.getAttribute('data-testid') === 'ark-innehall-inre') return 900;
        if (this.getAttribute('data-testid') === 'ark-dock') return 220;
        if (this.parentElement?.getAttribute('data-testid') === 'rund-ark' && this === this.parentElement.firstElementChild) return 260;
        return 0;
      },
    });
  });
  afterEach(() => { if (orig) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', orig); });

  const peka = (typ: string, y: number) => new MouseEvent(typ, { bubbles: true, cancelable: true, clientY: y });
  const dra = async (fran: number, till: number) => {
    const g = grepp();
    await act(async () => { g.dispatchEvent(peka('pointerdown', fran)); });
    await act(async () => { g.dispatchEvent(peka('pointermove', (fran + till) / 2)); g.dispatchEvent(peka('pointermove', till)); });
    await act(async () => { g.dispatchEvent(peka('pointerup', till)); g.click(); });
  };

  it('drag åt båda hållen, ett läge per drag, och ett långt drag går hela vägen', async () => {
    await montera();
    expect(lage()).toBe('sankt');
    await dra(600, 520);
    expect(lage()).toBe('dock');
    await dra(600, 520);
    expect(lage()).toBe('hel');
    await dra(300, 380);
    expect(lage()).toBe('dock');
    await dra(300, 380);
    expect(lage()).toBe('sankt');
    await dra(700, 20);
    expect(lage()).toBe('hel');
  });

  it('ett kort drag (under tröskeln) lämnar arket kvar, och klicket efter ett drag räknas inte som ett tryck', async () => {
    await montera();
    await dra(600, 580);
    expect(lage()).toBe('sankt');
    await dra(600, 520);
    expect(lage()).toBe('dock');
  });
});

describe('AVSLUT: en bekräftelse som namnger konsekvensen', () => {
  const allaSvarade = () => {
    vyn = { ...vyn, punkter: [rad('p1', { status: 'ok' }), rad('p2', { status: 'ok' }), ...utforande('slutavverkning', Object.fromEntries(utforandeKatalog('slutavverkning').map((_, i) => [i, { status: 'bra' }])))] };
  };
  const avslutaKnapp = () => document.querySelector('[data-testid=avsluta-knapp]') as HTMLButtonElement;
  const dialog = () => document.querySelector('[role=dialog][aria-label="Avsluta rundan"]');

  it('knappen avslutar INTE: den öppnar en bekräftelse som säger "Rundan låses och kan inte ändras."', async () => {
    allaSvarade();
    await montera();
    expect(avslutaKnapp().disabled).toBe(false);
    await klick(avslutaKnapp());
    expect(avslutaRunda).not.toHaveBeenCalled();
    expect(dialog()!.textContent).toContain('Rundan låses och kan inte ändras.');
  });

  it('"Gå tillbaka" stänger bekräftelsen utan att avsluta; först bekräftelsen avslutar, en gång', async () => {
    allaSvarade();
    await montera();
    await klick(avslutaKnapp());
    await klick(Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent === 'Gå tillbaka')!);
    expect(dialog()).toBeNull();
    await klick(avslutaKnapp());
    await klick(Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent === 'Avsluta rundan')!);
    expect(avslutaRunda).toHaveBeenCalledTimes(1);
  });

  it('frågorna besvarade men en punkt på kartan kvar: Avsluta öppnar listan med punkten, aldrig bekräftelsen', async () => {
    positionen = { ...positionen, position: { lat: 56.06, lng: 14.06, noggrannhet: 6 } };
    vyn = { ...vyn, punkter: [rad('p1'), rad('p2', { status: 'ok' }), ...utforande('slutavverkning', Object.fromEntries(utforandeKatalog('slutavverkning').map((_, i) => [i, { status: 'bra' }])))] };
    await montera();
    await klick(avslutaKnapp());
    expect(dialog()).toBeNull();
    expect(fragaRad('p1')).not.toBeNull();
    expect(document.querySelector('[data-testid=resten-stammer]')).toBeNull();
  });

});

describe('en runda som inte är startad', () => {
  it('inget ark och ingen karta: huvudet och en startknapp', async () => {
    vyn = { objektNamn: 'Ny', objektStatus: 'pagaende', kartObjekt, egenkontroll: null, punkter: [], observationer: [] };
    await montera();
    expect(document.querySelector('[data-testid=rund-ark]')).toBeNull();
    expect(document.querySelector('[data-testid=karta]')).toBeNull();
    expect(text()).toContain('Starta egenkontroll');
  });
});

describe('BRED SKÄRM (tavla 14): rundan är en panel till höger, kartan fyller resten', () => {
  const sattBredd = (bred: boolean) => {
    (window as any).matchMedia = (q: string) => ({
      matches: bred && q.includes('min-width'), media: q,
      addEventListener: () => {}, removeEventListener: () => {},
    });
  };
  afterEach(() => { delete (window as any).matchMedia; });

  it('från 1100 px är arket en panel: inget grepp, kartan slutar före panelen och sidoknapparna syns', async () => {
    sattBredd(true);
    await montera();
    expect(lage()).toBe('panel');
    expect(grepp()).toBeNull();
    const ram = document.querySelector('[data-testid=karta]')!.closest('div[style*="position: fixed"]') as HTMLElement;
    // Panelen är dold från start (Martin 2026-12-05: listan bara innan man börjar) — kartan har hela bredden, "Rundan" tar fram den.
    expect(ram.style.right).toBe('0px');
    expect(ram.style.transform).toBe('translateZ(0)');
    expect((document.querySelector('[data-testid=rund-ark]') as HTMLElement).hidden).toBe(true);
    expect(document.querySelector('[aria-label=Notera]')).not.toBeNull();
    await act(async () => { (document.querySelector('[aria-label="Visa rundan"]') as HTMLElement).click(); });
    expect(ram.style.right).not.toBe('0px');
    expect((document.querySelector('[data-testid=rund-ark]') as HTMLElement).hidden).toBe(false);
    await act(async () => { (document.querySelector('[data-testid=panel-dolj]') as HTMLElement).click(); });
    expect(ram.style.right).toBe('0px');
  });

  it('under 1100 px är det arket som förut (börjar sänkt, med grepp)', async () => {
    sattBredd(false);
    await montera();
    expect(lage()).toBe('sankt');
    expect(grepp()).not.toBeNull();
  });
});

describe('INNAN DU BÖRJAR: förarens kort Hela trakten, en gång per runda', () => {
  const info = { typ: 'slutavverkning', cert: 'PEFC', anteckningar: 'Spara alla ekar. Kör inte i kärret.', larmkoordinat_lat: 56.05, larmkoordinat_lng: 14.05 };

  it('kommer av sig själv med Vidas text; "Börja rundan" stänger det och det kommer inte igen för samma runda', async () => {
    vyn.objektInfo = info;
    vyn.maskinerPaTrakten = [{ roll: 'skordare', maskinId: 'G', namn: 'Giant', fran: '2026-11-19', till: '2026-11-20', dagar: 2 }];
    await montera();
    expect(text()).toContain('Spara alla ekar');
    expect(text()).toContain('Giant 19–20 nov');
    const knapp = document.querySelector('[data-testid=oversikt-last]') as HTMLElement;
    expect(knapp.textContent).toBe('Börja rundan');
    await klick(knapp);
    expect(localStorage.getItem('ek_trakt_last_v1:runda-1')).toBe('1');
    await act(async () => { root!.unmount(); });
    host!.remove(); root = null;
    await montera();
    expect(document.querySelector('[data-testid=oversikt-last]')).toBeNull();
    // ⓘ i huvudet tar fram kortet igen — utan knappen, den är redan tryckt
    await klick(document.querySelector('[data-testid=trakt-info]')!);
    expect(text()).toContain('Spara alla ekar');
    expect(document.querySelector('[data-testid=oversikt-last]')).toBeNull();
  });

  it('utan objektraden kommer inget kort av sig självt', async () => {
    await montera();
    expect(document.querySelector('[data-testid=oversikt-last]')).toBeNull();
  });
});
