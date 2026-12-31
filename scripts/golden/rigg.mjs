// Golden-riggens kärna: startar Chromium mot dev-servern + mock-Supabase, hittar kartan UTAN att röra appens kod,
// tar ögonblicksbilder av kartans och sidans tillstånd och ger tryckhjälpare som fungerar likadant med mus och finger.
// Se scripts/golden/README.md.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sessionFor } from './mock-supabase.mjs';

const require = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../package.json'));
const pw = require('playwright');

export const OBJEKT_ID = '7469112c-9247-4250-bf32-73d63a76e284';
export const BAS = process.env.GOLDEN_BAS || 'http://127.0.0.1:3123';
export const MOCK = process.env.GOLDEN_MOCK || 'http://127.0.0.1:54399';
const COOKIE_NAMN = 'sb-127-auth-token'; // @supabase/ssr: sb-<första delen av värdnamnet>-auth-token

/** Läge = vilken maskin appen ska tro att den kör i. Samma sex som i CLAUDE.md. */
export const LAGEN = {
  planering: { url: `/planering?objekt=${OBJEKT_ID}`, ls: {}, gps: false },
  maskin: { url: '/maskin?som=A130743', ls: {}, gps: false }, // testläget som Elefant 26 (skotare)
  skordare: { url: '/maskin?som=PONS20SDJAA270231', ls: {}, gps: false }, // testläget som Giant (skördaren som är tilldelad Brokamåla)
  enhetsk: { url: `/planering?objekt=${OBJEKT_ID}`, ls: { enhet_maskin_id: 'PONS20SDJAA270231' }, gps: true }, // riktig geolocation, skördare (Giant)
  enhetsko: { url: `/planering?objekt=${OBJEKT_ID}`, ls: { enhet_maskin_id: 'A130743' }, gps: true }, // riktig geolocation, skotare
  planeringgps: { url: `/planering?objekt=${OBJEKT_ID}`, ls: {}, gps: true }, // /planering utan vald maskin MED riktig geolocation (förare på telefon, planerare ute på trakten) — 4N-3a omkörning
  valjmaskin: { url: '/planering?valjmaskin=1', ls: {}, gps: false }, // enhet utan vald maskin, felskärmens "Välj maskin": frågan "Vilken maskin är det här?" (scenariot uppstart)
};
export const INMATNINGAR = {
  mus: { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false },
  touch: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
};

// 1×1 transparent PNG: kartrutor och WMS svarar direkt (nätet nås inte, och en långsam ruta ger tidsbrus)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export const sov = (ms) => new Promise((r) => setTimeout(r, ms));
/** Tidsfaktor för ALLA väntetider i riggen (GOLDEN_TIDSFAKTOR). På en långsam körare (Actions: delad CPU, mjukvaru-GL) tar allt 5–10 gånger längre än
 *  lokalt (lokalt: 16 steg på ~350 s; Actions: ~50 min per par) — ett steg som faller på en tidsgräns är då ett riggfel, inte ett kodfel. */
export const TF = Math.max(1, Number(process.env.GOLDEN_TIDSFAKTOR || (process.env.CI ? 4 : 1))); // CI=true (GitHub Actions) → 4 om inget annat sägs
export const T = (ms) => Math.round(ms * TF);

/** Startar webbläsaren, loggar in (cookie), kopplar bort allt som inte är localhost och öppnar sidan. */
export async function starta({ lage, inmatning, start = { lat: 56.30138, lng: 14.473077 }, tid = '2026-12-17T07:30:00+01:00', extraLs = {} }) {
  const L = LAGEN[lage];
  const I = INMATNINGAR[inmatning];
  if (!L) throw new Error('okänt läge ' + lage);
  if (!I) throw new Error('okänd inmatning ' + inmatning);
  const browser = await pw.chromium.launch({
    executablePath: pw.chromium.executablePath(),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-vsync', '--mute-audio'],
  });
  const ctx = await browser.newContext({
    ...I, deviceScaleFactor: 1, locale: 'sv-SE', timezoneId: 'Europe/Stockholm',
    geolocation: { latitude: start.lat, longitude: start.lng, accuracy: 5 }, permissions: L.gps ? ['geolocation'] : [], serviceWorkers: 'block',
  });
  const s = sessionFor();
  await ctx.addCookies([{ name: COOKIE_NAMN, value: 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64url'), url: BAS }]);
  // Klockan startar på ett fast datum men går som vanligt (Date.now och timers) — "idag", hyttspårsdag och ålder blir lika varje körning.
  await ctx.addInitScript(HITTA_KARTA);
  await ctx.addInitScript(TIDSLINJE);
  // Klickloggning (GOLDEN_LOGG): varje click som når sidan sparas med klockslag, vilket element (data-testid) och data-pa vid klicket — ett dubbelklick på en av/på-rad syns då som två poster.
  if (process.env.GOLDEN_LOGG) await ctx.addInitScript(() => {
    window.__klick = [];
    for (const typ of ['click', 'dblclick']) document.addEventListener(typ, (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-testid]') : null;
      window.__klick.push({ t: Date.now(), typ, id: t ? t.getAttribute('data-testid') : (e.target && e.target.tagName) || '?', pa: t ? t.getAttribute('data-pa') : null, tillit: e.isTrusted });
    }, true);
  });
  await ctx.clock.install({ time: new Date(tid) });
  const ls = { ...L.ls, ...extraLs };
  await ctx.addInitScript((v) => { try { for (const [k, val] of Object.entries(v)) if (localStorage.getItem(k) === null) localStorage.setItem(k, val); } catch { /* */ } }, ls);
  await ctx.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort());
  await ctx.route(/\/api\/(forarkarta|wms-proxy)/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(T(30000));
  const fel = [];
  const h = { browser, ctx, page, lage, inmatning, fel, start, nav: [], konsol: [], ostabil: 0, krasch: false };
  page.on('pageerror', (e) => fel.push('PAGEERROR ' + String(e.message).slice(0, 200)));
  // Diagnos: varje navigering (omladdning mitt i en körning byter ut sidan under scenariot), krasch och konsolfel sparas så att ett fallet steg går att förklara
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) h.nav.push({ t: Date.now(), url: f.url().replace(BAS, '') }); });
  page.on('crash', () => { h.krasch = true; });
  if (process.env.GOLDEN_DIAG) await diagStart(h);
  if (process.env.GOLDEN_TACKNING) await (await import('./tackning.mjs')).tackStart(h, process.env.GOLDEN_TACKNING); // 4N-3a: V8-täckning per modul (bara rigg)
  page.on('console', (m) => { if (process.env.GOLDEN_KONSOLVARN && m.type() === 'warning' && /\[egenkontroll\]/.test(m.text())) { const rad = `${new Date().toISOString()} ${lage}/${inmatning} ${m.text().slice(0, 300)}`; console.error('      KONSOLVARN ' + rad); if (process.env.GOLDEN_KONSOLVARN.includes('/')) { try { fs.appendFileSync(process.env.GOLDEN_KONSOLVARN, rad + '\n'); } catch { /* */ } } } if (/Maximum update depth|Too many re-renders/i.test(m.text())) h.slinga = (h.slinga || 0) + 1; if (m.type() === 'error') { h.konsol.push(m.text().slice(0, 140)); if (h.konsol.length > 6) h.konsol.shift(); } });
  await page.goto(BAS + L.url, { waitUntil: 'domcontentloaded', timeout: T(180000) });
  await vantaKarta(h);
  return h;
}

export async function stang(h) { try { await h.tackning?.stopp(); } catch { /* */ } try { await h.browser.close(); } catch { /* */ } }

/** Tidslinje (utreder om något blir känt/synligt en rendering senare i en variant): en lugn provtagning var 50 ms av några väljare — när de FÖRST syns och varje
 *  gång de byter — plus första svarstid per tabell i /rest/v1 (resource timing) och namngivna markeringar från scenarierna (window.__tl.mark).
 *  Läser bara DOM och prestanda-API:t; ändrar inget i appen. Hamnar i varje stegs `tl` (jamfor.mjs läser inte fältet). Tiderna är performance.now() i sidan. */
const TIDSLINJE = () => {
  const tl = { forst: {}, byte: {}, resurs: {}, antalResurs: {} };
  window.__tl = tl;
  tl.mark = (namn) => { tl.mark_.push([namn, Math.round(performance.now())]); };
  tl.mark_ = [];
  const SEL = {
    lossa: '[data-testid="lossa-knapp"]',
    nedreRad: '[data-testid="skotar-nedre-rad"]',
    forstaLasset: '[data-testid="avlagg-forsta-lasset"]',
    testbanner: '[data-testid="test-flytta-mig"]',
    hemMeny: '[data-testid="hem-maskinmeny"]',
    vilkenMaskin: '[data-testid="vilken-maskin"]',
    stallVid: '[data-testid="test-stall-vid-avlagg"]',   // testbannern får skotarknapparna först när skotarrollen är känd
    korUt: '[data-testid="test-kor-ut"]',
    karta: '.maplibregl-map',
  };
  const synlig = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const nu = {};
  const kolla = () => {
    const t = Math.round(performance.now());
    for (const [k, s] of Object.entries(SEL)) {
      const e = document.querySelector(s); const syns = !!(e && synlig(e));
      if (syns !== !!nu[k]) { nu[k] = syns; (tl.byte[k] = tl.byte[k] || []).push([t, syns ? 1 : 0]); if (syns && tl.forst[k] === undefined) tl.forst[k] = t; }
    }
  };
  setInterval(kolla, 50);
  try {
    new PerformanceObserver((lista) => {
      for (const r of lista.getEntries()) {
        const m = /\/rest\/v1\/([a-z_0-9]+)/.exec(r.name); if (!m) continue;
        tl.antalResurs[m[1]] = (tl.antalResurs[m[1]] || 0) + 1;
        if (tl.resurs[m[1]] === undefined) tl.resurs[m[1]] = Math.round(r.responseEnd);
      }
    }).observe({ type: 'resource', buffered: true });
  } catch { /* */ }
};

/** Installeras före sidans egen kod. window.__gm() ger kartan som lever just nu (sidan byter karta när den går från planeringen till körvyn),
 *  genom att gå uppåt i React-trädet från kartans element. Ingen kod i appen exponerar kartan. */
const HITTA_KARTA = () => {
  const ärKarta = (x) => x && typeof x === 'object' && typeof x.getStyle === 'function' && typeof x.queryRenderedFeatures === 'function';
  const levande = (m) => m && m.style && typeof m.getContainer === 'function' && m.getContainer().isConnected;
  window.__gm = () => {
    if (levande(window.__goldenMap)) return window.__goldenMap;
    const els = [...document.querySelectorAll('.maplibregl-map')];
    for (const el of els) {
      const nyckel = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
      let f = nyckel ? el[nyckel] : null;
      for (let d = 0; f && d < 60; d++, f = f.return) {
        for (let hk = f.memoizedState; hk && typeof hk === 'object'; hk = hk.next) {
          const v = hk.memoizedState;
          const m = ärKarta(v) ? v : v && typeof v === 'object' && ärKarta(v.current) ? v.current : null;
          if (levande(m) && m.getContainer() === el) { window.__goldenMap = m; return m; }
        }
      }
    }
    return null;
  };
};

export async function vantaKarta(h, maxMs = T(90000)) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (await h.page.evaluate(() => !!(window.__gm && window.__gm()))) {
      await h.page.waitForFunction(() => { const m = window.__gm(); return m && m.isStyleLoaded && m.isStyleLoaded(); }, null, { timeout: T(60000) }).catch(() => {});
      return;
    }
    await sov(500);
  }
  throw new Error('kartan hittades inte');
}

/** Väntar tills kartan står still och sidan lugnat sig. Returnerar false om det inte blev lugnt inom tidsgränsen (räknas i h.ostabil, aldrig tyst). */
export async function lugn(h, ms = 800) {
  await sov(ms);
  // Kartan står still OCH stilen har varit tyst ett tag (appens effekter sätter om lager på timers och på `styledata` — ett ögonblicksbild
  // som tas mitt i det ger ett övergående läge som inte är något kodfel; se "Fel hittade vid flytt" i CLAUDE.md)
  let lugnt = true;
  await h.page.waitForFunction(() => {
    const m = window.__gm && window.__gm();
    if (!m) return true;
    if (!m.__sdT) { m.__sdT = Date.now(); m.on('styledata', () => { m.__sdT = Date.now(); }); }
    // paneler och kort glider in/ut med CSS-övergångar: under programvaru-GL tar de längre än 250 ms, så vänta in alla ändliga animationer
    const gar = document.getAnimations().some((a) => a.playState === 'running' && a.effect && Number.isFinite(a.effect.getComputedTiming().iterations));
    return !m.isMoving() && !m.isZooming() && !m.isRotating() && Date.now() - m.__sdT > 1200 && !gar;
  }, null, { timeout: T(20000), polling: 250 }).catch(() => { lugnt = false; });
  if (!lugnt) h.ostabil++;
  await sov(300);
  return lugnt;
}

/** Villkoret för en ögonblicksbild: kartan står still (inga övergångar, ingen kamerarörelse, stilen tyst), inga ändliga CSS-animationer pågår OCH
 *  elementens lägen i sidan är desamma i två avläsningar med 400 ms emellan (en panel som glider in har olika läge i avläsningarna).
 *  Returnerar false om det inte blev stabilt inom tidsgränsen — då märks bilden `ostabil` och jamfor.mjs räknar det som riggfel, aldrig som skillnad. */
export async function stabil(h, maxMs = T(45000)) {
  const t0 = Date.now();
  const las = () => h.page.evaluate(() => {
    const m = window.__gm && window.__gm();
    const kartaStill = !m || (!m.isMoving() && !m.isZooming() && !m.isRotating());
    if (m && !m.__sdT) { m.__sdT = Date.now(); m.on('styledata', () => { m.__sdT = Date.now(); }); }
    const stilTyst = !m || Date.now() - m.__sdT > 1200;
    const gar = document.getAnimations().some((a) => a.playState === 'running' && a.effect && Number.isFinite(a.effect.getComputedTiming().iterations));
    const lagen = [];
    for (const e of document.querySelectorAll('[data-testid], button, [role="button"], [role="dialog"], [role="switch"], input, select')) {
      if (e.closest('.maplibregl-canvas-container, .maplibregl-ctrl')) continue;
      const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) continue;
      lagen.push(`${e.getAttribute('data-testid') || e.tagName}:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`);
    }
    return { karta: kartaStill && stilTyst, gar, sig: lagen.join('|') };
  }).catch(() => null);
  // Två krav. HÅRT: inga ändliga CSS-animationer och samma lägen på sidans element i två avläsningar 400 ms isär (en panel som glider in har olika läge) — saknas det
  // blir bilden `ostabil` och räknas som riggfel. MJUKT: kartan still och stilen tyst; körvyn håller i vissa lägen (position nära ett larm, testpositionen som skickas om var 3:e s)
  // kartan i ständig lätt rörelse, så det väntas på högst 12 s och sedan tas bilden ändå (kartans läge i position-stegen jämförs grovt i jamfor.mjs).
  const mjukSlut = t0 + T(12000);
  let forra = null, sistaOrsak = '';
  while (Date.now() - t0 < maxMs) {
    const a = await las();
    if (a) {
      const hart = !a.gar && forra !== null && a.sig === forra;
      if (hart && (a.karta || Date.now() > mjukSlut)) return true;
      sistaOrsak = a.gar ? 'animation pågår' : forra !== null && a.sig !== forra ? 'lägen ändras mellan två avläsningar' : a.karta ? '' : 'kartan eller stilen rör sig';
      forra = a.gar ? null : a.sig;
    } else forra = null;
    await sov(400);
  }
  h.ostabil++;
  h.ostabilOrsak = sistaOrsak;
  return false;
}

/** Läget i sidan just nu — för att kunna förklara ett steg som föll. */
export async function diagnos(h) {
  const d = await h.page.evaluate(() => ({
    gm: !!(window.__gm && window.__gm()), kartor: document.querySelectorAll('.maplibregl-map').length,
    url: location.pathname + location.search, redo: document.readyState,
    svart: !!document.querySelector('[data-testid="svart-innehall"]'),
  })).catch((e) => ({ utvärdering: 'misslyckades: ' + String(e.message).split('\n')[0].slice(0, 80) }));
  return { ...d, stangd: h.page.isClosed(), krasch: h.krasch, navigeringar: h.nav.length, konsol: h.konsol.slice(-3), sidfel: h.fel.slice(-2), ostabil: h.ostabil, ...diagExtra(h) };
}

// ── Djupare diagnos (GOLDEN_DIAG=1): räknar React-commits utan att fråga sidan, mäter webbläsarens CPU utifrån och kan pausa JS-tråden för att se var den står ─
const DIAG_HOOK = () => {
  // Minimal DevTools-hook: React anropar onCommitFiberRoot efter varje commit. Räknaren rapporteras till rutten via en bindning var 25:e commit,
  // så siffran finns kvar i noden även när sidan sedan låser sig (page.evaluate går inte att använda då).
  let n = 0, id = 0;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject(r) { this.renderers.set(++id, r); return id; },
    onCommitFiberRoot() { n++; if (n % 25 === 0 && window.__gDiagRapport) window.__gDiagRapport(n); },
    onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {}, setStrictMode() {},
  };
  window.__gCommits = () => n;
};
async function diagStart(h) {
  h.diag = { commits: 0, commitTid: [], cpu: [] };
  await h.ctx.addInitScript(DIAG_HOOK);
  await h.page.exposeBinding('__gDiagRapport', (_s, n) => { h.diag.commits = n; h.diag.commitTid.push([Date.now(), n]); if (h.diag.commitTid.length > 40) h.diag.commitTid.shift(); });
  // CPU per webbläsarprocess, mätt från webbläsaren själv: går att läsa också när sidans JS-tråd är blockerad
  try {
    const b = await h.browser.newBrowserCDPSession();
    h.diag.poll = setInterval(async () => {
      try {
        const { processInfo } = await b.send('SystemInfo.getProcessInfo');
        h.diag.cpu.push({ t: Date.now(), p: processInfo.map((x) => ({ typ: x.type, cpu: x.cpuTime })) });
        if (h.diag.cpu.length > 30) h.diag.cpu.shift();
      } catch { /* */ }
    }, 5000);
  } catch { /* */ }
  h.browser.on('disconnected', () => { try { clearInterval(h.diag.poll); } catch { /* */ } });
}
/** Det som finns i noden utan att fråga sidan: commits per sekund de senaste mätpunkterna och CPU-sekunder per process under de senaste 5 s-intervallen. */
export function diagExtra(h) {
  const d = h.diag; if (!d) return {};
  const ct = d.commitTid, ut = { commitsTotalt: d.commits, slinga: h.slinga || 0 };
  if (ct.length >= 2) { const a = ct[Math.max(0, ct.length - 8)], b = ct[ct.length - 1]; ut.commitsPerSek = Math.round(((b[1] - a[1]) / Math.max(1, (b[0] - a[0]) / 1000)) * 10) / 10; ut.senasteCommitFor = Math.round((Date.now() - b[0]) / 1000) + ' s sedan'; }
  const c = d.cpu; if (c.length >= 2) {
    const a = c[c.length - 2], b = c[c.length - 1], dt = (b.t - a.t) / 1000;
    ut.cpuProcent = b.p.map((x, i) => ({ typ: x.typ, pct: a.p[i] ? Math.round(((x.cpu - a.p[i].cpu) / dt) * 100) : null })).filter((x) => x.pct !== null && x.pct > 5);
  }
  return { diag: ut };
}
/** Pausar sidans JS-tråd och läser anropsstapeln: visar var en loop står. Tom om tråden inte kör JS (väntar i GPU/webbläsaren). */
export async function stackNu(h, ms = 6000) {
  try {
    const c = await h.ctx.newCDPSession(h.page);
    await c.send('Debugger.enable');
    const hit = new Promise((res) => { c.once('Debugger.paused', (e) => res(e.callFrames.slice(0, 14).map((f) => `${f.functionName || '(anonym)'} ${String(f.url).replace(BAS, '').replace(/\?.*$/, '').slice(-60)}:${f.location.lineNumber + 1}`))); });
    await c.send('Debugger.pause');
    const r = await Promise.race([hit, new Promise((res) => setTimeout(() => res(null), ms))]);
    try { await c.send('Debugger.resume'); } catch { /* */ }
    return r || 'JS-tråden stannade inte inom ' + ms + ' ms (kör inget JS, eller sidan är helt låst)';
  } catch (e) { return 'stack misslyckades: ' + String(e.message).slice(0, 100); }
}

// ── Tryck: mus och finger ger samma sak för anroparen ───────────────────────────────────────────────────────
export async function tryckXY(h, x, y) {
  if (process.env.GOLDEN_LOGG) console.error(`      tryck ${new Date().toISOString().slice(11, 23)} (${Math.round(x)},${Math.round(y)}) ${h.inmatning}`);
  if (h.inmatning === 'touch') await h.page.touchscreen.tap(x, y);
  else { await h.page.mouse.move(x, y); await h.page.mouse.down(); await h.page.mouse.up(); }
}
/**
 * Håller testpositionen färsk (testlägena /maskin?som=…). Appen skickar själv om positionen var 3:e s (`flyttaTestPosition`), men på en långsam
 * Actions-körare (programvaru-GL, tidsfaktor 4) kan den timern släpa så långt att fixen blir äldre än 10 s (ZON.FERSK_FIX_MS), och då försvinner
 * "Lossa"-knappen strax före ögonblicksbilden — i FÖRE och EFTER lika ofta, men det ser ut som en skillnad. Riggen skickar därför om SAMMA position utifrån
 * (ett syntetiskt klick på kartans behållare, som "Flytta mig hit" fångar) var 2,5:e s och direkt före varje ögonblicksbild (`friskaTestPosition`).
 * Samma för FÖRE och EFTER. Ändrar ingenting i appen och döljer ingenting: scenariot väntar inte på Lossa.
 * Gäller bara medan "Flytta mig hit" är på (annars skulle klicket nå kartans vanliga lyssnare) — kontrolleras i sidan före varje sändning.
 */
const OMSAND_MS = 2500;
export async function friskaTestPosition(h) {
  const p = h.testPos;
  if (!p || h.krasch || process.env.GOLDEN_UTAN_OMSAND) return false;   // GOLDEN_UTAN_OMSAND=1: som före (bara appens egen omsändning), för jämförelse
  const ok = await h.page.evaluate(([lng, lat]) => {
    const m = window.__gm && window.__gm();
    const knapp = document.querySelector('[data-testid="test-flytta-mig"]');
    if (!m || !knapp || knapp.getAttribute('aria-pressed') === 'false') return false;
    const q = m.project([lng, lat]); const c = m.getContainer(); const r = c.getBoundingClientRect();
    const x = r.left + q.x, y = r.top + q.y;
    // bara klicket: ett syntetiskt pointerdown utan pointerup startar appens långtryck (Högar i ett område, 0,5 s) — kopplaFlyttaMig behöver det inte
    c.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, cancelable: true }));
    return true;
  }, [p.lng, p.lat]).catch(() => false);
  // diagnostik (visas i loggen, ingår aldrig i jämförelsen): hur många omsändningar som gick fram och när den senaste gjorde det
  const d = (h.omsand = h.omsand || { ok: 0, nej: 0, senast: 0 });
  if (ok) { d.ok++; d.senast = Date.now(); } else d.nej++;
  return ok;
}
/** Startar omsändningen; returnerar en stoppfunktion. `lng`/`lat` = positionen som just sattes. */
export function hallTestPosition(h, lng, lat) {
  h.testPos = { lng, lat };
  if (h.testPosTimer) clearInterval(h.testPosTimer);
  h.testPosTimer = setInterval(() => { friskaTestPosition(h); }, OMSAND_MS);
  return () => { clearInterval(h.testPosTimer); h.testPosTimer = null; h.testPos = null; };
}
/** Tryck på en geografisk punkt (kartan projicerar till skärmen). */
export async function tryckPaKarta(h, lng, lat) {
  const p = await h.page.evaluate(([a, b]) => { const m = window.__gm(); const q = m.project([a, b]); const r = m.getContainer().getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, [lng, lat]);
  await tryckXY(h, p.x, p.y);
  return p;
}
export async function tryckSel(h, sel, { timeout = T(10000) } = {}) {
  const el = h.page.locator(sel).first();
  await el.waitFor({ state: 'visible', timeout });
  const b = await el.boundingBox();
  await tryckXY(h, b.x + b.width / 2, b.y + b.height / 2);
}
export async function tryckText(h, text, { exakt = true, timeout = T(10000) } = {}) {
  const el = h.page.getByText(text, { exact: exakt }).first();
  await el.waitFor({ state: 'visible', timeout });
  const b = await el.boundingBox();
  await tryckXY(h, b.x + b.width / 2, b.y + b.height / 2);
}
export async function finns(h, sel) { return (await h.page.locator(sel).count()) > 0 && (await h.page.locator(sel).first().isVisible().catch(() => false)); }

/** Dra över kartan (mus: nedtryckt musknapp; finger: CDP-touch). */
export async function dra(h, x0, y0, x1, y1, steg = 8) {
  // Alla händelser skickas utan väntan mellan sig: en musknapp som hålls i 500 ms utan rörelse är ett långtryck i appen (skotarläget startar "Högar i ett område"),
  // och under programvaru-GL kan varje enskilt anrop ta flera hundra ms. Protokollet behåller ordningen.
  const x = (i) => x0 + ((x1 - x0) * i) / steg, y = (i) => y0 + ((y1 - y0) * i) / steg;
  if (h.inmatning === 'touch') {
    const cdp = await h.ctx.newCDPSession(h.page);
    const pkt = (xx, yy) => [{ x: xx, y: yy, id: 1 }];
    const p = [cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pkt(x0, y0) })];
    for (let i = 1; i <= steg; i++) p.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pkt(x(i), y(i)) }));
    p.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
    await Promise.all(p);
    await cdp.detach();
  } else {
    await h.page.mouse.move(x0, y0);
    const p = [h.page.mouse.down()];
    for (let i = 1; i <= steg; i++) p.push(h.page.mouse.move(x(i), y(i)));
    p.push(h.page.mouse.up());
    await Promise.all(p);
  }
}
/** Håll fingret/musknappen stilla (långtryck). */
export async function hall(h, x, y, ms = 700) {
  if (h.inmatning === 'touch') {
    const cdp = await h.ctx.newCDPSession(h.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await sov(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else { await h.page.mouse.move(x, y); await h.page.mouse.down(); await sov(ms); await h.page.mouse.up(); }
}

/** Ställ GPS (bara lägen med riktig geolocation). */
export async function gps(h, lat, lng, accuracy = 5) { await h.ctx.setGeolocation({ latitude: lat, longitude: lng, accuracy }); await sov(900); }

/** Väntar tills maskinens prick (maskin-source) står inom tolM meter från målet: telefon-GPS-filtret släpper inte igenom stora hopp på en gång. */
export async function gpsFram(h, lat, lng, ms = 12000, tolM = 8) {
  await h.page.waitForFunction(([la, ln, tol]) => {
    const m = window.__gm && window.__gm(); if (!m) return false;
    const s = m.getStyle().sources['maskin-source']; const f = s && s.data && s.data.features && s.data.features[0];
    if (!f || !f.geometry || !f.geometry.coordinates) return false;
    const [x, y] = f.geometry.coordinates;
    return Math.hypot((y - la) * 111320, (x - ln) * 111320 * Math.cos(la * Math.PI / 180)) < tol;
  }, [lat, lng, tolM], { timeout: T(ms), polling: 300 }).catch(() => {});
}

export async function skrivningar(h, nollstall = true) {
  const r = await fetch(MOCK + '/__journal').then((x) => x.json());
  if (nollstall) await fetch(MOCK + '/__reset');
  return r.filter((x) => x.m !== 'GET' && !x.las);
}

// ── Ögonblicksbild ───────────────────────────────────────────────────────────────────────────────────────────
/** Allt som jämförs mellan FÖRE och EFTER. Rått (utom avrundning av flyttal); jämför.mjs gör normaliseringen. */
export async function bild(h, namn, extra = {}) {
  await h.page.waitForFunction(() => window.__gm && window.__gm(), null, { timeout: T(60000) });
  // Ögonblicksbilden tas först när allt står still (se stabil); blir det inte stilla inom tidsgränsen märks bilden så att det inte kan läsas som en kodskillnad
  const ostabil = !(await stabil(h));
  const data = await h.page.evaluate(() => {
    const m = window.__gm();
    const rund = (v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v);
    const stil = m.getStyle();
    const lager = {};
    for (const l of stil.layers) {
      lager[l.id] = JSON.stringify({ t: l.type, s: l.source, sl: l['source-layer'], z: [l.minzoom, l.maxzoom], f: l.filter, lay: l.layout, p: l.paint });
    }
    const kallor = {};
    for (const [id, s] of Object.entries(stil.sources)) {
      if (s.type !== 'geojson') { kallor[id] = { typ: s.type }; continue; }
      const d = s.data;
      const fs = d && d.features ? d.features : [];
      // markeringars id är Date.now() — varje körning får ett eget: millisekundtider (13 siffror) räknas som '<ms>' i hashen, som jamfor.mjs gör för övriga celler
      const str = JSON.stringify(d || null).replace(/\b1[67]\d{11}\b/g, '<ms>');
      let hash = 0; for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) | 0;
      kallor[id] = { typ: 'geojson', n: fs.length, hash, tecken: str.length };
    }
    const c = m.getCenter();
    const sy = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 ? r : null; };
    const dom = [];
    for (const e of document.querySelectorAll('[data-testid], button, [role="button"], [role="dialog"], [role="switch"], input, select')) {
      if (e.closest('.maplibregl-canvas-container, .maplibregl-ctrl')) continue;
      const r = sy(e); if (!r) continue;
      dom.push({ id: e.getAttribute('data-testid') || '', tag: e.tagName.toLowerCase(), t: (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90), x: Math.round(r.left / 4) * 4, y: Math.round(r.top / 4) * 4, w: Math.round(r.width / 4) * 4, h: Math.round(r.height / 4) * 4 });
    }
    const ls = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = (localStorage.getItem(k) || '').length; }
    // maskinens position (maskin-source) och närmaste avlägg (skotar-avlagg-source), i meter
    const pkt = (id) => { const sc = stil.sources[id]; const f = sc && sc.data && sc.data.features ? sc.data.features : []; return f.filter((x) => x.geometry && x.geometry.type === 'Point').map((x) => ({ c: x.geometry.coordinates, e: x.properties || {} })); };
    const hav = (a, b) => { const R = 6371000, r = Math.PI / 180; const dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
    const mask = pkt('maskin-source')[0];
    const avl = pkt('skotar-avlagg-source');
    const diag = { maskin: mask ? mask.c.map((v) => Math.round(v * 1e5) / 1e5) : null, avlagg: mask ? avl.map((a) => ({ nr: a.e.nummer, m: Math.round(hav(mask.c, a.c)) })).sort((x, y) => x.m - y.m).slice(0, 3) : null, lossa: dom.some((d) => /lossa/i.test(d.id) || /^Lossa/.test(d.t)) };
    return {
      diag,
      karta: { c: [rund(c.lng), rund(c.lat)], z: Math.round(m.getZoom() * 100) / 100, b: Math.round(m.getBearing() * 10) / 10, p: Math.round(m.getPitch() * 10) / 10 },
      lager, ordning: stil.layers.map((l) => l.id), kallor, dom,
      url: location.pathname + location.search, hist: history.length, ls,
      bild: document.body.innerText.replace(/\s+/g, ' ').slice(0, 1200),
    };
  });
  const sk = await skrivningar(h);
  // Lossa-diagnostik: var maskinen står mot avläggen, och hur färsk den senaste omsändningen av testpositionen var. Jämförs aldrig (jamfor.mjs läser bara kända fält).
  const om = h.omsand || { ok: 0, nej: 0, senast: 0 };
  const diag = { omsandOk: om.ok, omsandNej: om.nej, sedanOmsandMs: om.senast ? Date.now() - om.senast : null, ...data.diag };
  delete data.diag;
  return { namn, ...data, diag, ...(ostabil ? { ostabil: h.ostabilOrsak || true } : {}), skriv: sk.map((x) => ({ m: x.m, p: x.p, q: x.q, body: x.body })), ...extra };
}
