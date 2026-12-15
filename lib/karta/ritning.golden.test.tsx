// @vitest-environment jsdom
// GOLDEN för ritverktygen (uppdelningen, steg 2B-5): linje, zon och pil sparar IDENTISK JSON — ritade, ändrade och raderade — i planeringsvyn och maskinvyn.
//
// Del 1 (ritning_golden.json): förhandsvisning, frihand, avslut (varje anrop i ordning + objektet som sparas), GPS-inspelning och område. Spelades in ur ORIGINALKODEN
//   (page.tsx ur git, ordagrant instoppad i funktioner) före flytten och körs nu mot lib/karta/ritning med exakt samma scenarier (ritning.indata.ts).
// Del 2 (ritning_sparat_golden.json): objekten från del 1 går genom den RIKTIGA sparhooken (useMarkeringarSynk) som planerare och som maskinkonto med upplåst förare:
//   rita → spara, ändra (färg / kommentar / rotation) → spara, radera → grav. Det som skrivs jämförs mot filen; bara författarstämpeln får skilja.
// Medvetet INTE flyttat här: radera-frågan och kommentar-flytten (#1328) bor kvar i page.tsx och täcks av markeringSkydd.vakter.test + RaderaKommentarFraga-testerna.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import golden from './__fixtures__/ritning_golden.json';
import { korScenarier, nyImpl, TID } from './ritning.indata';
import { medBasvagVal } from '../basvag';

const skrivet = vi.hoisted(() => ({ rader: [] as any[] }));
vi.mock('../markeringSynkKo', () => ({
  hamtaMarkeringarSammanfogade: vi.fn(async () => ({ markers: [], krockar: [], farsk: true })),
  korMarkeringSynk: vi.fn(async () => {}),
  laggMarkeringDelete: vi.fn(async (objektId: string, markerId: string, kontext: any) => { skrivet.rader.push({ vad: 'radera', objektId, markerId, kontext }); }),
  laggMarkeringUpsert: vi.fn(async (objektId: string, data: any, typ: string) => { skrivet.rader.push({ vad: 'spara', objektId, data, typ }); }),
  lasLokaltForst: vi.fn(async () => null),
}));
vi.mock('../markeringFotoKo', () => ({ tomFotoForMarkering: vi.fn(async () => {}), korFotoKo: vi.fn(async () => {}) }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await Promise.resolve(); }); };
const roter: Root[] = [];
beforeEach(() => { vi.resetModules(); skrivet.rader.length = 0; document.body.innerHTML = ''; });
afterEach(async () => { vi.useRealTimers(); for (const r of roter.splice(0)) { try { await act(async () => { r.unmount(); }); } catch { /* */ } } });

describe('ritverktygens rena delar ger exakt det den gamla koden gav', () => {
  it('förhandsvisning, frihand, avslut (varje anrop i ordning), GPS-inspelning och område — tecken för tecken', () => {
    vi.useFakeTimers(); vi.setSystemTime(TID);
    const nu = korScenarier(nyImpl);
    for (const nyckel of Object.keys(golden)) {
      const a = (nu as any)[nyckel]; const b = (golden as any)[nyckel];
      if (a && typeof a === 'object' && !Array.isArray(a) && Object.keys(a).length > 3) for (const k of Object.keys(b)) expect(JSON.stringify(a[k]), `${nyckel} / ${k}`).toBe(JSON.stringify(b[k]));
      else expect(JSON.stringify(a), nyckel).toBe(JSON.stringify(b));
    }
    expect(Object.keys(nu).sort()).toEqual(Object.keys(golden).sort());
  });
});

/** Den riktiga sparhooken som sidan använder (typAv = sidans getMarkerTyp); `forfattare` är det enda som skiljer planerare och maskin. */
async function monteraHook(forfattare: { id: string | null; namn: string } | null) {
  const { useMarkeringarSynk } = await import('../hooks/useMarkeringarSynk');
  const api: { spara: (m: any) => Promise<void>; radera: (id: string | number) => Promise<void> } = { spara: async () => {}, radera: async () => {} };
  const typAv = (m: any): string => { if (m.isLine) return 'linje'; if (m.isZone) return 'zon'; if (m.isArrow) return 'pil'; return 'symbol'; };
  function Harness() {
    const [markers, setMarkers] = useState<any[]>([]);
    const refs = { persistedIds: useRef(new Set<string>()), persistedSnapshot: useRef(new Map<string, string>()), mergeChecked: useRef(new Set<string>()), objekt: useRef<string | undefined>('objekt-1'), sparPagar: useRef(false) } as any;
    const h = useMarkeringarSynk<any>({ objektId: 'objekt-1', markers, markersLoaded: true, setMarkers, setMarkersLoaded: () => {}, typAv, hamtaServer: async () => [], refs, forfattare: () => forfattare });
    api.spara = h.saveMarker; api.radera = h.deleteMarker;
    return null;
  }
  const c = document.createElement('div'); document.body.appendChild(c); const r = createRoot(c); roter.push(r);
  await act(async () => { r.render(<Harness />); }); await flush(10);
  return api;
}

const utanStampel = (d: any) => { if (!d || typeof d !== 'object') return d; const { andradAv, andradAvNamn, andradTs, ...resten } = d; return resten; };
const setMarkersEn = (logg: any[]) => logg.find((x) => x[0] === 'setMarkers')![1][1];   // objektet som lades till (efter den "redan fanns"-raden)

function verktyg() {
  const linje = setMarkersEn((golden as any).avslut['linje mainRoad röd (koordinater)']);
  const zon = setMarkersEn((golden as any).avslut['zon gallring med trädslag']);
  // En sparad pil (kör upp, fällträd och äldre pilar är pil-markeringar). Den enkla ETT-tryckspilen är borttagen; objektet är det den byggde, så sparvägen prövas som förut.
  const pil = { id: TID, arrowType: 'drivedirection', x: 12.5, y: 99, lng: 15.3, lat: 56.2, rotation: 0, angle: 0, isArrow: true };
  return {
    linje: { rita: linje, andra: [medBasvagVal(linje, 'blue'), { ...linje, comment: 'Kör inte här i blött' }], id: linje.id },
    zon: { rita: zon, andra: [{ ...zon, comment: 'Lämna kvar' }, { ...zon, tradslag: 'tall' }], id: zon.id },
    pil: { rita: pil, andra: [{ ...pil, rotation: 90, angle: 90 }], id: pil.id },
  } as Record<string, { rita: any; andra: any[]; id: number }>;
}

describe('rita, ändra och radera sparar samma data i planeringsvyn och maskinvyn', () => {
  it('linje, zon och pil — samma JSON för båda, bara författarstämpeln skiljer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(TID);
    const planerare = await monteraHook({ id: 'm-martin', namn: 'Martin' });
    const maskin = await monteraHook({ id: 'maskin-h8', namn: 'Stefan' });
    const ut: Record<string, any> = {};
    for (const [namn, v] of Object.entries(verktyg())) {
      const per: Record<string, any> = {};
      for (const [vem, api] of [['planering', planerare], ['maskin', maskin]] as const) {
        skrivet.rader.length = 0;
        await act(async () => { await api.spara(v.rita); }); await flush();
        for (const a of v.andra) { await act(async () => { await api.spara(a); }); await flush(); }
        await act(async () => { await api.radera(v.id); }); await flush();
        const rader = skrivet.rader.map((r) => ({ ...r, data: utanStampel(r.data) }));
        const forfattare = skrivet.rader.filter((r) => r.vad === 'spara').map((r) => r.data.andradAvNamn);
        expect(forfattare.every((n) => n === (vem === 'planering' ? 'Martin' : 'Stefan')), `${namn} ${vem}: stämpeln`).toBe(true);
        per[vem] = rader;
      }
      expect(JSON.stringify(per.planering), `${namn}: planering = maskin`).toBe(JSON.stringify(per.maskin));
      ut[namn] = per.planering;
    }
    const fil = join(process.cwd(), 'lib/karta/__fixtures__/ritning_sparat_golden.json');
    if (process.env.RITNING_SPELA_IN) writeFileSync(fil, JSON.stringify(ut, null, 1));
    const facit = JSON.parse(readFileSync(fil, 'utf8'));
    for (const namn of Object.keys(facit)) expect(JSON.stringify(ut[namn]), namn).toBe(JSON.stringify(facit[namn]));
    expect(Object.keys(ut).sort()).toEqual(Object.keys(facit).sort());
  });
});
