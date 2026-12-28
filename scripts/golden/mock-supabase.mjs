#!/usr/bin/env node
// Mock-Supabase för golden-riggen (scripts/golden/README.md).
//
// Låtsas vara Supabase (PostgREST + Auth + Storage) så att appen går att köra i en riktig webbläsare utan nät
// och utan att röra prod. Svaren kommer ur scripts/golden/fixtures/ (rader från prod, bara SELECT, Brokamåla 1:5 V-H -26):
//   fixtures/<tabell>.json        en lista rader. GET /rest/v1/<tabell> svarar med dem, filtrerade med de vanliga
//                                 PostgREST-filtren (eq, in, is, gte …); finns ingen fil svarar den [].
//   fixtures/rpc/<funktion>.json  svaret på POST /rest/v1/rpc/<funktion>; finns ingen fil svarar den [].
// Skrivningar (POST/PATCH/PUT/DELETE) sparas INTE — de loggas bara, så att en golden kan jämföra vad appen försökte skriva:
//   GET /__journal  → alla skrivningar och alla läsningar sedan sist (JSON), GET /__reset nollställer.
//   GET /__okanda   → tabeller och rpc som appen frågat efter och som saknar fixtur (att fylla på).
//
// Användning: node scripts/golden/mock-supabase.mjs [port]   (standard 54399). Ingen hemlighet, inga beroenden.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HAR = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HAR, 'fixtures');
const PORT = Number(process.argv[2] || process.env.MOCK_PORT || 54399);

export const ANVANDARE = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'golden-admin@example.invalid',
};

const cache = new Map();
function fixtur(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const fil = path.join(FIX, rel + '.json');
  let v = null;
  try { v = JSON.parse(fs.readFileSync(fil, 'utf8')); } catch { v = null; }
  // MOCK_ROLL=forare: den inloggade medarbetaren är en förare i stället för admin (steg 4N-0b: förare på /planering utan vald maskin).
  // MOCK_OBJEKT_STATUS=planerad: traktens status (steg 4N-0b: "Starta körning"-pillen syns bara på en planerad/oplanerad trakt).
  if (rel === 'objekt' && process.env.MOCK_OBJEKT_STATUS && Array.isArray(v)) v = v.map((r) => ({ ...r, status: process.env.MOCK_OBJEKT_STATUS }));
  if (rel === 'medarbetare' && process.env.MOCK_ROLL && Array.isArray(v)) v = v.map((r) => ({ ...r, roll: process.env.MOCK_ROLL }));
  cache.set(rel, v);
  return v;
}

const journal = [];
const okanda = new Set();

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Type');
}

function json(res, status, body, extra = {}) {
  cors(res);
  res.writeHead(status, { 'Content-Type': 'application/json', ...extra });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

// ── PostgREST-filter (det appen använder; allt annat ignoreras = raden släpps igenom) ──────────────────────────
const STYR = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'apikey']);
function varde(rad, kol) {
  if (kol.includes('->')) return undefined; // JSON-sökväg: stöds inte
  return rad[kol];
}
function lika(a, b) {
  if (a === null || a === undefined) return b === 'null';
  return String(a) === b;
}
function matcha(rad, kol, uttryck) {
  let neg = false;
  let u = uttryck;
  if (u.startsWith('not.')) { neg = true; u = u.slice(4); }
  const i = u.indexOf('.');
  const op = u.slice(0, i);
  const v = u.slice(i + 1);
  const x = varde(rad, kol);
  if (x === undefined && !(kol in rad)) return true; // okänd kolumn: släpp igenom
  let ok;
  switch (op) {
    case 'eq': ok = lika(x, v); break;
    case 'neq': ok = !lika(x, v); break;
    case 'is': ok = v === 'null' ? x === null || x === undefined : v === 'true' ? x === true : v === 'false' ? x === false : true; break;
    case 'in': {
      const lista = v.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''));
      ok = lista.includes(String(x));
      break;
    }
    case 'gt': ok = x > (isNaN(Number(v)) ? v : Number(v)); break;
    case 'gte': ok = x >= (isNaN(Number(v)) ? v : Number(v)); break;
    case 'lt': ok = x < (isNaN(Number(v)) ? v : Number(v)); break;
    case 'lte': ok = x <= (isNaN(Number(v)) ? v : Number(v)); break;
    case 'like':
    case 'ilike': {
      const re = new RegExp('^' + v.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', op === 'ilike' ? 'i' : '');
      ok = re.test(String(x ?? ''));
      break;
    }
    default: ok = true;
  }
  return neg ? !ok : ok;
}
function filtrera(rader, sp) {
  let ut = rader;
  for (const [kol, uttryck] of sp.entries()) {
    if (STYR.has(kol) || kol === 'or' || kol === 'and') continue;
    ut = ut.filter((r) => matcha(r, kol, uttryck));
  }
  const ord = sp.get('order');
  if (ord) {
    const [kol, rikt] = ord.split(',')[0].split('.');
    ut = [...ut].sort((a, b) => (a[kol] > b[kol] ? 1 : a[kol] < b[kol] ? -1 : 0) * (rikt === 'desc' ? -1 : 1));
  }
  const off = Number(sp.get('offset') || 0);
  const lim = sp.get('limit');
  ut = ut.slice(off, lim ? off + Number(lim) : undefined);
  return ut;
}

/** select=alias:kol->>nyckel  (JSON-fält som egen kolumn, t.ex. andradTs:data->>andradTs). Övrig select ignoreras (alla kolumner skickas). */
function medAlias(rader, sel) {
  if (!sel) return rader;
  const al = [...sel.matchAll(/(\w+):(\w+)->>?(\w+)/g)];
  if (!al.length) return rader;
  return rader.map((r) => {
    const ut = { ...r };
    for (const [, alias, kol, nyckel] of al) ut[alias] = r[kol] && typeof r[kol] === 'object' ? (r[kol][nyckel] ?? null) : null;
    return ut;
  });
}

async function lasBody(req) {
  const delar = [];
  for await (const d of req) delar.push(d);
  const s = Buffer.concat(delar).toString('utf8');
  if (!s) return null;
  try { return JSON.parse(s); } catch { return s; }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); res.end(); return; }

  if (p === '/__reset') { journal.length = 0; okanda.clear(); return json(res, 200, { ok: true }); }
  if (p === '/__journal') return json(res, 200, journal);
  if (p === '/__okanda') return json(res, 200, [...okanda].sort());

  // ── Auth ───────────────────────────────────────────────────────────────────────────────────────────────────
  if (p === '/auth/v1/user') {
    return json(res, 200, {
      id: ANVANDARE.id, aud: 'authenticated', role: 'authenticated', email: ANVANDARE.email,
      app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
    });
  }
  if (p.startsWith('/auth/v1/token')) {
    const nu = Math.floor(Date.now() / 1000);
    return json(res, 200, sessionFor(nu));
  }
  if (p.startsWith('/auth/v1/')) return json(res, 204, undefined);

  // ── Storage: signerade adresser och filer ─────────────────────────────────────────────────────────────────
  if (p.startsWith('/storage/v1/object/sign/')) {
    const bit = p.replace('/storage/v1/object/sign/', '');
    return json(res, 200, { signedURL: `/object/sign/${bit}?token=golden` });
  }
  if (p.startsWith('/storage/v1/')) return json(res, 404, { error: 'not_found', message: 'golden-mock: ingen fil' });

  // ── PostgREST ─────────────────────────────────────────────────────────────────────────────────────────────
  if (p.startsWith('/rest/v1/')) {
    const namn = p.slice('/rest/v1/'.length);
    const body = req.method === 'GET' || req.method === 'HEAD' ? null : await lasBody(req);
    const rpc = namn.startsWith('rpc/');
    const post = { m: req.method, p: namn, q: url.search.slice(1), body };
    if (rpc) {
      const fn = namn.slice(4);
      const f = fixtur('rpc/' + fn);
      if (f === null) okanda.add('rpc/' + fn);
      journal.push({ ...post, las: true });
      return json(res, 200, f === null ? [] : f);
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const alla = fixtur(namn);
      if (alla === null) okanda.add(namn);
      const rader = medAlias(filtrera(Array.isArray(alla) ? alla : [], url.searchParams), url.searchParams.get('select'));
      journal.push({ ...post, las: true, rader: rader.length });
      const range = `0-${Math.max(rader.length - 1, 0)}/${rader.length}`;
      const accept = req.headers.accept || '';
      if (accept.includes('vnd.pgrst.object')) {
        if (rader.length === 1) return json(res, 200, rader[0], { 'Content-Range': range });
        return json(res, 406, { code: 'PGRST116', details: `The result contains ${rader.length} rows`, message: 'JSON object requested, multiple (or no) rows returned' });
      }
      cors(res);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Range': range });
      res.end(req.method === 'HEAD' ? '' : JSON.stringify(rader));
      return;
    }
    // skrivning: loggas, sparas aldrig
    journal.push(post);
    const vill = (req.headers.prefer || '').includes('return=representation');
    if (req.method === 'DELETE') return json(res, vill ? 200 : 204, vill ? [] : undefined);
    const svar = Array.isArray(body) ? body : body && typeof body === 'object' ? [body] : [];
    return json(res, req.method === 'POST' ? 201 : 200, vill ? svar : undefined);
  }

  json(res, 404, { error: 'golden-mock: okänd adress ' + p });
});

function b64u(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }

/** En session som middleware (getClaims → /auth/v1/user) och webbläsarklienten släpper igenom. HS256 + inget kid = ingen JWKS behövs. */
export function sessionFor(nu = Math.floor(Date.now() / 1000)) {
  const payload = { sub: ANVANDARE.id, aud: 'authenticated', role: 'authenticated', email: ANVANDARE.email, exp: nu + 3600 * 24 * 7, iat: nu };
  const token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u(payload)}.golden`;
  return {
    access_token: token, token_type: 'bearer', expires_in: 3600 * 24 * 7, expires_at: nu + 3600 * 24 * 7, refresh_token: 'golden-refresh',
    user: { id: ANVANDARE.id, aud: 'authenticated', role: 'authenticated', email: ANVANDARE.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '127.0.0.1', () => console.log(`golden-mock lyssnar på http://127.0.0.1:${PORT}`));
}
export { server };
