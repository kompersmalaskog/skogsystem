#!/usr/bin/env node
// Kör ett antal scenarier i ETT läge med EN inmatning och skriver ögonblicksbilderna som JSON.
//   node scripts/golden/golden.mjs --lage planering --inmatning mus --ut /tmp/golden/fore1-planering-mus.json [--scen start,plus]
// Servrarna (mock-Supabase + next dev) ska redan köra: scripts/golden/server.sh start.
import fs from 'node:fs';
import path from 'node:path';
import * as R from './rigg.mjs';
import { SCENARIER, ORDNING } from './scenarier.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const lage = arg('lage', 'planering');
const inmatning = arg('inmatning', 'mus');
const ut = arg('ut', `/tmp/golden-${lage}-${inmatning}.json`);
const scen = (arg('scen', '') || '').split(',').filter(Boolean);
const lista = scen.length ? scen : ORDNING;

await fetch(R.MOCK + '/__reset');
const h = await R.starta({ lage, inmatning });
const steg = [];
const t0 = Date.now();
const omforsok = [];
for (const namn of lista) {
  const f = SCENARIER[namn];
  if (!f) { console.error('okänt scenario', namn); continue; }
  const tagna = async (s) => { const t = Date.now(); const b = await R.bild(h, `${namn}/${s}`); b.bildMs = Date.now() - t; b.tMs = Date.now() - t0; steg.push(b); if (process.env.GOLDEN_LOGG) console.error(`   ${Math.round((Date.now() - t0) / 1000)} s  ${namn}/${s}`); };
  // Ett omförsök per scenario: ett steg som faller på en tidsgräns (långsam körare) görs om en gång; stegen från det misslyckade försöket kastas,
  // så en körning aldrig har dubbla steg. Misslyckas även omförsöket skrivs `namn/FEL` med diagnos (läget i sidan när det föll).
  const fore = steg.length;
  let fel1 = null;
  // Omförsöket måste börja från samma läge som första försöket: ett scenario som flyttat/zoomat kartan innan det föll (panorera: drag + hjulzoom)
  // gav annars ett annat slutläge i den variant som råkade få ett omförsök (zoom 17,6 mot 17,2) — ett riggfel, inte en skillnad i appen.
  const kam0 = await h.page.evaluate(() => { try { const m = window.__gm(); const c = m.getCenter(); return { center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() }; } catch { return null; } }).catch(() => null);
  try { await f(h, tagna); } catch (e) { fel1 = e; }
  if (fel1) {
    const d1 = await R.diagnos(h);
    console.error(`   ${namn} föll (försök 1): ${String(fel1.message).split('\n')[0].slice(0, 120)} ${JSON.stringify(d1)}`);
    steg.length = fore;
    await h.page.keyboard.press('Escape').catch(() => {});
    await R.sov(R.T(1500));
    if (kam0) await h.page.evaluate((k) => { try { window.__gm().jumpTo(k); } catch {} }, kam0).catch(() => {});
    await R.lugn(h, 1500);
    try { await f(h, tagna); omforsok.push(namn); for (const b of steg.slice(fore)) b.forsok = 2; }
    catch (e) {
      const d2 = await R.diagnos(h);
      console.error(`   ${namn} föll (försök 2): ${String(e.message).split('\n')[0].slice(0, 120)} ${JSON.stringify(d2)}`);
      steg.push({ namn: `${namn}/FEL`, fel: String(e.message).split('\n')[0].slice(0, 160), forsta: String(fel1.message).split('\n')[0].slice(0, 160), diag: d2 });
    }
  }
  // Ett scenario ska aldrig lämna något öppet åt nästa
  await h.page.keyboard.press('Escape').catch(() => {});
}
fs.mkdirSync(path.dirname(ut), { recursive: true });
fs.writeFileSync(ut, JSON.stringify({ lage, inmatning, tid: Date.now() - t0, sidfel: h.fel, omforsok, ostabila: h.ostabil, navigeringar: h.nav.length, steg }));
console.log(`${lage}/${inmatning}: ${steg.length} steg på ${Math.round((Date.now() - t0) / 1000)} s → ${ut}`);
await R.stang(h);
