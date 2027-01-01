// Vakter för den gemensamma grunden (uppdelningens steg 2): planeringssidan ska importera den, inte ha egna kopior, och grunden får inte dra in planerarkod.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { KART_KORT_VYER_KALLA } from '../testStod/kartKortVyerKalla';

const rot = join(__dirname, '..', '..');
const las = (rel: string) => readFileSync(join(rot, rel), 'utf8');
const page = (las('components/planering/PlannerKarna.tsx') + '\n' + KART_KORT_VYER_KALLA) + '\n' + las('lib/hooks/useMarkeringHantering.ts');   // placera/ångra/radera bor i hooken sedan steg 4K-1
const filerIn = (rel: string) => readdirSync(join(rot, rel)).filter((f) => /\.tsx?$/.test(f)).map((f) => `${rel}/${f}`);
const GRUND = [...filerIn('lib/karta'), ...filerIn('components/karta')].filter((f) => !/\.test\./.test(f));

describe('page.tsx har inga egna kopior av det som flyttats till lib/karta', () => {
  const flyttat = [
    /\nconst ZONE_LAGER\b/, /\nconst arZonYta\b/, /\nfunction openExternal\(/, /\nconst LEGEND\b/, /\nfunction ritaPilIkon\(/, /\nconst FALLNINGSRADIE_M\b/, /\nconst KORVY_FARO_TYPER\b/,
    /\nfunction markerInnehallHash\(/, /\nconst KORVY_DOT_PAD_FRAC\b/, /\nconst KORVY_HANSYN_(FYLLNING|STRECK|KANT)\b/, /\nconst PLAN_HANSYN_(FYLLNING|KANT)\b/, /\nconst KORVY_OVERSIKT_ZOOM\b/,
    /\nconst korvyProximityZoom\b/, /\nconst HYTTSPAR_MAX_(GAP_MS|RESUME_M)\b/, /\nfunction rdpThin\(/, /\ninterface (Point|RoadCheckResult|Marker)\b/, /\ntype (MedXY|PekarEv|DeviceOrientationMedTillstand)\b/,
    /\nconst harXY\b/, /\nconst POLYGON_LINE_TYPES\b/, /\nconst MERGE_ANDPUNKT_M\b/, /\nfunction ArrowRotationControl\(/, /\nfunction isIOSStandalonePWA\(/, /\nfunction vinnandeKategoriForKarta\(/,
    /\nconst TESTBANNER_HOJD_PX\b/, /\nconst HOGAR_FRAN_ZOOM\b/, /\nconst BLOTT_ORD_FRAN_ZOOM\b/, /\nfunction laggTillHogPrickar\(/,
  ];
  it('ingen av definitionerna ligger kvar i sidan', () => {
    for (const re of flyttat) expect(page, String(re)).not.toMatch(re);
  });
  it('sidan importerar dem från grunden', () => {
    for (const mod of ['zonLager', 'extern', 'korvyKonstanter', 'hjalpare', 'linjer', 'klickKarta', 'hogLager', 'utsattning', 'typer']) expect(page, mod).toContain(`karta/${mod}'`);
    expect(page).toContain("components/karta/ArrowRotationControl'");
    expect(readFileSync(join(process.cwd(), 'lib/hooks/useHyttsparLogg.ts'), 'utf8')).toContain("lib/karta/hyttsparGallring'");   // hyttspårets loggning bor i hooken sedan steg 3E-4
  });
});

describe('EN väg för utsättning av symboler', () => {
  it('sidan skapar aldrig en symbol-markering för hand: inget isMarker: true, och nySymbolUtsattning anropas av placeraSymbol', () => {
    expect(page).not.toMatch(/isMarker: true/);
    expect(page.match(/nySymbolUtsattning\(/g)).toHaveLength(1);
    expect(page).toMatch(/const placeraSymbol = [\s\S]{0,1500}const m: any = nySymbolUtsattning\(typ, id, x, y\);/);
  });
  it('allt som sätter ut en symbol går genom placeraSymbol: tryck på kartan, räknare, plusrad, långtryck — och Lossa här-avlägget är det enda undantaget (nyMarkering direkt, känt)', () => {
    expect(las('lib/karta/ritKlick.ts')).toContain('placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng);');   // tryck på kartan
    expect(page.match(/\bnyMarkering\(/g)).toHaveLength(1);
    expect(page).toMatch(/const skotarSkapaAvlagg = [\s\S]{0,600}nyMarkering\('landing', id, x, y\)/);
  });
});

describe('grunden är fri från planerarkod', () => {
  it('lib/karta/* och components/karta/* importerar aldrig app/, components/planering eller planeringssidan', () => {
    expect(GRUND.length).toBeGreaterThanOrEqual(11);
    for (const f of GRUND) {
      const kalla = las(f);
      for (const m of Array.from(kalla.matchAll(/from\s+'([^']+)'/g))) {
        const spec = m[1];
        expect(spec, `${f}: ${spec}`).not.toMatch(/(^|\/)app\/|components\/planering|planering\/page|\.\/page$/);
        expect(spec, `${f}: ${spec}`).not.toMatch(/^\.\.\/\.\.\/app\//);
      }
    }
  });
});
