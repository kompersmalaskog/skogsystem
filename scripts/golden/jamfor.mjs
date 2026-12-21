#!/usr/bin/env node
// Jämför golden-körningar från abab.sh.
//   node scripts/golden/jamfor.mjs <katalog> [--tyst]
// Filnamn: <variant><par>-<läge>-<inmatning>.json, variant = fore | efter.
// För varje läge × inmatning × steg × "cell" (kartans läge, varje lager, varje källa, sidans knappar, localStorage-nycklar …):
//   brus     = cellen skiljer mellan FÖRE-körningarna (samma kod två gånger) — så mycket kan ett resultat variera av sig självt
//   SKILLNAD = EFTER har ett värde som INGEN FÖRE-körning har → något har ändrats av koden
// Utgångskod 1 om någon SKILLNAD finns, annars 0.
//
// Ett steg som saknas i en körning (scenariot föll, t.ex. en knapp som inte hann synas) är ett SCENARIOFEL, inget kodfel: den körningen
// lämnas utanför just det steget och räknas i raden "scenariofel". Saknas steget i ALLA körningar av en variant men finns i den andra är det en SKILLNAD.
//
// NORMALISERINGAR (allt annat jämförs rått). Varje rad är ett val att inte mäta något som riggen inte kan göra stabilt — de gör riggen
// blind för just det, och ska hållas så få och så smala som möjligt:
//  - flyttal avrundas till 5 decimaler; tider, uuid och klockslag i skrivningar blir <tid>/<uuid>/<kl>
//  - skrivningar jämförs EN gång per körning (unika "METOD tabell", utan fart_logg): en skrivning hamnar i det steg som råkar pågå, det avgör inte koden
//  - localStorage jämförs på nyckelnamn, utan nycklar som bakgrundsjobb skriver efter en fördröjning (kartnedladdning, nödsidan, synk- och sett-loggar)
//  - kort som hör till nätverksfel mot mocken (autospar-fel, brandrisk, markeringar-saknas) och "GPS saknas" jämförs inte i DOM; sidtexten jämförs inte alls (dom har id + text per element)
//  - cirkelkoordinaterna i textradiens filter (100 m runt maskinen) blir <xy>: de följer GPS-fixens exakta tidpunkt
//  - fastighetsgränskortets avstånd i meter (följer positionen)
//  - nedre kort i skotarläget (avlagg-forsta-lasset, larm-malbild, skotar-nedre-rad, lossa-knapp): läget uppåt följer vilka andra kort som råkar finnas, id och text jämförs
//  - GPS-lägen (enhetsk/enhetsko, riktig geolocation): kameran jämförs inte alls (följer fixarna; "Hela trakten" kan flyga ut den, se CLAUDE.md),
//    och källor som beror på positionen jämförs bara på antal features (inte innehåll): gps-position, maskin-source, gps-radie-source,
//    markers-source, kommentar-fri-source, skotar-hogomrade-source. Planering/maskin/skordare använder testposition och jämförs fullt ut.
import fs from 'node:fs';
import path from 'node:path';

const katalog = process.argv[2];
const tyst = process.argv.includes('--tyst');
if (!katalog) { console.error('användning: jamfor.mjs <katalog>'); process.exit(2); }

const GPS_LAGEN = new Set(['enhetsk', 'enhetsko']);
const POSITIONSKALLOR = new Set(['gps-position', 'maskin-source', 'gps-radie-source', 'markers-source', 'kommentar-fri-source', 'skotar-hogomrade-source']);
// GPS-lägen: om skotarlägets nedre kort (målbild vid första lasset / Lossa-knappen / larmplatskontrollen) finns i en bild beror på vilken fix som hunnit landa i avläggets zon — samma kod ger båda utfallen
const GPS_TIDSKORT = /^(avlagg-forsta-lasset|larm-malbild|skotar-nedre-rad|lossa-knapp|larm-kontroll)/;
const TRANSIENTA_DOM = new Set(['autospar-fel', 'gps-saknas', 'info-brandrisk-kort', 'info-brandrisk', 'info-brandrisk-text', 'markeringar-saknas-rad']);
const ASYNKRONA_LS = [/^nod_v1$/, /^kart_nedladdad_v1$/, /^markering_synk_logg_v1$/, /^instruktion_sett_v1:/, /^trakt_oversikt_sett_v1:/];

// Lager vars filter, synlighet och ikonstorlek sätts av körvyns och skotarlägets effekter (useKorvyIkonerOchWhitelist — whitelisten som sätter visibility none —, useAvlaggKarta) EN gång vid start:
// hinner kartans stil ladda om efter effekten ligger det ursprungliga kvar för resten av körningen (dokumenterat i CLAUDE.md, "Fel hittade vid flytt":
// "icon-size ibland inte uppskruvad vid start" och "avläggslagrets originalfilter"). Samma kod ger därför två tillstånd mellan körningar, och med två
// körningar per variant kan båda FÖRE hamna i ett och båda EFTER i det andra. För de här lagren jämförs allt UTOM filter, synlighet och ikonstorlek (ett tomt `layout` räknas som inget layout);
// `visibility: visible` är dessutom samma sak som ingen visibility (förvalet).
const RACE_LAGER = new Set(['markers-layer', 'markers-hit', 'markers-prick', 'markers-kommentar', 'markers-kommentar-fri', 'markers-kommentar-traff', 'markers-kommentar-traff-ovan', 'markers-korvy-label', 'arrows-layer', 'arrows-hit', 'trail-footprints']);
// Körvyns bakgrund, satellit, terräng och maskinens/GPS-pricken: synligheten sätts av whitelisten (useKorvyIkonerOchWhitelist) och kan en gång per körning stå kvar som
// "none" (uppmätt 1 av 2 EFTER-körningar och 0 av 2 FÖRE i en körning, omvänt i en annan) — samma race som ovan, bara synlighet jämförs inte här.
const VIS_RACE = new Set(['bg-korvy', 'satellite-layer', 'osm-layer', 'terrain-layer', 'lm-layer', 'hillshade-korvy', 'gps-cone-fill', 'gps-halo', 'gps-ring', 'gps-dot', 'maskin-halo', 'maskin-ring']);
function lagerCell(id, v) {
  const o = rund(JSON.parse(v));
  if (o.lay && o.lay.visibility === 'visible') delete o.lay.visibility;
  if (RACE_LAGER.has(id)) { delete o.f; if (o.lay) { delete o.lay['icon-size']; delete o.lay.visibility; } }
  if (VIS_RACE.has(id) && o.lay) delete o.lay.visibility;
  if (o.lay && !Object.keys(o.lay).length) delete o.lay;
  return utanXY(JSON.stringify(o));
}
const rund = (v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : Array.isArray(v) ? v.map(rund) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rund(x)])) : v);
const brusa = (s) => String(s)
  .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?/g, '<tid>')
  .replace(/\b1[67]\d{11}\b/g, '<ms>')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
  .replace(/\b\d{2}:\d{2}(:\d{2})?\b/g, '<kl>');
const utanXY = (s) => String(s).replace(/\[-?\d+\.\d+,-?\d+\.\d+\]/g, '<xy>');

function celler(steg, lage) {
  const gps = GPS_LAGEN.has(lage);
  const c = {};
  const k = steg.karta || {};
  // GPS-lägen: kameran följer fixarna och "Hela trakten visas av sig själv" kan flyga ut den igen (dokumenterat i CLAUDE.md) — kartan jämförs bara i testlägena
  // position-stegen: kamerans följning efter en flyttad position (riktning ur senaste rörelsen, få meter efter) är tidsberoende — då jämförs zoom/lutning och mitten på ~70 m när
  if (!gps) {
    const pos = /^position\//.test(steg.namn || '');
    c.karta = JSON.stringify(pos && k && k.c ? { c: k.c.map((v) => Math.round(v * 1000) / 1000), z: k.z, p: k.p } : k);
  }
  c.url = steg.url;
  c.hist = steg.hist;
  c.ordning = JSON.stringify(steg.ordning);
  for (const [id, v] of Object.entries(steg.lager || {})) c['lager:' + id] = gps && id === 'gps-radie-line' ? '<positionsberoende>' : lagerCell(id, v);
  for (const [id, v] of Object.entries(steg.kallor || {})) c['kalla:' + id] = JSON.stringify(gps && POSITIONSKALLOR.has(id) ? { n: v.n } : v);
  // avståndet på fastighetsgränskortet ("Fastighetsgräns 5 m") följer positionen och därmed fixens exakta tidpunkt
  c.dom = JSON.stringify((steg.dom || []).filter((d) => !TRANSIENTA_DOM.has(d.id) && !(gps && GPS_TIDSKORT.test(d.id))).map((d) => `${d.id}|${d.tag}|${/^fastighetsgrans-/.test(d.id) ? d.t.replace(/\d+ m/g, '<n> m') : d.t}|${/^(avlagg-forsta-lasset|larm-malbild|skotar-nedre-rad|lossa-knapp)/.test(d.id) ? '' : `${d.x},${d.y},${d.w},${d.h}`}`).sort());
  c.ls = JSON.stringify(Object.keys(steg.ls || {}).filter((n) => !ASYNKRONA_LS.some((r) => r.test(n))).sort());
  if (steg.fel) c.fel = steg.fel;
  return c;
}

/** Skrivningar för hela körningen: unika "METOD tabell" (utan fart_logg), oberoende av vilket steg de råkade landa i. */
function skrivningarKorning(k) {
  const s = new Set();
  for (const st of k.steg) for (const w of st.skriv || []) if (w.p !== 'fart_logg') s.add(`${w.m} ${w.p}`);
  return JSON.stringify([...s].sort());
}

const filer = fs.readdirSync(katalog).filter((f) => /^(fore|efter)\d+-.+\.json$/.test(f)).sort();
const grupper = new Map();
for (const f of filer) {
  const m = /^(fore|efter)(\d+)-(.+)\.json$/.exec(f);
  const nyckel = m[3];
  if (!grupper.has(nyckel)) grupper.set(nyckel, { fore: [], efter: [] });
  grupper.get(nyckel)[m[1]].push(JSON.parse(fs.readFileSync(path.join(katalog, f), 'utf8')));
}

let skillnader = 0, totaltBrus = 0, totaltScenariofel = 0;
for (const [nyckel, g] of [...grupper].sort()) {
  const lage = nyckel.split('-')[0];
  const ok = (s) => s && !s.fel && !/\/FEL$/.test(s.namn);
  const namn = new Set();
  for (const k of [...g.fore, ...g.efter]) for (const s of k.steg) namn.add(s.namn.replace(/\/FEL$/, '') === s.namn ? s.namn : null);
  namn.delete(null);
  const rader = [];
  let brus = 0, skill = 0, jamforda = 0, scenariofel = 0;
  for (const sn of namn) {
    const per = (lista) => lista.map((k) => k.steg.find((s) => s.namn === sn)).filter(ok).map((s) => celler(s, lage));
    const F = per(g.fore), E = per(g.efter);
    scenariofel += (g.fore.length - F.length) + (g.efter.length - E.length);
    if (!F.length && !E.length) continue;
    if (!F.length || !E.length) { skill++; rader.push(`   SKILLNAD ${sn} :: steg\n              EFTER: ${E.length ? 'finns' : '<saknas i alla körningar>'}\n              FÖRE : ${F.length ? 'finns' : '<saknas i alla körningar>'}`); continue; }
    const cellNamn = new Set();
    for (const x of [...F, ...E]) for (const k of Object.keys(x)) cellNamn.add(k);
    for (const cn of cellNamn) {
      const fv = new Set(F.map((x) => x[cn] ?? '<saknas>'));
      jamforda++;
      if (fv.size > 1) { brus++; if (!tyst) rader.push(`   brus     ${sn} :: ${cn}`); }
      for (const e of E) {
        const ev = e[cn] ?? '<saknas>';
        if (!fv.has(ev)) { skill++; rader.push(`   SKILLNAD ${sn} :: ${cn}\n              EFTER: ${String(ev).slice(0, 160)}\n              FÖRE : ${[...fv].map((x) => String(x).slice(0, 160)).join('\n                     ')}`); break; }
      }
    }
  }
  // Skrivningar, en gång per körning
  const sf = new Set(g.fore.map(skrivningarKorning)), se = g.efter.map(skrivningarKorning);
  jamforda++;
  if (sf.size > 1) brus++;
  for (const e of se) if (!sf.has(e)) { skill++; rader.push(`   SKILLNAD (hela körningen) :: skrivningar\n              EFTER: ${e.slice(0, 300)}\n              FÖRE : ${[...sf].map((x) => x.slice(0, 300)).join('\n                     ')}`); break; }
  skillnader += skill; totaltBrus += brus; totaltScenariofel += scenariofel;
  console.log(`${nyckel.padEnd(18)} FÖRE×${g.fore.length} EFTER×${g.efter.length}  steg ${namn.size}  celler ${jamforda}  brus ${brus}  scenariofel ${scenariofel}  SKILLNAD ${skill}`);
  for (const r of rader) console.log(r);
}
console.log(skillnader ? `\n${skillnader} SKILLNADER — EFTER avviker från alla FÖRE-körningar` : `\nInga skillnader: varje EFTER-värde finns bland FÖRE-körningarna (brus ${totaltBrus} celler som skiljer mellan FÖRE-körningarna, ${totaltScenariofel} steg föll i enstaka körningar och lämnades utanför)`);
process.exit(skillnader ? 1 : 0);
