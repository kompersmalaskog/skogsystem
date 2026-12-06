// @vitest-environment jsdom
// Den delade uppföljningsmenyn: tre klickbara typ-kort som filtrerar listan,
// per-skotare-gruppering, grot-kortet (schablon) och avslutade. Vakt mot att
// korten blir döda rutor igen (de MÅSTE filtrera) och mot att grot försvinner.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import type { UppfoljningObjekt } from './lib/transform';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

let data: UppfoljningObjekt[] = [];
let lasfel: Error | null = null;
let aktivitet: any = undefined;
const forsokIgen = vi.fn();
vi.mock('./hooks/useUppfoljningList', async () => {
  const faktisk = await vi.importActual<typeof import('./hooks/useUppfoljningList')>('./hooks/useUppfoljningList');
  return { ...faktisk, useUppfoljningList: () => ({ objekt: data, aktivitet, loading: false, error: lasfel, forsokIgen }) };
});

import UppfoljningMeny from './UppfoljningMeny';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// Objekt med rimliga default — override det testet bryr sig om.
const obj = (over: Partial<UppfoljningObjekt>): UppfoljningObjekt => ({
  vo_nummer: 'VO1', namn: 'Objekt', typ: 'slutavverkning', agare: '', areal: 0,
  skordareModell: null, skordareStart: null, skordareSlut: null, skordareObjektId: null, skordareObjektIds: [],
  skordareModellMaskinId: null, volymSkordare: 1000, stammar: 0,
  skotareModell: null, skotareStart: null, skotareSlut: null, skotareObjektId: null, skotareObjektIds: [],
  skotareModellMaskinId: null, volymSkotare: 0, skotatArManuell: false, skotarG15Manuell: 0,
  sistaAvverkning: '2026-10-01', tilldeladSkotare: 'Elefant 26', antalLass: 1, dieselTotal: 0, dagar: null,
  status: 'pagaende', skordningAvslutad: false, skotningAvslutad: false, egenSkotning: false, grotSkotning: false,
  grotAnpassad: false, grotHamtad: null, skotareKalla: 'tilldelad', skotareAvvikelse: null, risskotningPagar: false,
  skordareLastDate: null, skotareLastDate: null, externSkotning: false, externForetag: '', externPrisTyp: 'm3',
  externPris: 0, externAntal: 0, maskiner: [], kvarPct: 0,
  ...over,
} as unknown as UppfoljningObjekt);

let rot: Root | null = null;
let be: HTMLElement | null = null;
beforeEach(() => { data = []; lasfel = null; aktivitet = undefined; forsokIgen.mockReset(); push.mockReset(); try { sessionStorage.clear(); } catch {} });
afterEach(() => { act(() => { rot?.unmount(); }); be?.remove(); rot = null; be = null; });

async function montera() {
  be = document.createElement('div'); document.body.appendChild(be);
  rot = createRoot(be);
  await act(async () => { rot!.render(<UppfoljningMeny />); });
}
const text = () => be!.textContent || '';
const knappMedText = (t: string) => Array.from(be!.querySelectorAll('button')).find(b => (b.textContent || '').includes(t));
async function klick(el: Element) { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); }

describe('UppfoljningMeny', () => {
  it('visar titel, tre typ-kort och per-skotare-gruppen', async () => {
    data = [
      obj({ vo_nummer: 'A', namn: 'Slutavv Ett', typ: 'slutavverkning', volymSkordare: 1000, volymSkotare: 200, tilldeladSkotare: 'Elefant 26' }),
      obj({ vo_nummer: 'B', namn: 'Gallring Ett', typ: 'gallring', volymSkordare: 100, volymSkotare: 35, tilldeladSkotare: '810E' }),
    ];
    await montera();
    expect(text()).toContain('Uppföljning');
    expect(knappMedText('Slutavv.')).toBeTruthy();
    expect(knappMedText('Gallring')).toBeTruthy();
    expect(knappMedText('Grot')).toBeTruthy();
    expect(text()).toContain('Elefant 26');
    expect(text()).toContain('Slutavv Ett');
    expect(text()).toContain('Gallring Ett');
  });

  it('typ-kortet FILTRERAR listan (inte en död ruta)', async () => {
    data = [
      obj({ vo_nummer: 'A', namn: 'Slutavv Ett', typ: 'slutavverkning', volymSkordare: 1000, volymSkotare: 200 }),
      obj({ vo_nummer: 'B', namn: 'Gallring Ett', typ: 'gallring', volymSkordare: 100, volymSkotare: 35 }),
    ];
    await montera();
    expect(text()).toContain('Gallring Ett');
    await klick(knappMedText('Slutavv.')!);
    // Efter filter på slutavverkning: gallringsobjektet är borta ur listan.
    expect(text()).toContain('Slutavv Ett');
    expect(text()).not.toContain('Gallring Ett');
    expect(text()).toContain('Visa alla typer');
  });

  it('färdigskördat men oskotat objekt visar liggetid, INTE "skördas ännu"', async () => {
    // Edestad/Bondeskog-fallet: skördningen är klar (skordning_avslutad satt) men
    // skördaren lämnade en fil de senaste dagarna, så den gamla proxyn (fil senaste
    // 7 dagarna) kallade det "skördas ännu". Nu landar det i oskotat = liggetid.
    const idag = new Date().toISOString().slice(0, 10);
    const treDgrSedan = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
    data = [obj({
      vo_nummer: 'E', namn: 'Edestad Fardig', typ: 'slutavverkning',
      skordningAvslutad: true, skotningAvslutad: false,
      skordareLastDate: idag, sistaAvverkning: treDgrSedan,
      antalLass: 1, volymSkordare: 1000, volymSkotare: 200,
    })];
    await montera();
    expect(text()).toContain('Edestad Fardig');
    expect(text()).toContain('Skördning klar');  // en rad: klar + liggetid
    expect(text()).toContain('legat');
    expect(text()).not.toMatch(/Skördare .* senast här/); // ingen dubbel skördarrad
    expect(text()).not.toContain('skördas ännu');
  });

  it('KONTROLL: en trakt som faktiskt skördas visar fortfarande "skördas ännu"', async () => {
    // Fixen tar INTE bort "skördas ännu" i stort — bara när skördningen är klar.
    const idag = new Date().toISOString().slice(0, 10);
    data = [obj({
      vo_nummer: 'L', namn: 'Lidhem Pagar', typ: 'slutavverkning',
      skordningAvslutad: false, skotningAvslutad: false, skordareLastDate: idag,
    })];
    await montera();
    expect(text()).toContain('skördas ännu');
  });

  it('grot-kortet visar schablon och filtrerar till ris-listan', async () => {
    data = [
      obj({ vo_nummer: 'A', namn: 'Slutavv Ett', typ: 'slutavverkning', volymSkordare: 1000, volymSkotare: 200 }),
      obj({ vo_nummer: 'G', namn: 'Grotobjekt', typ: 'slutavverkning', volymSkordare: 1000, grotAnpassad: true, grotHamtad: null }),
    ];
    await montera();
    // Grot-kortet syns (schablon ≈ 350 vid 0,35 × 1000) och är märkt schablon.
    expect(text()).toContain('schablon');
    await klick(knappMedText('Grot')!);
    expect(text()).toContain('Ris att skota');
    expect(text()).toContain('Grotobjekt');
  });

  it('ris att skota: kvar, skotas nu med riktiga lass, och hämtat bakom en rad', async () => {
    const idag = new Date().toISOString().slice(0, 10);
    data = [
      obj({ vo_nummer: 'K', namn: 'Kvarhygget', grotAnpassad: true }),
      obj({ vo_nummer: 'S', namn: 'Skotashygget', grotAnpassad: true, risSkotatM3: 123 }),
      obj({ vo_nummer: 'D', namn: 'Delathygget', grotAnpassad: true, risSkotatM3: 200, risDelas: true }),
      obj({ vo_nummer: 'H', namn: 'Hamtathygget', grotAnpassad: true, grotHamtad: idag, risSkotatM3: 300 }),
      obj({ vo_nummer: 'G', namn: 'Gammalthygget', grotAnpassad: true, grotHamtad: '2025-01-01' }),
    ];
    await montera();
    // Kortet räknar bara det som är kvar: 350 + (350 − 123) + 350 (delat: lassen går inte att dela) = 927.
    expect(knappMedText('Grot')!.textContent).toContain('927');
    await klick(knappMedText('Grot')!);
    expect(text()).toContain('Kvarhygget');
    expect(text()).toContain('Ris kvar');
    expect(text()).toContain('Skotas nu');
    expect(text()).toContain('123m³ hämtat');
    expect(text()).toContain('m³ hela risjobbet');
    // Hämtat ligger hopfällt; gammalt hämtat visas inte alls.
    expect(text()).not.toContain('Hamtathygget');
    expect(text()).not.toContain('Gammalthygget');
    await klick(knappMedText('Hämtat senaste')!);
    expect(text()).toContain('Hamtathygget');
    expect(text()).toContain('300m³ hämtat');
    expect(text()).not.toContain('Gammalthygget');
  });

  it('Ligger i skogen: kortet visar det som legat längst och öppnar den egna sidan', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T17:00:00Z'));
    try {
      data = [
        obj({ vo_nummer: 'A', namn: 'Arvidstorp', typ: 'slutavverkning', volymSkordare: 628, volymSkotare: 440, sistaAvverkning: '2026-11-02', skordningAvslutad: true, tilldeladSkotare: 'Elefant 26' }),
        obj({ vo_nummer: 'B', namn: 'Britteberg', typ: 'slutavverkning', volymSkordare: 673, volymSkotare: 0, antalLass: 0, sistaAvverkning: '2026-11-10', skordningAvslutad: true, tilldeladSkotare: 'Wisent' }),
        obj({ vo_nummer: 'G', namn: 'Gallring Kör', typ: 'gallring', volymSkordare: 300, volymSkotare: 0, antalLass: 0, sistaAvverkning: '2026-11-21', skordareLastDate: '2026-11-21', tilldeladSkotare: '810E' }),
      ];
      await montera();
      const kort = be!.querySelector('[data-skogen-kort]')!;
      expect(kort.textContent).toContain('3 trakter');
      expect(kort.textContent).toContain('19');
      await klick(kort);
      expect(push).toHaveBeenCalledWith('/uppfoljning/i-skogen');
      // Ingen lista i menyn: samma sak står inte på två ställen.
      expect(text()).not.toContain('Väntar på skotare');
      expect(text()).toContain('Per skotare');
    } finally {
      vi.useRealTimers();
    }
  });

  it("ett gammalt sparat läge 'skogen' ger vanliga menyn", async () => {
    sessionStorage.setItem('uppfoljning:vald', JSON.stringify('skogen'));
    data = [obj({ vo_nummer: 'A', namn: 'Arvidstorp', tilldeladSkotare: 'Elefant 26' })];
    await montera();
    expect(text()).toContain('Per skotare');
  });

  it('läsfel: säger det och har Försök igen som läser om', async () => {
    lasfel = new Error('nät');
    await montera();
    expect(text()).toContain('Kunde inte läsa objekten');
    const k = knappMedText('Försök igen');
    expect(k).toBeTruthy();
    await klick(k!);
    expect(forsokIgen).toHaveBeenCalledTimes(1);
  });

  it('avvikande skotare står i ord, inte som teknisk text', async () => {
    data = [obj({ vo_nummer: 'A', namn: 'Trakten', skotareAvvikelse: { lass: 'Wisent', tilldelad: 'Elefant 26' } } as any)];
    await montera();
    expect(text()).toContain('Skotad av Wisent · tilldelad Elefant 26');
    expect(text()).not.toContain('Lass:');
  });

  it('vem är var: skotaren kör någon annanstans, skördaren står på trakten', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z')); // måndag
    try {
      data = [obj({
        vo_nummer: 'S', namn: 'Söftesmåla', tilldeladSkotare: '810E', tilldeladSkotareId: 'JD810',
        skotareObjektIds: ['softe'], volymSkotare: 0, antalLass: 0,
        skordarePaTrakt: { namn: 'Giant', datum: '2026-12-04' },
      } as any)];
      aktivitet = { skotare: new Map([['JD810', { datum: '2026-12-04', objektId: 'lidhem' }]]), objektNamn: new Map([['lidhem', 'Lidhem']]) };
      await montera();
      expect(text()).toContain('Kör Lidhem · 4 dec');
      expect(text()).toContain('Skördare Giant · 4 dec');
      expect(be!.querySelector('[data-skotare-status="kor"]')).toBeTruthy();
      expect(be!.querySelector('[data-vem="nu"]')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('vem är var: skotare utan lass på flera arbetsdagar varnar', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    try {
      data = [obj({ vo_nummer: 'S', namn: 'Söftesmåla', tilldeladSkotare: '810E', tilldeladSkotareId: 'JD810', skotareObjektIds: ['softe'] } as any)];
      aktivitet = { skotare: new Map([['JD810', { datum: '2026-11-20', objektId: null }]]), objektNamn: new Map() };
      await montera();
      expect(text()).toContain('Ingen körning sedan 20 nov');
      expect(be!.querySelector('[data-skotare-status="varning"]')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
