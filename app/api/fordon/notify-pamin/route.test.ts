// Fordonspåminnelsen: besiktning om 30 dagar ger en push till admin, samma påminnelse går inte ut två gånger (dedup på
// kontroll_id), och en påminnelse som inte nådde någon bokförs inte som skickad.
//
// Förut skickade rutten pushen med fetch till /api/notify — som kräver en inloggad admin. Fetchen bar ingen session och
// ingen bearer, middleware svarade 401 varje gång, och dedup-raden skrevs ändå. Testet kör rutten mot en fejkad databas och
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

const SECRET = 'cron-hemlighet';
const anropa = (metod: 'GET' | 'POST' = 'POST', auth: string | null = `Bearer ${SECRET}`) =>
  (metod === 'POST' ? POST : GET)(new Request('http://x/api/fordon/notify-pamin', { method: metod, headers: auth ? { authorization: auth } : {} }) as any);

function kontroll(id: string, typ: string, nasta_forfall: string | null, resurs: any = { id: 'r1', namn: 'Volvo FH', regnr: 'ABC123', aktiv: true }) {
  return { id, typ, aktiv: true, nasta_forfall, resurs };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T05:00:00Z'));
  process.env.CRON_SECRET = SECRET;
  process.env.VAPID_PRIVATE_KEY = 'testnyckel';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  h.push.beteende = 'ok';
  h.skickade = [];
  h.fetchAnrop = [];
  h.tabeller = {
    kontroll: [kontroll('k30', 'besiktning', '2027-01-08')], // idag + 30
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
    fordon_pamin_skickad: [],
  };
  // En HTTP-hop mot /api/notify (som kräver inloggad admin) är exakt det som aldrig fungerade.
  (globalThis as any).fetch = vi.fn(async (u: string) => { h.fetchAnrop.push(String(u)); return new Response('{"ok":false,"error":"Ej inloggad"}', { status: 401 }); });
});
afterEach(() => { vi.useRealTimers(); });

describe('Fordonspåminnelse', () => {
  it('besiktning om 30 dagar: push till varje admin, inte till förare — och utan HTTP-hop', async () => {
    const res = await anropa();
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.ok).toBe(true);
    expect(h.skickade.map(s => s.subscription.endpoint).sort()).toEqual(['joacim-telefon', 'martin-telefon']);
    expect(h.skickade[0].payload.title).toBe('Besiktning om 30 dagar — ABC123');
    expect(h.skickade[0].payload.body).toContain('Volvo FH');
    expect(h.skickade[0].payload.url).toBe('/kontroller');
    expect(h.fetchAnrop).toEqual([]);
  });

  it('dedup: en andra körning skickar inget och hoppar över samma kontroll', async () => {
    await anropa();
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(1);
    expect(h.tabeller.fordon_pamin_skickad[0]).toMatchObject({ kontroll_id: 'k30', datum: '2027-01-08', dagar_fore: 30 });
    h.skickade = [];
    const j = await (await anropa()).json();
    expect(h.skickade).toHaveLength(0);
    expect(j.hoppade_antal).toBe(1);
    expect(j.utskick_antal).toBe(0);
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(1);
  });

  it('dedupen gäller kontrollen och dagen: en annan kontroll på samma fordon får sin egen påminnelse', async () => {
    h.tabeller.kontroll.push(kontroll('k30b', 'brandskydd', '2027-01-08'));
    await anropa();
    expect(h.tabeller.fordon_pamin_skickad.map(r => r.kontroll_id).sort()).toEqual(['k30', 'k30b']);
  });

  it('7 dagar och idag får sina texter; andra dagar ger ingen påminnelse', async () => {
    h.tabeller.kontroll = [
      kontroll('a', 'besiktning', '2026-12-16'),
      kontroll('b', 'besiktning', '2026-12-09'),
      kontroll('c', 'besiktning', '2026-12-20'),
    ];
    await anropa();
    const titlar = [...new Set(h.skickade.map(s => s.payload.title))].sort();
    expect(titlar).toEqual(['Besiktning går ut idag — ABC123', 'Besiktning om 7 dagar — ABC123']);
  });

  it('en kontroll på ett inaktivt fordon, och service, ger ingen påminnelse', async () => {
    h.tabeller.kontroll = [
      kontroll('x', 'besiktning', '2027-01-08', { id: 'r2', namn: 'Gammal', regnr: null, aktiv: false }),
      kontroll('y', 'service', '2027-01-08'),
    ];
    await anropa();
    expect(h.skickade).toHaveLength(0);
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(0);
  });

  it('ingen fick pushen (inga enheter): rutten svarar 500 och påminnelsen bokförs INTE — den kan skickas om', async () => {
    h.tabeller.push_subscriptions = [];
    const res = await anropa();
    const j = await res.json();
    expect(res.status).toBe(500);
    expect(j.ok).toBe(false);
    expect(j.ej_levererade_antal).toBe(1);
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(0);
    // När någon registrerat en enhet går den ut vid nästa körning samma dag.
    h.tabeller.push_subscriptions = [{ id: 's1', medarbetare_id: 'martin', subscription: { endpoint: 'martin-telefon' } }];
    const igen = await anropa();
    expect(igen.status).toBe(200);
    expect(h.skickade).toHaveLength(1);
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(1);
  });

  it('VAPID-nyckeln saknas: 500, inget bokfört', async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    const res = await anropa();
    expect(res.status).toBe(500);
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(0);
  });

  it('en admin med död enhet: prenumerationen städas, den andra admin får pushen och påminnelsen bokförs', async () => {
    h.push.beteende = 'ok';
    // Martins enhet är död, Joacims lever.
    const orig = (await import('web-push')).default.sendNotification;
    (await import('web-push')).default.sendNotification = (async (sub: any, p: string) => {
      if (sub.endpoint === 'martin-telefon') throw Object.assign(new Error('gone'), { statusCode: 410 });
      return orig(sub, p);
    }) as any;
    try {
      const res = await anropa();
      expect(res.status).toBe(200);
      expect(h.skickade.map(s => s.subscription.endpoint)).toEqual(['joacim-telefon']);
      expect(h.tabeller.push_subscriptions.map(s => s.id).sort()).toEqual(['s2', 's3']);
      expect(h.tabeller.fordon_pamin_skickad).toHaveLength(1);
    } finally {
      (await import('web-push')).default.sendNotification = orig;
    }
  });

  it('utan bearer och utan inloggad admin: 401 och ingenting händer', async () => {
    const res = await anropa('POST', null);
    expect(res.status).toBe(401);
    expect(h.skickade).toHaveLength(0);
    expect(h.tabeller.fordon_pamin_skickad).toHaveLength(0);
  });

  it('GET fungerar som POST (Vercel-cron anropar med GET)', async () => {
    const res = await anropa('GET');
    expect(res.status).toBe(200);
    expect(h.skickade).toHaveLength(2);
  });
});
