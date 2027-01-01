// Källvakt: planeringssidan får inte kunna rendera om av en GPS-fix (2026-12-02, "GPS-positionen ska inte rita om hela sidan").
// Positionen bor i lib/gpsLive (`gps`); allt som beror på den prenumererar (useGpsEffekt / useGpsAvledd / hooks som får `gps`). En ny rad som läser positionen
// DIREKT i sidans render-kropp ger en ögonblicksbild som blir gammal — eller, värre, någon lägger positionen i useState igen och varje fix (~1 Hz) startar om 21 000 rader.
// Det som FALLER här ska göras om till en prenumeration, inte läggas till i listan nedan utan att man vet varför.
import { MASKIN_VY_KALLA } from '@/lib/testStod/maskinVyKalla';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { KORVY_KORT_KALLA } from '@/lib/testStod/korvyKortKalla';
import { KARTBAS_KALLA } from '@/lib/testStod/kartBasKalla';

const sida = readFileSync(resolve(__dirname, '../components/planering/PlannerKarna.tsx'), 'utf8') + '\n' + KORVY_KORT_KALLA + '\n' + KARTBAS_KALLA + '\n' + MASKIN_VY_KALLA;
const rader = sida.split('\n');

describe('planeringssidan: en GPS-fix renderar inte om sidan', () => {
  it('positionen är inte state: ingen currentPosition/setCurrentPosition, ingen useState med position', () => {
    expect(sida).not.toMatch(/\bsetCurrentPosition\b/);
    expect(sida).not.toMatch(/\bcurrentPosition\b/);
    expect(sida).not.toMatch(/useState<\{ lat: number; lon: number \}[^>]*>\(null\);?\s*\/\/[^\n]*position/i);
    expect(sida).toContain('const [gps] = useState(() => skapaGpsLive());');
  });

  it('bara GPS-källorna skriver i butiken (gps.satt) — fem ställen, alla med testläget spärrat utom "Flytta mig hit"', () => {
    const satt = rader.filter((l) => /\bgps\.satt\(/.test(l));
    expect(satt).toHaveLength(7);
  });

  it('ingen rad i render-kroppen läser positionen direkt, utom de kända ögonblicksbilderna (noggrannhet, tid, kurs) som bara visas där sidan ändå renderas om', () => {
    // Render-kroppen = tvåstegsindrag (`  const x = …`). Allt djupare ligger i en effekt, en callback eller ett härlett värde (useGpsAvledd).
    const direkt = rader
      .map((l, i) => ({ l, nr: i + 1 }))
      .filter(({ l }) => /^  (const|let) [^=]*=[^=].*\bgps\.(pos|noggrannhet|kurs|fixAt)\(\)/.test(l))
      .filter(({ l }) => !/useGpsAvledd\(|useCallback\(|=> \{|=> \(|const live[A-Z]\w* = \(\)/.test(l))
      .map(({ l }) => /^\s*const (\w+)/.exec(l)![1]);
    // gpsAccuracy: spårningens GPS-text (renderas om av spårpunkterna) · gpsFixAtNu: tiden för senaste fix, visas bara där sidan ändå renderas · korvyHeading: kompassen i JSX
    // (effekter och handlers går via liveKorvyHeading()).
    expect(direkt).toEqual(['gpsAccuracy', 'gpsFixAtNu', 'korvyHeading']);
  });

  it('det som renderar om sidan per fix gör det bara medan det syns: ett enda useGpsAvledd som returnerar positionen, och bara för spårning/snitsling', () => {
    const i = sida.indexOf('// Delar som visar något relativt positionen bara medan de är öppna');
    expect(i).toBeGreaterThan(-1);
    const blk = sida.slice(i, i + 900);
    expect(blk).toMatch(/if \(isTracking \|\| stickvagMode\) return p;/);
    expect(blk).toMatch(/if \(!traktOversiktOpen \|\| !p\) return null;/);
    // och ingen annan useGpsAvledd i sidan returnerar rå position (ett nytt objekt per fix = en rendering per fix)
    const ravPos = rader.filter((l) => /useGpsAvledd\(gps, \(\) => gps\.pos\(\)\)/.test(l));
    expect(ravPos).toEqual([]);
  });

  it('kartans `move` renderar inte om sidan i körvyn när SVG-overlayen saknar synligt innehåll (2026-12-03: följets easeTo gav ~2 sidrenderingar per fix)', () => {
    expect(sida).toMatch(/const onMove = \(\) => \{[\s\S]{0,200}if \(!kartMoveRenderRef\.current\) return;/);
    const rad = rader.find((l) => /^  kartMoveRenderRef\.current = /.test(l));
    expect(rad).toBeTruthy();
    // utanför körvyn och med synligt SVG-innehåll renderas sidan per kartbild som förut
    for (const krav of ['!korvyActive', 'isTracking', 'stickvagMode', 'gpsLineType', 'isDrawing', 'isMeasuring', 'measurePath.length > 0', 'm.isArrow && harFoto(m)']) expect(rad).toContain(krav);
  });

  it('avståndet på larm- och fastighetskortet ligger inte i sidans state: nyckeln utan meter, kortet räknar själv (lib/larm/avstandSteg)', () => {
    const hook = readFileSync(resolve(__dirname, './hooks/useKorvyLarm.ts'), 'utf8');
    expect(hook).toMatch(/u\.kort \? \{ \.\.\.u\.kort, avstandM: null \} : null/);
    expect(sida).toMatch(/\}, \(a, b\) => !!a === !!b\);/);
    expect(sida).toContain('hamtaAvstand={');
    expect(sida).not.toMatch(/a\?\.avstandM === b\?\.avstandM/);
  });
});
