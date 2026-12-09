// @vitest-environment jsdom
// Det som tillkom efter Fordon.render.test.tsx (som är orört): etiketten över huvudtalet, körförbud i text och
// vinterhjulsfälten i fordonsarket (bara bil, lastbil och släp; "inget valt" = ej angivet, aldrig false).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/kontroller' }));

import FordonLista from './FordonLista';
import FordonSida from './FordonSida';

function k(id: string, typ: string, nasta_forfall: string | null) {
  return { id, typ, aktiv: true, nasta_forfall, intervall_manader: 12, intervall_timmar: null, intervall_km: null, senast_utford: null, senast_matarstallning: null, nasta_matarvarde: null };
}
const RESURSER = [
  { id: 'volvo', namn: 'Volvo FH', typ: 'lastbil', regnr: 'ABC123', marke: null, modell: null, arsmodell: null, matarstallning: null, anteckning: null,
    har_vinterhjul: null, hjul_forvaring: 'Maskinhallen', kontroll: [k('k1', 'besiktning', '2026-10-25')] },
  { id: 'wisent', namn: 'Wisent', typ: 'maskin', regnr: null, marke: null, modell: null, arsmodell: null, matarstallning: null, anteckning: null, kontroll: [] },
];

let anrop: { url: string; metod: string; body: any }[] = [];
const svara = (data: any, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(data) } as Response);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 6, 12, 0, 0));
  anrop = [];
  (globalThis as any).fetch = vi.fn((url: string, init?: RequestInit) => {
    const metod = init?.method ?? 'GET';
    anrop.push({ url, metod, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url === '/api/resurs' && metod === 'GET') return svara({ ok: true, resurs: RESURSER });
    const m = url.match(/^\/api\/resurs\/(\w+)$/);
    if (m) return svara({ ok: true, resurs: RESURSER.find(r => r.id === m[1]) });
    if (url.startsWith('/api/handelse?')) return svara({ ok: true, forslag: [], handelser: [] });
    return svara({ ok: false, error: 'okänd' }, 404);
  });
});

let container: HTMLDivElement;
let root: Root;
afterEach(() => { act(() => root?.unmount()); container?.remove(); vi.useRealTimers(); });

async function vanta() { for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve(); }); }
async function montera(el: JSX.Element) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { root = createRoot(container); root.render(el); });
  await vanta();
}
const text = () => document.body.textContent ?? '';
async function klicka(el: Element | null | undefined) {
  if (!el) throw new Error('Hittade inget att trycka på');
  await act(async () => { (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await vanta();
}
async function skriv(input: HTMLInputElement, varde: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, varde);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('Listan', () => {
  it('etiketten "Att göra" står över huvudtalet, och en passerad besiktning säger körförbud', async () => {
    await montera(<FordonLista kanRedigera />);
    const tal = container.querySelector('[data-testid="fordon-tal"]')!;
    expect(tal.firstElementChild?.textContent).toBe('Att göra');
    expect(text()).toContain('Försenad');
    expect(text()).toContain('Besiktning · körförbud sedan 12 dagar');
  });
});

describe('Fordonet', () => {
  it('körförbud står utskrivet under svaret', async () => {
    await montera(<FordonSida id="volvo" kanRedigera />);
    expect(text()).toContain('Besiktning är försenad');
    expect(text()).toContain('Körförbud sedan 12 dagar – besiktningen har gått ut');
  });
});

describe('Vinterhjul i fordonsarket', () => {
  it('lastbil: fälten finns, är förifyllda och skickas; inget valt är null, inte false', async () => {
    await montera(<FordonSida id="volvo" kanRedigera />);
    await klicka(container.querySelector('[data-testid="andra-fordon"]'));
    expect(document.querySelector('[data-vinterhjul="ja"]')).not.toBeNull();
    const forvaring = document.querySelector('input[name="hjul_forvaring"]') as HTMLInputElement;
    expect(forvaring.value).toBe('Maskinhallen');
    await skriv(forvaring, 'Hylla 2');
    await klicka(document.querySelector('[data-testid="spara-fordon"]'));
    const patch = anrop.find(a => a.metod === 'PATCH')!;
    expect(patch.body.har_vinterhjul).toBeNull();
    expect(patch.body.hjul_forvaring).toBe('Hylla 2');
  });

  it('valen: Ja markeras, Nej byter, samma igen tar bort svaret', async () => {
    await montera(<FordonSida id="volvo" kanRedigera />);
    await klicka(container.querySelector('[data-testid="andra-fordon"]'));
    const valt = (v: string) => document.querySelector(`[data-vinterhjul="${v}"]`)?.getAttribute('aria-checked');
    await klicka(document.querySelector('[data-vinterhjul="ja"]'));
    expect([valt('ja'), valt('nej')]).toEqual(['true', 'false']);
    await klicka(document.querySelector('[data-vinterhjul="nej"]'));
    expect([valt('ja'), valt('nej')]).toEqual(['false', 'true']);
    await klicka(document.querySelector('[data-vinterhjul="nej"]'));
    expect([valt('ja'), valt('nej')]).toEqual(['false', 'false']);
  });

  it('Nej skickas som false, Ja som true', async () => {
    for (const [val, forvantat] of [['nej', false], ['ja', true]] as const) {
      anrop = [];
      await montera(<FordonSida id="volvo" kanRedigera />);
      await klicka(container.querySelector('[data-testid="andra-fordon"]'));
      await klicka(document.querySelector(`[data-vinterhjul="${val}"]`));
      await klicka(document.querySelector('[data-testid="spara-fordon"]'));
      expect(anrop.find(a => a.metod === 'PATCH')!.body.har_vinterhjul).toBe(forvantat);
      act(() => root.unmount()); container.remove();
    }
  });

  it('en maskin har inga vinterhjul: fälten finns inte och skickas inte', async () => {
    await montera(<FordonSida id="wisent" kanRedigera />);
    await klicka(container.querySelector('[data-testid="andra-fordon"]'));
    expect(document.querySelector('[data-vinterhjul]')).toBeNull();
    expect(document.querySelector('input[name="hjul_forvaring"]')).toBeNull();
    await skriv(document.querySelector('input[name="namn"]') as HTMLInputElement, 'Wisent 2');
    await klicka(document.querySelector('[data-testid="spara-fordon"]'));
    const patch = anrop.find(a => a.metod === 'PATCH')!;
    expect('har_vinterhjul' in patch.body).toBe(false);
    expect('hjul_forvaring' in patch.body).toBe(false);
  });
});

// ── Besiktningen när ett fordon läggs in ────────────────────────────────────

async function oppnaNytt(typ: string, namn = 'Nytt fordon') {
  await montera(<FordonLista kanRedigera />);
  await klicka(container.querySelector('[data-testid="lagg-till-fordon"]'));
  await klicka(document.querySelector(`[data-typ="${typ}"]`));
  await skriv(document.querySelector('input[name="namn"]') as HTMLInputElement, namn);
}
const sparaKnapp = () => document.querySelector('[data-testid="spara-fordon"]') as HTMLButtonElement;
const post = () => anrop.find(a => a.metod === 'POST' && a.url === '/api/resurs')!;

describe('Besiktning i formuläret för nytt fordon', () => {
  it.each(['bil', 'lastbil', 'slap'])('%s: fältet finns, med hjälptexten, och Spara är grå utan svar', async (typ) => {
    await oppnaNytt(typ);
    const falt = document.querySelector('input[name="besiktning"]') as HTMLInputElement;
    expect(falt).not.toBeNull();
    expect(falt.type).toBe('date');
    expect(document.body.textContent).toContain('Besiktigas senast');
    expect(document.body.textContent).toContain('Sms:a bes.REGNR till 71640 om du inte vet datumet.');
    expect(document.body.textContent).toContain('Vet inte — fyll i senare');
    expect(sparaKnapp().disabled).toBe(true);
  });

  it('maskin och tank har ingen besiktning: inget fält, Spara räcker med typ och namn', async () => {
    for (const typ of ['maskin', 'cistern']) {
      await oppnaNytt(typ);
      expect(document.querySelector('input[name="besiktning"]')).toBeNull();
      expect(document.querySelector('[data-besiktning-vet-inte]')).toBeNull();
      expect(sparaKnapp().disabled).toBe(false);
      act(() => root.unmount()); container.remove();
    }
  });

  it('ett datum skickas som besiktning_forfall (och inte vet_inte)', async () => {
    await oppnaNytt('lastbil');
    await skriv(document.querySelector('input[name="besiktning"]') as HTMLInputElement, '2027-03-31');
    expect(sparaKnapp().disabled).toBe(false);
    await klicka(sparaKnapp());
    expect(post().body.besiktning_forfall).toBe('2027-03-31');
    expect('besiktning_vet_inte' in post().body).toBe(false);
  });

  it('"Vet inte" är ett eget val: skickas som besiktning_vet_inte, utan datum, och ett andra tryck tar bort valet', async () => {
    await oppnaNytt('bil');
    await klicka(document.querySelector('[data-besiktning-vet-inte]'));
    expect(document.querySelector('[data-besiktning-vet-inte]')!.getAttribute('aria-checked')).toBe('true');
    expect(sparaKnapp().disabled).toBe(false);
    await klicka(document.querySelector('[data-besiktning-vet-inte]'));
    expect(sparaKnapp().disabled).toBe(true);
    await klicka(document.querySelector('[data-besiktning-vet-inte]'));
    await klicka(sparaKnapp());
    expect(post().body.besiktning_vet_inte).toBe(true);
    expect('besiktning_forfall' in post().body).toBe(false);
  });

  it('datum och "Vet inte" utesluter varandra', async () => {
    await oppnaNytt('slap');
    await klicka(document.querySelector('[data-besiktning-vet-inte]'));
    await skriv(document.querySelector('input[name="besiktning"]') as HTMLInputElement, '2027-01-15');
    expect(document.querySelector('[data-besiktning-vet-inte]')!.getAttribute('aria-checked')).toBe('false');
    await klicka(document.querySelector('[data-besiktning-vet-inte]'));
    expect((document.querySelector('input[name="besiktning"]') as HTMLInputElement).value).toBe('');
  });

  it('ett datum som är en tangentbordsmiss (för långt fram) räknas inte som svar', async () => {
    await oppnaNytt('bil');
    await skriv(document.querySelector('input[name="besiktning"]') as HTMLInputElement, '2099-01-01');
    expect(sparaKnapp().disabled).toBe(true);
    expect(document.body.textContent).toContain('Datumet stämmer inte');
  });

  it('ett passerat datum är OK — då är fordonet försenat, och det ska appen säga', async () => {
    await oppnaNytt('lastbil');
    await skriv(document.querySelector('input[name="besiktning"]') as HTMLInputElement, '2026-09-01');
    expect(sparaKnapp().disabled).toBe(false);
  });

  it('Ändra fordon frågar inte efter besiktning (den registreras, den ändras inte i arket)', async () => {
    await montera(<FordonSida id="volvo" kanRedigera />);
    await klicka(container.querySelector('[data-testid="andra-fordon"]'));
    expect(document.querySelector('input[name="besiktning"]')).toBeNull();
    await skriv(document.querySelector('input[name="namn"]') as HTMLInputElement, 'Volvo FH 2');
    await klicka(sparaKnapp());
    const patch = anrop.find(a => a.metod === 'PATCH')!;
    expect('besiktning_forfall' in patch.body).toBe(false);
    expect('besiktning_vet_inte' in patch.body).toBe(false);
  });
});

describe('Vinterhjul och förvaring syns på fordonssidan', () => {
  it('lastbil med förvaring men ingen som svarat på vinterhjul: "Inte angivet", aldrig "Nej"', async () => {
    await montera(<FordonSida id="volvo" kanRedigera={false} />);
    const status = container.querySelector('[data-vinterhjul-rad="status"]')!;
    expect(status.textContent).toContain('Vinterhjul');
    expect(status.textContent).toContain('Inte angivet');
    expect(status.textContent).not.toContain('Nej');
    expect(container.querySelector('[data-vinterhjul-rad="forvaring"]')!.textContent).toContain('Maskinhallen');
  });

  it('en maskin har ingen vinterhjulssektion', async () => {
    await montera(<FordonSida id="wisent" kanRedigera={false} />);
    expect(container.querySelector('[data-vinterhjul-rad]')).toBeNull();
    expect(text()).not.toContain('Vinterhjul');
  });
});
