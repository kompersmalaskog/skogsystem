// Mutationskontroll för egenkontrollens hyttspår (2026-12-01, Martin: "det ska se ut som i planeringsvyn inget annat är du med").
// Varje regel ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ek-spar.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const STIL = "lib/egenkontrollkarta.ts";
const KARTA = "app/egenkontroll/RundKarta.tsx";
const KLIENT = "lib/egenkontroll.ts";
const SIDA = "app/egenkontroll/[objektId]/page.tsx";

const TESTER = [
  "lib/egenkontrollkarta.lager.test.ts",
  "lib/egenkontrollSpar.vakter.test.ts",
  "lib/egenkontrollSpar.hytt.test.ts",
];

// Den gamla stilen, ordagrant som den såg ut före 2026-12-01: tunn linje i rollens färg med VIT kant, skotaren streckad.
const GAMLA_STILEN = `  const streckad = roll === 'skotare';
  return [
    slackt({
      id: SPAR_KANT_LAGER_ID[roll], type: 'line', source: SPAR_KALLA[roll],
      layout: { 'line-cap': streckad ? 'butt' : 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 5.5, 'line-opacity': 0.45 },
    }),
    slackt({
      id: SPAR_LAGER_ID[roll], type: 'line', source: SPAR_KALLA[roll],
      layout: { 'line-cap': streckad ? 'butt' : 'round', 'line-join': 'round' },
      paint: {
        'line-color': roll === 'skordare' ? '#bf5af2' : '#64d2ff', 'line-width': 3, 'line-opacity': 0.9,
        ...(streckad ? { 'line-dasharray': [2, 1.5] } : {}),
      },
    }),
  ];`;

const M = [
  // ── stilen: rundvyn ritar sitt eget igen ──
  ["rundvyn ritar sin EGEN stil igen (tunn linje med vit kant, skotaren streckad)", "  return korsparLager(SPAR_PREFIX, roll, SPAR_KALLA[roll], false);", GAMLA_STILEN, STIL],
  ["lagren startar TÄNDA — standarden lägger något nytt på kartan", "korsparLager(SPAR_PREFIX, roll, SPAR_KALLA[roll], false)", "korsparLager(SPAR_PREFIX, roll, SPAR_KALLA[roll], true)", STIL],

  // ── mittlinjen ──
  ["mittlinjen ligger i rollens radlista (tänds med skördaren ensam)", "  return [id.kant, id.band];", "  return [id.kant, id.band, ...(roll === 'skordare' ? [id.mitt] : [])];", STIL],
  ["mittlinjens id pekar på skotarens källa (lagret finns inte)", "export const SPAR_MITT_LAGER_ID = korsparLagerId(SPAR_PREFIX, 'skordare').mitt;", "export const SPAR_MITT_LAGER_ID = korsparLagerId(SPAR_PREFIX, 'skotare').mitt;", STIL],
  ["mittlinjen tänds när BARA ett av spåren är på", "satt(SPAR_MITT_LAGER_ID, egnaVarden.ekSparSkordare === true && egnaVarden.ekSparSkotare === true);", "satt(SPAR_MITT_LAGER_ID, egnaVarden.ekSparSkordare === true || egnaVarden.ekSparSkotare === true);", KARTA],
  ["mittlinjen sätts inte alls (den blir kvar släckt för alltid)", "    satt(SPAR_MITT_LAGER_ID, egnaVarden.ekSparSkordare === true && egnaVarden.ekSparSkotare === true);\n", "", KARTA],

  // ── källorna: delningen kräver BÅDA rollerna ──
  ["källorna byggs utan skotarens linjer (ingen mittlinje, skotarens hela spår ovanpå)", "const k = korsparKallor(koord('skordare'), koord('skotare'));", "const k = korsparKallor(koord('skordare'), []);", STIL],
  ["källorna byggs utan skördarens linjer (allt hos skotaren blir 'ute')", "const k = korsparKallor(koord('skordare'), koord('skotare'));", "const k = korsparKallor([], koord('skotare'));", STIL],
  ["rollerna byter plats i källorna", "return { skordare: k.skordare as unknown as Feature[], skotare: k.skotare as unknown as Feature[] };", "return { skordare: k.skotare as unknown as Feature[], skotare: k.skordare as unknown as Feature[] };", STIL],
  ["koordinaterna skrivs [lat, lng] i stället för [lng, lat]", "    .map((l) => l.map((p) => [p.lng, p.lat] as Koord));", "    .map((l) => l.map((p) => [p.lat, p.lng] as Koord));", STIL],
  ["en linje med under två punkter ritas ändå", "    .filter((l) => l.length >= 2)\n    .map((l) => l.map((p) => [p.lng, p.lat] as Koord));", "    .map((l) => l.map((p) => [p.lng, p.lat] as Koord));", STIL],

  // ── inkopplingen i kartan ──
  ["sparGeo byggs per roll igen (sparFeatures, utan delning)", "    const k = sparKallor(spar);", "    const k = { skordare: sparFeatures(spar.filter((s2) => s2.roll === 'skordare').flatMap((s2) => s2.linjer)), skotare: sparFeatures(spar.filter((s2) => s2.roll === 'skotare').flatMap((s2) => s2.linjer)) };", KARTA],
  ["spåren läggs ÖVER kontrollpunkternas nummer (ett spår döljer punkten)", "for (const spec of sparLager(roll)) laggTillLager(map, spec, 'ek-p-nummer');", "for (const spec of sparLager(roll)) laggTillLager(map, spec);", KARTA],

  // ── linjerna ur läsningen ──
  ["läsningen ritar med den gamla utjämningen igen (40–47 % för kort spår)", "import { korsparLinjer } from './korspar';", "import { korsparLinjer } from './korspar';\nimport { hyttsparRitadeLinjer } from './sparJamning';", KLIENT],
  ["läsningen segmenterar inte: hela dagen blir EN linje över nattens glapp", "for (const linje of korsparLinjer(punkter)) {", "for (const linje of [punkter.map((p) => [p.lng, p.lat] as [number, number])]) {", KLIENT],

  // ── lagermenyns prick ──
  ["lagermenyns prick ljuger: skotaren grön fast bandet är ljust", "rollFarg: { skordare: STRAK_FARG, skotare: UTE_FARG },", "rollFarg: { skordare: STRAK_FARG, skotare: '#64d2ff' },", SIDA],
];

kor({
  filer: [STIL, KARTA, KLIENT, SIDA],
  tester: TESTER,
  standardFil: STIL,
  mutationer: M,
});
