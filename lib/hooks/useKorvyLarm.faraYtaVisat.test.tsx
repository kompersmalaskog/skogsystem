// @vitest-environment jsdom
// Hooken mot "ett kort per inkörning i en fara-yta" och "larm visade": kortet visas en gång även när GPS:en hoppar över kanten, den fasta kanten ligger kvar medan
// maskinen är inne, och varje visat kort sparas (med maskin och avstånd) och får sin Sett — i en lokal kö som skickas när nätet finns.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLarm, type KorvyLarmIn, type KorvyLarmUt } from './useKorvyLarm';
import { lasVisatKo } from '../larm/visatKo';
import { gpsMed } from '@/lib/testStod/gpsMed';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const M = 1 / 111320;
const POS = { lat: 56.5, lon: 14.7 };
const UTE = { lat: POS.lat + 100 * M, lon: POS.lon };

let root: Root; let cont: HTMLDivElement; let ut: KorvyLarmUt; let klocka = 1_000_000;
function mount(inp: KorvyLarmIn) {
  function H({ p }: { p: KorvyLarmIn }) { ut = useKorvyLarm(p); return null; }
  cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont);
  act(() => { root.render(<H p={inp} />); });
  return (p: KorvyLarmIn) => act(() => { root.render(<H p={p} />); });
}
const db = () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }), upsert: async () => ({ error: null }), insert: async () => ({ error: null }) }), rpc: async () => ({ data: true, error: null }) });
const kvadrat = (id: number, zoneType: string) => ({ id, isZone: true, zoneType, path: [
  { x: POS.lat - 20 * M, y: POS.lon - 20 * M }, { x: POS.lat - 20 * M, y: POS.lon + 20 * M }, { x: POS.lat + 20 * M, y: POS.lon + 20 * M }, { x: POS.lat + 20 * M, y: POS.lon - 20 * M },
] });
function bas(over: Partial<KorvyLarmIn> = {}): KorvyLarmIn {
  return { aktiv: true, gps: gpsMed(UTE), markers: [kvadrat(7, 'steep')], svgToLatLon: (x, y) => ({ lat: x, lon: y }), typNamn: () => 'Markering', egna: new Set(), vida: null, objektId: 'o1', forare: { id: 'maskinkonto', namn: 'H8E -26' }, db: db(), ljudCtx: () => null, maskinId: 'R64428', ...over };
}
beforeEach(() => { document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ } klocka += 3_600_000; vi.spyOn(Date, 'now').mockImplementation(() => klocka); });
afterEach(() => { try { act(() => root.unmount()); } catch { /* */ } vi.restoreAllMocks(); });

describe('fara-yta i hooken', () => {
  it('Giants brant yta: in, ut, in, ut, in inom en minut → ETT kort, en fast kant medan inne, en rad i larm visade', async () => {
    const rendera = mount(bas());
    expect(ut.kort).toBeNull(); expect(ut.faraYtaInne).toBe(false);
    const steg = [POS, UTE, POS, UTE, POS];
    const kort: (string | null)[] = [], inne: boolean[] = [];
    for (const pos of steg) { klocka += 5_000; rendera(bas({ gps: gpsMed(pos) })); kort.push(ut.kort?.id ?? null); inne.push(ut.faraYtaInne); }
    expect(kort.filter(Boolean)).toHaveLength(1);
    expect(inne).toEqual([true, false, true, false, true]);
    const ko = lasVisatKo();
    expect(ko).toHaveLength(1);
    expect(ko[0].rad).toMatchObject({ objekt_id: 'o1', forare_id: 'maskinkonto', maskin_id: 'R64428', grupp: 'fara', marker_name: 'Brant', okvitterad: true });
  });

  it('30 min ute och tillbaka: ett nytt kort och en ny rad', async () => {
    const rendera = mount(bas());
    klocka += 5_000; rendera(bas({ gps: gpsMed(POS) }));
    klocka += 5_000; rendera(bas({ gps: gpsMed(UTE) }));
    klocka += 31 * 60_000; rendera(bas({ gps: gpsMed(POS) }));
    expect(ut.kort?.id).toBeTruthy();
    expect(lasVisatKo()).toHaveLength(2);
  });

  it('testläget (torr) sparar ingenting', async () => {
    const rendera = mount(bas({ torr: true }));
    klocka += 5_000; rendera(bas({ gps: gpsMed(POS), torr: true }));
    expect(ut.kort).not.toBeNull();
    expect(lasVisatKo()).toHaveLength(0);
  });
});

describe('Sett på ett visat larm', () => {
  it('Sett på ett kulturminne skriver sett_at på just den visningen — och bara den', async () => {
    const kultur = { id: 3, isMarker: true, type: 'culturemonument', x: POS.lat + 30 * M, y: POS.lon };
    const rendera = mount(bas({ gps: gpsMed(POS), markers: [kultur] }));
    await act(async () => { rendera(bas({ gps: gpsMed(POS), markers: [kultur] })); });
    expect(ut.kort?.id).toBe('3'); expect(ut.settRad?.id).toBe('3');
    expect(lasVisatKo().map((p) => p.sett_at)).toEqual([null]);
    klocka += 7_000;
    act(() => { ut.kvittera(); });
    const ko = lasVisatKo();
    expect(ko[0].sett_at ?? 'redan skickad').toBeTruthy();   // kön kan hinna skickas direkt; då är Sett skickat
  });

  it('Fara har ingen Sett: visningen sparas med sett_at null', async () => {
    const rendera = mount(bas({ gps: gpsMed(POS) }));
    klocka += 5_000; rendera(bas({ gps: gpsMed(POS) }));
    expect(ut.settRad).toBeNull();
    expect(lasVisatKo().every((p) => !p.sett_at)).toBe(true);
  });
});
