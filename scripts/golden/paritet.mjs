#!/usr/bin/env node
// PARITETSPROVET för de delade BAS-lagren (steg 4N-2, Martins villkor 2026-12-28): samma objekt i /planering och /maskin ska ge samma kartkällor och
// samma lagerlista för de LAGER SOM ÄR DELADE. När page.tsx delas i PlaneringsVy och MaskinVy (4N-3) ska det som är gemensamt vara DELAT kod, inte kopierat —
// bevisen är att skillnaden mellan lägena inte växer.
//
//   node scripts/golden/paritet.mjs <katalog> [--steg start/start] [--baslinje fil] [--skriv-baslinje fil] [--lagen "planering maskin skordare"] [--inmatning mus]
//
// <katalog> = en abab-körning (…/körning) som innehåller alla lägen som jämförs, helst minst två par (en skillnad räknas bara om den finns i ALLA par — timingbrus,
// t.ex. symbolklippets minzoom som beror på om traktgränsen hunnit läsas, finns i ett par men inte i nästa).
// Jämför lägena två och två (planering↔maskin, planering↔skordare, maskin↔skordare) i EFTER-körningens ögonblicksbild av steget, och skriver:
//   endast:<läge>:<lager-id>   lagret finns bara i det ena läget                    (kodat per läge)
//   def:<id>:<nycklar>         lagret finns i båda men definitionen skiljer (t typ, s källa, z zoom, f filter, lay layout, p paint)
//   kalla:<id>                 en delad kartkälla har olika innehåll (hash)
//   kalla-endast:<läge>:<id>   källan finns bara i det ena läget
//   ordning                    de delade lagrens inbördes ordning skiljer
// FÖRE-körningen jämförs på samma sätt: en omstrukturering får inte ändra skillnaden mellan lägena (utgår av att FÖRE och EFTER ger samma mängd).
// --skriv-baslinje sparar mängden (att göra EN gång på main före 4N-3, och granska den: varje rad ska vara en AVSIKTLIG skillnad mellan planering och körvy);
// --baslinje jämför mot den: felkod 1 om en rad tillkommit (en ny skillnad = något kopierades i stället för delades) och en rad om en som försvunnit (uppdatera baslinjen).
// Ingenting normaliseras bort: det som skiljer syns.
import fs from 'node:fs';
import path from 'node:path';
import { klassaDirekt } from './paritetRegel.mjs';

const a = process.argv.slice(2);
const katalog = a[0];
const flagga = (n, std) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : std; };
if (!katalog) { console.error('användning: paritet.mjs <katalog> [--steg start/start] [--baslinje fil] [--skriv-baslinje fil]'); process.exit(2); }
const STEG = flagga('--steg', 'start/start');
const LAGEN = flagga('--lagen', 'planering maskin skordare').split(/\s+/);
const INM = flagga('--inmatning', 'mus');
const LISTA = a.includes('--lista');   // skriv ut varje skillnad mellan lägena (EFTER), så de kan granskas en och en
const dir = path.join(katalog, 'par');
if (!fs.existsSync(dir)) { console.log('(inga par)'); process.exit(2); }

const las = (par, lage, v) => {
  const f = path.join(dir, `${par}-${lage}-${INM}`, v + '.json');
  if (!fs.existsSync(f)) return null;
  const k = JSON.parse(fs.readFileSync(f, 'utf8'));
  return (k.steg || []).find((s) => s.namn === STEG) || null;
};
const parNr = [...new Set(fs.readdirSync(dir).map((id) => /^(\d+)-/.exec(id)?.[1]).filter(Boolean))].sort((x, y) => x - y);

/** Skillnaden mellan två ögonblicksbilder som en mängd rader. */
function skillnad(A, B, na, nb) {
  const ut = new Set();
  const la = A.lager, lb = B.lager;
  for (const id of Object.keys(la)) if (!(id in lb)) ut.add(`endast:${na}:${id}`);
  for (const id of Object.keys(lb)) if (!(id in la)) ut.add(`endast:${nb}:${id}`);
  const delade = Object.keys(la).filter((id) => id in lb);
  for (const id of delade) {
    if (la[id] === lb[id]) continue;
    const x = JSON.parse(la[id]), y = JSON.parse(lb[id]);
    const nycklar = ['t', 's', 'sl', 'z', 'f', 'lay', 'p'].filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
    ut.add(`def:${id}:${nycklar.join(',')}`);
  }
  for (const id of Object.keys(A.kallor)) {
    if (!(id in B.kallor)) ut.add(`kalla-endast:${na}:${id}`);
    else if (JSON.stringify(A.kallor[id]) !== JSON.stringify(B.kallor[id])) ut.add(`kalla:${id}`);
  }
  for (const id of Object.keys(B.kallor)) if (!(id in A.kallor)) ut.add(`kalla-endast:${nb}:${id}`);
  const oa = A.ordning.filter((id) => id in lb), ob = B.ordning.filter((id) => id in la);
  if (JSON.stringify(oa) !== JSON.stringify(ob)) ut.add('ordning');
  return ut;
}

/** Skillnaden i ALLA par: en rad räknas bara om den finns i varje par där båda lägena finns. */
function over(v, na, nb) {
  const mangder = [];
  for (const p of parNr) {
    const A = las(p, na, v), B = las(p, nb, v);
    if (A && B) mangder.push(skillnad(A, B, na, nb));
  }
  if (!mangder.length) return { rader: null, par: 0 };
  const alla = mangder.reduce((x, m) => new Set([...x].filter((r) => m.has(r))), mangder[0]);
  const bara = new Set(); for (const m of mangder) for (const r of m) if (!alla.has(r)) bara.add(r);
  return { rader: alla, par: mangder.length, brus: bara };
}

const rapport = {}; let fel = 0;
const par = [];
for (let i = 0; i < LAGEN.length; i++) for (let j = i + 1; j < LAGEN.length; j++) par.push([LAGEN[i], LAGEN[j]]);
for (const [na, nb] of par) {
  const f = over('fore', na, nb), e = over('efter', na, nb);
  console.log(`\n== ${na} ↔ ${nb} (${STEG}, ${INM}) ==`);
  if (!f.rader && !e.rader) { console.log('  saknar data för ett av lägena'); continue; }
  for (const [namn, x] of [['FÖRE', f], ['EFTER', e]]) {
    if (!x.rader) { console.log(`  ${namn}: saknar data`); continue; }
    const grupp = {}; for (const r of x.rader) { const t = r.split(':')[0]; grupp[t] = (grupp[t] || 0) + 1; }
    console.log(`  ${namn}: ${x.rader.size} skillnader i alla ${x.par} par ${JSON.stringify(grupp)}${x.brus.size ? ` · ${x.brus.size} rader fanns bara i något par (brus, räknas inte)` : ''}`);
  }
  if (f.rader && e.rader) {
    const { ny, borta, brus } = klassaDirekt(f, e);
    if (brus.length) console.log(`  · ${brus.length} rader flimrar i något par på minst en sida och räknas inte som skillnad FÖRE↔EFTER (brus): ${brus.join(', ')}`);
    if (ny.length || borta.length) {
      fel++;
      console.log(`  ✗ EFTER skiljer sig från FÖRE i hur lägena skiljer sig åt: ${ny.length} nya, ${borta.length} borta`);
      for (const r of ny) console.log('      NY    ' + r);
      for (const r of borta) console.log('      BORTA ' + r);
    } else console.log('  ✓ samma skillnad mellan lägena i FÖRE och EFTER');
  }
  if (LISTA && e.rader) for (const r of [...e.rader].sort()) console.log('      · ' + (r.length > 220 ? r.slice(0, 220) + '…' : r));
  if (e.rader) rapport[`${na}↔${nb}`] = [...e.rader].sort();
}

const skriv = flagga('--skriv-baslinje');
if (skriv) { fs.writeFileSync(skriv, JSON.stringify({ steg: STEG, inmatning: INM, paritet: rapport }, null, 1) + '\n'); console.log(`\nbaslinje skriven: ${skriv}`); }
const bas = flagga('--baslinje');
if (bas) {
  const B = JSON.parse(fs.readFileSync(bas, 'utf8')).paritet;
  console.log('\n== mot baslinjen ==');
  // en jämförelse utan data är inget godkänt: saknas ett läge i körningen faller spärren i stället för att tyst passera
  for (const nyckel of Object.keys(B)) if (!(nyckel in rapport)) { fel++; console.log(`  ✗ ${nyckel}: saknar data i den här körningen — ingen jämförelse gjord`); }
  for (const [nyckel, rader] of Object.entries(rapport)) {
    const ok = new Set(B[nyckel] || []);
    const ny = rader.filter((r) => !ok.has(r)), borta = [...ok].filter((r) => !rader.includes(r));
    if (ny.length) { fel++; console.log(`  ✗ ${nyckel}: ${ny.length} NYA skillnader (kopierat i stället för delat?)`); for (const r of ny) console.log('      NY ' + r); }
    else console.log(`  ✓ ${nyckel}: inga nya skillnader${borta.length ? ` (${borta.length} har försvunnit — uppdatera baslinjen)` : ''}`);
  }
}
console.log(fel ? '\nINTE GODKÄNT' : '\nGODKÄNT');
process.exit(fel ? 1 : 0);
