// 4N-3a: samlar V8-täckning (vilka RADER i appens egna moduler som körts) medan golden-scenarier går. Bara rigg: appens kod rörs inte,
// inget instrumenteras — webbläsarens egen täckning (Profiler.takePreciseCoverage) läses och mappas tillbaka till originalrader via den
// inbäddade sourcemappen i dev-bygget (webpack-internal-modulerna).
//
// Slås på med GOLDEN_TACKNING=<utfil.json>; rigg.mjs anropar tackStart före första navigeringen och tackStopp när webbläsaren stängs.
// Utdata (sammanfogas om filen redan finns, så en omstart av webbläsaren mitt i en körning inte tappar något):
//   { kord: { "app/planering/page.tsx": [rad, …], "lib/hooks/useKorvyLarm.ts": [rad, …] },   // rader där minst ett segment körts
//     kartlagd: { "app/planering/page.tsx": [rad, …] },                                         // rader som över huvud taget har kod (bara page.tsx)
//     rader: { "lib/…": antalRaderMedKod } }                                                    // alla andra moduler: bara antalet
//
// Begränsning: räknare nollställs vid varje läsning och skripten finns bara så länge sidan lever — de sista sekunderna före en
// fullständig omladdning kan tappas (samma kod körs ändå i nästa sidladdning).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../package.json'));
const { TraceMap, eachMapping } = require('@jridgewell/trace-mapping');

const APP_MODUL = /^webpack-internal:\/\/\/\(app-pages-browser\)\/\.\/((?:app|lib|components)\/.+?)(?:\?.*)?$/;
const PAGE = 'app/planering/page.tsx';
const POLL_MS = Number(process.env.GOLDEN_TACKNING_MS || 8000);

function radStarter(src) {
  const s = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) s.push(i + 1);
  return s;
}
function offsetTillLinjeKol(starter, off) {
  let lo = 0, hi = starter.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starter[mid] <= off) lo = mid; else hi = mid - 1; }
  return lo;
}

/** Flata ut alla ranger i en moduls funktioner och sortera så att den innersta (kortaste) som innehåller en offset hittas med en svep. */
function innersta(segOffsets, ranger) {
  ranger.sort((a, b) => a.s - b.s || b.e - a.e);
  const ut = new Array(segOffsets.length).fill(-1);
  const stack = [];
  let ri = 0;
  for (let i = 0; i < segOffsets.length; i++) {
    const off = segOffsets[i];
    while (ri < ranger.length && ranger[ri].s <= off) { stack.push(ranger[ri]); ri++; }
    while (stack.length && stack[stack.length - 1].e <= off) stack.pop();
    // stacken är nästlad (rangerna är hierarkiska): överst = innersta som fortfarande innehåller off
    ut[i] = stack.length ? stack[stack.length - 1].count : -1;
  }
  return ut;
}

export async function tackStart(h, utFil) {
  const cdp = await h.ctx.newCDPSession(h.page);
  const moduler = new Map(); // scriptId → { fil, sm, seg? }
  const kord = new Map();     // fil → Set(rader)
  const kartlagd = new Map(); // page.tsx → Set(rader)
  const radAntal = new Map(); // fil → antal rader med kod
  cdp.on('Debugger.scriptParsed', (e) => {
    const m = APP_MODUL.exec(e.url || '');
    if (m && e.sourceMapURL) moduler.set(e.scriptId, { fil: m[1], sm: e.sourceMapURL });
  });
  await cdp.send('Debugger.enable');
  await cdp.send('Debugger.setSkipAllPauses', { skip: true }).catch(() => {});
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });

  async function bygg(info, scriptId) {
    const { scriptSource } = await cdp.send('Debugger.getScriptSource', { scriptId });
    const b64 = info.sm.split('base64,')[1];
    const map = new TraceMap(JSON.parse(Buffer.from(b64, 'base64').toString('utf8')));
    const starter = radStarter(scriptSource);
    const segOff = [], segRad = [];
    eachMapping(map, (mp) => {
      if (mp.originalLine == null || mp.generatedLine == null) return;
      if (mp.source && !mp.source.replace(/\?.*$/, '').endsWith('/' + info.fil) && !mp.source.includes(info.fil)) return;
      const off = starter[mp.generatedLine - 1] + mp.generatedColumn;
      segOff.push(off); segRad.push(mp.originalLine);
    });
    const ix = segOff.map((_, i) => i).sort((a, b) => segOff[a] - segOff[b]);
    info.segOff = ix.map((i) => segOff[i]);
    info.segRad = ix.map((i) => segRad[i]);
    const rader = new Set(info.segRad);
    radAntal.set(info.fil, Math.max(radAntal.get(info.fil) || 0, rader.size));
    if (info.fil === PAGE) { const s = kartlagd.get(PAGE) || new Set(); for (const r of rader) s.add(r); kartlagd.set(PAGE, s); }
  }

  let upptagen = false;
  async function poll() {
    if (upptagen) return;
    upptagen = true;
    try {
      const { result } = await cdp.send('Profiler.takePreciseCoverage');
      for (const r of result) {
        const info = moduler.get(r.scriptId);
        if (!info) continue;
        const ranger = [];
        let nagonKord = false;
        for (const f of r.functions) for (const g of f.ranges) { ranger.push({ s: g.startOffset, e: g.endOffset, count: g.count }); if (g.count > 0) nagonKord = true; }
        if (!nagonKord) continue;
        try { if (!info.segOff) await bygg(info, r.scriptId); } catch { continue; }
        const c = innersta(info.segOff, ranger);
        let s = kord.get(info.fil);
        for (let i = 0; i < c.length; i++) if (c[i] > 0) { if (!s) { s = new Set(); kord.set(info.fil, s); } s.add(info.segRad[i]); }
      }
    } catch { /* sidan stängd */ }
    upptagen = false;
  }
  const timer = setInterval(poll, POLL_MS);
  h.tackning = {
    async stopp() {
      clearInterval(timer);
      await poll();
      let ut = { kord: {}, kartlagd: {}, rader: {} };
      try { ut = JSON.parse(fs.readFileSync(utFil, 'utf8')); } catch { /* ny fil */ }
      for (const [fil, s] of kord) { const f = new Set(ut.kord[fil] || []); for (const r of s) f.add(r); ut.kord[fil] = [...f].sort((a, b) => a - b); }
      for (const [fil, s] of kartlagd) { const f = new Set(ut.kartlagd[fil] || []); for (const r of s) f.add(r); ut.kartlagd[fil] = [...f].sort((a, b) => a - b); }
      for (const [fil, n] of radAntal) ut.rader[fil] = Math.max(ut.rader[fil] || 0, n);
      fs.mkdirSync(path.dirname(utFil), { recursive: true });
      fs.writeFileSync(utFil, JSON.stringify(ut));
    },
  };
}
