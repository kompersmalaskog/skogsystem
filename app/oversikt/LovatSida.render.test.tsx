// @vitest-environment jsdom
// "Lovat markägarna" på skärmen: samma ordning som A4:n, och redigering i raden. LOVAT_HTML=<fil> skriver HTML:en (mätning i Chromium).
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { writeFileSync } from 'node:fs';
import { LovatSida } from './LovatSida';
import type { Tidskrav } from '@/lib/tidskrav/tidskrav';
import { designCss } from '@/lib/design/tokens';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root | null = null; let el: HTMLDivElement;
const montera = async (n: React.ReactNode) => { el = document.createElement('div'); document.body.appendChild(el); rot = createRoot(el); await act(async () => { rot!.render(n); }); };
afterEach(() => { act(() => rot?.unmount()); el?.remove(); rot = null; document.body.innerHTML = ''; });
const knapp = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
const tryck = async (b: Element | undefined | null) => { expect(b).toBeTruthy(); await act(async () => { (b as HTMLElement).click(); }); };

const IDAG = '2026-12-03';
const k = (p: Partial<Tidskrav>): Tidskrav => ({ id: 'k', objekt_id: null, markagare: null, plats_text: null, lat: null, lng: null, vad: 'gallring', nar_typ: 'manad', datum: '2026-12-01', anteckning: null, skapad_av: null, skapad_at: '2026-12-01T00:00:00Z', klar_at: null, ...p });
const KRAV = [
  k({ id: 'a', objekt_id: 'b', markagare: 'Anna Berg', vad: 'slutavverkning', nar_typ: 'senast', datum: '2026-12-15' }),
  k({ id: 'g', objekt_id: 'h', markagare: 'Lars Holm', vad: 'gallring', nar_typ: 'manad', datum: '2027-02-01', anteckning: 'ring innan' }),
  k({ id: 's', markagare: 'Sven Ek', plats_text: 'Bjällerhult', vad: 'grot', nar_typ: 'senast', datum: '2026-12-02' }),
];
const T: Record<string, any> = { b: { namn: 'Bondeskog', typ: 'slutavverkning', status: 'planerad' }, h: { namn: 'Hönshylte', typ: 'gallring', status: 'planerad', ar: 2027, manad: 3 } };
const underlag = { krav: KRAV, idag: IDAG, trakt: (id: string) => T[id] ?? null, traktNamn: (id: string) => T[id]?.namn ?? null, maskin: (id: string) => (id === 'b' ? 'Giant · nästa' : null) };
const OBJ = [{ id: 'b', namn: 'Bondeskog' }, { id: 'h', namn: 'Hönshylte' }];
const ingen = async () => null;

describe('Lovat markägarna', () => {
  it('samma ordning och ord som A4:n', async () => {
    await montera(<><style>{designCss}</style><LovatSida underlag={underlag} objekt={OBJ} kanRedigera onAndra={ingen} onKoppla={ingen} onBocka={ingen} onTaBort={ingen} onOppnaTrakt={() => {}} onMaskin={() => {}} onA4={() => {}} onNytt={() => {}} onStang={() => {}} /></>);
    expect(document.querySelector('[data-lovat-svar]')?.textContent).toBe('3 löften · 1 över tiden · 2 närmar sig');
    expect([...document.querySelectorAll('section h3')].map((h) => h.textContent)).toEqual(['Slutavverkning · December', 'Gallring · Februari 2027', 'GROT · December']);
    const bonde = document.querySelector('[data-lovat-rad="a"]')!.textContent!;
    expect(bonde).toContain('Senast 15 dec · Anna Berg');
    expect(document.querySelector('[data-lovat-maskin="a"]')!.textContent).toBe('Giant · nästa ›');
    expect(document.querySelector('[data-lovat-maskin="g"]')!.textContent).toBe('Ingen maskin – lägg i kö ›');
    expect(document.querySelector('[data-lovat-maskin="s"]')).toBeNull(); // ingen trakt än: inget att lägga i kö
    expect(document.querySelector('[data-lovat-rad="g"]')!.textContent).toContain('Planerad i mars 2027 – för sent');
    if (process.env.LOVAT_HTML) writeFileSync(process.env.LOVAT_HTML, `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#000;font-family:-apple-system,system-ui,sans-serif}</style></head><body>${document.body.innerHTML}</body></html>`);
  });
  it('tryck fäller ut raden; Spara grå tills något ändrats; ändringen skickas', async () => {
    const andrat: any[] = [];
    await montera(<LovatSida underlag={underlag} objekt={OBJ} kanRedigera onAndra={async (kr, p) => { andrat.push([kr.id, p]); return null; }} onKoppla={ingen} onBocka={ingen} onTaBort={ingen} onOppnaTrakt={() => {}} onA4={() => {}} onNytt={null} onStang={() => {}} />);
    await tryck(document.querySelector('[data-lovat-rad="a"]'));
    expect(document.querySelector('[data-lovat-utfalld="a"]')).toBeTruthy();
    expect(knapp('Spara')!.disabled).toBe(true);
    if (process.env.LOVAT_UT_HTML) writeFileSync(process.env.LOVAT_UT_HTML, `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#000;font-family:-apple-system,system-ui,sans-serif}</style><style>${designCss}</style></head><body>${document.body.innerHTML}</body></html>`);
    await tryck(knapp('Under månad')); await tryck(knapp('Jan 2027'));
    expect(knapp('Spara')!.disabled).toBe(false);
    await tryck(knapp('Spara'));
    expect(andrat).toEqual([['a', { vad: 'slutavverkning', nar_typ: 'manad', datum: '2027-01-01', anteckning: null }]]);
    expect(document.querySelector('[data-lovat-utfalld]')).toBeNull(); // sparat: raden fälls ihop
  });
  it('en månad utanför snabbvalen står kvar som val när raden öppnas', async () => {
    const lang = { ...underlag, krav: [k({ id: 'x', markagare: 'X', vad: 'gallring', nar_typ: 'manad', datum: '2027-09-01' })] };
    await montera(<LovatSida underlag={lang} objekt={OBJ} kanRedigera onAndra={ingen} onKoppla={ingen} onBocka={ingen} onTaBort={ingen} onOppnaTrakt={() => {}} onA4={() => {}} onNytt={null} onStang={() => {}} />);
    await tryck(document.querySelector('[data-lovat-rad="x"]'));
    expect(knapp('Sep 2027')?.getAttribute('aria-checked')).toBe('true');
  });
  it('fel vid sparning står kvar i raden', async () => {
    await montera(<LovatSida underlag={underlag} objekt={OBJ} kanRedigera onAndra={async () => 'Kunde inte spara. Kolla nätet och försök igen.'} onKoppla={ingen} onBocka={ingen} onTaBort={ingen} onOppnaTrakt={() => {}} onA4={() => {}} onNytt={null} onStang={() => {}} />);
    await tryck(document.querySelector('[data-lovat-rad="s"]')); await tryck(knapp('Gallring')); await tryck(knapp('Spara'));
    expect(document.querySelector('[role=alert]')?.textContent).toBe('Kunde inte spara. Kolla nätet och försök igen.');
    expect(document.querySelector('[data-lovat-utfalld="s"]')).toBeTruthy();
  });
  it('ta bort frågar först', async () => {
    const bort: string[] = [];
    await montera(<LovatSida underlag={underlag} objekt={OBJ} kanRedigera onAndra={ingen} onKoppla={ingen} onBocka={ingen} onTaBort={async (kr) => { bort.push(kr.id); return null; }} onOppnaTrakt={() => {}} onA4={() => {}} onNytt={null} onStang={() => {}} />);
    await tryck(document.querySelector('[data-lovat-rad="s"]')); await tryck(knapp('Ta bort'));
    expect(bort).toEqual([]);
    expect(document.body.textContent).toContain('Ta bort kravet?');
    await tryck(knapp('Ta bort'));
    expect(bort).toEqual(['s']);
  });
  it('maskinen: ett tryck öppnar trakten (där kön skrivs), raden fälls inte ut', async () => {
    const oppnade: string[] = [];
    await montera(<LovatSida underlag={underlag} objekt={OBJ} kanRedigera onAndra={ingen} onKoppla={ingen} onBocka={ingen} onTaBort={ingen} onOppnaTrakt={() => {}} onMaskin={(id) => oppnade.push(id)} onA4={() => {}} onNytt={null} onStang={() => {}} />);
    await tryck(document.querySelector('[data-lovat-maskin="g"]'));
    expect(oppnade).toEqual(['h']);
    expect(document.querySelector('[data-lovat-utfalld]')).toBeNull();
  });
  it('föraren läser samma sida men raden fälls inte ut', async () => {
    await montera(<LovatSida underlag={underlag} objekt={OBJ} kanRedigera={false} onAndra={ingen} onKoppla={ingen} onBocka={ingen} onTaBort={ingen} onOppnaTrakt={() => {}} onA4={() => {}} onNytt={null} onStang={() => {}} />);
    await tryck(document.querySelector('[data-lovat-rad="a"]'));
    expect(document.querySelector('[data-lovat-utfalld]')).toBeNull();
    expect(knapp('+ Markägare vill …')).toBeUndefined();
    expect(knapp('A4')).toBeTruthy();
    expect(document.querySelector('[data-lovat-maskin]')).toBeNull(); // föraren ser maskinen som text
    expect(document.body.textContent).toContain('Giant · nästa');
  });
});
