// Symbolerna, gränsvärdet, cancerreglerna och platserna — rena regler, testade utan databas.
import { describe, it, expect } from 'vitest';
import {
  arCmr, avsnitt8, byggPlatser, gransvarde, gransvardeText, grupperaPaPlats, liknande, minaPlatser, minPlats, piktogram, piktogramBild, platsText, svarUnder,
  type Kemikalie, type Plats,
} from './kemikalier';

const k = (id: string, namn: string, platser: string[] | null, extra: Partial<Kemikalie> = {}): Kemikalie =>
  ({ id, namn, varFinns: null, sdbSokvag: 'x.pdf', sdbTid: null, hKoder: [], platser, ...extra } as Kemikalie);

describe('farosymbolerna (GHS)', () => {
  it('ger rätt symbol per faroangivelse, i nummerordning', () => {
    expect(piktogram(['H411', 'H225', 'H317'])).toEqual(['GHS02', 'GHS07', 'GHS09']);
    expect(piktogram(['H350'])).toEqual(['GHS08']);
    expect(piktogram(['H314'])).toEqual(['GHS05']);
    expect(piktogram(['H280'])).toEqual(['GHS04']);
    expect(piktogram([])).toEqual([]);
    expect(piktogram(null)).toEqual([]);
  });
  it('utropstecknet faller bort när döskallen finns', () => {
    expect(piktogram(['H301', 'H302'])).toEqual(['GHS06']);
  });
  it('utropstecknet faller bort när frätande står för hud och ögon, men inte för annat', () => {
    expect(piktogram(['H314', 'H315', 'H319'])).toEqual(['GHS05']);
    expect(piktogram(['H314', 'H336'])).toEqual(['GHS05', 'GHS07']);
  });
  it('utropstecknet faller bort när andningsallergi (H334) finns och det bara gäller hud/öga/hudallergi', () => {
    expect(piktogram(['H334', 'H317'])).toEqual(['GHS08']);
    expect(piktogram(['H334', 'H302'])).toEqual(['GHS07', 'GHS08']);
  });
  it('bilden finns i appen', () => {
    expect(piktogramBild('GHS02')).toBe('/ghs/ghs02.svg');
  });
});

describe('gränsvärdet ur avsnitt 8', () => {
  const FYLL = '\n8.1 Kontrollparametrar. Använd god ventilation och skyddsutrustning enligt nedan vid hantering av produkten.\n';
  const blad = (a8: string) => `1. Identifiering\n8. BEGRÄNSNING AV EXPONERINGEN/PERSONLIGT SKYDD${FYLL}${a8}\n9. FYSIKALISKA OCH KEMISKA EGENSKAPER\nfoo`;
  it('ja när avsnitt 8 har ett svenskt gränsvärde', () => {
    expect(gransvarde(blad('Nivågränsvärde (NGV) 50 ppm, AFS 2018:1'))).toBe(true);
    expect(gransvarde(blad('Hygieniskt gränsvärde: 5 mg/m3 TWA'))).toBe(true);
  });
  it('nej när bladet säger att det saknas', () => {
    expect(gransvarde(blad('Innehåller inga ämnen med hygieniska gränsvärden.'))).toBe(false);
    expect(gransvarde(blad('Gränsvärden: Inga kända gränsvärden.'))).toBe(false);
  });
  it('okänt när avsnitt 8 saknas eller inte säger något — aldrig en gissning', () => {
    expect(gransvarde('Ett blad utan avsnitt')).toBeNull();
    expect(gransvarde(blad('Använd skyddshandskar.'))).toBeNull();
  });
  it('en innehållsförteckning tas inte för avsnittet', () => {
    const text = `8. Begränsning av exponeringen 9. Fysikaliska egenskaper\n...\n8. BEGRÄNSNING AV EXPONERINGEN${FYLL}NGV 10 ppm\n9. FYSIKALISKA`;
    expect(avsnitt8(text)).toContain('NGV');
  });
  it('texten säger aldrig mer än vi vet', () => {
    expect(gransvardeText(true, true)).toBe('Ja – se avsnitt 8 i bladet');
    expect(gransvardeText(false, true)).toBe('Nej');
    expect(gransvardeText(null, true)).toBe('Står inte i bladet');
    expect(gransvardeText(true, false)).toBe('Säkerhetsbladet saknas');
  });
});

describe('cancer- och fosterskadande', () => {
  it('kategori 1A/1B (H340, H350, H360) — inte misstänkt (H341, H351, H361)', () => {
    expect(arCmr(['H350'])).toBe(true);
    expect(arCmr(['H360FD'])).toBe(true);
    expect(arCmr(['H340'])).toBe(true);
    expect(arCmr(['H351', 'H361d'])).toBe(false);
    expect(arCmr(null)).toBe(false);
  });
});

describe('platserna', () => {
  const PL: Plats[] = [
    { nyckel: 'maskin:A', namn: 'Wisent', slag: 'skotare' },
    { nyckel: 'maskin:G', namn: 'Giant', slag: 'skordare' },
    { nyckel: 'lastbil', namn: 'Lastbilen', slag: 'lastbil' },
    { nyckel: 'plats:1', namn: 'LBC Ryd', slag: 'verkstad' },
  ];
  it('bygger platserna: maskiner i drift, lastbilen, inventarieplatser utan maskin (inte bilar och verkstäder); skördare före skotare', () => {
    const p = byggPlatser(
      [
        { maskin_id: 'A', visningsnamn: 'Wisent', maskin_typ: 'Forwarder', aktiv_till: null },
        { maskin_id: 'G', visningsnamn: 'Giant', maskin_typ: 'Harvester', aktiv_till: null },
        { maskin_id: 'X', visningsnamn: 'Gammal', maskin_typ: 'Harvester', aktiv_till: '2026-01-01' },
        { maskin_id: 'L', visningsnamn: 'Lastbil', maskin_typ: 'Truck', aktiv_till: null },
      ] as never,
      [
        { id: '1', namn: 'LBC Ryd', typ: 'verkstad', maskin_id: null, aktiv: true },
        { id: '2', namn: 'Maskinhallen', typ: 'hall', maskin_id: null, aktiv: true },
        { id: '3', namn: 'Hytten', typ: 'annan', maskin_id: 'G', aktiv: true },
        { id: '4', namn: 'Borta', typ: 'bil', maskin_id: null, aktiv: false },
      ] as never,
      '2026-12-09',
    );
    expect(p.map(x => x.namn)).toEqual(['Giant', 'Wisent', 'Lastbilen', 'Maskinhallen']); // bil och verkstad finns inte med
  });
  it('grupperar per plats: utan plats först, egen maskin först bland platserna, en produkt under alla sina platser', () => {
    const lista = [k('1', 'Olja', ['maskin:A', 'plats:1']), k('2', 'Fett', null), k('3', 'Spray', ['maskin:G']), k('4', 'Konstig', ['plats:borta'])];
    const g = grupperaPaPlats(lista, PL, 'maskin:A');
    expect(g.map(x => x.namn)).toEqual(['Plats inte vald', 'Wisent', 'Giant', 'LBC Ryd', 'Annan plats']);
    expect(g[1].produkter.map(x => x.namn)).toEqual(['Olja']);
    expect(g[3].produkter.map(x => x.namn)).toEqual(['Olja']);
    expect(g.find(x => x.namn === 'Lastbilen')).toBeUndefined(); // tom grupp visas inte
  });
  it('svaret under räknar produkter och de utan plats', () => {
    expect(svarUnder([k('1', 'A', ['lastbil']), k('2', 'B', [])])).toEqual({ text: '2 produkter', orange: '1 utan plats' });
    expect(svarUnder([k('1', 'A', ['lastbil'])])).toEqual({ text: '1 produkt', orange: null });
  });
  it('platstexten är platsernas namn, i platsordning', () => {
    expect(platsText({ platser: ['plats:1', 'maskin:G'] }, PL)).toBe('Giant · LBC Ryd');
    expect(platsText({ platser: [] }, PL)).toBeNull();
  });
});

describe('Finns hos mig också', () => {
  const P = [
    { nyckel: 'maskin:A', namn: 'Wisent', slag: 'skotare' as const },
    { nyckel: 'maskin:B', namn: 'Giant', slag: 'skordare' as const },
    { nyckel: 'plats:1', namn: 'Oskars bil', slag: 'bil' as const, ansvarig: 'o' },
    { nyckel: 'plats:2', namn: 'Hallen', slag: 'hall' as const, ansvarig: null },
  ];
  it('minaPlatser: egna maskiner och bilar där man är ansvarig, den första maskinen först', () => {
    expect(minaPlatser(P, ['maskin:A', null], 'o').map(p => p.namn)).toEqual(['Wisent', 'Oskars bil']);
    expect(minaPlatser(P, [null, null], 'x')).toEqual([]);
    expect(minaPlatser(P, ['maskin:B', 'maskin:A'], null).map(p => p.namn)).toEqual(['Giant', 'Wisent']);
  });
  const kk = (id: string, namn: string): Kemikalie => ({ id, namn, varFinns: null, sdbSokvag: null, sdbTid: null, etikettSokvag: null });
  it('liknande: ord som börjar lika, flest träffar först, inget utan text', () => {
    const lista = [kk('1', 'Hydraulolja Biohyd 46'), kk('2', 'Kedjeolja'), kk('3', 'Biohyd Mineral'), kk('4', 'Åkerspray')];
    expect(liknande(lista, '')).toEqual([]);
    expect(liknande(lista, 'ab')).toEqual([]);
    expect(liknande(lista, 'biohyd 46 hydraulolja').map(x => x.id)).toEqual(['1', '3']);
    expect(liknande(lista, 'akerspray').map(x => x.id)).toEqual(['4']);
    expect(liknande(lista, 'olja').map(x => x.id)).toEqual([]);
    expect(liknande(lista, 'kedje').map(x => x.id)).toEqual(['2']);
  });
});

describe('minPlats', () => {
  const sb = (svar: { data?: unknown; error?: { code: string } | null }, anrop: unknown[][] = []) =>
    ({ rpc: async (...a: unknown[]) => { anrop.push(a); return { data: svar.data ?? null, error: svar.error ?? null }; } }) as never;
  it('anropar den smala funktionen och svarar med platserna', async () => {
    const anrop: unknown[][] = [];
    expect(await minPlats(sb({ data: ['maskin:A'] }, anrop), 'x', 'maskin:A', true)).toEqual({ platser: ['maskin:A'] });
    expect(anrop).toEqual([['am_kemikalie_min_plats', { p_id: 'x', p_plats: 'maskin:A', p_lagg_till: true }]]);
  });
  it('fel blir en mening, aldrig tyst', async () => {
    expect(await minPlats(sb({ error: { code: '42501' } }), 'x', 'p', false)).toEqual({ fel: 'Du kan bara ta bort din egen maskin.' });
    expect(await minPlats(sb({ error: { code: 'P0002' } }), 'x', 'p', true)).toEqual({ fel: 'Produkten finns inte längre.' });
    expect(await minPlats(sb({ error: { code: '500' } }), 'x', 'p', true)).toEqual({ fel: 'Kunde inte spara just nu. Försök igen.' });
  });
});
