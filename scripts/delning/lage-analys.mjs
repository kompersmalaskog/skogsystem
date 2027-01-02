// 4N-3a: vilka delar av PlannerPage används bara i planeringen, bara i maskinen, eller i båda? — avgjort av KÖRNING, inte av gissning.
//
//   node scripts/delning/lage-analys.mjs [--tack /tmp/lage-matt] [--json ut.json] [--md ut.md] [--lista]
//
// Indata: V8-täckning per läge (scripts/delning/matt-lage.sh → tack-<läge>-<inmatning>.json) + den statiska klassningen (klassa.mjs --json).
// Ingen appkod läses av körning här: analysen är ren bearbetning av filerna.
//
// Hur en enhet (toppnivåsats i PlannerPage) hamnar i en klass:
//  1. LÄGESGRUPPER. P = planering (mus, touch, förare på telefon). M = maskin, skördare, enhetsk, enhetsko (maskinläge). X = valjmaskin (räknas åt båda hållen:
//     en rad som bara körts där ger inget bevis). Per rad i page.tsx: körd i P, körd i M, eller ingetdera (kartlagd men aldrig körd).
//  2. EGET BEVIS per enhet: dA = rader körda bara i P, dM = rader körda bara i M, b = rader körda i båda.
//        P: dA ≥ EV_MIN och dM ≤ BRUS(dA)      M: dM ≥ EV_MIN och dA ≤ BRUS(dM)      K (båda): dA ≥ EV_MIN och dM ≥ EV_MIN, ELLER b ≥ B_MIN utan skillnad
//        N (inget bevis): resten (enhetens rader är bara deklaration/header: state, ref, en-rads-anrop).
//  3. MODULBEVIS: samma räkning på de importerade projektmodulernas rader (en hook som bara gör något i maskinläget har fler rader körda där).
//     Det avgör enheter som bara är ett anrop (useKorvyLarm(...)) och därför kör samma rad i båda lägena.
//  4. SPRIDNING: enheter utan eget bevis (N) tar klassen av dem som LÄSER det de deklarerar (transitivt). Läses de av både P- och M-enheter, eller av en K-enhet: K.
//     Ingen läsare med bevis: N → kärnan ("ej bevisat").
//  5. STATISK KONTROLL (klassa.mjs): en körningsklass P blir bara PLANERING om den statiska klassen också är PLAN; M bara MASKIN om den är MASKIN. Annars OKLART och enheten
//     STANNAR i kärnan. Det golden inte kör (riktig GPS, PiP, kort som visas ibland …) har inget körningsbevis alls och stannar likaså i kärnan.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const TACK = arg('tack', '/tmp/lage-matt');
const PAGE = 'app/planering/page.tsx';

// Tröskelvärden (rader). Ändras de ändras utfallet — de är en del av resultatet och står i PR-texten.
const EV_MIN = Number(arg('ev-min', 2));      // minst så många rader körda i bara ena gruppen för att det ska räknas som bevis
const B_MIN = Number(arg('b-min', 4));        // minst så många rader körda i båda för att enheten räknas som "körs i båda" (annars bara en header)
const BRUS = (n) => Math.max(1, Math.floor(n * 0.05)); // så många rader i "fel" grupp tolereras som brus (en vilsen rad i en körning)
const BUNT_ID = Number(arg('bunt', 40));      // en enhet som nämner minst så många olika namn är en BUNT (propvägg): den räknas inte som läsare som bevisar kärna

// ── indata ───────────────────────────────────────────────────────────────
const filer = fs.existsSync(TACK) ? fs.readdirSync(TACK).filter((f) => /^tack-.*\.json$/.test(f)) : [];
if (!filer.length) { console.error('Inga tack-*.json i ' + TACK); process.exit(2); }
const grupp = (f) => {
  if (/^tack-planering(gps)?-/.test(f)) return 'P';
  if (/^tack-(maskin|skordare|enhetsk|enhetsko)-/.test(f)) return 'M';
  if (/^tack-valjmaskin-/.test(f)) return 'X';
  return null;
};
const kord = { P: new Map(), M: new Map(), X: new Map() };   // grupp → fil → Set(rader)
const kartlagd = new Set();
const anvanda = [];
for (const f of filer) {
  const g = grupp(f); if (!g) continue;
  const t = JSON.parse(fs.readFileSync(path.join(TACK, f), 'utf8'));
  anvanda.push(`${f} (${g}, ${(t.kord[PAGE] || []).length} rader körda i page.tsx)`);
  for (const [fil, rader] of Object.entries(t.kord)) {
    const m = kord[g]; const s = m.get(fil) || new Set(); for (const r of rader) s.add(r); m.set(fil, s);
  }
  for (const r of t.kartlagd[PAGE] || []) kartlagd.add(r);
}
const grupper = { P: filer.filter((f) => grupp(f) === 'P'), M: filer.filter((f) => grupp(f) === 'M'), X: filer.filter((f) => grupp(f) === 'X') };

const tmp = path.join(TACK, '.klass.json');
const k = spawnSync('node', [path.join(ROT, 'scripts/delning/klassa.mjs'), '--json', tmp], { encoding: 'utf8' });
if (k.status !== 0) { console.error(k.stderr); process.exit(2); }
const klass = JSON.parse(fs.readFileSync(tmp, 'utf8'));
const enheter = klass.lista;
const kalla = fs.readFileSync(path.join(ROT, PAGE), 'utf8').split('\n');

// ── körd per rad ─────────────────────────────────────────────────────────
const raderP = new Set([...(kord.P.get(PAGE) || []), ...(kord.X.get(PAGE) || [])]);
const raderM = new Set([...(kord.M.get(PAGE) || []), ...(kord.X.get(PAGE) || [])]);

// Bedömning av ett par (dA, dM, b) → P / M / K / N
function bedom(dA, dM, b) {
  if (dA >= EV_MIN && dM <= BRUS(dA)) return 'P';
  if (dM >= EV_MIN && dA <= BRUS(dM)) return 'M';
  if (dA >= EV_MIN && dM >= EV_MIN) return 'K';
  if (b >= B_MIN) return 'K';
  return 'N';
}

// ── modulbevis ───────────────────────────────────────────────────────────
const modulKlass = new Map();
const alla = new Set([...kord.P.keys(), ...kord.M.keys(), ...kord.X.keys()]);
alla.delete(PAGE);
const kP = (f) => new Set([...(kord.P.get(f) || []), ...(kord.X.get(f) || [])]);
const kM = (f) => new Set([...(kord.M.get(f) || []), ...(kord.X.get(f) || [])]);
for (const f of alla) {
  const a = kP(f), m = kM(f);
  let dA = 0, dM = 0, b = 0;
  for (const r of a) if (m.has(r)) b++; else dA++;
  for (const r of m) if (!a.has(r)) dM++;
  modulKlass.set(f, { dA, dM, b, klass: bedom(dA, dM, b) });
}
const LOSA = (spec) => {
  const rel = spec.startsWith('@/') ? spec.slice(2) : spec.startsWith('.') ? path.posix.normalize(path.posix.join('app/planering', spec)) : null;
  if (!rel) return null;
  for (const e of ['.ts', '.tsx', '/index.ts', '/index.tsx', '']) { const c = rel + e; if (alla.has(c)) return c; }
  return rel;
};

// ── enhetsbevis ──────────────────────────────────────────────────────────
for (const [i, u] of enheter.entries()) {
  u.i = i;
  let dA = 0, dM = 0, b = 0, ej = 0, kart = 0;
  for (let r = u.start; r <= u.slutrad; r++) {
    const p = raderP.has(r), m = raderM.has(r);
    if (kartlagd.has(r)) kart++;
    if (p && m) b++; else if (p) dA++; else if (m) dM++; else if (kartlagd.has(r)) ej++;
  }
  Object.assign(u, { dA, dM, b, ej, kart, rader: u.slutrad - u.start + 1 });
  u.egen = bedom(dA, dM, b);
  // moduler: bara projektmoduler som körts; P/M räknas, K och N ger ingen skillnad
  const mp = new Set(), mm = new Set(), mod = [];
  for (const spec of u.imp) {
    const f = LOSA(spec); const mk = f && modulKlass.get(f);
    if (!mk) continue;
    mod.push(`${f}:${mk.klass}`);
    if (mk.klass === 'P') mp.add(f); if (mk.klass === 'M') mm.add(f);
  }
  u.modul = mp.size && mm.size ? 'K' : mp.size ? 'P' : mm.size ? 'M' : 'N';
  u.moduler = mod;
}
// antal olika namn per enhet (till BUNT): klassa ger inte id, men antalet läsningar speglar det
for (const u of enheter) u.bunt = (u.anv?.length || 0) >= BUNT_ID;

// Kombinera eget bevis och modulbevis
for (const u of enheter) {
  const e = u.egen, m = u.modul;
  let c = 'N', not = '';
  if (e === 'P' || e === 'M') {
    c = e;
    if ((m === 'P' || m === 'M') && m !== e) { c = 'K'; not = `motsägelse: raderna säger ${e}, modulerna ${m}`; }
  } else if (e === 'K') {
    c = 'K';
  } else {
    c = m === 'N' ? 'N' : m;     // header-enhet (anrop): modulen avgör
  }
  u.bevis = c; u.not = not;
}

// ── spridning till enheter utan bevis ────────────────────────────────────
const slut = enheter.map((u) => u.bevis);
const lasarePerUnit = enheter.map((u) => u.las);
let andrat = true, varv = 0;
while (andrat && varv++ < 50) {
  andrat = false;
  for (const u of enheter) {
    if (slut[u.i] !== 'N') continue;
    const set = new Set();
    for (const l of u.las) { const c = slut[l]; if (c === 'N') continue; if (enheter[l].bunt && c === 'K') continue; set.add(c); }
    if (!set.size) continue;
    const c = set.has('K') || (set.has('P') && set.has('M')) ? 'K' : [...set][0];
    if (c !== slut[u.i]) { slut[u.i] = c; u.spridd = true; andrat = true; }
  }
}
// Bunt-läsare: en enhet utan eget bevis som bara läses av P/M-enheter OCH av buntar
for (const u of enheter) u.buntLast = u.las.some((l) => enheter[l].bunt);

// ── regler efter granskningen 2026-12-31 (Martin) ────────────────────────
// (1) GRIND: något flyttas till MaskinVy bara om koden själv grindar det på maskinläget — inte bara för att planering inte körde det (planering kördes förut utan geolocation).
//     Grinden är en identifierare i enhetens EGEN text. Spridda enheter (utan eget bevis) och rena deklarationer utan grind stannar därför i kärnan.
const GRINDER = '(?:maskinlage|korvyActive|korvyActiveRef|skotarKorvy|instruktionerAktiv|skotarLassAktiv|korvyForceRoll|testlage|testlageAktivRef|serialGpsAktiv|enhetMaskinId|enhetRoll|webSerialStott|maskinSomParam)';
//     En grind är en identifierare i VILLKORSFORM i enhetens egen text — att namnet bara nämns (t.ex. som data-argument till ett hook) räknas inte:
//       if/while (… grind …) · grind && / ? / || · && grind · !grind · aktiv|active|enabled: … grind (ett hook som är av när grinden är av).
const GRIND_FORMER = [
  new RegExp(`\\b(?:if|while)\\s*\\([^)\\n]*\\b(${GRINDER})\\b`, 'g'),
  new RegExp(`\\b(${GRINDER})\\s*(?:&&|\\?|\\|\\|)`, 'g'),
  new RegExp(`(?:&&|\\|\\|)\\s*!?\\s*\\b(${GRINDER})\\b`, 'g'),
  new RegExp(`!\\s*\\b(${GRINDER})\\b`, 'g'),
  new RegExp(`\\b(?:aktiv|active|enabled)\\s*:[^,\\n}]*\\b(${GRINDER})\\b`, 'g'),
];
const grindIText = (t) => { const f = new Set(); for (const re of GRIND_FORMER) { re.lastIndex = 0; let m; while ((m = re.exec(t))) f.add(m[1]); } return [...f]; };
// (1b) Samma regel åt andra hållet (Martin 2026-12-31): PlaneringsVy kräver en PLANERINGSGRIND i enhetens egen text (för JSX-block: i villkoret som öppnar blocket, första raden) — en villkorsform med
//      klarGaller · objektListaVal · anvandObjektLista* · visaForarlista, eller en NEGERAD maskingrind (!maskinlage, !korvyActive, !maskinSomParam …).
//      isAdminRiktig räknas bara tillsammans med en negerad maskingrind ("isAdminRiktig utanför maskinläge"). Utan grind stannar enheten i kärnan.
const PLAN_GRINDER = '(?:klarGaller|objektListaVal|anvandObjektLista|anvandObjektListaUtanObjekt|visaForarlista)';
const NEG_MASKIN = '(?:maskinlage|korvyActive|korvyActiveRef|maskinSomParam|serialGpsAktiv|testlage|testlageAktivRef)';
const PLAN_FORMER = [
  new RegExp(`\\b(?:if|while)\\s*\\([^)\\n]*\\b(${PLAN_GRINDER})\\b`, 'g'),
  new RegExp(`\\b(${PLAN_GRINDER})\\s*(?:&&|\\?|\\|\\|)`, 'g'),
  new RegExp(`(?:&&|\\|\\|)\\s*!?\\s*\\b(${PLAN_GRINDER})\\b`, 'g'),
  new RegExp(`!\\s*\\b(${PLAN_GRINDER})\\b`, 'g'),
  new RegExp(`\\b(?:aktiv|active|enabled)\\s*:[^,\\n}]*\\b(${PLAN_GRINDER})\\b`, 'g'),
  new RegExp(`!\\s*\\(?\\s*\\b(${NEG_MASKIN})\\b`, 'g'),
];
const planGrindIText = (t) => {
  const f = new Set(); for (const re of PLAN_FORMER) { re.lastIndex = 0; let m; while ((m = re.exec(t))) f.add(m[1] === 'testlage' || m[1] === 'testlageAktivRef' ? '!' + m[1] : (re.source.startsWith('!') ? '!' + m[1] : m[1])); }
  if (/\bisAdminRiktig\b/.test(t) && [...f].some((x) => x.startsWith('!'))) f.add('isAdminRiktig');
  return [...f];
};
// (2) GPS-kod som Martin uttryckligen låst i kärnan (förare på telefon kör PlaneringsVy MED GPS): stannar oavsett vad mätningen säger.
const KARNA_BESLUT = new Set(['hand', 'kompassTryck', 'centreraSynlig', 'centreraTryck', 'kartBearing', 'aktiveraKompass', 'circlePolygon', 'acquireGpsWithFallback', 'samlaTelefonPosition',
  'useKorordningKarta', 'avverkat', 'framsteg', 'raknaAvverkat', 'viktigtNycklarText', 'viktigtNu', 'miljoAntal', 'hogstubbarVy', 'evighetstradVy']);
const BESLUT_I_TEXT = /\b(kompassTryck|centreraSynlig|centreraTryck|kartBearing|aktiveraKompass|circlePolygon|acquireGpsWithFallback|samlaTelefonPosition|useKorordningKarta|raknaAvverkat|viktigtNycklarText|viktigtNu|miljoAntal|hogstubbarVy|evighetstradVy|pill(?:Hogstubbar|Evighetstrad)\w*)\b|\bhand\.(?:roterad|bearing)\b/;
// beslutad kod = enheten HETER något i listan, eller dess egen text använder något i listan (ett JSX-block som ritar kompassen är GPS-kod, också om det ligger i ett körvyblock)
const arBeslut = (u) => [...(u.namn || []), u.hook].filter(Boolean).some((n) => KARNA_BESLUT.has(n) || /^pill[A-Z]/.test(n)) || BESLUT_I_TEXT.test(enhetsText(u));
// Ett JSX-block grindas av villkoret som öppnar blocket (första raden) — ett `if (klarGaller)` djupt inne i en callback grindar bara ett kvitto, inte blocket.
const grindText = (u) => (u.typ === 'jsx' ? enhetsText(u).split('\n')[0] : enhetsText(u));
const enhetsText = (u) => kalla.slice(u.start - 1, u.slutrad).join('\n');

// ── statisk kontroll ─────────────────────────────────────────────────────
const STATISK = (kl) => (kl === 'PLAN' ? 'P' : kl === 'MASKIN' ? 'M' : kl === 'BAS' || kl === 'BAS-neutral' ? 'K' : 'blandad');
for (const u of enheter) {
  const run = slut[u.i];
  const stat = STATISK(u.klass);
  u.stat = stat;
  let utfall;
  if (run === 'P') utfall = stat === 'P' ? 'PLANERING' : 'OKLART-planering';
  else if (run === 'M') utfall = stat === 'M' ? 'MASKIN' : 'OKLART-maskin';
  else if (run === 'K') utfall = 'KARNA-bada';
  else utfall = 'KARNA-ej-bevisat';
  // regel 2: GPS-kod som Martin låst i kärnan (gäller både om mätningen säger maskin och planering)
  if (arBeslut(u) && (utfall === 'MASKIN' || utfall === 'PLANERING' || utfall === 'OKLART-maskin' || utfall === 'OKLART-planering')) { u.not = ((u.not ? u.not + '; ' : '') + 'GPS-kod: stannar i kärnan (beslut 2026-12-31)'); utfall = 'KARNA-beslut'; }
  // regel 1: MaskinVy kräver grind i koden
  u.grind = grindIText(grindText(u));
  if (utfall === 'MASKIN' && !u.grind.length) { u.not = ((u.not ? u.not + '; ' : '') + (u.typ === 'hook' ? 'hook: grinden (om någon) ligger i hook-filen, inte i sidan — kontrolleras i 4N-3c' : 'inte grindad av maskinläget i koden')); utfall = 'OKLART-maskin'; }
  // regel 1b: PlaneringsVy kräver planeringsgrind i koden
  u.planGrind = planGrindIText(grindText(u));
  if (utfall === 'PLANERING' && !u.planGrind.length) { u.not = ((u.not ? u.not + '; ' : '') + 'ingen planeringsgrind i enhetens egen text'); utfall = 'OKLART-planering'; }
  if (utfall === 'PLANERING') u.grind = u.planGrind;
  u.run = run; u.utfall = utfall;
}

// ── kopplingar över gränsen ──────────────────────────────────────────────
const arP = (u) => u.utfall === 'PLANERING', arM = (u) => u.utfall === 'MASKIN';
for (const u of enheter) {
  u.kopplad = [];
  if (!arP(u) && !arM(u)) continue;
  for (const l of u.las) {
    const r = enheter[l];
    if (r.utfall !== u.utfall) u.kopplad.push(l);
  }
}

// ── sammanställning ──────────────────────────────────────────────────────
const UTFALL = ['PLANERING', 'MASKIN', 'KARNA-bada', 'KARNA-ej-bevisat', 'KARNA-beslut', 'OKLART-planering', 'OKLART-maskin'];
const summa = Object.fromEntries(UTFALL.map((x) => [x, { enheter: 0, rader: 0 }]));
for (const u of enheter) { summa[u.utfall].enheter++; summa[u.utfall].rader += u.rader; }
const typTabell = {};
for (const u of enheter) { typTabell[u.typ] ??= {}; typTabell[u.typ][u.utfall] = (typTabell[u.typ][u.utfall] || 0) + 1; }

const namnAv = (u) => (u.namn?.length ? u.namn.join(', ') : u.hook || u.typ);

// Importer vars alla användare är PLANERING (kan lämna /maskin-bundeln) eller MASKIN
const impAnv = new Map();
for (const u of enheter) for (const spec of u.imp) { const s = impAnv.get(spec) || { P: 0, M: 0, K: 0, ovr: 0 }; if (u.utfall === 'PLANERING') s.P++; else if (u.utfall === 'MASKIN') s.M++; else s.K++; impAnv.set(spec, s); }
const projektImp = [...impAnv].filter(([s]) => s.startsWith('@/') || s.startsWith('.'));
const bundlePlan = projektImp.filter(([, s]) => s.P > 0 && !s.M && !s.K).map(([n]) => n).sort();
const bundleMaskin = projektImp.filter(([, s]) => s.M > 0 && !s.P && !s.K).map(([n]) => n).sort();

const ut = {
  tack: TACK, filer: anvanda, gruppantal: Object.fromEntries(Object.entries(grupper).map(([g, v]) => [g, v.length])),
  tr: { EV_MIN, B_MIN, BUNT_ID },
  radtackning: { kartlagda: kartlagd.size, kordP: raderP.size, kordM: raderM.size, bada: [...raderP].filter((r) => raderM.has(r)).length, aldrigKorda: [...kartlagd].filter((r) => !raderP.has(r) && !raderM.has(r)).length },
  summa, typTabell, bundlePlan, bundleMaskin,
  enheter: enheter.map((u) => ({ i: u.i, start: u.start, slut: u.slutrad, typ: u.typ, namn: namnAv(u).slice(0, 60), klassa: u.klass, stat: u.stat, dA: u.dA, dM: u.dM, b: u.b, ej: u.ej, egen: u.egen, modul: u.modul, bevis: u.bevis, run: u.run, spridd: !!u.spridd, utfall: u.utfall, grind: u.grind, not: u.not, kopplad: u.kopplad.length, buntLast: u.buntLast, moduler: u.moduler.slice(0, 4) })),
};
const jsonUt = arg('json', null);

const sv = (n) => String(n).padStart(6);
console.log(`Körningar: ${anvanda.join('\n           ')}`);
console.log(`Rader i page.tsx: kartlagda ${ut.radtackning.kartlagda} · körda i planering ${ut.radtackning.kordP} · körda i maskin ${ut.radtackning.kordM} · i båda ${ut.radtackning.bada} · aldrig körda ${ut.radtackning.aldrigKorda}`);
console.log(`Tröskel: bevis ≥ ${EV_MIN} rader, "båda" ≥ ${B_MIN} rader, brus ${'5 % (min 1)'}, bunt ≥ ${BUNT_ID} namn\n`);
console.log('Utfall'.padEnd(20) + 'enheter'.padStart(9) + 'rader'.padStart(9));
for (const x of UTFALL) console.log(x.padEnd(20) + sv(summa[x].enheter).padStart(9) + sv(summa[x].rader).padStart(9));
console.log('\nTyp × utfall (enheter)');
console.log('typ'.padEnd(10) + UTFALL.map((x) => x.slice(0, 10).padStart(11)).join(''));
for (const [t, r] of Object.entries(typTabell)) console.log(t.padEnd(10) + UTFALL.map((x) => String(r[x] || 0).padStart(11)).join(''));
// Körning × statisk klass: var säger de två källorna emot varandra?
const kors = {};
for (const u of enheter) { const r = u.run; kors[r] ??= {}; kors[r][u.stat] = (kors[r][u.stat] || 0) + 1; }
ut.kors = kors;
console.log('\nKörningsbevis (rader) × statisk klass (klassa.mjs): P/M/K/N = planering/maskin/båda/inget bevis; stat P/M/K/blandad');
console.log('bevis'.padEnd(8) + ['P', 'M', 'K', 'blandad'].map((x) => x.padStart(9)).join(''));
for (const r of ['P', 'M', 'K', 'N']) console.log(r.padEnd(8) + ['P', 'M', 'K', 'blandad'].map((x) => String((kors[r] || {})[x] || 0).padStart(9)).join(''));
console.log(`\nImporter som bara planering-enheter använder (kan lämna /maskin-bundeln): ${bundlePlan.length}`);
console.log(`Importer som bara maskin-enheter använder: ${bundleMaskin.length}`);

if (process.argv.includes('--lista')) {
  for (const x of ['PLANERING', 'MASKIN', 'OKLART-planering', 'OKLART-maskin']) {
    console.log(`\n== ${x} ==`);
    for (const u of enheter) if (u.utfall === x) console.log(`${String(u.start).padStart(6)}-${String(u.slutrad).padEnd(6)} ${u.typ.padEnd(9)} ${namnAv(u).slice(0, 52).padEnd(52)} dA${String(u.dA).padStart(4)} dM${String(u.dM).padStart(4)} b${String(u.b).padStart(4)} ${u.klass}${u.spridd ? ' (spridd)' : ''}${u.not ? ' ' + u.not : ''}`);
  }
}

// ── --tsv: hela tabellen, en rad per enhet ───────────────────────────────
const tsvUt = arg('tsv', null);
if (tsvUt) {
  const kol = ['start', 'slut', 'typ', 'namn', 'statisk_klass', 'utfall', 'rader_planering', 'rader_maskin', 'rader_bada', 'rader_ej_korda', 'kopplad_over_gransen', 'spridd', 'grind', 'not'];
  const rader = enheter.map((u) => [u.start, u.slutrad, u.typ, namnAv(u).slice(0, 80).replace(/\t/g, ' '), u.klass, u.utfall, u.dA, u.dM, u.b, u.ej ?? '', u.kopplad.length, u.spridd ? 'ja' : '', (u.grind || []).join(','), (u.not || '').replace(/\t/g, ' ')].join('\t'));
  fs.writeFileSync(tsvUt, [kol.join('\t'), ...rader].join('\n') + '\n');
}

// ── --md: rapporten som skrivs in i docs ─────────────────────────────────
const mdUt = arg('md', null);
if (mdUt) {
  const rad = (u) => `| ${u.start}–${u.slutrad} | ${u.typ} | ${namnAv(u).slice(0, 60).replace(/\|/g, '/')} | ${u.dA} / ${u.dM} / ${u.b} | ${u.klass} | ${(u.grind || []).join(', ')} | ${u.kopplad.length || ''}${u.spridd ? ' (spridd)' : ''}${u.not ? ' ' + u.not : ''} |`;
  const tabell = (xs) => ['| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | grind i koden | kopplad över gränsen |', '|---|---|---|---|---|---|---|', ...xs.map(rad)].join('\n');
  const av = (x) => enheter.filter((u) => u.utfall === x).sort((a, b) => b.rader - a.rader);
  const L = [];
  L.push('# 4N-3a — vad är planering, vad är maskin, vad är gemensamt (page.tsx)\n');
  L.push(`Genererad av \`node scripts/delning/lage-analys.mjs --tack <katalog> --md …\` ur körningarna:\n\n${anvanda.map((x) => '- ' + x).join('\n')}\n`);
  L.push(`Rader i \`app/planering/page.tsx\` som kartlades: ${ut.radtackning.kartlagda}. Körda i någon planeringskörning: ${ut.radtackning.kordP}, i någon maskinkörning: ${ut.radtackning.kordM}, i båda: ${ut.radtackning.bada}, aldrig körda: ${ut.radtackning.aldrigKorda}.\n`);
  L.push(`Tröskel: minst ${EV_MIN} rader som bara körs i ena gruppen och högst 5 % (minst 1) i den andra; \`båda\` = minst ${B_MIN} gemensamma rader eller bevis i båda.\n`);
  L.push('## Metod och begränsningar\n');
  L.push([
    '- **Mätning, ingen appkod.** V8:s precisa blocktäckning (CDP `Profiler.startPreciseCoverage`) samlas av golden-riggen (`scripts/golden/tackning.mjs`, bara med `GOLDEN_TACKNING=<fil>`) medan scenarierna körs i `next dev`; raderna mappas tillbaka till originalkällan via modulernas sourcemaps. Inget committas i appen.',
    '- **Grupper:** planering = `/planering` utan maskin (mus, touch, förare) — både UTAN geolocation och MED riktig geolocation (läget `planeringgps`: förare på telefon och planerare ute på trakten, scenariot `gpsverktyg`: GPS längs vägen, Centrera, Spåra med GPS, Placera vid maskinen, larmplatsens GPS-position). Maskin = `/maskin?som=` (skotare och skördare) och enhetsläge med riktig geolocation (skördare, skotare). Läget "Vilken maskin?" räknas som bevis för båda. **Första versionen mätte planering utan geolocation, så allt GPS-drivet såg maskin-only ut; den ersätts av den här.**',
    '- **En enhet** = en toppnivåsats i `PlannerPage` (samma indelning som `klassa.mjs`). Hamnar i PlaneringsVy/MaskinVy bara om körningen visar att just den gruppen kör den OCH den statiska klassningen håller med. Allt annat stannar i kärnan.',
    '- **MaskinVy kräver en grind i koden (regel 2026-12-31):** en enhet går bara till MaskinVy om dess EGEN text grindar den på maskinläget i villkorsform (`if (… maskinlage …)`, `korvyActive &&`, `!testlage`, `aktiv: … instruktionerAktiv` m.fl.) — att körningen inte körde den i planering räcker inte, och att ett namn bara nämns (t.ex. som argument) är ingen grind. Hookanrop vars grind ligger inne i hook-filen räknas som oklara tills 4N-3c läser filen. Spridda enheter utan eget bevis stannar.',
    '- **PlaneringsVy kräver en planeringsgrind i koden (regel 2026-12-31, samma som för MaskinVy):** en enhet går bara till PlaneringsVy om dess egen text har en villkorsform med `klarGaller`, `objektListaVal`, `anvandObjektLista*`, `visaForarlista` eller en negerad maskingrind (`!maskinlage`, `!korvyActive` …); `isAdminRiktig` räknas bara tillsammans med en negerad maskingrind. För JSX-block gäller villkoret som öppnar blocket (första raden) — ett `if (klarGaller)` djupt inne i en callback grindar bara ett kvitto. Utan grind stannar enheten i kärnan (oklart-planering).',
    '- **GPS-kod som Martin låst i kärnan (2026-12-31):** Centrera/kompass (`hand`, `kompassTryck`, `centreraSynlig`, `centreraTryck`, `kartBearing`, `aktiveraKompass`), `circlePolygon`, `acquireGpsWithFallback`, `samlaTelefonPosition`, `useKorordningKarta`, avverkat/framsteg/`raknaAvverkat`, `viktigtNycklarText`/`viktigtNu`, `miljoAntal`/`hogstubbarVy`/`evighetstradVy`/`pill*` — och varje enhet vars text använder något av dem — stannar i kärnan (utfall KARNA-beslut) oavsett vad körningen säger.',
    '- **Spridning:** en enhet utan eget bevis följer sina läsare (läses den bara av enheter som bevisats tillhöra en sida) — markerat `(spridd)`. Enheter som läses av 40 namn eller fler (`bunt`) sprider inte.',
    '- **Det golden inte kör räknas som gemensamt:** riktig GPS-hårdvara och serieport, Picture-in-Picture, kort som bara visas ibland (larm för ledningar i närheten, besök, instruktioner), allt som kräver data som mocken saknar, och vägar som inte provats. Bristen på bevis flyttar aldrig något — den lämnar kvar det i kärnan.',
    '- **Svagheter:** täckningen är rader som körts minst en gång, inte "är beroende av". Ett scenario som inte når en rad ger KARNA-ej-bevisat, inte fel. Täckningen nollas när sidan navigerar (de sista sekunderna före en omladdning kan saknas). Touch är bara körd i planeringslägena (med och utan geolocation). Datan är mockens (Brokamåla).',
    '- **Observation:** i maskinlägena (testläge `?som=`) renderas hela planerarens gränssnitt också — ⓘ-kortets alla rader, Rita & mät, trakt-kortets Justera gräns — eftersom testläget är admin. Det är därför så lite skiljer sig i körningen. Det som skiljer sidorna är i praktiken GPS-, körvy-, lass- och larmkoden (MASKIN) respektive planerarens hörn-/rita-/Klar-med-trakten-kod (PLANERING).',
  ].join('\n') + '\n');
  L.push('## Sammanfattning\n');
  L.push('| utfall | enheter | rader |\n|---|---:|---:|');
  for (const x of UTFALL) L.push(`| ${x} | ${summa[x].enheter} | ${summa[x].rader} |`);
  L.push('\n## Går till PlaneringsVy\n\nBevisat av körning (bara planeringslägen kör dem) OCH av den statiska klassningen (`klassa.mjs`: PLAN).\n');
  L.push(tabell(av('PLANERING')));
  L.push('\n## Går till MaskinVy\n\nBevisat av körning (bara maskinlägen kör dem) OCH av den statiska klassningen (MASKIN).\n');
  L.push(tabell(av('MASKIN')));
  L.push('\n## Oklart — stannar i kärnan\n\nKörningen och den statiska klassningen säger olika, eller bara en av dem pekar åt ett håll. Hellre för mycket i kärnan än något som tappas.\n');
  L.push('### Körningen säger planering, statiken säger inte PLAN\n\n' + tabell(av('OKLART-planering')));
  L.push('\n### Körningen säger maskin, statiken säger inte MASKIN\n\n' + tabell(av('OKLART-maskin')));
  L.push('\n### GPS-kod som Martin låst i kärnan (beslut 2026-12-31)\n\n' + tabell(av('KARNA-beslut')));
  L.push(`\n## Stannar i kärnan\n\n- **Körs i båda grupperna** (${summa['KARNA-bada'].enheter} enheter, ${summa['KARNA-bada'].rader} rader).\n- **Ingen körning bevisar något** (${summa['KARNA-ej-bevisat'].enheter} enheter, ${summa['KARNA-ej-bevisat'].rader} rader): allt som golden inte kör — riktig GPS, Picture-in-Picture, kort som bara visas ibland, ritlägen som inte provats — räknas som gemensamt.\n\nHela listan finns i tabellfilen (\`--tsv\`).\n`);
  L.push('| typ | ' + UTFALL.join(' | ') + ' |\n|---|' + UTFALL.map(() => '---:').join('|') + '|');
  for (const [t, r] of Object.entries(typTabell)) L.push(`| ${t} | ${UTFALL.map((x) => r[x] || 0).join(' | ')} |`);
  L.push(`\n## Körning × statisk klass\n\nRaderna är körningsbevis (P/M/K/N = planering/maskin/båda/inget), kolumnerna klassa.mjs (P/M/K/blandad).\n\n| bevis | P | M | K | blandad |\n|---|---:|---:|---:|---:|`);
  for (const r of ['P', 'M', 'K', 'N']) L.push(`| ${r} | ${['P', 'M', 'K', 'blandad'].map((x) => (kors[r] || {})[x] || 0).join(' | ')} |`);
  L.push(`\n## Importer som bara en sida behöver (bundlekandidater)\n\nBara PlaneringsVy-enheter använder (${bundlePlan.length}):\n\n${bundlePlan.map((x) => '- `' + x + '`').join('\n') || '- (inga)'}\n\nBara MaskinVy-enheter använder (${bundleMaskin.length}):\n\n${bundleMaskin.map((x) => '- `' + x + '`').join('\n') || '- (inga)'}\n`);
  fs.writeFileSync(mdUt, L.join('\n') + '\n');
}
if (jsonUt) fs.writeFileSync(jsonUt, JSON.stringify(ut, null, 1));
export { enheter, ut };
