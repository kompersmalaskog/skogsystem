#!/usr/bin/env node
// Sammanfattar tidslinjerna (rigg.mjs TIDSLINJE) för FÖRE mot EFTER:
//   node scripts/golden/tidslinje.mjs <katalog> [--rad]
// Per läge × inmatning × variant (fore/efter): när väljarna FÖRST syns (performance.now() i sidan, ms efter sidstart), när data för tabellerna FÖRST svarade,
// och — för position-stegen — hur lång tid det tog från trycket på kartan till att Lossa-knappen syntes, samt om den syntes i ögonblicksbilden.
// Bara en sammanställning: jamfor.mjs avgör SKILLNAD/brus och läser inte tidslinjen.
import fs from 'node:fs';
import path from 'node:path';

const katalog = process.argv[2];
const rad = process.argv.includes('--rad');
if (!katalog) { console.error('användning: tidslinje.mjs <katalog> [--rad]'); process.exit(2); }
const dir = path.join(katalog, 'par');
if (!fs.existsSync(dir)) { console.log('(inga par)'); process.exit(0); }

const kor = [];
for (const id of fs.readdirSync(dir).sort()) {
  const m = /^(\d+)-(.+)$/.exec(id); if (!m) continue;
  for (const v of ['fore', 'efter']) {
    const f = path.join(dir, id, v + '.json'); if (!fs.existsSync(f)) continue;
    kor.push({ par: Number(m[1]), nyckel: m[2], v, k: JSON.parse(fs.readFileSync(f, 'utf8')) });
  }
}
const med = (a) => { const b = a.filter((x) => typeof x === 'number').sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
const spann = (a) => { const b = a.filter((x) => typeof x === 'number').sort((x, y) => x - y); return b.length ? `${b[0]}…${b[b.length - 1]} (median ${med(b)}, n=${b.length}/${a.length})` : `aldrig (0/${a.length})`; };
const VAL = ['testbanner', 'hemMeny', 'stallVid', 'korUt', 'nedreRad', 'lossa', 'forstaLasset', 'vilkenMaskin'];
const TAB = ['dim_maskin', 'medarbetare', 'objekt', 'maskin_ko', 'objekt_geometri', 'planering_markeringar'];
const per = new Map();
for (const x of kor) { if (!per.has(x.nyckel)) per.set(x.nyckel, []); per.get(x.nyckel).push(x); }

/** Första tidpunkt efter `fran` då väljaren blev synlig (1) i bytena; 0 om den redan var synlig vid `fran`; null om den aldrig blev det före `till`. */
function latens(byte, fran, till) {
  const b = (byte || []).filter(([t]) => t <= till);
  let syns = false;
  for (const [t, s] of b) { if (t > fran) break; syns = !!s; }
  if (syns) return 0;
  for (const [t, s] of b) if (t > fran && s) return t - fran;
  return null;
}

for (const [nyckel, alla] of [...per].sort()) {
  console.log(`\n== ${nyckel} ==`);
  for (const v of ['fore', 'efter']) {
    const mine = alla.filter((x) => x.v === v);
    const sista = mine.map((x) => (x.k.steg.filter((s) => s.tl).slice(-1)[0] || {}).tl).filter(Boolean);
    if (!sista.length) { console.log(`  ${v === 'fore' ? 'FÖRE ' : 'EFTER'}  ingen tidslinje`); continue; }
    console.log(`  ${v === 'fore' ? 'FÖRE ' : 'EFTER'}  (${mine.length} körningar) första gång synlig, ms efter sidstart:`);
    for (const k of VAL) console.log(`      ${k.padEnd(14)} ${spann(sista.map((t) => t.forst[k]))}`);
    console.log('    första svar från databasen (responseEnd), ms:');
    for (const t of TAB) console.log(`      ${t.padEnd(22)} ${spann(sista.map((x) => x.resurs[t]))}`);
  }
  // position-stegen: tid från tryck till Lossa, och om Lossa fanns i ögonblicksbilden
  const flytt = new Set();
  for (const x of alla) for (const s of x.k.steg) if (/^position\/flytt-\d+$/.test(s.namn)) flytt.add(s.namn);
  for (const sn of [...flytt].sort()) {
    const n = sn.replace('position/flytt-', '');
    console.log(`  ${sn}:`);
    for (const v of ['fore', 'efter']) {
      const rader = [];
      for (const x of alla.filter((y) => y.v === v)) {
        const s = x.k.steg.find((t) => t.namn === sn); if (!s || !s.tl) continue;
        const mark = Object.fromEntries((s.tl.mark || []).map(([a, b]) => [a, b]));
        const tryck = mark['tryck-' + n], bild = mark['bild-' + n];
        const lat = tryck === undefined ? undefined : latens(s.tl.byte.lossa, tryck, s.tl.nu);
        const iBild = (s.dom || []).some((d) => d.id === 'lossa-knapp');
        const nedre = (s.dom || []).some((d) => d.id === 'skotar-nedre-rad');
        const forsta = (s.dom || []).some((d) => d.id === 'avlagg-forsta-lasset');
        rader.push({ par: x.par, lat, iBild, nedre, forsta, tryck, bild, nu: s.tl.nu });
        if (mark['tryck-' + n + '-UTANFOR-VYN'] !== undefined) console.log(`      ${v === 'fore' ? 'FÖRE ' : 'EFTER'} par ${x.par}: KLICKET LÅG UTANFÖR VYN (positionen flyttades inte)`);
        if (rad) console.log(`      ${v === 'fore' ? 'FÖRE ' : 'EFTER'} par ${x.par}: tryck@${tryck} bild@${bild} lossa-latens=${lat === null ? 'aldrig' : lat} i bilden=${iBild ? 'ja' : 'NEJ'} nedre rad=${nedre ? 'ja' : 'nej'} målbild=${forsta ? 'ja' : 'nej'}`);
        if (rad && s.diag) { const g = s.diag; console.log(`            diag: omsändning ok=${g.omsandOk} nej=${g.omsandNej} senaste för ${g.sedanOmsandMs === null ? '–' : g.sedanOmsandMs + ' ms'} sedan · maskin ${JSON.stringify(g.maskin)} · närmaste avlägg ${JSON.stringify(g.avlagg)} · Lossa i DOM: ${g.lossa ? 'ja' : 'nej'}`); }
      }
      const ok = rader.filter((r) => r.lat !== null && r.lat !== undefined).map((r) => r.lat);
      console.log(`    ${v === 'fore' ? 'FÖRE ' : 'EFTER'}  Lossa i ögonblicksbilden: ${rader.filter((r) => r.iBild).length}/${rader.length}   tid tryck→Lossa synlig: ${spann(rader.map((r) => (r.lat === null ? undefined : r.lat)))}   (aldrig: ${rader.filter((r) => r.lat === null).length})`);
    }
  }
}
