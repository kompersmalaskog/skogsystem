// Källvakt för uppdelningen steg 4K-2: trakt-kortet och markeringsmenyn (JSX-blocken som ritar kortet vid tryck på en yta, ett avlägg, en symbol, linje, zon eller pil)
// bor i components/planering/TraktInfoKort.tsx och MarkerMenyKort.tsx. Sidan äger allt tillstånd och skickar in det som props, på samma plats i JSX som blocken stod.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TRAKT_INFO_KORT_KALLA, MARKER_MENY_KORT_KALLA } from '../../lib/testStod/kartKortVyerKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function propsUr(kalla: string): string[] {
  const m = kalla.match(/export default function \w+\(\{\n([\s\S]*?)\n\}: Props\)/);
  expect(m, 'destruktureringen av props').toBeTruthy();
  return m![1].split(',').map((s) => s.trim()).filter(Boolean);
}
function anropUr(namn: string): string {
  const i = page.indexOf(`<${namn}\n`);
  expect(i, `<${namn} i sidan`).toBeGreaterThan(0);
  return page.slice(i, page.indexOf('/>', i));
}

describe('steg 4K-2 — trakt-kortet och markeringsmenyn ligger i komponenter', () => {
  it('sidan importerar och renderar båda komponenterna', () => {
    expect(page).toContain("import TraktInfoKort from '../../components/planering/TraktInfoKort'");
    expect(page).toContain("import MarkerMenyKort from '../../components/planering/MarkerMenyKort'");
    expect(page).toMatch(/<TraktInfoKort\n/);
    expect(page).toMatch(/<MarkerMenyKort\n/);
  });
  it('ordningen i JSX är oförändrad: trakt-kortet före larmplatsens popup, markeringsmenyn före volymberäkningen', () => {
    const iTrakt = page.indexOf('<TraktInfoKort'), iPopup = page.indexOf('{larmPopupOpen && ('), iMeny = page.indexOf('<MarkerMenyKort'), iVolym = page.indexOf('{/* === VOLYMBERÄKNING + KÖRBARHET === */}');
    expect(iTrakt).toBeGreaterThan(0); expect(iPopup).toBeGreaterThan(iTrakt);
    expect(iMeny).toBeGreaterThan(iPopup); expect(iVolym).toBeGreaterThan(iMeny);
  });
  it('varje prop i komponenterna skickas som name={name} — samma namn som i sidans scope, inga omdöpta', () => {
    for (const [namn, kalla] of [['TraktInfoKort', TRAKT_INFO_KORT_KALLA], ['MarkerMenyKort', MARKER_MENY_KORT_KALLA]] as const) {
      const anrop = anropUr(namn);
      const props = propsUr(kalla);
      expect(props.length, namn).toBeGreaterThan(20);
      for (const p of props) expect(anrop, `${namn}: ${p}`).toContain(`${p}={${p}}`);
      // och inget annat skickas
      expect((anrop.match(/\w+=\{/g) || []).length, namn).toBe(props.length);
    }
  });
  it('kortens JSX och hjälpfunktioner är borta ur sidan', () => {
    for (const s of ['const bygg = (traktInfo: TraktKort', 'trakt-kort-berakna-volym', 'trakt-kort-justera-gran', 'trakt-kort-radera-fraga', 'visa-vidas-original', 'trakt-kort-avverkas',
      'const getMarkerName = ()', 'const getMarkerBgColor = ()', 'const betydelse: { grupp: FargGrupp', 'marker-kort-ta-bort', 'marker-kort-numrera-om', 'const markerFoton: KartKortFoto[]']) expect(page, s).not.toContain(s);
  });
  it('tillståndet kortet läser ligger kvar i sidan (komponenterna äger inget)', () => {
    for (const s of ['const [markerMenuOpen, setMarkerMenuOpen]', 'const [traktInfo, setTraktInfo]', 'const [traktStapel, setTraktStapel]', 'const [traktKortNyckel, setTraktKortNyckel]', 'const [raderaFraga, setRaderaFraga]', 'const [ytaMedia, setYtaMedia]']) expect(page, s).toContain(s);
  });
  it('komponenterna är rena: inga hooks, ingen databas, inget minne, ingen egen state', () => {
    for (const [namn, kalla] of [['TraktInfoKort', TRAKT_INFO_KORT_KALLA], ['MarkerMenyKort', MARKER_MENY_KORT_KALLA]] as const) {
      expect(kalla, namn).not.toMatch(/\buse(State|Effect|Ref|Memo|Callback|Context|LayoutEffect|Reducer)\(/);
      expect(kalla, namn).not.toMatch(/supabase/i);
      expect(kalla, namn).not.toContain('localStorage');
      expect(kalla, namn).not.toContain('sessionStorage');
      expect(kalla, namn).not.toMatch(/\bfetch\(/);
      expect(kalla.startsWith("'use client';"), namn).toBe(true);
    }
  });
  it('blocken är bytes-för-bytes de gamla: nyckelrader finns i komponenterna', () => {
    expect(TRAKT_INFO_KORT_KALLA).toContain("testid=\"trakt-kort\"");
    expect(TRAKT_INFO_KORT_KALLA).toContain('traktStapel.for === traktInfo ? traktStapel.extra : []');
    expect(TRAKT_INFO_KORT_KALLA).toContain('return bygg(traktInfo, traktKortNyckel, traktKortVida, fler.length ? fler : undefined);');
    expect(MARKER_MENY_KORT_KALLA).toContain("testid=\"marker-kort\"");
    expect(MARKER_MENY_KORT_KALLA).toContain("if (marker.isLine && marker.lineType === 'boundary') return null;");
    expect(MARKER_MENY_KORT_KALLA).toContain('{markerMenuOpen && (() => {');
  });
});
