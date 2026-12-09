/**
 * Egenkontrollens runda utan täckning — den RIKTIGA public/sw.js i en sandbox (fejkade fetch och caches), som swNod.test.ts.
 *  • EK_CACHA sparar rundans sida och alla filer den laddar; utloggad (svaret blev /login) sparar inget; en annan sökväg sparas aldrig.
 *  • Utan nät tas sidan (oavsett ?…) och filer som rundan begär ur det sparade; med nät går allt till nätet.
 *  • Bara de 12 senaste rundorna sparas, och filer ingen sparad runda behöver tas bort.
 *  • Andra sidor och andra sidors filer rörs inte.
 */
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';

const SW = fs.readFileSync(path.resolve(__dirname, '../public/sw.js'), 'utf8');
const ORIGIN = 'https://app.exempel.se';
const SIDA = '/egenkontroll/11111111-2222-3333-4444-555555555555';

const html = (chunk: string) => `<!doctype html><html><head><link rel="stylesheet" href="/_next/static/css/a.css"></head><body>
<script src="/_next/static/chunks/${chunk}.js" async></script></body></html>`;

function cacheStub() {
  const lager = new Map<string, Map<string, any>>();
  const nyckel = (k: any) => (typeof k === 'string' ? k : new URL(k.url).pathname);
  const caches = {
    open: async (namn: string) => {
      if (!lager.has(namn)) lager.set(namn, new Map());
      const m = lager.get(namn)!;
      return {
        put: async (k: any, svar: any) => { m.set(nyckel(k), svar); },
        match: async (k: any) => m.get(nyckel(k)),
        delete: async (k: any) => m.delete(nyckel(k)),
      };
    },
    delete: async (namn: string) => lager.delete(namn),
  };
  return { caches, lager };
}

const svar = (body: string, url: string, ok = true) => ({ ok, url, text: async () => body, clone() { return this; }, body });

function ladda(fetchImpl: (u: string) => Promise<any>) {
  const hanterare: Record<string, (e: any) => void> = {};
  const { caches, lager } = cacheStub();
  const fetchMock = vi.fn((u: any) => fetchImpl(typeof u === 'string' ? u : u.url));
  const self = { location: { origin: ORIGIN }, registration: {}, clients: { claim: async () => {} }, skipWaiting: () => {}, addEventListener: (t: string, fn: (e: any) => void) => { hanterare[t] = fn; } };
  class R { body: string; constructor(b: string) { this.body = b; } async text() { return this.body; } }
  vm.runInNewContext(SW, { self, clients: {}, caches, fetch: fetchMock, URL, Response: R, Date, JSON, Promise, Set, setTimeout });
  const ek = () => lager.get('egenkontroll-sidor-v1');
  return { hanterare, fetch: fetchMock, lager, ek };
}

async function cacha(w: ReturnType<typeof ladda>, sida: string) {
  let lofte: Promise<unknown> | undefined;
  w.hanterare.message({ data: { typ: 'ek-cacha', sida }, waitUntil: (p: Promise<unknown>) => { lofte = p; } });
  await lofte;
}

async function hamta(w: ReturnType<typeof ladda>, req: { url: string; mode?: string; method?: string; referrer?: string }) {
  let s: Promise<any> | undefined;
  w.hanterare.fetch({ request: { method: 'GET', mode: 'cors', referrer: '', ...req }, respondWith: (p: Promise<any>) => { s = p; } });
  return s ? await s : undefined;
}

const nat = (chunk = 'page-1') => async (u: string) => {
  const p = u.startsWith('http') ? new URL(u).pathname : u;
  if (p.startsWith('/egenkontroll/')) return svar(html(chunk), `${ORIGIN}${p}`);
  return svar(`fil ${p}`, `${ORIGIN}${p}`);
};

describe('service workern: egenkontrollens runda utan täckning', () => {
  it('sparar rundans sida och dess filer', async () => {
    const w = ladda(nat());
    await cacha(w, SIDA);
    expect([...w.ek()!.keys()].sort()).toEqual(['/__ek-index', '/_next/static/chunks/page-1.js', '/_next/static/css/a.css', SIDA]);
  });

  it('utloggad (svaret blev /login) sparar ingenting, och en annan sökväg sparas aldrig', async () => {
    const w = ladda(async () => svar('login', `${ORIGIN}/login`));
    await cacha(w, SIDA);
    expect(w.ek()).toBeUndefined();
    const w2 = ladda(nat());
    await cacha(w2, '/admin');
    await cacha(w2, '/egenkontroll/../admin');
    expect(w2.ek()).toBeUndefined();
    expect(w2.fetch).not.toHaveBeenCalled();
  });

  it('utan nät: sidan (också med ?…) och filer rundan begär tas ur det sparade', async () => {
    let natet = true;
    const n = nat();
    const w = ladda(async (u) => { if (!natet) throw new Error('offline'); return n(u); });
    await cacha(w, SIDA);
    natet = false;
    const sida = await hamta(w, { url: `${ORIGIN}${SIDA}?x=1`, mode: 'navigate' });
    expect(sida.body).toBe(html('page-1'));
    const fil = await hamta(w, { url: `${ORIGIN}/_next/static/chunks/page-1.js`, referrer: `${ORIGIN}${SIDA}` });
    expect(fil.body).toBe('fil /_next/static/chunks/page-1.js');
  });

  it('med nät: sidan kommer från nätet, inte det sparade', async () => {
    const w = ladda(nat('page-1'));
    await cacha(w, SIDA);
    const w2Fetch = vi.fn(async () => svar('färsk', `${ORIGIN}${SIDA}`));
    w.fetch.mockImplementation(w2Fetch as any);
    expect((await hamta(w, { url: `${ORIGIN}${SIDA}`, mode: 'navigate' })).body).toBe('färsk');
  });

  it('bara de 12 senaste rundorna; filer som ingen sparad runda behöver tas bort', async () => {
    let i = 0;
    const w = ladda(async (u) => nat(`page-${i}`)(u));
    const sidor = Array.from({ length: 13 }, (_, k) => `/egenkontroll/obj${k}`);
    for (const s of sidor) { await cacha(w, s); i++; }
    const nycklar = [...w.ek()!.keys()];
    expect(nycklar).not.toContain('/egenkontroll/obj0');
    expect(nycklar).not.toContain('/_next/static/chunks/page-0.js');
    expect(nycklar).toContain('/egenkontroll/obj12');
    expect(nycklar).toContain('/_next/static/css/a.css'); // delad fil står kvar
  });

  it('allt annat rörs inte: andra sidor och andra sidors filer', async () => {
    const w = ladda(nat());
    expect(await hamta(w, { url: `${ORIGIN}/planering`, mode: 'navigate' })).toBeUndefined();
    expect(await hamta(w, { url: `${ORIGIN}/egenkontroll`, mode: 'navigate' })).toBeUndefined();
    expect(await hamta(w, { url: `${ORIGIN}/_next/static/chunks/x.js`, referrer: `${ORIGIN}/planering` })).toBeUndefined();
    expect(await hamta(w, { url: `${ORIGIN}/api/x`, referrer: `${ORIGIN}${SIDA}` })).toBeUndefined();
  });
});
