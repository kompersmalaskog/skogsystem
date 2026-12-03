// @vitest-environment jsdom
// Markägaren vill … monterat på riktigt: inmatningen (fyra tryck plus sökningen), kalendern och kraven på en trakt.
// TIDSKRAV_HTML=<fil> skriver panelens HTML (för mätning i Chromium).
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { writeFileSync } from 'node:fs';
import { TidskravInmatning, TidskravPanel, TidskravSektion } from './Tidskrav';
import type { Tidskrav } from '@/lib/tidskrav/tidskrav';
import { designCss } from '@/lib/design/tokens';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root | null = null; let el: HTMLDivElement;
const montera = async (n: React.ReactNode) => { el = document.createElement('div'); document.body.appendChild(el); rot = createRoot(el); await act(async () => { rot!.render(n); }); };
afterEach(() => { act(() => rot?.unmount()); el?.remove(); rot = null; document.body.innerHTML = ''; });

const IDAG = '2026-12-03';
const OBJEKT = [
  { id: 'o1', namn: 'Bondeskog AU 2026', markagare: 'Anna Berg', vo_nummer: '11280797', status: 'planerad', typ: 'gallring' },
  { id: 'o2', namn: 'Lidhem', markagare: 'Per Ek', vo_nummer: '11281000', status: 'planerad', typ: 'slutavverkning' },
];
const k = (p: Partial<Tidskrav>): Tidskrav => ({ id: 'k', objekt_id: null, markagare: null, plats_text: null, lat: null, lng: null, vad: 'gallring', nar_typ: 'manad', datum: '2026-12-01', anteckning: null, skapad_av: null, skapad_at: '2026-12-01T00:00:00Z', klar_at: null, ...p });

const knapp = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
const skriv = async (input: HTMLInputElement, v: string) => {
  const satt = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => { satt.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const tryck = async (b: Element | undefined | null) => { expect(b).toBeTruthy(); await act(async () => { (b as HTMLElement).click(); }); };

describe('inmatningen: högst fyra tryck plus sökningen', () => {
  it('sök "bond" → Bondeskog (Gallring förvalt ur trakten) · Feb 2027 · Spara = tre tryck', async () => {
    const sparat: unknown[] = []; let stangt = 0;
    await montera(<TidskravInmatning objekt={OBJEKT} krav={[]} idag={IDAG} onSpara={async (r) => { sparat.push(r); return null; }} onStang={() => { stangt += 1; }} />);
    const spara = knapp('Spara')!;
    expect(spara.disabled).toBe(true); // grå tills allt finns
    await skriv(document.querySelector('input')!, 'bond');
    let tryckt = 0;
    await tryck([...document.querySelectorAll('[data-tidskrav-traffar] button')].find((b) => b.textContent?.includes('Bondeskog'))); tryckt++;
    expect(knapp('Gallring')!.getAttribute('aria-checked')).toBe('true'); // trakten är en gallring
    await tryck(knapp('Feb 2027')); tryckt++;
    expect(knapp('Spara')!.disabled).toBe(false);
    if (process.env.TIDSKRAV_ARK_HTML) writeFileSync(process.env.TIDSKRAV_ARK_HTML, `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#000;font-family:-apple-system,system-ui,sans-serif}</style><style>${designCss}</style></head><body>${document.body.innerHTML}</body></html>`);
    await tryck(knapp('Spara')); tryckt++;
    expect(tryckt).toBe(3);
    expect(sparat).toEqual([{ objekt_id: 'o1', markagare: null, plats_text: null, vad: 'gallring', nar_typ: 'manad', datum: '2027-02-01', anteckning: null }]);
    expect(stangt).toBe(1);
  });
  it('ny markägare utan trakt: namnet och platsen sparas, Senast tar ett datum', async () => {
    const sparat: any[] = [];
    await montera(<TidskravInmatning objekt={OBJEKT} krav={[]} idag={IDAG} onSpara={async (r) => { sparat.push(r); return null; }} onStang={() => {}} />);
    await skriv(document.querySelector('input')!, 'Sven Ek');
    await tryck([...document.querySelectorAll('[data-tidskrav-traffar] button')].find((b) => b.textContent?.includes('+ Ny markägare: Sven Ek')));
    await skriv([...document.querySelectorAll('input')].find((i) => i.placeholder === 'By eller fastighet')!, 'Bjällerhult');
    await tryck(knapp('GROT'));
    await tryck(knapp('Senast'));
    await skriv(document.querySelector('input[type=date]') as HTMLInputElement, '2027-03-15');
    await tryck(knapp('Spara'));
    expect(sparat[0]).toMatchObject({ objekt_id: null, markagare: 'Sven Ek', plats_text: 'Bjällerhult', vad: 'grot', nar_typ: 'senast', datum: '2027-03-15' });
  });
  it('öppnat från en trakt: VAD förvalt ur typen, går att byta; när och Spara', async () => {
    const sparat: any[] = [];
    await montera(<TidskravInmatning objekt={OBJEKT} krav={[]} forval={{ id: 'o2', namn: 'Lidhem', typ: 'slutavverkning' }} idag={IDAG} onSpara={async (r) => { sparat.push(r); return null; }} onStang={() => {}} />);
    expect(document.querySelector('[data-tidskrav-traffar]')).toBeNull();
    expect(knapp('Ändra')).toBeUndefined();
    expect(knapp('Slutavverkning')!.getAttribute('aria-checked')).toBe('true');
    await tryck(knapp('GROT')); await tryck(knapp('Jan 2027')); await tryck(knapp('Spara'));
    expect(sparat[0]).toMatchObject({ objekt_id: 'o2', vad: 'grot', datum: '2027-01-01' });
  });
  it('ett fel vid sparning står kvar i arket, arket stängs inte', async () => {
    let stangt = 0;
    await montera(<TidskravInmatning objekt={OBJEKT} krav={[]} forval={{ id: 'o2', namn: 'Lidhem' }} idag={IDAG} onSpara={async () => 'Bara admin kan lägga in markägarens krav.'} onStang={() => { stangt += 1; }} />);
    await tryck(knapp('Energiklippning')); await tryck(knapp('Dec')); await tryck(knapp('Spara'));
    expect(document.querySelector('[role=alert]')?.textContent).toBe('Bara admin kan lägga in markägarens krav.');
    expect(stangt).toBe(0);
  });
});

describe('kalendern', () => {
  const KRAV = [
    k({ id: 'a', objekt_id: 'o1', vad: 'gallring', nar_typ: 'manad', datum: '2026-12-01' }),
    k({ id: 'b', markagare: 'Sven Ek', plats_text: 'Bjällerhult', vad: 'grot', nar_typ: 'senast', datum: '2026-12-02', anteckning: 'ska plantera v. 14' }),
    k({ id: 'c', objekt_id: 'o2', vad: 'slutavverkning', nar_typ: 'tidigast', datum: '2026-12-20' }),
  ];
  const trakt = (id: string) => (id === 'o1' ? { status: 'planerad', typ: 'gallring' } : id === 'o2' ? { status: 'planerad', typ: 'slutavverkning' } : null);
  const namn = (id: string) => OBJEKT.find((o) => o.id === id)?.namn ?? null;

  it('månaden: rött och orange syns i ord och prick; tryck öppnar kravet', async () => {
    const oppnade: string[] = [];
    await montera(<div style={{ position: 'relative', height: 900 }}><style>{designCss}</style>
      <TidskravPanel krav={KRAV} lasning="ok" trakt={trakt} traktNamn={namn} idag={IDAG} start={{ ar: 2026, man: 12 }} kanRedigera
        onNytt={() => {}} onOppnaKrav={(x) => oppnade.push(x.id)} onStang={() => {}} onForsok={() => {}} /></div>);
    const text = document.body.textContent!;
    expect(text).toContain('2 krav behöver dig');
    expect(text).toContain('December 2026');
    expect(text).toContain('Hela december');
    const rader = [...document.querySelectorAll('[data-tidskrav-rad]')];
    expect(rader.map((r) => r.getAttribute('data-tidskrav-rad'))).toEqual(['a', 'b', 'c']);
    expect(rader[0].textContent).toContain('Bondeskog AU 2026');
    expect(rader[0].textContent).toContain('Inte påbörjat · 28 dagar kvar');
    expect(rader[1].textContent).toContain('Sven Ek · Bjällerhult');
    expect(rader[1].textContent).toContain('Tiden gick ut 2 dec');
    expect(rader[1].textContent).toContain('ska plantera v. 14');
    expect(rader[2].textContent).toContain('Får börja 20 dec');
    // prickarna i kalendern: 2 dec rött (tiden gick ut), 20 dec ett tyst krav
    expect(document.querySelector('[aria-label="2 december · tiden har gått"]')).toBeTruthy();
    expect(document.querySelector('[aria-label="20 december · krav"]')).toBeTruthy();
    await tryck(rader[1].querySelector('button') ?? rader[1]);
    expect(oppnade).toEqual(['b']);
    if (process.env.TIDSKRAV_HTML) writeFileSync(process.env.TIDSKRAV_HTML, `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#000;font-family:-apple-system,system-ui,sans-serif}</style></head><body>${el.innerHTML}</body></html>`);
  });
  it('Lovat markägarna: knappen finns för alla som läser, och trycket öppnar listan', async () => {
    let a4 = 0;
    await montera(<TidskravPanel krav={KRAV} lasning="ok" trakt={trakt} traktNamn={namn} idag={IDAG} start={{ ar: 2026, man: 12 }} kanRedigera={false}
      onNytt={() => {}} onOppnaKrav={() => {}} onStang={() => {}} onForsok={() => {}} onLista={() => { a4 += 1; }} />);
    await tryck(document.querySelector('[data-tidskrav-lista]'));
    expect(a4).toBe(1);
  });
  it('tabellen saknas: säger det, aldrig "inga krav"; föraren får ingen +-knapp', async () => {
    await montera(<TidskravPanel krav={[]} lasning="saknas" trakt={trakt} traktNamn={namn} idag={IDAG} start={{ ar: 2026, man: 12 }} kanRedigera={false}
      onNytt={() => {}} onOppnaKrav={() => {}} onStang={() => {}} onForsok={() => {}} />);
    expect(document.body.textContent).toContain('inte aktiverade än');
    expect(document.body.textContent).not.toContain('Inga krav');
    expect(knapp('+ Markägare vill …')).toBeUndefined();
  });
});

describe('kraven på en trakt', () => {
  it('samma mening och läge som kalendern; föraren ser dem men kan inte lägga till', async () => {
    await montera(<TidskravSektion krav={[k({ id: 'a', objekt_id: 'o1' })]} trakt={{ status: 'planerad', typ: 'gallring' }} idag={IDAG} kanRedigera={false} onNytt={() => {}} onOppna={() => {}} />);
    expect(document.body.textContent).toContain('Gallring i december');
    expect(document.body.textContent).toContain('Inte påbörjat · 28 dagar kvar');
    expect(knapp('+ Lägg till')).toBeUndefined();
  });
  it('inga krav och förare: ingenting ritas', async () => {
    await montera(<TidskravSektion krav={[]} trakt={{}} idag={IDAG} kanRedigera={false} onNytt={() => {}} onOppna={() => {}} />);
    expect(el.innerHTML).toBe('');
  });
});
