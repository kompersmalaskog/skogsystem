// @vitest-environment jsdom
// Starta jobb renderas på riktigt (CLAUDE.md: "Rendera innan leverans"). Vaktar Martins krav 2026-10-24:
//  - läget på varje P-VO syns i ORD i listan (Tagen/Ledig/Startad utan data/Klar), grupperat;
//  - ett jobb visar numret stort, läget och vilken maskin som saknas (egen skotning: skotaren väntas inte);
//  - Nytt jobb: Skotning bara för slutavverkning/gallring, Hör till bara för GROT, och skapa är inaktiv utan position;
//  - ett maskinobjekt får INTE ett VO av ett tryck — det kräver bekräftelsen.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  data: {} as Record<string, any[]>,
  fel: {} as Record<string, { message: string } | undefined>,
  rpc: vi.fn(),
  roll: 'admin' as 'admin' | 'forare',
  uppdateringar: [] as { tabell: string; payload: any }[],
  borttagna: [] as string[],
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (tabell: string) => {
      const filter: ((r: any) => boolean)[] = [];
      let andring: any = null;
      let tar = false;
      let rakna = false;
      const svar = () => {
        if (h.fel[tabell]) return { data: null, error: h.fel[tabell] };
        const rader = (h.data[tabell] ?? []).filter((r) => filter.every((f) => f(r)));
        if (andring) { h.uppdateringar.push({ tabell, payload: andring }); for (const r of rader) Object.assign(r, andring); }
        if (tar) { h.borttagna.push(tabell); h.data[tabell] = (h.data[tabell] ?? []).filter((r) => !rader.includes(r)); }
        return { data: rakna ? null : rader, count: rader.length, error: null };
      };
      const b: any = {
        select: (_k?: string, o?: { head?: boolean }) => { if (o?.head) rakna = true; return b; }, order: () => b, limit: () => b, is: () => b, not: () => b,
        eq: (kol: string, v: any) => { if (andring || tar || rakna) filter.push((r) => r[kol] === v); return b; },
        or: (uttryck: string) => { if (uttryck.includes('vo_nummer.is.null')) filter.push((r) => !r.vo_nummer); return b; },
        like: (kol: string, m: string) => { const p = m.replace('%', ''); filter.push((r) => String(r[kol] ?? '').startsWith(p)); return b; },
        in: (kol: string, v: any[]) => { filter.push((r) => v.includes(r[kol])); return b; },
        update: (p: any) => { andring = p; return b; }, insert: () => b, delete: () => { tar = true; return b; },
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
        then: (res: any, rej: any) => Promise.resolve(svar()).then(res, rej),
      };
      return b;
    },
    rpc: (...a: any[]) => h.rpc(...a),
  },
}));
vi.mock('@/components/starta/PlatsKarta', () => ({ default: () => <div data-testid="karta" />, KARTA_START: { lat: 56.4, lng: 14.7 } }));
vi.mock('@/lib/enhetMaskin', () => ({ hamtaEnhetMaskin: () => null }));
vi.mock('@/lib/gpsKalla', () => ({ hamtaEnGpsFix: () => Promise.resolve(null) }));
vi.mock('@/lib/CurrentMedarbetareContext', () => ({ useCurrentMedarbetare: () => ({ medarbetare: { id: 'm1', namn: 'Martin', roll: h.roll, maskin_id: null, partner_user_id: null }, loading: false }) }));

import StartaJobbPage from './page';
import { lasTid } from '@/lib/testStod/lasTid';
// Testdatan är från hösten 2026: klockan låses så att testet inte beror på vilket år det körs (appen visar året först när det inte är innevarande).
lasTid();

function prod() {
  h.data = {
    objekt: [
      { id: 'o25', namn: 'Görgen Gustafsson Trolleboda', vo_nummer: 'P-1025', typ: 'slutavverkning', status: 'pagaende', ursprung: 'privat', egen_skotning: true },
      { id: 'o26', namn: 'Kompersmåla gallring', vo_nummer: 'P-1026', typ: 'gallring', status: 'pagaende', ursprung: 'privat', egen_skotning: false },
      { id: 'o23', namn: 'Kroksjömåla Grot', vo_nummer: 'P-1023', typ: 'grot', status: 'pagaende', ursprung: 'privat', dim_objekt_id: '880808' },
      { id: 'o22', namn: 'Utan data', vo_nummer: 'P-1022', typ: 'gallring', status: 'pagaende', ursprung: 'privat' },
      { id: 'o17', namn: 'Kompersmåla väggata', vo_nummer: 'P-1017', typ: null, status: 'oplanerad', ursprung: null },
      { id: 'o24', namn: 'Ljuvadal', vo_nummer: 'P-1024', typ: 'gallring', status: 'avslutat', ursprung: 'privat' },
    ],
    dim_objekt: [
      { objekt_id: '880808', vo_nummer: '880808', maskin_id: 'A030353', start_date: '2026-10-06 15:08:41' },
      { objekt_id: 'R64428_53', vo_nummer: 'P-1025', maskin_id: 'R64428', start_date: '2026-10-23 10:36:00' },
      { objekt_id: 'R64428_60', vo_nummer: 'P-1026', maskin_id: 'R64428', start_date: '2026-10-24 07:00:00', egen_skotning: false },
      { objekt_id: 'X_1', vo_nummer: null, object_name: 'Maskinens jobb', maskin_id: 'R64428', start_date: '2026-10-22' },
    ],
    objekt_alt_nummer: [],
    hyttspar: [],
    dim_maskin: [
      { maskin_id: 'R64428', visningsnamn: 'H8E -26', maskin_typ: 'Harvester' },
      { maskin_id: 'A030353', visningsnamn: 'Wisent', maskin_typ: 'Forwarder' },
    ],
  };
  h.fel = {};
  h.roll = 'admin';
  h.uppdateringar = [];
  h.borttagna = [];
}

let container: HTMLDivElement;
let root: Root;

async function vanta(villkor: () => boolean, max = 60) {
  for (let i = 0; i < max && !villkor(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
}
async function montera() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { root = createRoot(container); root.render(<StartaJobbPage />); });
  await vanta(() => !text().includes('Läser jobben'));
}
const text = () => document.body.textContent ?? '';
const q = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
async function tryck(el: HTMLElement | null) {
  expect(el).not.toBeNull();
  await act(async () => { el!.click(); });
  await act(async () => { await Promise.resolve(); });
}
const knappMedText = (t: string) => Array.from(document.body.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === t) as HTMLElement | undefined ?? null;

beforeEach(() => { prod(); h.rpc.mockReset(); window.history.replaceState(null, '', '/starta-jobb'); });
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; });

describe('listan — läget i ord', () => {
  it('grupperar Pågående, Lediga, Klara (hopfälld) och säger vem som tagit numret', async () => {
    await montera();
    expect(text()).toContain('Pågående');
    expect(q('[data-testid="jobb-P-1025"]')!.textContent).toContain('Tagen · H8E -26 · sedan 23 okt');
    expect(q('[data-testid="jobb-P-1023"]')!.textContent).toContain('Tagen · Wisent · sedan 6 okt');
    const utan = q('[data-testid="jobb-P-1022"] [data-lage]')!;
    expect(utan.textContent).toBe('Startad — ingen maskin har skickat data');
    expect(utan.getAttribute('data-lage')).toBe('ingen_data');
    expect(q('[data-testid="jobb-P-1017"]')!.textContent).toContain('Ledig · inte inknappad i någon maskin');
    // Klara är hopfälld: raden finns inte förrän man trycker
    expect(q('[data-testid="jobb-P-1024"]')).toBeNull();
    await tryck(Array.from(document.body.querySelectorAll('h3 button')).find((b) => (b.textContent || '').includes('Klara')) as HTMLElement);
    expect(q('[data-testid="jobb-P-1024"]')!.textContent).toContain('Klar');
  });

  it('ett läsfel i maskindatan är ett fel — aldrig "Ledig"', async () => {
    h.fel.hyttspar = { message: 'nät' };
    await montera();
    expect(text()).toContain('Kunde inte läsa om numren är inknappade');
    expect(text()).not.toContain('Ledig · inte inknappad');
  });
});

describe('ett jobb', () => {
  it('visar numret, läget och att skotaren inte väntas vid egen skotning', async () => {
    await montera();
    await tryck(q('[data-testid="jobb-P-1025"]'));
    expect(q('[data-testid="vo-nummer"]')!.textContent).toBe('P-1025');
    expect(q('[data-testid="vo-lage"]')!.textContent).toBe('Tagen · H8E -26 · sedan 23 okt');
    expect(text()).toContain('Egen skotning — inga filer väntas');
    expect(q('[data-testid="planera"]')!.getAttribute('href')).toBe('/planering?objekt=o25');
  });
  it('GROT: en maskin, ingen skotningsrad', async () => {
    await montera();
    await tryck(q('[data-testid="jobb-P-1023"]'));
    expect(text()).toContain('Wisent');
    expect(text()).not.toContain('Skotning');
    expect(text()).not.toContain('Ingen skotare');
  });
});

describe('Nytt jobb', () => {
  it('Skotning bara för virkesjobb, Hör till bara för GROT, och skapa är inaktiv utan position', async () => {
    await montera();
    await tryck(q('[data-testid="nytt-jobb"]'));
    expect(text()).toContain('Skotning');
    expect(text()).not.toContain('Hör till objekt');
    await tryck(q('[data-testid="val-grot"]'));
    expect(text()).not.toContain('Vi skotar');
    expect(text()).toContain('Hör till objekt');
    expect(text()).toContain('Skriv ett namn');
    const namn = q('input[name="namn"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(namn, 'Trolleboda grot');
      namn.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(text()).toContain('Välj var jobbet är');
    await tryck(q('[data-testid="skapa"]'));
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe('maskinobjekt utan VO', () => {
  it('ett tryck på raden ger INGET VO — det kräver Ge VO-nummer', async () => {
    await montera();
    await tryck(q('[data-testid="maskinobjekt-rad"]'));
    await tryck(q('[data-testid="maskinobjekt-X_1"]'));
    expect(h.rpc).not.toHaveBeenCalled();
    expect(text()).toContain('Det går inte att ångra');
    expect(knappMedText('Ge VO-nummer')).not.toBeNull();
  });
});

describe('ändra skotningen på ett jobb (Martin 2026-10-24: Trolleboda är egen skotning)', () => {
  it('admin: ett tryck på Egen skotning sparar på maskinobjektet OCH jobbet, och vyn visar det', async () => {
    await montera();
    await tryck(q('[data-testid="jobb-P-1026"]'));
    expect(q('[data-testid="skotning-rad"]')!.textContent).toContain('Vi skotar');
    expect(text()).toContain('Ingen skotare har skickat data än');
    await tryck(q('[data-testid="skotning-rad"]'));
    await tryck(q('[data-testid="skotning-egen"]'));
    await vanta(() => !q('[data-testid="skotning-egen"]'));
    expect(h.uppdateringar.map((u) => u.tabell)).toEqual(['dim_objekt', 'objekt']);
    expect(h.data.dim_objekt.find((d) => d.objekt_id === 'R64428_60')!.egen_skotning).toBe(true);
    expect(h.data.objekt.find((o) => o.id === 'o26')!.egen_skotning).toBe(true);
    await vanta(() => (q('[data-testid="skotning-rad"]')?.textContent ?? '').includes('Egen skotning'));
    expect(q('[data-testid="skotning-rad"]')!.textContent).toContain('Egen skotning');
    expect(text()).toContain('Egen skotning — inga filer väntas');
  });
  it('ett fel sägs och arket står kvar — aldrig ett tyst sparat', async () => {
    await montera();
    await tryck(q('[data-testid="jobb-P-1026"]'));
    h.fel.dim_objekt = { message: 'permission denied' };
    await tryck(q('[data-testid="skotning-rad"]'));
    await tryck(q('[data-testid="skotning-egen"]'));
    await vanta(() => !!q('[data-testid="skotning-fel"]'));
    expect(q('[data-testid="skotning-fel"]')!.textContent).toContain('permission denied');
    expect(h.data.objekt.find((o) => o.id === 'o26')!.egen_skotning).toBe(false);
  });
  it('förare: ser skotningen men kan inte ändra den', async () => {
    h.roll = 'forare';
    await montera();
    await tryck(q('[data-testid="jobb-P-1026"]'));
    const rad = q('[data-testid="skotning-rad"]')!;
    expect(rad.textContent).toContain('Vi skotar');
    expect(rad.tagName).not.toBe('BUTTON');
  });
});

describe('ta bort ett jobb som startats av misstag (Martin 2026-12-13: Jönsamåla 1:1)', () => {
  it('admin: jobb utan maskindata går att ta bort, men först efter bekräftelsen', async () => {
    await montera();
    await tryck(q('[data-testid="jobb-P-1022"]'));
    await tryck(q('[data-testid="ta-bort"]'));
    expect(h.borttagna).toEqual([]);
    expect(text()).toContain('Det går inte att ångra');
    await tryck(q('[data-testid="ta-bort-bekrafta"]'));
    await vanta(() => !q('[data-testid="ta-bort-bekrafta"]'));
    expect(h.borttagna).toEqual(['objekt']);
    expect(h.data.objekt.some((o) => o.id === 'o22')).toBe(false);
    await vanta(() => !q('[data-testid="jobb-P-1022"]'));
    expect(q('[data-testid="jobb-P-1022"]')).toBeNull();
  });
  it('har jobbet markeringar på kartan sägs det, och ingenting tas bort', async () => {
    h.data.planering_markeringar = [{ objekt_id: 'o22' }, { objekt_id: 'o22' }];
    await montera();
    await tryck(q('[data-testid="jobb-P-1022"]'));
    await tryck(q('[data-testid="ta-bort"]'));
    await tryck(q('[data-testid="ta-bort-bekrafta"]'));
    await vanta(() => !!q('[data-testid="ta-bort-fel"]'));
    expect(q('[data-testid="ta-bort-fel"]')!.textContent).toContain('2 markeringar på kartan');
    expect(h.borttagna).toEqual([]);
    expect(h.data.objekt.some((o) => o.id === 'o22')).toBe(true);
  });
  it('ett jobb där en maskin skickat data har ingen ta bort-knapp', async () => {
    await montera();
    await tryck(q('[data-testid="jobb-P-1026"]'));
    expect(q('[data-testid="ta-bort"]')).toBeNull();
  });
  it('förare: ingen ta bort-knapp', async () => {
    h.roll = 'forare';
    await montera();
    await tryck(q('[data-testid="jobb-P-1022"]'));
    expect(q('[data-testid="ta-bort"]')).toBeNull();
  });
});
