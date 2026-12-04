// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { MiniRad, MiniVarning, MiniStorVy, MiniIngenPosition, MiniLarm, MINI_LARM_RAD_HOJD } from './MiniDelar';
import type { LarmKort, LarmNasta } from '@/lib/larm/larm';
import { VARN_FARG } from '@/lib/minikarta/varning';
import { LarmAvstandContext } from '@/lib/larm/avstandSteg';
import { skapaGpsLive } from '@/lib/gpsLive';

let rot: ReturnType<typeof createRoot> | null = null;
let el: HTMLDivElement | null = null;
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; el = document.createElement('div'); document.body.appendChild(el); });
afterEach(() => { act(() => { rot?.unmount(); }); el?.remove(); rot = null; el = null; });
const montera = async (n: React.ReactNode) => { rot = createRoot(el!); await act(async () => { rot!.render(<>{n}</>); }); };
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

const hexTillRgb = (h: string) => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`; };
const vy = (antal: number, krav: number | null, status: any = 'ok', nu?: number) => ({ antal, krav, status, nu });

describe('MiniRad — det enda som inte är karta', () => {
  it('visar bara de två räknarna (3/8 · 8/26), inget objektnamn och inget annat', async () => {
    await montera(<MiniRad hogstubbar={vy(3, 8)} evighetstrad={vy(8, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} kartaStora={false} onVaxlaKarta={() => {}} angra={null} />);
    expect(q('mini-hogstubbe')!.textContent).toContain('3/8');
    expect(q('mini-evighetstrad')!.textContent).toContain('8/26');
    expect(q('mini-rad')!.querySelectorAll('button')).toHaveLength(3);   // två räknare + kartknappen
  });
  it('tryck på ikonen sätter ut en (rätt callback), och träffytorna är minst 44 px', async () => {
    const rader: string[] = [];
    await montera(<MiniRad hogstubbar={vy(0, null)} evighetstrad={vy(0, null)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => rader.push('h')} onEvighetstrad={() => rader.push('e')} kartaStora={false} onVaxlaKarta={() => {}} angra={null} />);
    await act(async () => { q('mini-hogstubbe')!.click(); q('mini-evighetstrad')!.click(); });
    expect(rader).toEqual(['h', 'e']);
    expect(q('mini-hogstubbe')!.style.height).toBe('48px');
  });
  it('orange när något borde stå fler ("· 2 nu"), grön ✓ när det är uppfyllt', async () => {
    await montera(<MiniRad hogstubbar={vy(1, 8, 'efter', 2)} evighetstrad={vy(26, 26, 'uppfyllt')} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} kartaStora={false} onVaxlaKarta={() => {}} angra={null} />);
    expect(q('mini-hogstubbe')!.textContent).toContain('2 nu');
    expect(q('mini-evighetstrad')!.textContent).toContain('✓');
  });
  it('kvittot visar texten och Ångra (bara när det går att ångra)', async () => {
    const rader: string[] = [];
    await montera(<MiniRad hogstubbar={vy(1, 8)} evighetstrad={vy(0, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} kartaStora={false} onVaxlaKarta={() => {}} angra={{ text: 'Högstubbe satt', ton: 'ok', onAngra: () => rader.push('angra') }} />);
    expect(q('mini-kvitto')!.textContent).toContain('Högstubbe satt');
    await act(async () => { q('mini-angra')!.click(); });
    expect(rader).toEqual(['angra']);
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<MiniRad hogstubbar={vy(0, 8)} evighetstrad={vy(0, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} kartaStora={false} onVaxlaKarta={() => {}} angra={{ text: 'Ingen position än', ton: 'fel' }} />);
    expect(q('mini-angra')).toBeNull();
  });
});

describe('MiniRad — knappen Stora kartan / Visa karta', () => {
  const rad = (stora: boolean, f: () => void) => <MiniRad hogstubbar={vy(3, 8)} evighetstrad={vy(8, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} kartaStora={stora} onVaxlaKarta={f} angra={null} />;
  it('sist på raden, en ikon utan text, minst 44 px, och ett tryck anropar växlingen en gång', async () => {
    let n = 0;
    await montera(rad(false, () => { n++; }));
    const k = q('mini-karta-knapp')!;
    expect(k.getAttribute('aria-label')).toBe('Stora kartan');
    expect(k.getAttribute('data-lage')).toBe('mini');
    expect(k.textContent).toBe('');                               // ingen text, bara ikonen
    expect(k.querySelector('svg')).not.toBeNull();
    expect(parseInt(k.style.width, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(k.style.height, 10)).toBeGreaterThanOrEqual(44);
    const knappar = Array.from(q('mini-rad')!.querySelectorAll('button'));
    expect(knappar[knappar.length - 1]).toBe(k);                  // längst till höger, efter evighetsträden
    await act(async () => { k.click(); });
    expect(n).toBe(1);
  });
  it('tomrum och en tydlig avskiljare mellan Evighetsträd och kartknappen — så ett missat tryck inte sätter ut ett träd', async () => {
    await montera(rad(false, () => {}));
    const luft = q('mini-karta-luft')!, avskilj = q('mini-karta-avskiljare')!;
    expect(parseInt(luft.style.width, 10)).toBeGreaterThanOrEqual(16);
    expect(parseInt(avskilj.style.width, 10)).toBeGreaterThanOrEqual(2);
    const barn = Array.from(q('mini-rad')!.firstElementChild!.children);
    const i = barn.indexOf(q('mini-evighetstrad')!);
    expect(barn.slice(i + 1, i + 4)).toEqual([luft, avskilj, q('mini-karta-knapp')!]);
  });
  it('kartan i stora fönstret: minifönstret visar BARA knappen "Visa karta" — inga räknare, ingen avskiljare, inget kvitto — och knappen fyller hela ytan', async () => {
    let n = 0;
    await montera(<MiniRad hogstubbar={vy(3, 8)} evighetstrad={vy(8, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} kartaStora onVaxlaKarta={() => { n++; }} angra={{ text: 'Högstubbe satt', ton: 'ok', onAngra: () => {} }} />);
    const k = q('mini-karta-knapp')!;
    expect(k.getAttribute('aria-label')).toBe('Visa karta');
    expect(k.getAttribute('data-lage')).toBe('stora');
    expect(k.textContent).toBe('');
    expect(q('mini-rad')!.querySelectorAll('button')).toHaveLength(1);
    expect(q('mini-hogstubbe')).toBeNull(); expect(q('mini-evighetstrad')).toBeNull(); expect(q('mini-kvitto')).toBeNull(); expect(q('mini-karta-avskiljare')).toBeNull();
    expect(k.style.width).toBe('100%'); expect(k.style.height).toBe('100%');
    await act(async () => { k.click(); });
    expect(n).toBe(1);
  });
  it('trycket på räknarna sätter fortfarande bara ut ett träd — aldrig kartknappens växling', async () => {
    const r: string[] = [];
    await montera(<MiniRad hogstubbar={vy(0, 8)} evighetstrad={vy(0, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => r.push('h')} onEvighetstrad={() => r.push('e')} kartaStora={false} onVaxlaKarta={() => r.push('karta')} angra={null} />);
    await act(async () => { q('mini-evighetstrad')!.click(); });
    expect(r).toEqual(['e']);
  });
});

describe('MiniVarning — kanten, inget ljud, ingen ruta', () => {
  it('ritar inget utan händelse', async () => {
    await montera(<MiniVarning handelse={null} nyckel={0} onSlut={() => {}} />);
    expect(document.querySelector('[data-mini-varning]')).toBeNull();
  });
  it('färgen är symbolens och styrkan följer vikten: kultur två pulser, hänsyn en mjuk, gräns en svag (smalast), alla utan ram som stannar', async () => {
    const stil = async (typ: any, niva: 1 | 2) => {
      act(() => { rot?.unmount(); }); rot = null;
      await montera(<MiniVarning handelse={{ id: 'a', typ, niva, farg: VARN_FARG[typ as keyof typeof VARN_FARG], text: null }} nyckel={Math.random()} onSlut={() => {}} />);
      const e = document.querySelector('[data-mini-varning]') as HTMLElement;
      expect(e.style.pointerEvents).toBe('none'); expect(e.getAttribute('aria-hidden')).toBe('true');
      return { tjock: parseInt(e.style.border), anim: e.style.animation, farg: e.style.borderColor };
    };
    const kultur = await stil('kultur', 1), hansyn = await stil('hansyn', 1), grans = await stil('grans', 1);
    expect(kultur.anim).toMatch(/miniPulsTva.*\b2\b/);       // två gånger
    expect(hansyn.anim).toMatch(/miniPulsMjuk.*\b1\b/);      // en
    expect(grans.anim).toMatch(/miniPulsSvag.*\b1\b/);       // en, svagast
    expect(grans.tjock).toBeLessThan(hansyn.tjock); expect(hansyn.tjock).toBeLessThanOrEqual(kultur.tjock);
    for (const x of [kultur, hansyn, grans]) expect(x.anim).not.toMatch(/infinite/);   // ingen ram som stannar kvar
  });
  it('faran: tydlig puls i ca 10 s (ändligt antal, inte infinite) och sedan en FAST röd kant som ligger kvar medan faraPagar; ingen annan sort gör det', async () => {
    await montera(<MiniVarning handelse={null} nyckel={0} onSlut={() => {}} faraPagar />);
    const fast = document.querySelector('[data-mini-varning-pagar]') as HTMLElement;
    const puls = document.querySelector('[data-mini-varning-puls]') as HTMLElement;
    expect(fast.style.animation).toBe('');                                   // fast: ingen blinkning
    expect(parseInt(fast.style.border)).toBe(4); expect(fast.style.pointerEvents).toBe('none');
    expect(fast.style.borderColor.replace(/\s/g, '')).toBe(hexTillRgb(VARN_FARG.fara));
    expect(puls.style.animation).not.toMatch(/infinite/);
    const m = puls.style.animation.match(/miniPulsFara ([\d.]+)s .* (\d+) forwards/)!;
    expect(parseFloat(m[1]) * parseInt(m[2])).toBeGreaterThanOrEqual(9); expect(parseFloat(m[1]) * parseInt(m[2])).toBeLessThanOrEqual(11);   // ca 10 s
    expect(puls.style.pointerEvents).toBe('none');
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<MiniVarning handelse={null} nyckel={0} onSlut={() => {}} faraPagar={false} />);
    expect(document.querySelector('[data-mini-varning-pagar]')).toBeNull(); expect(document.querySelector('[data-mini-varning-puls]')).toBeNull();
    for (const typ of ['kultur', 'hansyn', 'grans'] as const) {
      act(() => { rot?.unmount(); }); rot = null;
      await montera(<MiniVarning handelse={{ id: 'a', typ, niva: 1, farg: VARN_FARG[typ], text: null }} nyckel={1} onSlut={() => {}} />);
      expect((document.querySelector('[data-mini-varning]') as HTMLElement).style.animation).not.toMatch(/infinite/);
    }
  });
  it('tar bort sig själv när animationen är klar (ingen timer)', async () => {
    const slut = vi.fn();
    await montera(<MiniVarning handelse={{ id: 'a', typ: 'kultur', niva: 1, farg: VARN_FARG.kultur, text: null }} nyckel={3} onSlut={slut} />);
    const e = document.querySelector('[data-mini-varning]') as HTMLElement;
    await act(async () => { for (const n of ['animationend', 'webkitAnimationEnd']) e.dispatchEvent(new Event(n, { bubbles: true })); });
    expect(slut).toHaveBeenCalled();
  });
});

describe('MiniStorVy — stora vyn medan kartan ligger i minifönstret', () => {
  it('lugnt besked och EN knapp som flyttar kartan hit; träffytan minst 44 px', async () => {
    let n = 0;
    await montera(<MiniStorVy onTillbaka={() => { n++; }} />);
    expect(q('mini-stor-vy')!.textContent).toContain('Kartan visas i minifönstret');
    const knapp = q('mini-ta-tillbaka')!;
    expect(knapp.textContent).toBe('Ta tillbaka kartan');
    expect(q('mini-stor-vy')!.querySelectorAll('button')).toHaveLength(1);
    expect(parseInt(knapp.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    await act(async () => { knapp.click(); });
    expect(n).toBe(1);
  });
});

describe('MiniIngenPosition', () => {
  it('diskret rad, ingen knapp, tar inga tryck', async () => {
    await montera(<MiniIngenPosition />);
    expect(q('mini-ingen-position')!.textContent).toBe('Ingen position');
    expect(q('mini-ingen-position')!.style.pointerEvents).toBe('none');
    expect(q('mini-ingen-position')!.querySelectorAll('button')).toHaveLength(0);
  });
});


describe('MiniLarm — närhetslarmet i minifönstret (samma larm som stora kartan)', () => {
  const kort = (p: Partial<LarmKort> = {}): LarmKort => ({
    id: 'a', kalla: 'symbol', typ: 'culturemonument', grupp: 'kultur', farg: '#B5651D', namn: 'Fornlämning (RAÄ)', text: null,
    kommentar: 'Martin: Se upp för stenen! Den är lös.', kommentarer: ['Martin: Se upp för stenen! Den är lös.', 'Joacim: Äldre'], avstandM: 23, bearing: 0, pulserar: false, forbjuden: false, okvitterad: true, ...p,
  });
  const fler = (n: number): LarmNasta[] => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, kalla: 'symbol', grupp: 'fara', farg: '#FF453A', namn: `N${i}`, text: null, kommentar: null, avstandM: 30 }) as LarmNasta);
  const rita = (p: { kort?: LarmKort | null; fler?: LarmNasta[]; kanSett?: boolean; onSett?: () => void; onVisa?: (n: string) => void } = {}) =>
    montera(<MiniLarm kort={'kort' in p ? p.kort! : kort()} fler={p.fler ?? []} riktning="rakt fram" roll="skordare" kanSett={p.kanSett ?? true} onSett={p.onSett ?? (() => {})} onVisaMalbild={p.onVisa ?? (() => {})} />);

  it('smal rad: symbol, namn, avstånd, första meningen av kommentaren och Sett', async () => {
    await rita();
    expect(q('mini-larm-rad')!.textContent).toContain('Fornlämning (RAÄ)');
    expect(q('mini-larm-meter')!.textContent).toBe('25 m');   // stegat som stora kortet: 5-tal över 20 m (lib/larm/avstandSteg)
    expect(q('mini-larm-kommentar')!.textContent).toBe('Martin: Se upp för stenen!');
    expect(q('mini-larm-sett')).not.toBeNull();
  });
  it('LIVE-AVSTÅND: meterna i minirad följer positionen (förut stod kortets första värde kvar när maskinen närmade sig)', async () => {
    const gps = skapaGpsLive(); let d = 25;
    await montera(<LarmAvstandContext.Provider value={{ gps, hamta: () => d }}><MiniLarm kort={kort({ avstandM: 25 })} fler={[]} riktning="rakt fram" roll="skordare" kanSett onSett={() => {}} onVisaMalbild={() => {}} /></LarmAvstandContext.Provider>);
    expect(q('mini-larm-meter')!.textContent).toBe('25 m');
    d = 4; await act(async () => { gps.satt({ pos: { lat: 56.3, lon: 14.47 }, fixAt: Date.now() } as any); });
    expect(q('mini-larm-meter')!.textContent).toBe('4 m');
  });
  it('raden är en remsa (inte kartan): fast höjd, absolut längst ner', async () => {
    await rita();
    const r = q('mini-larm-rad')!;
    expect(r.style.position).toBe('absolute'); expect(r.style.bottom).toBe('4px'); expect(r.style.minHeight).toBe(`${MINI_LARM_RAD_HOJD}px`);
  });
  it('"+2 till" när fler larm finns; ingen sådan text annars', async () => {
    await rita({ fler: fler(2) });
    expect(q('mini-larm-fler')!.textContent).toBe('+2 till');
    await rita({ fler: [] });
    expect(q('mini-larm-fler')).toBeNull();
  });
  it('ingen kommentar: ingen kommentarrad. En yta (inget avstånd): ingen meter', async () => {
    await rita({ kort: kort({ kommentar: null, kommentarer: [], kalla: 'yta', avstandM: null }) });
    expect(q('mini-larm-kommentar')).toBeNull(); expect(q('mini-larm-meter')).toBeNull();
  });
  it('inget larm: ingenting ritas', async () => {
    await rita({ kort: null });
    expect(q('mini-larm-rad')).toBeNull();
  });
  it('Sett: anropar onSett och raden försvinner (ett tryck på knappen öppnar inte kortet)', async () => {
    const rader: string[] = [];
    await rita({ onSett: () => rader.push('sett') });
    await act(async () => { q('mini-larm-sett')!.click(); });
    expect(rader).toEqual(['sett']);
    expect(q('mini-larm-rad')).toBeNull(); expect(q('mini-larm-oppen')).toBeNull();
  });
  it('utan Sett-rätt (Röd fara, eller det som väntar på Sett är ett annat): ingen Sett-knapp', async () => {
    await rita({ kanSett: false });
    expect(q('mini-larm-sett')).toBeNull();
  });
  it('Sett-knappen är minst 44 px hög', async () => {
    await rita();
    expect(parseInt(q('mini-larm-sett')!.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
  it('tryck på raden öppnar hela larmkortet med ALL kommentartext, fler kommentarer och Stäng', async () => {
    await rita();
    await act(async () => { q('mini-larm-rad')!.click(); });
    expect(q('mini-larm-oppen')).not.toBeNull();
    expect(q('larm-kommentar')!.textContent).toBe('Martin: Se upp för stenen! Den är lös.');
    expect(q('larm-fler-kommentarer')!.textContent).toBe('1 fler kommentar ›');
    await act(async () => { q('mini-larm-stang')!.click(); });
    expect(q('mini-larm-oppen')).toBeNull();
    expect(q('mini-larm-rad')).not.toBeNull();   // raden tillbaka (larmet är inte kvitterat)
  });
  it('målbilden i det uppfällda kortet: Visa skickar sorten (samma blad som stora kartan)', async () => {
    const visade: string[] = [];
    await rita({ onVisa: (n) => visade.push(n) });
    await act(async () => { q('mini-larm-rad')!.click(); });
    await act(async () => { q('larm-malbild-visa')!.click(); });
    expect(visade).toEqual(['kulturlamning']);
  });
  it('Sett i det uppfällda kortet stänger både kortet och raden', async () => {
    const rader: string[] = [];
    await rita({ onSett: () => rader.push('sett') });
    await act(async () => { q('mini-larm-rad')!.click(); });
    await act(async () => { q('mini-larm-oppen-sett')!.click(); });
    expect(rader).toEqual(['sett']); expect(q('mini-larm-oppen')).toBeNull(); expect(q('mini-larm-rad')).toBeNull();
  });
  it('ett nytt larm efter Sett visas (raden är dold bara för det kvitterade larmet)', async () => {
    rot = createRoot(el!);
    const props = (k: LarmKort) => <MiniLarm kort={k} fler={[]} riktning={null} roll={null} kanSett onSett={() => {}} onVisaMalbild={() => {}} />;
    await act(async () => { rot!.render(props(kort({ id: 'a' }))); });
    await act(async () => { q('mini-larm-sett')!.click(); });
    expect(q('mini-larm-rad')).toBeNull();
    await act(async () => { rot!.render(props(kort({ id: 'b', namn: 'Hänsyn 4' }))); });
    expect(q('mini-larm-namn')!.textContent).toBe('Hänsyn 4');
  });
  it('larmet försvinner (man har passerat): uppfällt kort stängs och raden är borta', async () => {
    rot = createRoot(el!);
    await act(async () => { rot!.render(<MiniLarm kort={kort()} fler={[]} riktning={null} roll={null} kanSett onSett={() => {}} onVisaMalbild={() => {}} />); });
    await act(async () => { q('mini-larm-rad')!.click(); });
    await act(async () => { rot!.render(<MiniLarm kort={null} fler={[]} riktning={null} roll={null} kanSett onSett={() => {}} onVisaMalbild={() => {}} />); });
    expect(q('mini-larm-oppen')).toBeNull(); expect(q('mini-larm-rad')).toBeNull();
  });
});
