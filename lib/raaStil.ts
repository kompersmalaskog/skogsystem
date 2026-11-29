// RAÄ-LÄMNINGAR PÅ KARTAN — tydliga, alltid synliga, aldrig dämpade (Martin 2026-11-29, Brokamåla 1:5: kvarnrännan och punkterna syntes knappt).
//
// Vidas RAÄ-lager (L_RAA_POINT_101, L_RAA_LINE_101, L_RAA_POLY_101) ritades förut som små bruna prickar (4–7 px), en tunn 2,5 px linje utan kant, och allt började 'none' och
// tändes av lagerknappen "Fornlämningar på trakten" — som en förare kunde släcka, och vars reglage kunde tona bort. En fornlämning är lagskyddad: den ska synas, så regeln är
// SAMMA som för övrig Kultur (lib/larm/grupper): kulturfärgen, ingen ny palett.
//
//  • PUNKT  = appens kultursymbol (bilden `marker-culturemonument`, samma som en egen Kulturlämning: brun cirkel, vit kant, glyfen), samma storlek som appens övriga symboler
//             (samma zoomtrappa som markers-layer), med en osynlig träffyta på 44 px.
//  • LINJE  = kulturfärgen med VIT kant (en bredare vit linje under), 44 px träffyta.
//  • ALLTID PÅ: lagren har visibility 'visible' från start och släcks aldrig — inte av lagerknappen, inte av reglaget "Kartan syns ↔ Bara lagret", inte av körvyns skyddslager-av,
//    inte av Klar (bara egna symboler kan få Klar), inte av fokus på trakten (punkt och linje blir aldrig svaga; ytan behåller sin fokus, den är en yta).
//  • KORT   = lämningstyp som rubrik, beskrivning (kort, "Visa mer" för resten), orientering, terräng, skadestatus, antikvarisk bedömning, länk till RAÄ:s sida.
//
// Ren logik här (lager-id:n, stil, kortets rader); page.tsx lägger lagren och ritar kortet.

import { FARG_KULTUR } from './larm/grupper';
import { RAA_BILD_R, raaPunktBildUttryck } from './raaIkon';

/** Lagren som aldrig får släckas eller tonas: allt RAÄ ritar i trakt-geo-source. */
export const RAA_LAGER_ALLTID = [
  'trakt-raa-fill', 'trakt-raa-hatch', 'trakt-raa-label',
  'trakt-raa-line-kant', 'trakt-raa-line', 'trakt-raa-line-hit', 'trakt-raa-line-r',
  'trakt-raa-point', 'trakt-raa-point-hit',
] as const;

/** Lagren som ritar en PUNKT eller LINJE (ska aldrig tonas av fokus på trakten). */
export const RAA_PUNKT_LAGER = 'trakt-raa-point';
export const RAA_PUNKT_TRAFF_LAGER = 'trakt-raa-point-hit';
export const RAA_LINJE_KANT_LAGER = 'trakt-raa-line-kant';
export const RAA_LINJE_LAGER = 'trakt-raa-line';
export const RAA_LINJE_TRAFF_LAGER = 'trakt-raa-line-hit';
/** R-märket mitt på linjen (symbol-placement line-center): RAÄ-registrerad, skild från våra egna linjer. */
export const RAA_LINJE_R_LAGER = 'trakt-raa-line-r';

export const RAA_LAGER_POINT = 'L_RAA_POINT_101';
export const RAA_LAGER_LINE = 'L_RAA_LINE_101';
export const RAA_LAGER_POLY = 'L_RAA_POLY_101';

/** Punktens bild (lib/raaIkon): appens kulturlämningssymbol med ett R-märke i hörnet; en fornlämning (antikva_11 = "Fornlämning") sitter dessutom i en tjock kulturfärgad ring. */
export const RAA_PUNKT_BILD = raaPunktBildUttryck();

/** Samma zoomtrappa som appens övriga symboler (markers-layer, Vidas avlägg): bilden är 64 px, 0,3 vid zoom 13 = 19 px, 0,5 vid 15 = 32 px, 1,0 vid 19 = 64 px. */
export const RAA_PUNKT_STORLEK: (number)[][] = [[10, 0.15], [12, 0.2], [13, 0.3], [14, 0.4], [15, 0.5], [16, 0.6], [17, 0.75], [19, 1.0]];

/** Minsta träffyta (diameter, px) på punkt och linje: samma 44 som resten av appen (lib/design/tokens TRAFFYTA.min). */
export const RAA_TRAFF_PX = 44;

/** Linjen: kulturfärgen i 4 px med en VIT kant (9 px, alltså 2,5 px på varje sida) under — syns på flygfoto och på ljus karta. */
export const RAA_LINJE = { farg: FARG_KULTUR, bredd: 4, kantFarg: '#ffffff', kantBredd: 9 } as const;

/** MapLibre-uttryck för symbolens storlek (interpolate på zoom). */
export function raaPunktStorlekUttryck(): any[] {
  return ['interpolate', ['linear'], ['zoom'], ...RAA_PUNKT_STORLEK.flatMap(([z, s]) => [z, s])];
}

/** Lagren för PUNKTERNA: symbolen och en osynlig cirkel som är träffytan (44 px). Båda alltid synliga, full styrka. */
export function raaPunktLager(kalla: string): any[] {
  const filter = ['==', ['get', '_lager'], RAA_LAGER_POINT];
  return [
    { id: RAA_PUNKT_LAGER, type: 'symbol', source: kalla, filter,
      layout: { 'icon-image': RAA_PUNKT_BILD, 'icon-size': raaPunktStorlekUttryck(), 'icon-anchor': 'center', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-padding': 2, visibility: 'visible' },
      paint: { 'icon-opacity': 1 } },
    { id: RAA_PUNKT_TRAFF_LAGER, type: 'circle', source: kalla, filter,
      paint: { 'circle-radius': RAA_TRAFF_PX / 2, 'circle-color': 'rgba(0,0,0,0)', 'circle-opacity': 0 }, layout: { visibility: 'visible' } },
  ];
}

/** Lagren för LINJEN (och ytans kontur): vit kant under, kulturfärgen över, och en osynlig träfflinje som är minst 44 px bred. `opacitet` = uttrycket för konturen runt en yta (fokus på trakten gäller ytan, aldrig linjen). */
export function raaLinjeLager(kalla: string, opacitet: any): any[] {
  const filter = ['in', ['get', '_lager'], ['literal', [RAA_LAGER_POLY, RAA_LAGER_LINE]]];
  const linjeOp = ['case', ['==', ['get', '_lager'], RAA_LAGER_LINE], 1, opacitet];
  const lag = { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' };
  return [
    { id: RAA_LINJE_KANT_LAGER, type: 'line', source: kalla, filter, layout: lag, paint: { 'line-color': RAA_LINJE.kantFarg, 'line-width': RAA_LINJE.kantBredd, 'line-opacity': linjeOp } },
    { id: RAA_LINJE_LAGER, type: 'line', source: kalla, filter, layout: lag, paint: { 'line-color': RAA_LINJE.farg, 'line-width': RAA_LINJE.bredd, 'line-opacity': linjeOp } },
    { id: RAA_LINJE_TRAFF_LAGER, type: 'line', source: kalla, filter: ['==', ['get', '_lager'], RAA_LAGER_LINE],
      layout: { visibility: 'visible' }, paint: { 'line-color': 'rgba(0,0,0,0)', 'line-width': RAA_TRAFF_PX } },
    { id: RAA_LINJE_R_LAGER, type: 'symbol', source: kalla, filter: ['==', ['get', '_lager'], RAA_LAGER_LINE],
      layout: { 'symbol-placement': 'line-center', 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'icon-image': RAA_BILD_R, 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 0.7, 18, 0.95], 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: 'visible' },
      paint: { 'icon-opacity': 1 } },
  ];
}

// ───────────────────────── Kortet ─────────────────────────

const txt = (v: any): string => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

/** Beskrivningen visas kort; resten bakom "Visa mer" (kortet lägger på "…" medan den är hopfälld, så texten själv är aldrig avklippt med tecken). */
export const RAA_BESKRIVNING_KORT = 170;

/** Dela en text vid en mening- eller ordgräns så att den första delen är högst `max` tecken. Är texten kort nog är `mer` tom. */
export function delaText(t: string, max = RAA_BESKRIVNING_KORT): { kort: string; mer: string } {
  const s = t.trim();
  if (s.length <= max) return { kort: s, mer: '' };
  const huvud = s.slice(0, max);
  const mening = Math.max(huvud.lastIndexOf('. '), huvud.lastIndexOf('! '), huvud.lastIndexOf('? '));
  let snitt = mening >= max * 0.5 ? mening + 1 : huvud.lastIndexOf(' ');
  if (snitt < max * 0.5) snitt = max;
  const kort = s.slice(0, snitt).trim();
  const mer = s.slice(snitt).trim();
  return mer ? { kort, mer } : { kort: s, mer: '' };
}

/** Länken till RAÄ:s sida: bara https mot raa.se. Allt annat är ingen länk. */
export function raaLank(url: any): string | null {
  const u = txt(url);
  if (!u) return null;
  try {
    const p = new URL(u);
    if (p.protocol !== 'https:') return null;
    if (p.hostname !== 'raa.se' && !p.hostname.endsWith('.raa.se')) return null;
    return p.toString();
  } catch { return null; }
}

export interface RaaRad { etikett?: string; text: string; mer?: string }
export interface RaaKort { rubrik: string; nr: string; rader: RaaRad[]; lank: string | null; fornlamning: boolean }

/** Antikvarisk bedömning som är en lagskyddad fornlämning (exakt så Vidas/RAÄ:s fält är skrivet). "Möjlig fornlämning" och "Övrig kulturhistorisk lämning" är inte det. */
export const RAA_FORNLAMNING = 'Fornlämning';
/** Kortets mening för en fornlämning. Övriga RAÄ-lämningar påstår inget om lagskydd — deras antikvariska bedömning står som en rad på kortet. */
export const RAA_FORNLAMNING_MENING = 'Fornlämning – skyddad enligt lag';
export const RAA_OVRIG_MENING = 'Registrerad hos RAÄ. Antikvarisk bedömning står nedan.';

/** Kortets innehåll ur Vidas RAÄ-egenskaper (lamningsty, beskrivnin, orienterin, terrang, skadestatu, antikva_11, raa_nummer, url). Ett tomt fält ger ingen rad — aldrig "saknas". */
export function raaKort(props: Record<string, any> | null | undefined): RaaKort {
  const p = props || {};
  const rader: RaaRad[] = [];
  const bes = txt(p.beskrivnin);
  if (bes) { const d = delaText(bes); rader.push({ etikett: 'Beskrivning', text: d.kort, ...(d.mer ? { mer: d.mer } : {}) }); }
  if (txt(p.orienterin)) rader.push({ etikett: 'Orientering', text: txt(p.orienterin) });
  if (txt(p.terrang)) rader.push({ etikett: 'Terräng', text: txt(p.terrang) });
  if (txt(p.skadestatu)) rader.push({ etikett: 'Skadestatus', text: txt(p.skadestatu) });
  if (txt(p.antikva_11)) rader.push({ etikett: 'Antikvarisk bedömning', text: txt(p.antikva_11) });
  return { rubrik: txt(p.lamningsty) || 'Lämning', nr: txt(p.raa_nummer) || txt(p.lamningsnu), rader, lank: raaLank(p.url), fornlamning: txt(p.antikva_11) === RAA_FORNLAMNING };
}
