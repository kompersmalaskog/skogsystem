// 4N-0: klassar allt i PlannerPage (state, refs, effekter, hook-anrop, JSX-block) som BAS / MASKIN / PLAN.
// STATISK och HEURISTISK — en uppskattning ur importer och referenser, inte en körning. Tabellen med
// modulklasserna (MASKIN_MONSTER / PLAN_MONSTER nedan) är en del av resultatet: ändras de ändras utfallet.
//
//   node scripts/delning/klassa.mjs [--json ut.json] [--lista]
//
// Regeln: varje toppnivåsats i PlannerPage är en enhet. Enhetens DIREKTA klass kommer av vilka importerade
// moduler den använder (bara maskin-moduler = MASKIN, bara planerar-moduler = PLAN, båda = BLANDAD,
// inga klassade = NEUTRAL). En NEUTRAL enhet får sin klass av vem som LÄSER det den deklarerar (transitivt):
// bara maskin-läsare = MASKIN, bara planerar-läsare = PLAN, båda = BAS (delad), ingen = BAS (oanvänd/neutral).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');

const ROT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const FIL = path.join(ROT, 'components/planering/PlannerKarna.tsx');

import { MASKIN_MONSTER, PLAN_MONSTER, klassaModul } from './monster.mjs';

const kalla = fs.readFileSync(FIL, 'utf8');
const sf = ts.createSourceFile(FIL, kalla, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const rad = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
const slutRad = (n) => sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1;

// Importer: lokalt namn → modulväg.
const importer = new Map();
for (const s of sf.statements) {
  if (!ts.isImportDeclaration(s) || !s.importClause) continue;
  const spec = s.moduleSpecifier.text;
  const c = s.importClause;
  if (c.name) importer.set(c.name.text, spec);
  if (c.namedBindings) {
    if (ts.isNamespaceImport(c.namedBindings)) importer.set(c.namedBindings.name.text, spec);
    else for (const e of c.namedBindings.elements) importer.set(e.name.text, spec);
  }
}

// PlannerPage
let fn = null;
for (const s of sf.statements) if (ts.isFunctionDeclaration(s) && s.name?.text === 'PlannerPage') fn = s;
if (!fn) throw new Error('PlannerPage hittades inte');

const namnUr = (b, ut) => {
  if (ts.isIdentifier(b)) ut.push(b.text);
  else if (ts.isArrayBindingPattern(b) || ts.isObjectBindingPattern(b)) for (const e of b.elements) if (!ts.isOmittedExpression(e)) namnUr(e.name, ut);
};

const HOOK_TYP = { useState: 'state', useRef: 'ref', useEffect: 'effekt', useLayoutEffect: 'effekt', useGpsEffekt: 'effekt', useCallback: 'callback', useMemo: 'memo' };
const anropsNamn = (e) => {
  if (!e) return null;
  if (ts.isCallExpression(e)) {
    if (ts.isIdentifier(e.expression)) return e.expression.text;
    if (ts.isPropertyAccessExpression(e.expression)) return e.expression.name.text;
  }
  if (ts.isAsExpression(e) || ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) return anropsNamn(e.expression);
  return null;
};

const enheter = [];
const deklarerar = new Map(); // namn → enhetsindex
const allaIdent = (n, ut) => {
  if (ts.isIdentifier(n)) {
    const p = n.parent;
    const arPropNamn = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n) || (ts.isJsxAttribute(p) && p.name === n);
    if (!arPropNamn) ut.add(n.text);
  }
  ts.forEachChild(n, (c) => allaIdent(c, ut));
};


const JSX_MAX = 120;
const jsxBarn = (n) => {
  if (ts.isParenthesizedExpression(n)) return jsxBarn(n.expression);
  if (ts.isJsxElement(n)) return n.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()));
  if (ts.isJsxFragment(n)) return n.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()));
  if (ts.isJsxExpression(n) && n.expression) return [n.expression];
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return [n.right];
  if (ts.isConditionalExpression(n)) return [n.whenTrue, n.whenFalse];
  return [];
};
function jsxBlock(n, enheter, deklarerar) {
  if (!n) return;
  const langd = slutRad(n) - rad(n) + 1;
  const barn = jsxBarn(n);
  if (langd > JSX_MAX && barn.length) { for (const b of barn) jsxBlock(b, enheter, deklarerar); return; }
  if (ts.isJsxText(n)) return;
  const e = { start: rad(n), slutrad: slutRad(n), typ: 'jsx', namn: [], id: new Set(), hook: null };
  allaIdent(n, e.id);
  enheter.push(e);
}

for (const st of fn.body.statements) {
  const e = { start: rad(st), slutrad: slutRad(st), typ: 'annat', namn: [], id: new Set(), hook: null };
  if (ts.isVariableStatement(st)) {
    for (const d of st.declarationList.declarations) {
      namnUr(d.name, e.namn);
      const a = anropsNamn(d.initializer);
      if (a) { e.hook = a; e.typ = HOOK_TYP[a] || (a.startsWith('use') ? 'hook' : 'beraknat'); }
      else e.typ = 'beraknat';
    }
  } else if (ts.isExpressionStatement(st)) {
    const a = anropsNamn(st.expression);
    if (a) { e.hook = a; e.typ = HOOK_TYP[a] || (a.startsWith('use') ? 'hook' : 'anrop'); }
  } else if (ts.isReturnStatement(st)) {
    // JSX-returen delas i block: roten fälls ut tills varje block är högst JSX_MAX rader (annars läser ETT block allt och alla state blir "delade").
    jsxBlock(st.expression, enheter, deklarerar);
    continue;
  }
  else if (ts.isFunctionDeclaration(st)) { if (st.name) e.namn.push(st.name.text); e.typ = 'funktion'; }
  allaIdent(st, e.id);
  enheter.push(e);
  e.namn.forEach((n) => deklarerar.set(n, enheter.length - 1));
}

// Direkt klass + refererade importer/enheter.
for (const [i, e] of enheter.entries()) {
  e.moduler = new Set();
  e.anvander = new Set();     // index för enheter vars namn denna enhet läser
  for (const id of e.id) {
    if (importer.has(id)) { const k = klassaModul(importer.get(id)); if (k) e.moduler.add(k); }
    if (deklarerar.has(id) && deklarerar.get(id) !== i) e.anvander.add(deklarerar.get(id));
  }
  e.direkt = e.moduler.has('M') && e.moduler.has('P') ? 'B' : e.moduler.has('M') ? 'M' : e.moduler.has('P') ? 'P' : 'N';
}
// Läsare (omvänt).
for (const e of enheter) e.lasare = new Set();
enheter.forEach((e, i) => e.anvander.forEach((j) => enheter[j].lasare.add(i)));

// Räckvidd: vilka av {M,P} når enheten via läsare (transitivt, inklusive sig själv).
const rack = new Map();
const rackOf = (i, besokt = new Set()) => {
  if (rack.has(i)) return rack.get(i);
  if (besokt.has(i)) return new Set();
  besokt.add(i);
  const e = enheter[i];
  const s = new Set();
  if (e.direkt === 'M' || e.direkt === 'B') s.add('M');
  if (e.direkt === 'P' || e.direkt === 'B') s.add('P');
  for (const l of e.lasare) for (const k of rackOf(l, besokt)) s.add(k);
  rack.set(i, s);
  return s;
};
enheter.forEach((_, i) => rackOf(i));

for (const [i, e] of enheter.entries()) {
  const r = rack.get(i);
  const harM = r.has('M'), harP = r.has('P');
  if (e.direkt === 'M') e.slut = harP ? 'MASKIN-med-planerarläsare' : 'MASKIN';
  else if (e.direkt === 'P') e.slut = harM ? 'PLAN-med-maskinläsare' : 'PLAN';
  else if (e.direkt === 'B') e.slut = 'BLANDAD';
  else e.slut = harM && harP ? 'BAS' : harM ? 'MASKIN' : harP ? 'PLAN' : 'BAS-neutral';
  e.klass = e.slut;
}

// Andra passet: satser UTAN eget namn (effekter, anrop) som inte själva använder en klassad modul tar klassen av det de LÄSER
// (bara läsningar av enheter som slutligt är MASKIN eller PLAN räknas; läser de inget sådant är de BAS).
for (const [i, e] of enheter.entries()) {
  if (e.direkt !== 'N' || e.namn.length) continue;
  const lasKlass = new Set();
  for (const j of e.anvander) {
    const k = enheter[j].klass;
    if (k.startsWith('MASKIN')) lasKlass.add('M');
    else if (k.startsWith('PLAN')) lasKlass.add('P');
    else if (k === 'BLANDAD') { lasKlass.add('M'); lasKlass.add('P'); }
  }
  e.klass = lasKlass.has('M') && lasKlass.has('P') ? 'BLANDAD' : lasKlass.has('M') ? 'MASKIN' : lasKlass.has('P') ? 'PLAN' : 'BAS';
}

// Sammanställning
const typer = ['state', 'ref', 'effekt', 'callback', 'memo', 'hook', 'anrop', 'beraknat', 'funktion', 'jsx', 'annat'];
const klasser = ['BAS', 'BAS-neutral', 'MASKIN', 'PLAN', 'MASKIN-med-planerarläsare', 'PLAN-med-maskinläsare', 'BLANDAD'];
const tabell = {};
for (const t of typer) { tabell[t] = {}; for (const k of klasser) tabell[t][k] = 0; }
for (const e of enheter) { tabell[e.typ] ??= {}; tabell[e.typ][e.klass] = (tabell[e.typ][e.klass] || 0) + 1; }

// antal useState/useRef/effekter räknade per NAMN (en sats kan deklarera flera)
const antalNamn = { state: 0, ref: 0 };
for (const e of enheter) { if (e.typ === 'state') antalNamn.state++; if (e.typ === 'ref') antalNamn.ref++; }

const ut = {
  fil: 'components/planering/PlannerKarna.tsx',
  rader: kalla.split('\n').length,
  komponent: { start: rad(fn), slut: slutRad(fn) },
  jsxStart: enheter.filter((e) => e.typ === 'jsx').map((e) => e.start)[0] ?? null,
  jsxBlock: enheter.filter((e) => e.typ === 'jsx').length,
  enheter: enheter.length,
  imports: importer.size,
  antal: tabell,
  antalSatser: antalNamn,
  moduler: Object.fromEntries([...importer].map(([n, s]) => [n, klassaModul(s) || '-'])),
  // 4N-3a: beroenden och importerade moduler per enhet (index = plats i listan), så lage-analys.mjs kan följa läsare och modulernas körning.
  lista: enheter.map((e) => ({ start: e.start, slutrad: e.slutrad, typ: e.typ, hook: e.hook, namn: e.namn.slice(0, 6), direkt: e.direkt, klass: e.klass,
    anv: [...e.anvander], las: [...e.lasare], imp: [...new Set([...e.id].filter((i) => importer.has(i)).map((i) => importer.get(i)))] })),
};

const args = process.argv.slice(2);
const jsonIx = args.indexOf('--json');
if (jsonIx >= 0) fs.writeFileSync(args[jsonIx + 1], JSON.stringify(ut, null, 1));
console.log(`Fil: ${ut.fil} · ${ut.rader} rader · PlannerPage ${ut.komponent.start}–${ut.komponent.slut} · JSX från rad ${ut.jsxStart}`);
console.log(`Enheter (toppnivåsatser i PlannerPage): ${ut.enheter} · imports: ${ut.imports}`);
console.log('\nTyp × klass (antal satser):');
console.log(['typ'.padEnd(10), ...klasser.map((k) => k.slice(0, 11).padStart(12))].join(''));
for (const t of typer) { const r = tabell[t]; if (Object.values(r).every((v) => !v)) continue; console.log([t.padEnd(10), ...klasser.map((k) => String(r[k] || 0).padStart(12))].join('')); }
if (args.includes('--lista')) {
  for (const k of ['BLANDAD', 'MASKIN-med-planerarläsare', 'PLAN-med-maskinläsare']) {
    console.log(`\n== ${k} ==`);
    for (const e of enheter) if (e.klass === k) console.log(`${String(e.start).padStart(6)}-${String(e.slutrad).padEnd(6)} ${e.typ.padEnd(9)} ${(e.namn.join(',') || e.hook || '').slice(0, 70)}`);
  }
}
