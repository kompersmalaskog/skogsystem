// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.
import { SYMBOL_GRUPP } from '../larm/grupper';
import { narhetsZoom } from '../korvyZoom';

// Fällningsradie: en skogsmaskin fäller träd ÅT SIDAN (~30 m trädlängd + marginal för
// fallriktning/osäkerhet), så fara är allt inom räckhåll RUNT föraren — inte bara i
// körriktningen. Styr körvyns symbol-tändning, nästa-hinder-panelen ("inom fällningsradie")
// och den framtonande radie-ringen.
export const FALLNINGSRADIE_M = 40;
// Proximitetskortet växer när symbolen är inom sin kategori-radie, och krymper först vid radie+HYST.
// Hysteresen gör att GPS-brus vid gränsen inte får kortet att flimra stort/litet (mikroskak).
export const KORVY_CARD_HYST_M = 10;

// FAROTYPER i körvyn = gruppen Röd (lib/larm/grupper). Etikett-lagret (markers-korvy-label) skriver ut namnet på dem; själva larmet ligger i lib/larm.
export const KORVY_FARO_TYPER = new Set<string>(Object.keys(SYMBOL_GRUPP).filter((t) => SYMBOL_GRUPP[t] === 'fara'));   // Röd = Fara (lib/larm/grupper) — EN källa

// === Körvy-kamera-känsla (finjustering — vridbara värden, testas i maskinen) ===
// PRICKEN STÅR I NEDRE TREDJEDELEN, ca 70 % ner (Martin 2026-10-04). Tidigare: strax under mitten (0.21 → 60 %) med
// motiveringen att symboler bakom/vid sidan ska rymmas. I 3D-terräng hamnade pricken dessutom högt (≈ 25–35 %) när kamerans
// centerhöjd fastnade på 0 m (lib/kartaMarkhojd) — nu rättas den, så siffran gäller på riktigt.
// padding.top som andel av kartans höjd: mitten av den paddade ytan = (pad + 1) / 2 = 0.70 → pad = 0.40.
// Pixel-baserat → sitter kvar när zoomen varierar.
export const KORVY_DOT_PAD_FRAC = 0.40;
// Hänsynsytor (Vida) i KÖRVYN: lätt fyllning så de inte täcker kartan (flera ytor kan ligga över varandra), kanten bär färgen.
// Planeringsvyn behåller sin starkare fyllning.
export const KORVY_HANSYN_FYLLNING = 0.06;   // 2026-10-28: lugnare i maskinen — kanten och namnet bär ytan
/** Snedstrecket i hänsynsytan i maskinen: hälften så starkt som i planeringen (röran, Martin 2026-10-28). */
export const KORVY_HANSYN_STRECK = 0.5;
export const PLAN_HANSYN_FYLLNING = 0.18;
export const KORVY_HANSYN_KANT = 2.5;
export const PLAN_HANSYN_KANT = 1.5;
// Närhets-zoom (Martins idé — INTE fart-baserad; maskinen kör långsamt/stannar för att fälla).
// Zooma IN när man närmar sig närmaste symbolen, UT när passerad. Full vid fällningsradien.
// VÄRDENA sänkta: 18.5/19.5 var för hårt (nära symboler föll utanför kant). Sikta på "utdragna
// vyn där allt syns runt pricken utan att dra".
export const KORVY_OVERSIKT_ZOOM = 14.5; // startsekvensens utzoomade översikt över maskinens position (kartans STARTkamera → inga nya rutor att hämta)
// Baszoomen (KORVY_BASE_ZOOM = 17,5), närhets-tillägget och förarens EGNA sparade grundzoom bor i lib/korvyZoom.ts.
// dist (förar-avstånd till korvyNextItems[0]) → mål-zoom, räknad från förarens grundzoom: full vid FALLNINGSRADIE_M (40 m, hänger ihop med ringen),
// grundzoomen bortom 100 m, mjuk ramp emellan. Lerpen i follow-effekten dämpar sedan jitter → zoomen studsar aldrig nervöst runt en tröskel.
export const korvyProximityZoom = (dist: number | null, grund: number): number => narhetsZoom(dist, grund, FALLNINGSRADIE_M);

/** Den gula testbannerns höjd (utöver safe-area): rutan överst flyttas ner med lika mycket i testläget. */
export const TESTBANNER_HOJD_PX = 36;
