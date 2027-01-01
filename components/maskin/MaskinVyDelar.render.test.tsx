// @vitest-environment jsdom
// MaskinVyDelar (steg 4N-3b/c, JSX ordagrant ur components/planering/PlannerKarna.tsx) renderade på riktigt: skotarens morgonkort, körvyns prick-kort och GPS-källa-kortet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import React, { act } from 'react';
import { SkotarMorgonKort, PrickKort, GpsKallaKort } from './MaskinVyDelar';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let div: HTMLDivElement;
beforeEach(() => { div = document.createElement('div'); document.body.appendChild(div); root = createRoot(div); });
afterEach(async () => { await act(async () => { root.unmount(); }); div.remove(); });
const visa = async (el: React.ReactElement) => { await act(async () => { root.render(el); }); };
const q = (id: string) => div.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const tryck = async (id: string) => { const e = q(id); if (!e) throw new Error(`saknas: ${id}`); await act(async () => { e.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };

describe('SkotarMorgonKort', () => {
  const kort = { rubrik: 'Idag', rader: ['Regn 14 mm i natt'] };
  it('visar kortet bara för skotare med ett kort, och OK stänger det', async () => {
    const stang = vi.fn();
    await visa(<SkotarMorgonKort skotarKorvy={true} skotarVader={{ kort, stangKort: stang }} />);
    expect(q('morgonkort')?.textContent).toContain('Regn 14 mm i natt');
    await tryck('morgonkort-ok');
    expect(stang).toHaveBeenCalledTimes(1);
  });
  it.each([['skördare', { skotarKorvy: false, v: { kort } }], ['inget kort', { skotarKorvy: true, v: { kort: null } }]])('inget kort för %s', async (_n, c) => {
    await visa(<SkotarMorgonKort skotarKorvy={c.skotarKorvy} skotarVader={{ ...c.v, stangKort: vi.fn() }} />);
    expect(q('morgonkort')).toBeNull();
  });
});

describe('PrickKort', () => {
  const grund = (over: any = {}) => ({
    dampaPa: true, klaraSymboler: new Set<string>(), korvyActive: true, prickValt: { id: 'p1', typ: 'highstump' }, setPrickValt: vi.fn(), smalSkarm: false,
    taBortPrick: vi.fn(), vaxlaKlarSymbol: vi.fn(), viktigtNycklar: new Set<string>(), ...over,
  });
  it('visar prickens namn med Klar, Ta bort och stäng; Klar växlar och stänger kortet', async () => {
    const p = grund(); await visa(<PrickKort {...p} />);
    expect(q('prick-kort')?.textContent).toContain('Högstubbe');
    await tryck('prick-klar');
    expect(p.vaxlaKlarSymbol).toHaveBeenCalledWith('p1'); expect(p.setPrickValt).toHaveBeenCalledWith(null);
    await tryck('prick-tabort'); expect(p.taBortPrick).toHaveBeenCalledTimes(1);
    await tryck('prick-stang'); expect(p.setPrickValt).toHaveBeenCalledTimes(2);
  });
  it('en redan klarad prick heter "Visa igen"', async () => {
    await visa(<PrickKort {...grund({ klaraSymboler: new Set(['p1']) })} />);
    expect(q('prick-visa-igen')).not.toBeNull(); expect(q('prick-klar')).toBeNull();
  });
  it.each([
    ['dämpning av (skotare/planering)', { dampaPa: false }],
    ['en symbol som aldrig dämpas (kulturlämning)', { prickValt: { id: 'p1', typ: 'culturemonument' } }],
    ['en symbol med Viktigt-rad', { viktigtNycklar: new Set(['marker:p1']) }],
  ])('ingen Klar-knapp för %s — Ta bort finns kvar', async (_n, over) => {
    await visa(<PrickKort {...grund(over)} />);
    expect(q('prick-klar')).toBeNull(); expect(q('prick-visa-igen')).toBeNull(); expect(q('prick-tabort')).not.toBeNull();
  });
  it('okänd typ heter "Markering"', async () => {
    await visa(<PrickKort {...grund({ prickValt: { id: 'p2', typ: 'okand' } })} />);
    expect(q('prick-kort')?.textContent).toContain('Markering');
  });
  it('inget kort utan körvy eller utan vald prick', async () => {
    await visa(<PrickKort {...grund({ korvyActive: false })} />); expect(q('prick-kort')).toBeNull();
    await visa(<PrickKort {...grund({ prickValt: null })} />); expect(q('prick-kort')).toBeNull();
  });
});

describe('GpsKallaKort', () => {
  const grund = (over: any = {}) => ({
    arStandalone: false, bytGpsBaud: vi.fn(), dimMaskiner: [
      { maskin_id: 'R64428', maskin_typ: 'Harvester', visningsnamn: 'H8E -26', modell: 'H8E', aktiv_till: null },
      { maskin_id: 'GAMMAL', maskin_typ: 'Harvester', visningsnamn: 'Gammal', modell: 'Gammal', aktiv_till: '2020-01-01' },
    ], enhetMaskinId: 'R64428', gpsBaudHittad: null, gpsBaudVal: 'auto', gpsFixFarsk: true, gpsFordrojdMs: null, gpsKallaTyp: 'serial',
    installPromptFangad: false, installeraApp: vi.fn(), kopplaBortGpsPort: vi.fn(), portFel: null, provarBaud: null, serialGpsAktiv: true, valjEnhetMaskin: vi.fn(),
    valjGpsPort: vi.fn(), valjerPort: false, webSerialStott: true, ...over,
  });
  it('finns bara där Web Serial stöds (maskindatorn)', async () => {
    await visa(<GpsKallaKort {...grund({ webSerialStott: false })} />);
    expect(div.querySelector('#gps-kalla-kort')).toBeNull();
    await visa(<GpsKallaKort {...grund()} />);
    expect(div.querySelector('#gps-kalla-kort')).not.toBeNull();
  });
  it('baudväljaren byter baud, portknappen väljer port, "Använd inbyggd GPS" kopplar bort', async () => {
    const p = grund(); await visa(<GpsKallaKort {...p} />);
    const sel = q('gps-baud') as HTMLSelectElement;
    expect(sel.value).toBe('auto'); expect(sel.options.length).toBe(5);
    await act(async () => { sel.value = '38400'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(p.bytGpsBaud).toHaveBeenCalledWith(38400);
    await act(async () => { sel.value = 'auto'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(p.bytGpsBaud).toHaveBeenLastCalledWith('auto');
    const knappar = Array.from(div.querySelectorAll('button')) as HTMLButtonElement[];
    await act(async () => { knappar.find((b) => b.textContent === 'Välj om port')!.click(); });
    expect(p.valjGpsPort).toHaveBeenCalledTimes(1);
    await act(async () => { knappar.find((b) => b.textContent === 'Använd inbyggd GPS')!.click(); });
    expect(p.kopplaBortGpsPort).toHaveBeenCalledTimes(1);
  });
  it('maskinvalet listar bara maskiner i drift och sparar valet (tomt = ingen)', async () => {
    const p = grund(); await visa(<GpsKallaKort {...p} />);
    const sel = Array.from(div.querySelectorAll('select')).find((s) => s.getAttribute('data-testid') !== 'gps-baud') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(['Ingen vald', 'H8E -26 · skördare']);
    await act(async () => { sel.value = ''; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(p.valjEnhetMaskin).toHaveBeenCalledWith(null);
  });
  it('texten säger vilken baudrate som gäller, fördröjd GPS och portfel', async () => {
    await visa(<GpsKallaKort {...grund({ gpsBaudVal: 9600, portFel: 'Porten upptagen', gpsFixFarsk: false, gpsFordrojdMs: 90_000 })} />);
    expect(q('gps-baud-info')?.textContent).toContain('porten öppnas med 9600 baud');
    expect(div.textContent).toContain('Porten upptagen');
    expect(div.textContent).toContain('fördröjd');
  });
  it('pågående portval stänger av knapparna och visar vilken baud som testas', async () => {
    await visa(<GpsKallaKort {...grund({ valjerPort: true, provarBaud: 38400 })} />);
    expect(div.textContent).toContain('Testar 38400 baud…');
    expect((q('gps-baud') as HTMLSelectElement).disabled).toBe(true);
  });
  it('"Installera på skrivbordet" bara när webbläsaren erbjuder och appen inte redan är installerad', async () => {
    await visa(<GpsKallaKort {...grund()} />); expect(div.textContent).not.toContain('Installera på skrivbordet');
    const p = grund({ installPromptFangad: true }); await visa(<GpsKallaKort {...p} />);
    const b = Array.from(div.querySelectorAll('button')).find((x) => x.textContent === 'Installera på skrivbordet')!;
    await act(async () => { b.click(); }); expect(p.installeraApp).toHaveBeenCalledTimes(1);
    await visa(<GpsKallaKort {...grund({ installPromptFangad: true, arStandalone: true })} />); expect(div.textContent).not.toContain('Installera på skrivbordet');
  });
});
