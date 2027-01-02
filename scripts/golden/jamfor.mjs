#!/usr/bin/env node
// Jämför golden-körningar från abab.sh.
//   node scripts/golden/jamfor.mjs <katalog> [--tyst]
// Två layouter:
//   par/<par>-<läge>-<inmatning>/{fore,efter}.json + session.txt   (abab.sh, återupptagbar: ett par = FÖRE och EFTER i samma next dev-session)
//   <variant><par>-<läge>-<inmatning>.json, variant = fore | efter  (äldre körningar; alla räknas som EN session)
// REGEL: FÖRE jämförs bara mot EFTER i SAMMA PAR. Brus (FÖRE som skiljer sig från FÖRE) bedöms bara mot FÖRE-körningar i samma SESSION,
// aldrig över en omstart — en omstart är ny dev-server, ny kompilering och ny cache.
// För varje läge × inmatning × steg × "cell" (kartans läge, varje lager, varje källa, sidans knappar, localStorage-nycklar …):
//   brus     = cellen skiljer mellan FÖRE-körningarna i samma session (samma kod två gånger) — så mycket kan ett resultat variera av sig självt
//   SKILLNAD = EFTER skiljer sig från FÖRE i samma par OCH värdet finns inte bland FÖRE-körningarna i samma session → något har ändrats av koden
// Utgångskod 1 om någon SKILLNAD, ensidigt scenariofel eller riggfel finns, annars 0.
//
// SCENARIOFEL delas i tre (varje scenario bedöms per par, FÖRE mot EFTER):
//   riggfel   = scenariot föll i BÅDA varianterna i paret (samma sak två gånger = riggens/körarens fel, aldrig en kodskillnad), och bilder märkta `ostabil`
//               (sidan hann inte bli stilla inom tidsgränsen). Rapporteras separat och jämförs inte.
//   ensidigt  = scenariot föll bara i ena varianten i paret. Kan vara en riktig skillnad och räknas som underkänt tills det är utrett.
//   (steg som saknas men vars scenario inte föll = SKILLNAD som förut)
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
//  - lagren huggare-* tas bort ur lagerordningen (flyttas till toppen av appen och läggs tillbaka först vid nästa styledata; plats jämförs inte)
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

const GPS_LAGEN = new Set(['enhetsk', 'enhetsko', 'planeringgps']);
const POSITIONSKALLOR = new Set(['gps-position', 'maskin-source', 'gps-radie-source', 'markers-source', 'kommentar-fri-source', 'skotar-hogomrade-source']);
// GPS-lägen: om skotarlägets nedre kort (målbild vid första lasset / Lossa-knappen / larmplatskontrollen) finns i en bild beror på vilken fix som hunnit landa i avläggets zon — samma kod ger båda utfallen
const GPS_TIDSKORT = /^(avlagg-forsta-lasset|larm-malbild|skotar-nedre-rad|lossa-knapp|larm-kontroll)/;
const TRANSIENTA_DOM = new Set(['autospar-fel', 'gps-saknas', 'info-brandrisk-kort', 'info-brandrisk', 'info-brandrisk-text', 'markeringar-saknas-rad', 'synk-vantar']);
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
  // huggare-ring och huggare-prick (components/maskin/HuggareIKorvyn.tsx) flyttas till toppen med map.moveLayer vid varje uppdatering av huggarna och läggs tillbaka av lagerOrdning först vid nästa styledata:
  // två körningar av samma kod står olika (uppmätt lokalt, i position/flytt-1 och -3). Bara det lagrets plats i ordningen jämförs inte; alla andra lager jämförs.
  c.ordning = JSON.stringify((steg.ordning || []).filter((i) => !/^huggare-/.test(i)));
  for (const [id, v] of Object.entries(steg.lager || {})) c['lager:' + id] = gps && id === 'gps-radie-line' ? '<positionsberoende>' : lagerCell(id, v);
  for (const [id, v] of Object.entries(steg.kallor || {})) c['kalla:' + id] = JSON.stringify(gps && POSITIONSKALLOR.has(id) ? { n: v.n } : v);
  // avståndet på fastighetsgränskortet ("Fastighetsgräns 5 m") följer positionen och därmed fixens exakta tidpunkt
  c.dom = JSON.stringify((steg.dom || []).filter((d) => !TRANSIENTA_DOM.has(d.id) && !(!d.id && /^Försök igen$/.test(d.t)) && !(gps && GPS_TIDSKORT.test(d.id))).map((d) => `${d.id}|${d.tag}|${/^fastighetsgrans-/.test(d.id) ? d.t.replace(/\d+ m/g, '<n> m') : d.t}|${/^(avlagg-forsta-lasset|larm-malbild|skotar-nedre-rad|lossa-knapp)/.test(d.id) ? '' : `${d.x},${d.y},${d.w},${d.h}`}`).sort());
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


/** För dom-celler (JSON-listor): vilka element finns bara i EFTER/FÖRE (så en SKILLNAD i en jobblogg går att läsa utan artefakten). */
function skillnadsDetalj(cn, fv, ev) {
  if (cn !== 'dom') return '';
  try {
    const f = JSON.parse(fv), e = JSON.parse(ev);
    const fs_ = new Set(f), es = new Set(e);
    const bara = (a, b) => a.filter((x) => !b.has(x)).map((x) => String(x).slice(0, 200));
    return `\n              bara i EFTER: ${JSON.stringify(bara(e, fs_).slice(0, 6))}\n              bara i FÖRE : ${JSON.stringify(bara(f, es).slice(0, 6))}`;
  } catch { return ''; }
}

// --- läs in: varje körning = { variant, par, session, k }
const korningar = [];
const parDir = path.join(katalog, 'par');
if (fs.existsSync(parDir)) {
  for (const id of fs.readdirSync(parDir).sort()) {
    const m = /^(\d+)-(.+)$/.exec(id);
    const d = path.join(parDir, id);
    if (!m || !fs.existsSync(path.join(d, 'fore.json')) || !fs.existsSync(path.join(d, 'efter.json'))) continue;
    const session = fs.existsSync(path.join(d, 'session.txt')) ? fs.readFileSync(path.join(d, 'session.txt'), 'utf8').trim() : 'okand';
    for (const v of ['fore', 'efter']) korningar.push({ variant: v, par: Number(m[1]), nyckel: m[2], session, k: JSON.parse(fs.readFileSync(path.join(d, v + '.json'), 'utf8')) });
  }
}
for (const f of fs.readdirSync(katalog).filter((f) => /^(fore|efter)\d+-.+\.json$/.test(f)).sort()) {
  const m = /^(fore|efter)(\d+)-(.+)\.json$/.exec(f);
  korningar.push({ variant: m[1], par: Number(m[2]), nyckel: m[3], session: 'aldre', k: JSON.parse(fs.readFileSync(path.join(katalog, f), 'utf8')) });
}
const grupper = new Map();
for (const x of korningar) { if (!grupper.has(x.nyckel)) grupper.set(x.nyckel, []); grupper.get(x.nyckel).push(x); }
const parNyckel = (x) => `${x.session}#${x.par}`;

let skillnader = 0, totaltBrus = 0, totaltScenariofel = 0, totaltRigg = 0, totaltEnsidiga = 0, totaltOmforsok = 0;
for (const [nyckel, alla] of [...grupper].sort()) {
  const lage = nyckel.split('-')[0];
  const ok = (s) => s && !s.fel && !/\/FEL$/.test(s.namn);
  const fAlla = alla.filter((x) => x.variant === 'fore'), eAlla = alla.filter((x) => x.variant === 'efter');
  const par = new Map(); // parNyckel -> { fore, efter }
  for (const x of alla) { const n = parNyckel(x); if (!par.has(n)) par.set(n, {}); par.get(n)[x.variant] = x; }
  const sessioner = new Set(alla.map((x) => x.session));
  const namn = new Set();
  for (const x of alla) for (const s of x.k.steg) namn.add(s.namn.replace(/\/FEL$/, '') === s.namn ? s.namn : null);
  namn.delete(null);
  const rader = [];
  const felSc = (x, sc) => x.k.steg.some((t) => t.namn === sc + '/FEL');
  let brus = 0, skill = 0, jamforda = 0, scenariofel = 0, rigg = 0, ensidiga = 0, omforsok = 0;
  const cache = new Map(); // celler() är dyrt: en gång per körning och steg
  const stegIn = (x, sn) => {
    const nk = x.session + '#' + x.par + x.variant + '|' + sn;
    if (!cache.has(nk)) { const s = x.k.steg.find((t) => t.namn === sn); cache.set(nk, ok(s) && !s.ostabil ? celler(s, lage) : null); }
    return cache.get(nk);
  };
  for (const sn of namn) {
    const Fok = fAlla.filter((x) => stegIn(x, sn)), Eok = eAlla.filter((x) => stegIn(x, sn));
    if (!Fok.length && !Eok.length) continue;
    // saknas steget på ena sidan för att scenariot föll där är det ett ensidigt scenariofel (räknas på scenarionivå nedan), inte en skillnad i steget
    const sc = sn.split('/')[0];
    const felPaSidan = (lista) => lista.length && lista.every((x) => !stegIn(x, sn) && felSc(x, sc));
    if ((!Fok.length && felPaSidan(fAlla)) || (!Eok.length && felPaSidan(eAlla))) continue;
    if (!Fok.length || !Eok.length) { skill++; rader.push(`   SKILLNAD ${sn} :: steg\n              EFTER: ${Eok.length ? 'finns' : '<saknas i alla körningar>'}\n              FÖRE : ${Fok.length ? 'finns' : '<saknas i alla körningar>'}`); continue; }
    const cellNamn = new Set();
    for (const x of [...Fok, ...Eok]) for (const k of Object.keys(stegIn(x, sn))) cellNamn.add(k);
    for (const cn of cellNamn) {
      jamforda++;
      // brus: FÖRE-värden som skiljer sig inom en session
      let harBrus = false;
      for (const ses of sessioner) { const v = new Set(Fok.filter((x) => x.session === ses).map((x) => stegIn(x, sn)[cn] ?? '<saknas>')); if (v.size > 1) harBrus = true; }
      if (harBrus) { brus++; if (!tyst) rader.push(`   brus     ${sn} :: ${cn}`); }
      // jämförelse: bara inom paret; ett värde som skiljer räknas som brus om det finns bland FÖRE i samma session
      for (const [, p] of par) {
        if (!p.fore || !p.efter) continue;
        const f = stegIn(p.fore, sn), e = stegIn(p.efter, sn);
        if (!f || !e) continue;
        const fv = f[cn] ?? '<saknas>', ev = e[cn] ?? '<saknas>';
        if (ev === fv) continue;
        const iSession = new Set(Fok.filter((x) => x.session === p.efter.session).map((x) => stegIn(x, sn)[cn] ?? '<saknas>'));
        if (iSession.has(ev)) continue; // EFTER visar ett värde som FÖRE också visar i samma session = brus (räknat ovan)
        skill++; rader.push(`   SKILLNAD ${sn} :: ${cn}  (par ${p.efter.par}, session ${p.efter.session})\n              EFTER: ${String(ev).slice(0, 160)}\n              FÖRE : ${String(fv).slice(0, 160)}${skillnadsDetalj(cn, fv, ev)}${iSession.size > 1 ? '\n              (FÖRE i samma session: ' + [...iSession].map((x) => String(x).slice(0, 80)).join(' | ') + ')' : ''}`);
        break;
      }
    }
  }
  // Scenariofel per par: båda varianterna = riggfel, en = ensidigt. Ostabila bilder = riggfel. Omförsök räknas (ett scenario som lyckades först andra gången).
  const scNamn = new Set([...namn].map((n) => n.split('/')[0]));
  for (const x of alla) { for (const t of x.k.steg) if (/\/FEL$/.test(t.namn)) scNamn.add(t.namn.replace(/\/FEL$/, '')); omforsok += (x.k.omforsok || []).length; }
  for (const [, p] of par) {
    if (!p.fore || !p.efter) continue;
    for (const sc of [...scNamn].sort()) {
      const ff = felSc(p.fore, sc), ef = felSc(p.efter, sc);
      const fe = (x) => { const t = x.k.steg.find((y) => y.namn === sc + '/FEL'); return t ? `${t.fel}${t.diag ? ' ' + JSON.stringify(t.diag) : ''}` : ''; };
      if (ff && ef) { rigg++; scenariofel += 2; rader.push(`   RIGGFEL  ${sc}  (par ${p.efter.par}): föll i FÖRE och EFTER\n              FÖRE : ${fe(p.fore).slice(0, 300)}\n              EFTER: ${fe(p.efter).slice(0, 300)}`); }
      else if (ff || ef) { ensidiga++; scenariofel++; rader.push(`   ENSIDIGT ${sc}  (par ${p.efter.par}): föll bara i ${ff ? 'FÖRE' : 'EFTER'}\n              ${ff ? 'FÖRE ' : 'EFTER'}: ${fe(ff ? p.fore : p.efter).slice(0, 300)}`); }
    }
    for (const sn of namn) {
      const of = p.fore.k.steg.find((t) => t.namn === sn && t.ostabil), oe = p.efter.k.steg.find((t) => t.namn === sn && t.ostabil);
      if (of || oe) { rigg++; rader.push(`   RIGGFEL  ${sn}  (par ${p.efter.par}): sidan blev inte stilla inom tidsgränsen i ${of && oe ? 'FÖRE och EFTER' : of ? 'FÖRE' : 'EFTER'} — bilden jämfördes inte`); }
    }
  }
  // Skrivningar, en gång per körning, inom paret
  jamforda++;
  for (const ses of sessioner) { const v = new Set(fAlla.filter((x) => x.session === ses).map((x) => skrivningarKorning(x.k))); if (v.size > 1) { brus++; break; } }
  for (const [, p] of par) {
    if (!p.fore || !p.efter) continue;
    const f = skrivningarKorning(p.fore.k), e = skrivningarKorning(p.efter.k);
    if (e === f) continue;
    const iSession = new Set(fAlla.filter((x) => x.session === p.efter.session).map((x) => skrivningarKorning(x.k)));
    if (iSession.has(e)) continue;
    skill++; rader.push(`   SKILLNAD (hela körningen) :: skrivningar  (par ${p.efter.par}, session ${p.efter.session})\n              EFTER: ${e.slice(0, 300)}\n              FÖRE : ${f.slice(0, 300)}`);
    break;
  }
  skillnader += skill; totaltBrus += brus; totaltScenariofel += scenariofel; totaltRigg += rigg; totaltEnsidiga += ensidiga; totaltOmforsok += omforsok;
  console.log(`${nyckel.padEnd(18)} par ${par.size}  sessioner ${sessioner.size}  FÖRE×${fAlla.length} EFTER×${eAlla.length}  steg ${namn.size}  celler ${jamforda}  brus ${brus}  SKILLNAD ${skill}  ensidiga ${ensidiga}  riggfel ${rigg}  omförsök ${omforsok}`);
  for (const r of rader) console.log(r);
}
const sammanlagt = `SKILLNAD ${skillnader} · ensidiga scenariofel ${totaltEnsidiga} · riggfel ${totaltRigg} (båda varianterna föll eller bilden aldrig blev stilla) · omförsök ${totaltOmforsok} · brus ${totaltBrus} celler`;
const rent = !skillnader && !totaltEnsidiga && !totaltRigg;
console.log(rent ? `\nGODKÄNT: ${sammanlagt}` : `\nINTE GODKÄNT: ${sammanlagt}`);
process.exit(rent ? 0 : 1);
