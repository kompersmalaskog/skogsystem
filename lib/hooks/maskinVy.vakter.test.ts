// Källvakter för steg 4N-3b/c: de nio MaskinVy-enheterna och den enda PlaneringsVy-enheten med egen grind bor i hooks/komponenter, anropas där de stod,
// och inget av det flyttade ligger kvar i sidan. Grinden (maskinlage, enhetMaskinId, testlageAktivRef, instruktionerAktiv, skotarKorvy, korvyActive,
// webSerialStott resp. klarGaller) ska finnas kvar i den flyttade koden — en flytt får aldrig ta bort villkoret som avgjorde vilket läge koden hörde till.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const hooks = readFileSync('lib/hooks/useMaskinVy.ts', 'utf8');
const jsx = readFileSync('components/maskin/MaskinVyDelar.tsx', 'utf8');
const plan = readFileSync('lib/hooks/usePlaneringsVy.ts', 'utf8');
const rad = (t: string, s: string) => t.indexOf(s);

const HOOKANROP = [
  'const maskindatorJa = useMaskindatorJa({',
  'useMaskindatorStart({',
  'useMaskindatorAvstamning({',
  'useIngetObjektFraga({',
  'const vaderHytt = useMaskinVader({',
  'const gpsLang = useMaskinGpsLang({',
  'usePlaneringsKvarSpar({',
];

describe('MaskinVy/PlaneringsVy — anropen i sidan', () => {
  it('varje hook anropas exakt en gång', () => {
    for (const s of HOOKANROP) expect(sida.split(s).length - 1, s).toBe(1);
  });
  it('hookarna anropas i samma ordning som enheterna stod (hook-ordningen i PlannerPage är oförändrad)', () => {
    const o = ['const maskindatorJa = useMaskindatorJa({', 'useMaskindatorStart({', 'usePlaneringsKvarSpar({', 'useMaskindatorAvstamning({', 'useIngetObjektFraga({', 'const vaderHytt = useMaskinVader({', 'const gpsLang = useMaskinGpsLang({'];
    // useMaskindatorJa < useMaskindatorStart (2001 < 2332); usePlaneringsKvarSpar kommer efter Start (2774); Avstämningen 5194 och Inget 5251 sist före vädret (7843) och gpsLang (7880)
    const pos = o.map((s) => rad(sida, s));
    for (let i = 1; i < pos.length; i++) expect(pos[i], o[i]).toBeGreaterThan(pos[i - 1]);
    expect(rad(sida, 'useKorordningKarta({')).toBeLessThan(rad(sida, 'useMaskindatorAvstamning({'));
  });
  it('de tre JSX-delarna ritas av sidan som komponenter, en gång var', () => {
    for (const s of ['<SkotarMorgonKort ', '<PrickKort ', '<GpsKallaKort ']) expect(sida.split(s).length - 1, s).toBe(1);
  });
  it('props skickas som name={name} (inget byter namn på vägen)', () => {
    const m = sida.match(/<GpsKallaKort ([^>]*)\/>/)!;
    for (const p of m[1].trim().split(/\s+/)) { const [n, v] = p.split('='); expect(v, n).toBe(`{${n}}`); }
  });
});

describe('MaskinVy/PlaneringsVy — flyttat bort ur sidan', () => {
  it('den gamla koden finns inte längre i sidan', () => {
    for (const s of [
      'const maskindatorJa = useCallback', 'maskindatorStartGjordRef.current = true', "console.warn('[maskindator-start]", 'stegaAvstamning(', 'implicitJa(', 'valjObjektForPosition(',
      'useVaderHytt(', 'useGpsSaknasLang(', '<MorgonKortVy', 'id="gps-kalla-kort"', 'data-testid="gps-baud"', "testid=\"prick-kort\"", 'klarKvarAntal: klarStatus.antalKvar',
    ]) expect(sida, s).not.toContain(s);
  });
  it('sidan äger fortfarande tillståndet och refarna som delarna läser', () => {
    for (const s of ['const [maskindatorKort', 'const maskindatorStartGjordRef', 'const avstamningsMinneRef', 'const [prickValt', 'const [portFel']) expect(sida, s).toContain(s);
  });
});

describe('MaskinVy/PlaneringsVy — grinden följer med koden', () => {
  it('maskindator-starten är grindad av maskinlage + enhetMaskinId, en gång per laddning, och avstämningen aldrig i testfliken', () => {
    expect(hooks).toContain('if (!maskinlage || !enhetMaskinId) return;');
    expect(hooks).toContain('if (maskindatorStartGjordRef.current) return;');
    expect(hooks).toContain('if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;');
    expect(hooks).toContain('if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !maskindatorGeoKlar || !gpsFixFarsk) return;');
  });
  it('"Ja" skriver inget i databasen i testläget, och bara med vald maskin', () => {
    expect(hooks).toContain('if (!kort || maskindatorSparar || !enhetMaskinId) return;');
    expect(hooks).toContain('if (!testlageAktivRef.current) {');
  });
  it('vädret och GPS-saknas-notisen är av utanför maskinläget (instruktionerAktiv) och i testläget', () => {
    expect(hooks).toContain('aktiv: instruktionerAktiv && !skotarKorvy, maskinId: besokMaskinId, torr: !!testlage');
    expect(hooks).toContain('useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa && !testlage)');
  });
  it('JSX-delarna har sina villkor kvar: skotarKorvy, korvyActive, webSerialStott', () => {
    expect(jsx).toContain('skotarKorvy && skotarVader.kort &&');
    expect(jsx).toContain('korvyActive && prickValt && (');
    expect(jsx).toContain('webSerialStott && (');
  });
  it('PlaneringsVy-effekten är grindad av klarGaller och spärrad i testläget', () => {
    expect(plan).toContain('if (!klarGaller || !klarDataKlart || testlage) return;');
  });
});

describe('MaskinVy/PlaneringsVy — rena filer', () => {
  it('JSX-komponenterna har ingen hook, ingen databas och ingen lagring', () => {
    for (const s of ['useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'supabase', 'localStorage', 'fetch(']) expect(jsx, s).not.toContain(s);
  });
  it('PlaneringsVy-hooken rör ingen databas och ingen lagring själv (sparningen går genom klarHook)', () => {
    for (const s of ['supabase', 'localStorage', 'fetch(']) expect(plan, s).not.toContain(s);
  });
  it('maskin-hookarna läser aldrig localStorage direkt utom maskindator-starten (lokal startposition, som förut)', () => {
    expect((hooks.match(/localStorage\./g) || []).length).toBe(1);
  });
});
