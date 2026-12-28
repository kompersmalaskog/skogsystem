#!/usr/bin/env node
// 4N-0: anropsbaslinje per golden-läge. Startar läget, väntar tills kartan står still + EN stund, och räknar mock-Supabasens
// LÄSNINGAR per tabell/rpc (journalen loggar alla `GET`/rpc med `las: true`). Beviset mot dubbelladdning i 4N: samma tal FÖRE och EFTER
// (ett läge får inte läsa något två gånger, och maskinen får inte läsa MINDRE än planeraren av det de delar).
//
//   scripts/golden/server.sh start
//   node scripts/delning/journal.mjs --lagen planering,maskin,skordare --inmatning mus [--vanta 20] [--ut /tmp/journal-fore.json]
//
// Jämför två körningar:  node scripts/delning/journal.mjs --jamfor /tmp/journal-fore.json /tmp/journal-efter.json
import fs from 'node:fs';
import * as R from '../golden/rigg.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };

if (process.argv.includes('--jamfor')) {
  const i = process.argv.indexOf('--jamfor');
  const a = JSON.parse(fs.readFileSync(process.argv[i + 1], 'utf8')), b = JSON.parse(fs.readFileSync(process.argv[i + 2], 'utf8'));
  let skillnad = 0;
  for (const lage of Object.keys(a)) {
    const ta = a[lage], tb = b[lage] || {};
    const namn = [...new Set([...Object.keys(ta), ...Object.keys(tb)])].sort();
    for (const n of namn) if ((ta[n] || 0) !== (tb[n] || 0)) { console.log(`${lage.padEnd(22)} ${n.padEnd(40)} före ${String(ta[n] || 0).padStart(3)}  efter ${String(tb[n] || 0).padStart(3)}`); skillnad++; }
  }
  console.log(skillnad ? `\n${skillnad} skillnader (tabell × läge)` : 'Inga skillnader i antal läsningar per tabell.');
  process.exit(skillnad ? 1 : 0);
}

const lagen = (arg('lagen', 'planering,maskin,skordare')).split(',');
const inmatning = arg('inmatning', 'mus');
const vanta = Number(arg('vanta', '20')) * 1000;
const ut = arg('ut', null);

const resultat = {};
for (const lage of lagen) {
  await fetch(R.MOCK + '/__reset');
  const h = await R.starta({ lage, inmatning });
  try {
    await R.vantaKarta(h);
    await R.stabil(h).catch(() => {});
    await R.sov(R.T(vanta));
    const j = await fetch(R.MOCK + '/__journal').then((x) => x.json());
    const antal = {};
    for (const r of j) if (r.las) antal[r.p.split('?')[0]] = (antal[r.p.split('?')[0]] || 0) + 1;
    resultat[`${lage}/${inmatning}`] = antal;
    const summa = Object.values(antal).reduce((s, v) => s + v, 0);
    console.error(`${lage}/${inmatning}: ${summa} läsningar, ${Object.keys(antal).length} tabeller/rpc`);
  } finally { await R.stang(h); }
}
if (ut) fs.writeFileSync(ut, JSON.stringify(resultat, null, 1));
else console.log(JSON.stringify(resultat, null, 1));
