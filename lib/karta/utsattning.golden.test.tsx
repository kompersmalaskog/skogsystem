// @vitest-environment jsdom
// GOLDEN: en utsättning sparar IDENTISK JSON i planeringsvyn och maskinvyn (uppdelningen, steg 2A).
//
// Båda vyerna sätter ut en symbol genom samma funktion (placeraSymbol → nySymbolUtsattning) och sparar genom samma hook (useMarkeringarSynk → laggMarkeringUpsert).
// Det enda som skiljer vem som sätter är författarstämpeln (andradAv/andradAvNamn). Här körs den RIKTIGA hooken två gånger — som planerare och som maskinkonto med upplåst
// förare — och det som skrivs jämförs mot en fil (utsattning_golden.json) som är skapad av koden FÖRE flytten (nyMarkering + avläggets roadCheck, inte nySymbolUtsattning).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import golden from './__fixtures__/utsattning_golden.json';
import { SYMBOL_GRUPP } from '../larm/grupper';

const skrivet = vi.hoisted(() => ({ rader: [] as { objektId: string; data: any; typ: string }[] }));
vi.mock('../markeringSynkKo', () => ({
  hamtaMarkeringarSammanfogade: vi.fn(async () => ({ markers: [], krockar: [], farsk: true })),
  korMarkeringSynk: vi.fn(async () => {}),
  laggMarkeringDelete: vi.fn(async () => {}),
  laggMarkeringUpsert: vi.fn(async (objektId: string, data: any, typ: string) => { skrivet.rader.push({ objektId, data, typ }); }),
  lasLokaltForst: vi.fn(async () => null),
}));
vi.mock('../markeringFotoKo', () => ({ tomFotoForMarkering: vi.fn(async () => {}), korFotoKo: vi.fn(async () => {}) }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await Promise.resolve(); }); };
const roter: Root[] = [];
beforeEach(() => { vi.resetModules(); skrivet.rader.length = 0; document.body.innerHTML = ''; });
afterEach(async () => { for (const r of roter.splice(0)) { try { await act(async () => { r.unmount(); }); } catch { /* */ } } });

/** Monterar den riktiga sparhooken som den sidan använder; `forfattare` är det enda som skiljer planerare och maskin. */
async function monteraHook(forfattare: { id: string | null; namn: string } | null) {
  const { useMarkeringarSynk } = await import('../hooks/useMarkeringarSynk');
  const api: { spara: (m: any) => Promise<void> } = { spara: async () => {} };
  function Harness() {
    const [markers, setMarkers] = useState<any[]>([]);
    const refs = { persistedIds: useRef(new Set<string>()), persistedSnapshot: useRef(new Map<string, string>()), mergeChecked: useRef(new Set<string>()), objekt: useRef<string | undefined>('objekt-1'), sparPagar: useRef(false), upptagen: useRef(false) };
    const h = useMarkeringarSynk<any>({
      objektId: 'objekt-1', markers, markersLoaded: true, setMarkers, setMarkersLoaded: () => {}, typAv: () => 'symbol',
      hamtaServer: async () => [], refs, forfattare: () => forfattare,
    });
    api.spara = h.saveMarker;
    return null;
  }
  const c = document.createElement('div'); document.body.appendChild(c); const r = createRoot(c); roter.push(r);
  await act(async () => { r.render(<Harness />); }); await flush(10);
  return api;
}

const utanStampel = (d: any) => { const { andradAv, andradAvNamn, andradTs, ...resten } = d; return resten; };

describe('utsättning: identisk JSON i planeringsvyn och maskinvyn', () => {
  it('golden-filen täcker varje symboltyp som finns', () => {
    const saknas = Object.keys(SYMBOL_GRUPP).filter((t) => !(t in golden.typer));
    expect(saknas, 'en ny symboltyp måste in i lib/karta/__fixtures__/utsattning_golden.json (rad per typ: JSON.stringify av markeringen som sparas)').toEqual([]);
  });

  it('nySymbolUtsattning ger exakt det den gamla koden gav, för varje typ (tecken för tecken, nyckelordning inräknad)', async () => {
    const { nySymbolUtsattning } = await import('./utsattning');
    for (const [typ, forvantat] of Object.entries(golden.typer)) {
      expect(JSON.stringify(nySymbolUtsattning(typ, golden.id, golden.x, golden.y)), typ).toBe(forvantat);
    }
  });

  it('planeraren och maskinkontot sparar samma data — bara författarstämpeln skiljer — för varje symboltyp', async () => {
    const { nySymbolUtsattning } = await import('./utsattning');
    const planerare = await monteraHook({ id: 'm-martin', namn: 'Martin' });
    const maskin = await monteraHook({ id: 'maskin-h8', namn: 'Stefan' });   // maskinkonto med upplåst förare
    for (const [typ, forvantat] of Object.entries(golden.typer)) {
      skrivet.rader.length = 0;
      await act(async () => { await planerare.spara(nySymbolUtsattning(typ, golden.id, golden.x, golden.y)); }); await flush();
      await act(async () => { await maskin.spara(nySymbolUtsattning(typ, golden.id, golden.x, golden.y)); }); await flush();
      expect(skrivet.rader, typ).toHaveLength(2);
      const [a, b] = skrivet.rader;
      expect(a.typ, typ).toBe('symbol'); expect(b.typ, typ).toBe('symbol');
      expect(a.data.andradAvNamn).toBe('Martin'); expect(b.data.andradAvNamn).toBe('Stefan');   // stämpeln finns i båda och är det ENDA som skiljer
      expect(JSON.stringify(utanStampel(a.data)), `${typ} planering`).toBe(forvantat);
      expect(JSON.stringify(utanStampel(b.data)), `${typ} maskin`).toBe(forvantat);
      expect(JSON.stringify(utanStampel(a.data))).toBe(JSON.stringify(utanStampel(b.data)));
    }
  });
});
