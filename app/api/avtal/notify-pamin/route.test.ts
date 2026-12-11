// Avtalspåminnelsen: ett avtal som går ut om 30 dagar ger en push till admin, samma påminnelse går inte ut två gånger (dedup på
// avtal_id), och en påminnelse som inte nådde någon bokförs inte som skickad.
//
// Förut skickade rutten pushen med fetch till /api/notify — som kräver en inloggad admin. Fetchen bar ingen session och
// ingen bearer, middleware svarade 401 varje gång, rutten räknade ändå utskicket som lyckat och dedup-raden skrevs. Testet kör rutten mot en fejkad databas och
// ett fejkat web-push och kräver att pushen går direkt, utan någon HTTP-hop.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  tabeller: {} as Record<string, any[]>,
  skickade: [] as { subscription: any; payload: any }[],
  push: { beteende: 'ok' as 'ok' | 'dod' | 'fel' },
  fetchAnrop: [] as string[],
}));

vi.mock('@/lib/auth/server', () => ({
  ADMIN_ROLLER: ['admin'],
  kravRoll: async () => ({ ok: false, res: new Response(JSON.stringify({ ok: false, error: 'Ej inloggad' }), { status: 401 }) }),
}));

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: () => {},
    sendNotification: async (subscription: any, payload: string) => {
      if (h.push.beteende === 'dod') throw Object.assign(new Error('gone'), { statusCode: 410 });
      if (h.push.beteende === 'fel') throw Object.assign(new Error('boom'), { statusCode: 500 });
      h.skickade.push({ subscription, payload: JSON.parse(payload) });
    },
  },
}));

// En minimal fejk: select/eq/in/not/is bygger ett filter, await eller maybeSingle ger raderna.
function bygg(tabell: string) {
  const filter: ((r: any) => boolean)[] = [];
  let aktion: 'select' | 'delete' | 'update' = 'select';
  let uppdatering: any = null;
  const rader = () => (h.tabeller[tabell] ?? []).filter(r => filter.every(f => f(r)));
  const kor = () => {
    if (aktion === 'delete') { h.tabeller[tabell] = (h.tabeller[tabell] ?? []).filter(r => !rader().includes(r)); return { data: null, error: null }; }
    if (aktion === 'update') { rader().forEach(r => Object.assign(r, uppdatering)); return { data: null, error: null }; }
    return { data: rader(), error: null };
  };
  const b: any = {
    select: () => b,
    eq: (k: string, v: any) => { filter.push(r => r[k] === v); return b; },
    in: (k: string, v: any[]) => { filter.push(r => v.includes(r[k])); return b; },
    not: (k: string, _op: string, v: any) => { filter.push(r => r[k] !== v); return b; },
    delete: () => { aktion = 'delete'; return b; },
    update: (u: any) => { aktion = 'update'; uppdatering = u; return b; },
    maybeSingle: async () => ({ data: rader()[0] ?? null, error: null }),
    insert: async (rad: any) => { (h.tabeller[tabell] ??= []).push({ id: `${tabell}-${(h.tabeller[tabell]?.length ?? 0) + 1}`, ...rad }); return { error: null }; },
    then: (res: any, rej: any) => Promise.resolve(kor()).then(res, rej),
  };
  return b;
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: bygg }) }));

import { GET, POST } from './route';
import fs from 'node:fs';
import path from 'node:path';

const SECRET = 'cron-hemlighet';
const anropa = (metod: 'GET' | 'POST' = 'POST', auth: string | null = `Bearer ${SECRET}`) =>
  (metod === 'POST' ? POST : GET)(new Request('http://x/api/avtal/notify-pamin', { method: metod, headers: auth ? { authorization: auth } : {} }) as any);

const avtal = (id: string, slut_datum: string | null, over: any = {}) =>
  ({ id, namn: 'Telefon Telia', kategori: 'telefon', leverantor: 'Telia', slut_datum, aktiv: true, ...over });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T05:10:00Z'));
  process.env.CRON_SECRET = SECRET;
  process.env.AVTAL_NOTIFY_SECRET = 'manuell-hemlighet';
  process.env.VAPID_PRIVATE_KEY = 'testnyckel';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  h.push.beteende = 'ok';
  h.skickade = [];
  h.fetchAnrop = [];
  h.tabeller = {
    avtal: [avtal('a30', '2027-01-08')], // idag + 30
    medarbetare: [
      { id: 'martin', namn: 'Martin', roll: 'admin', aktiv: true },
      { id: 'joacim', namn: 'Joacim', roll: 'admin', aktiv: true },
      { id: 'daniel', namn: 'Daniel', roll: 'forare', aktiv: true },
    ],
    push_subscriptions: [
      { id: 's1', medarbetare_id: 'martin', subscription: { endpoint: 'martin-telefon' } },
      { id: 's2', medarbetare_id: 'joacim', subscription: { endpoint: 'joacim-telefon' } },
      { id: 's3', medarbetare_id: 'daniel', subscription: { endpoint: 'daniel-telefon' } },
    ],
    avtal_pamin_skickad: [],
  };
  (globalThis as any).fetch = vi.fn(async (u: string) => { h.fetchAnrop.push(String(u)); return new Response('{"ok":false,"error":"Ej inloggad"}', { status: 401 }); });
});
afterEach(() => { vi.useRealTimers(); });

describe('Avtalspåminnelse', () => {
  it('avtal som går ut om 30 dagar: push till varje admin, inte till förare — och utan HTTP-hop', async () => {
    const res = await anropa();
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.ok).toBe(true);
    expect(h.skickade.map(s => s.subscription.endpoint).sort()).toEqual(['joacim-telefon', 'martin-telefon']);
    expect(h.skickade[0].payload.title).toBe('Telefon om 30 dagar — Telefon Telia');
    expect(h.skickade[0].payload.url).toBe('/avtal');
    expect(h.fetchAnrop).toEqual([]);
  });

  it('Vercel-cronens bearer (CRON_SECRET) släpps in — förut godtog rutten bara AVTAL_NOTIFY_SECRET', async () => {
    expect((await anropa('POST', `Bearer ${SECRET}`)).status).toBe(200);
    expect((await anropa('POST', 'Bearer manuell-hemlighet')).status).toBe(200);
  });

  it('dedup: en andra körning skickar inget och hoppar över samma avtal', async () => {
    await anropa();
    expect(h.tabeller.avtal_pamin_skickad).toHaveLength(1);
    expect(h.tabeller.avtal_pamin_skickad[0]).toMatchObject({ avtal_id: 'a30', datum: '2027-01-08', dagar_fore: 30 });
    h.skickade = [];
    const j = await (await anropa()).json();
    expect(h.skickade).toHaveLength(0);
    expect(j.hoppade_antal).toBe(1);
    expect(h.tabeller.avtal_pamin_skickad).toHaveLength(1);
  });

  it('7 dagar och idag får sina texter', async () => {
    h.tabeller.avtal = [avtal('a', '2026-12-16'), avtal('b', '2026-12-09', { kategori: 'leasing', namn: 'Leasing bil' })];
    await anropa();
    const titlar = [...new Set(h.skickade.map(s => s.payload.title))].sort();
    expect(titlar).toEqual(['Leasing går ut idag — Leasing bil', 'Telefon om 7 dagar — Telefon Telia']);
    expect(h.tabeller.avtal_pamin_skickad.map(r => [r.avtal_id, r.dagar_fore]).sort()).toEqual([['a', 7], ['b', 0]]);
  });

  it('TRÖSKEL: ett avtal inlagt med 27 dagar kvar får sin påminnelse direkt, och bara en gång', async () => {
    h.tabeller.avtal = [avtal('ny', '2027-01-05')];
    await anropa();
    expect(h.skickade[0].payload.title).toBe('Telefon om 27 dagar — Telefon Telia');
    expect(h.tabeller.avtal_pamin_skickad[0]).toMatchObject({ avtal_id: 'ny', datum: '2027-01-05', dagar_fore: 30 });
    h.skickade = [];
    const j = await (await anropa()).json();
    expect(h.skickade).toHaveLength(0);
    expect(j.hoppade_antal).toBe(1);
  });

  it('TRÖSKEL: bara det tätaste steget — 5 dagar kvar ger EN påminnelse (steg 7)', async () => {
    h.tabeller.avtal = [avtal('nara', '2026-12-14')];
    await anropa();
    expect([...new Set(h.skickade.map(s => s.payload.title))]).toEqual(['Telefon om 5 dagar — Telefon Telia']);
    expect(h.tabeller.avtal_pamin_skickad.map(r => r.dagar_fore)).toEqual([7]);
  });

  it('TRÖSKEL: trappan går över tid, utgånget avtal påmintes en gång, mer än 30 dagar kvar ger ingen', async () => {
    h.tabeller.avtal = [avtal('t', '2027-01-08')];
    await anropa();
    vi.setSystemTime(new Date('2027-01-02T05:10:00Z'));
    await anropa();
    vi.setSystemTime(new Date('2027-01-09T05:10:00Z')); // en dag efter slutdatum, steg 0 aldrig skickat
    await anropa();
    await anropa();
    expect(h.tabeller.avtal_pamin_skickad.map(r => r.dagar_fore)).toEqual([30, 7, 0]);
    h.tabeller.avtal = [avtal('lang', '2027-02-20')];
    h.skickade = [];
    await anropa();
    expect(h.skickade).toHaveLength(0);
  });

  it('ett avstängt avtal ger ingen påminnelse', async () => {
    h.tabeller.avtal = [avtal('x', '2027-01-08', { aktiv: false })];
    await anropa();
    expect(h.skickade).toHaveLength(0);
  });

  it('ingen fick pushen (inga enheter): 500, påminnelsen bokförs INTE och går ut vid nästa körning', async () => {
    h.tabeller.push_subscriptions = [];
    const res = await anropa();
    const j = await res.json();
    expect(res.status).toBe(500);
    expect(j.ok).toBe(false);
    expect(j.ej_levererade_antal).toBe(1);
    expect(h.tabeller.avtal_pamin_skickad).toHaveLength(0);
    h.tabeller.push_subscriptions = [{ id: 's1', medarbetare_id: 'martin', subscription: { endpoint: 'martin-telefon' } }];
    expect((await anropa()).status).toBe(200);
    expect(h.skickade).toHaveLength(1);
    expect(h.tabeller.avtal_pamin_skickad).toHaveLength(1);
  });

  it('VAPID-nyckeln saknas: 500, inget bokfört, och utskicket räknas inte som lyckat', async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    const res = await anropa();
    const j = await res.json();
    expect(res.status).toBe(500);
    expect(j.utskick.every((u: any) => u.ok === false)).toBe(true);
    expect(h.tabeller.avtal_pamin_skickad).toHaveLength(0);
  });

  it('utan bearer och utan inloggad admin: 401 och ingenting händer', async () => {
    const res = await anropa('POST', null);
    expect(res.status).toBe(401);
    expect(h.skickade).toHaveLength(0);
    expect(h.tabeller.avtal_pamin_skickad).toHaveLength(0);
  });

  it('en felaktig bearer ger inte tillträde', async () => {
    expect((await anropa('POST', 'Bearer fel')).status).toBe(401);
  });

  it('GET fungerar som POST (Vercel-cron anropar med GET)', async () => {
    expect((await anropa('GET')).status).toBe(200);
    expect(h.skickade).toHaveLength(2);
  });
});

describe('Schemat', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'));

  it('avtalspåminnelsen ligger i vercel.json (det gamla pg_cron-jobbet skickade aldrig något)', () => {
    const post = vercel.crons.find((c: any) => c.path === '/api/avtal/notify-pamin');
    expect(post).toBeTruthy();
    expect(post.schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });

  it('fordonspåminnelsen ligger kvar i vercel.json', () => {
    expect(vercel.crons.some((c: any) => c.path === '/api/fordon/notify-pamin')).toBe(true);
  });

  it('ingen cron-rutt skickar push med fetch till /api/notify (kräver inloggad admin — fick alltid 401)', () => {
    for (const f of ['app/api/avtal/notify-pamin/route.ts', 'app/api/fordon/notify-pamin/route.ts']) {
      expect(fs.readFileSync(path.join(process.cwd(), f), 'utf8'), f).not.toMatch(/\/api\/notify['"`]/);
    }
  });
});
