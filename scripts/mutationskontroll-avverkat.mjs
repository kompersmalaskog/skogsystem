// Mutationskontroll for den inkrementella arealraknaren (PR "Areal blockerar inte huvudtraden", 2026-12-03).
//
// Varje mutant ar ett satt felet kan komma tillbaka (rakna om allt, tappa kantregeln, glomma bygga om, blockera traden). En mutant som OVERLEVER betyder att inget
// test ser skillnaden - da ar testet pynt. Kor: node scripts/mutationskontroll-avverkat.mjs   (EN tung korning at gangen)
import { kor } from './mutationsmotor.mjs';

const Y = 'lib/avverkadYta.ts';
const S = 'lib/avverkadSchema.ts';
const P = 'components/planering/PlannerKarna.tsx';
const L = 'lib/minikarta/logg.ts';

kor({
  filer: [Y, S, P, L, 'lib/hooks/useMinikarta.ts'],
  tester: ['lib/avverkadYta.test.ts', 'lib/avverkadSchema.test.ts', 'lib/avverkadYta.vakter.test.ts'],
  standardFil: Y,
  mutationer: [
    // Resultatet
    ['kantregeln: kanter over 200 m ritas ocksa (GPS-hopp, trailer)', 'if (!(Number.isFinite(avst) && avst > HYTTSPAR_SEGMENT_GAP_M)) this.markeraKant(forra, p, j.kalla);', 'this.markeraKant(forra, p, j.kalla);'],
    ['forsta dagen per ruta ar den som matades forst, inte den tidigaste', 'if (v !== 0 && ord >= v) return;', 'if (v !== 0) return;'],
    ['dagar utanfor framstegen raknas i omradena', 'if (!fram) return;', 'if (false) return;'],
    ['hela trakten raknar rutor utanfor traktgransen', 'if (this.tot[idx] === 0) { this.tot[idx] = 1; if (this.inTrakt[idx]) this.totCount++; }', 'if (this.tot[idx] === 0) { this.tot[idx] = 1; this.totCount++; }'],
    ['bufferten ar for stor (4x radie)', 'if (px * px + py * py > b2) continue;', 'if (px * px + py * py > 4 * b2) continue;'],
    ['bufferten ar for liten (en kvart)', 'if (px * px + py * py > b2) continue;', 'if (px * px + py * py > b2 / 4) continue;'],
    ['tempot: dagar med nastan ingen ny yta tas med', 'if (ny > 0.01) ut.push({ dag: d, ha: ny });', 'if (ny > 0) ut.push({ dag: d, ha: ny });'],
    ['tempot: varje dag raknas som ensam, inte kumulativt', 'kum += n;', 'kum = n;'],
    ['omradena raknar inte forsta ttackningen (maskens bit)', 'if (v === 0 && this.antalOmraden > 0) {', 'if (false) {'],
    // Inkrementellt
    ['allt matas om vid varje anrop (inte stegvis)', 'if (k.punkter.length > t.koat) {', 'if (k.punkter.length > 0) { t.koat = 0; t.sista = null;'],
    // (Medvetet INTE med: "k.punkter.length < t.koat" tas bort ur ombyggnadsvillkoret. Det ar ett dubbelt skydd - ett kortare spar har aldrig kvar sista punkten pa samma index,
    // och sistaStammer() upptacker det. Den enda skillnaden ar efterfoljande OGILTIGA punkter, som inte ritar nagot: en ekvivalent mutant.)
    ['omskriven sista punkt upptacks inte', '|| !this.sistaStammer(t, k)', ''],
    ['ombyggnad glommer att kallorna ska matas om', 'this.kallor.clear(); this.harRutnat = false;', 'this.harRutnat = false;'],
    ['nytt rutnat nar konfigurationen byts uteblir', 'if (n !== this.nyckel) {', 'if (false) {'],
    // Tiden
    ['kanterna maals utan att titta pa klockan (blockerar tradden)', 'if ((++kant & 31) === 0 && nu() >= slut) { i++; break; }', 'if (false) { i++; break; }'],
    ['maskbygget tittar inte pa klockan', 'while (this.steg.length > 0) { this.steg.shift()!(); if (nu() >= slut) return false; }', 'while (this.steg.length > 0) { this.steg.shift()!(); }'],
    ['en skiva gor alla steg pa en gang (budgeten ignoreras)', 'const slut = nu() + budgetMs;', 'const slut = nu() + 1e12;'],
    // Skivkorare
    ['dubbla korningar: starta() under pagaende korning startar en till', 'if (this.kor || this.stoppad) return;', 'if (this.stoppad) return;', S],
    ['en stoppad korare koer anda en kopad skiva', 'if (this.stoppad) return;\n      let klar = true;', 'let klar = true;', S],
    ['ett kast i skivan fraser sidan', "console.error('[Avverkat] skiva:', e); klar = true;", "console.error('[Avverkat] skiva:', e); throw e;", S],
    ['uppehallet ar synkront (ingen egen uppgift)', "if (typeof MessageChannel !== 'undefined') {", "if (typeof MessageChannel !== 'undefined') { f(); return;", S],
    // Sidan
    ['sidan rastrerar om allt vid publicering', 'const m2 = motor.totalM2();', 'const m2 = avverkadAreaM2([], {});', P],
    ['sidan publicerar en halv siffra (utan att vanta pa klar)', 'if (!motor || !motor.klar()) return;', 'if (!motor) return;', P],
    ['sidan ger beraknaFramsteg spar att rastrera igen', 'spar: [], idag: lokaltDatumStockholm(serverNu()), markeringar: fi.markeringar', 'spar: skordarSparDagRef.current as any, idag: lokaltDatumStockholm(serverNu()), markeringar: fi.markeringar', P],
    // Loggen
    ['loggen sparas i localStorage igen', 'const l = new Logg(null);', 'const l = new Logg(localStorage);', 'lib/hooks/useMinikarta.ts'],
    ['stada() gor ingenting', 'static stada(minne: Minne | null): void { try { minne?.removeItem(LOGG_NYCKEL); }', 'static stada(minne: Minne | null): void { try { void minne;', L],
    ['loggen vaxer obegransat', 'if (this.rader_.length > this.max) this.rader_.splice(0, this.rader_.length - this.max);', '', L],
  ],
});
