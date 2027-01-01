// 4N-0: bundle-baslinje. Läser ett FÄRDIGT `next build` (.next) och svarar:
//   1. First Load-chunkarna för /maskin och /planering (antal, råbytes) ur app-build-manifest.json
//   2. vilka av page.tsx:s planerar-moduler (PLAN_MONSTER) som finns i /maskin-chunkarna — mätt på unika strängar ur modulernas källa
//   3. omvänt: maskin-moduler i /planering (efter 4N-3 ska de inte finnas där heller)
//
//   NEXT_PUBLIC_SUPABASE_URL=https://example.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy next build && node scripts/delning/bundle.mjs
//
// En modul räknas som "i chunken" när minst en av dess unika strängar (minst 16 tecken, förekommer i ingen annan källfil)
// finns i chunkarnas text. Moduler utan sådana strängar (rena typ-/hjälpfiler) listas som "ej mätbar" — de räknas aldrig som borta.
import fs from 'node:fs';
import path from 'node:path';
import { klassaModul } from './monster.mjs';

const ROT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const NEXT = path.join(ROT, '.next');
if (!fs.existsSync(path.join(NEXT, 'app-build-manifest.json'))) { console.error('Ingen .next/app-build-manifest.json — kör next build först.'); process.exit(2); }

const manifest = JSON.parse(fs.readFileSync(path.join(NEXT, 'app-build-manifest.json'), 'utf8')).pages;
const chunkar = (sida) => (manifest[sida] || []).filter((f) => f.endsWith('.js'));
// SWC skriver ut icke-ASCII som \\uXXXX / \\xXX i strängar — vik tillbaka dem innan vi söker, annars missar vi allt med å, ä, ö.
const viks = (t) => t.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const text = (l) => viks(l.map((f) => fs.readFileSync(path.join(NEXT, f), 'utf8')).join('\n'));
const maskin = chunkar('/maskin/page'), planering = chunkar('/planering/page');
const bytes = (l) => l.reduce((s, f) => s + fs.statSync(path.join(NEXT, f)).size, 0);
const tM = text(maskin), tP = text(planering);

const kallfiler = [];
for (const d of ['app', 'components', 'lib']) {
  const gå = (p) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== '__fixtures__') gå(f); } else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) kallfiler.push(f); } };
  gå(path.join(ROT, d));
}
const innehall = new Map(kallfiler.map((f) => [f, fs.readFileSync(f, 'utf8')]));

const los = (spec, franDir) => {
  const bas = spec.startsWith('@/') ? path.join(ROT, spec.slice(2)) : spec.startsWith('.') ? path.resolve(franDir, spec) : null;
  if (!bas) return null;
  for (const c of [bas + '.ts', bas + '.tsx', path.join(bas, 'index.ts'), path.join(bas, 'index.tsx'), bas]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
};

const sida = fs.readFileSync(path.join(ROT, 'components/planering/PlannerKarna.tsx'), 'utf8');
const specs = [...sida.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
const unika = (fil) => {
  const k = innehall.get(fil) || '';
  const lit = [...k.matchAll(/'([^'\n\\]{16,})'|"([^"\n\\]{16,})"/g)].map((m) => m[1] || m[2]).filter((s) => !s.includes('${') && !/^[\w@/.:-]+$/.test(s));
  const ut = [];
  for (const s of new Set(lit)) {
    let n = 0;
    for (const [, c] of innehall) if (c.includes(s) && ++n > 1) break;
    if (n === 1) ut.push(s);
    if (ut.length >= 3) break;
  }
  return ut;
};

const rapport = { P: [], M: [] };
for (const spec of new Set(specs)) {
  const k = klassaModul(spec.replace(/^@\/app\/planering\//, './'));   // kärnan bor i components/ sedan 4N-3d: samma moduler, annan importsökväg
  if (!k) continue;
  const fil = los(spec, path.join(ROT, 'app/planering'));
  if (!fil) continue;
  const strangar = unika(fil);
  rapport[k].push({ modul: path.relative(ROT, fil), mat: strangar.length > 0, imaskin: strangar.some((s) => tM.includes(s)), iplanering: strangar.some((s) => tP.includes(s)) });
}

console.log(`/maskin: ${maskin.length} chunkar, ${(bytes(maskin) / 1e3).toFixed(0)} kB rå  ·  /planering: ${planering.length} chunkar, ${(bytes(planering) / 1e3).toFixed(0)} kB rå`);
console.log('(First Load JS gzip i `next build`-tabellen är det som mäts före/efter; se build.log.)');
for (const [k, namn, sidan] of [['P', 'PLANERAR-moduler i /maskin-chunkarna', 'imaskin'], ['M', 'MASKIN-moduler i /planering-chunkarna', 'iplanering']]) {
  const l = rapport[k], matbara = l.filter((r) => r.mat);
  console.log(`\n${namn}: ${matbara.filter((r) => r[sidan]).length} av ${matbara.length} mätbara moduler finns (${l.length - matbara.length} ej mätbara)`);
  for (const r of matbara.filter((r) => r[sidan])) console.log('  ' + r.modul);
}
if (process.argv.includes('--json')) fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify({ maskin: maskin.length, planering: planering.length, rapport }, null, 1));
