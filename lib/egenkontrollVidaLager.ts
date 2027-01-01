// VIDAS EGNA LAGER I EGENKONTROLLENS RUNDVY (2026-12-01, Martin: "allt ska vara med från Vida och våra egna och kommentaren
// också — hur ska vi annars kunna kolla så det stämmer").
//
// Felet: rundvyn läste BARA `L_TRAKTDEL` (en ruta för origokvittot, `hamtaVidaGrans`) och ritade den som en vit streckad linje.
// Vidas hänsynsytor ("Hänsyn 1", "Hänsyn 3" …), nyckelbiotoper, fornlämningar, RAÄ-lämningar, kraftledningen, Vidas avlägg och
// Vidas basvägar ritades inte alls. På en trakt som Bondeskog är en stor del av hänsynen VIDAS, inte planerarens — och det är
// den besiktaren ska granska. En egenkontroll mot en karta som döljer hänsynen är ingen egenkontroll.
//
// VARFÖR EN EGEN LAGERLISTA OCH INTE EN UTFLYTTNING UR PLANERINGSVYN:
// Planeringsvyn bygger de här ~25 lagren inline i `components/planering/PlannerKarna.tsx` (rad ~2150–2205). Det RIKTIGA är att flytta ut dem
// hit och låta båda vyerna anropa samma funktion. Men ett tjugotal källvakter läser `page.tsx` ordagrant
// (`fokusTrakt.vakter`, `klickHansyn.vakter`, `kartanTydligare.vakter`, `raaStil` m.fl.), så en utflyttning rör planeringsvyn
// — den vy Martin kör varje dag — och kan inte göras säkert samma kväll som ett fälttest. Därför ligger lagren här som en
// EGEN lista med `ek-vida-`-prefix, men VARJE färg, filter, bredd, etikett och hjälpfunktion importeras från exakt de
// moduler planeringsvyn importerar. Sanningen om hur något SER UT bor alltså fortfarande på ett ställe; det är bara
// uppräkningen som står två gånger.
//
// SKULDEN ÄR AVSIKTLIG OCH SKA BETALAS: nästa steg är att planeringsvyn anropar `vidaKartLager()` med sina egna id:n och att
// den här filen blir den enda uppräkningen. `lib/egenkontrollVidaLager.vakter.test.ts` kräver så länge att varje värde
// kommer ur de delade konstanterna, så listorna inte kan glida isär i färg eller filter utan att ett test faller.
//
// RAÄ-lämningarna är undantaget: `raaLinjeLager`/`raaPunktLager` (lib/raaStil) bygger sina egna lager med sina egna id:n, och
// dem anropar vi direkt — där finns redan EN källa.
//
// INGA TRÄFFYTOR: rundvyn har ännu inget kort för ett Vida-objekt, så inget av de här lagren går att trycka på. En osynlig
// 44 px-bred träfflinje som inte leder någonstans är bara kostnad — den läggs till i samma ändring som kortet (nästa steg:
// kommentarerna på Vidas nycklar). RAÄ:s egen träfflinje följer med ur `raaLinjeLager` och lämnas som den är.
import { FOKUS_HATCH_OPACITET, fokusEtikettFilter, fokusOpacitet, medFokus } from './fokusTrakt';
import { traktdelDelytor } from './traktGeometri';
import { vidaEtikettPunkter } from './ytaEtikett';
import { TRAKTGRANS_BREDD, TRAKTGRANS_KANT_BREDD, TRAKTGRANS_KANT_FARG } from './fastighetsgransKarta';
import { TRAKT_FYLL_OPACITET } from './kartTona';
import { KRAFTLEDNING_STOLPE_BILD, LEGEND, kraftledningLager } from './kartstil';
import { FARG_KULTUR, FARG_NATUR } from './larm/grupper';
import { raaLinjeLager, raaPunktLager } from './raaStil';
import {
  HANSYNSYTA_FILTER, OVRIGT_YTA_FILTER, OVRIGT_YTA_STIL, VIDA_ETIKETT, YTA_ETIKETT_STIL, YTA_ETIKETT_STORLEK, snedstreckId,
} from './ytaStil';

export { KRAFTLEDNING_STOLPE_BILD };

/** De tre källorna Vidas lager läser. Samma uppdelning som planeringsvyn: geometrin, traktdelens DELYTOR (en feature per bit) och en etikettpunkt per yta. */
export const VIDA_KALLA = {
  geo: 'ek-vida-geo',
  delar: 'ek-vida-delar',
  etikett: 'ek-vida-etikett',
} as const;

type FC = { type: 'FeatureCollection'; features: any[] };
const TOM_FC: FC = { type: 'FeatureCollection', features: [] };

/**
 * Vidas geometri uppdelad på de tre källorna. `features` är leveransen orörd (ur `lasVidaGrans`).
 *
 * FOKUS PÅ TRAKTEN: `medFokus` märker varje ritad feature 'inne' eller 'ute' (mer än 50 m från traktgränsen), och lagren läser
 * märket via `fokusOpacitet`/`fokusEtikettFilter` — det som ligger långt utanför trakten ritas svagt och utan etikett, precis
 * som i planeringsvyn. UNDANTAG: RAÄ-punkten och RAÄ-linjen får aldrig `_fokus` (en lagskyddad lämning ska synas också 100 m
 * bort) — det sköter `medFokus` självt via `arRitad`.
 *
 * Traktdelen ritas ur sina DELYTOR, en feature per bit: en traktdel som levereras som flera bitar ska ha gräns runt varje bit,
 * inte bara runt den största.
 */
export function vidaFeatures(features: unknown[] | null | undefined): { geo: FC; delar: FC; etikett: FC } {
  const lista = Array.isArray(features) ? features : [];
  if (lista.length === 0) return { geo: TOM_FC, delar: TOM_FC, etikett: TOM_FC };
  const geo = medFokus({ type: 'FeatureCollection', features: lista } as FC);
  const delar: FC = {
    type: 'FeatureCollection',
    features: traktdelDelytor(lista as any[]).map((d) => ({
      type: 'Feature',
      properties: { ...d.props, _lager: 'L_TRAKTDEL', _partKey: d.partKey },
      geometry: { type: 'Polygon', coordinates: [d.ringLngLat] },
    })),
  };
  return { geo, delar, etikett: vidaEtikettPunkter(geo) as FC };
}

/** FLBESKR i gemener — avgör basväg mot kraftledning och filtrerar bort larmkoordinaten ur punkterna. Samma uttryck som planeringsvyns `FLB`. */
const FLB = ['downcase', ['to-string', ['coalesce', ['get', 'FLBESKR'], '']]] as any;

const TEXT_FONT = ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'];

/** Etikettlager för en Vida-yta: namnet mitt i ytan, vit text med mörk kant (läsbart på flygfoto och vit karta). */
function ytaEtikettLager(id: string, filter: any, text: any): any {
  return {
    id, type: 'symbol', source: VIDA_KALLA.etikett, filter: fokusEtikettFilter(filter) as any,
    layout: {
      'text-field': text, 'text-size': YTA_ETIKETT_STORLEK as any, 'text-font': TEXT_FONT,
      'text-allow-overlap': true, visibility: 'none',
    },
    paint: {
      'text-color': YTA_ETIKETT_STIL.text, 'text-halo-color': YTA_ETIKETT_STIL.kant,
      'text-halo-width': YTA_ETIKETT_STIL.kantBredd,
    },
  };
}

/**
 * Alla Vidas lager, i den ordning planeringsvyn lägger dem (lagerordningen räknas sedan om av `lib/lagerOrdning` i de vyer
 * som har den; rundvyn lägger dem i den här ordningen och låter kontrollpunkterna hamna överst).
 *
 * ALLA startar släckta (`visibility: 'none'`) — rundvyn tänder dem ur lagervalet, som den gör med sina egna lager. Det gäller
 * också RAÄ, som i planeringsvyn alltid är tänd: i rundvyn ska EN knapp styra allt Vidas, annars ljuger lagermenyn.
 */
export function vidaKartLager(): any[] {
  const lager: any[] = [
    // Traktdelen: snitseln (röd heldragen med gula streck ovanpå), samma som planeringsvyn — inte en vit streckad linje.
    // Ritas ur DELYTORNA, inte ur geometrin: en traktdel som är flera bitar ska ha gräns runt varje bit.
    { id: 'ek-vida-gr-fill', type: 'fill', source: VIDA_KALLA.delar, paint: { 'fill-color': LEGEND.fara, 'fill-opacity': TRAKT_FYLL_OPACITET }, layout: { visibility: 'none' } },
    { id: 'ek-vida-gr-casing', type: 'line', source: VIDA_KALLA.delar, paint: { 'line-color': TRAKTGRANS_KANT_FARG, 'line-width': TRAKTGRANS_KANT_BREDD as any }, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' } },
    { id: 'ek-vida-gr-line', type: 'line', source: VIDA_KALLA.delar, paint: { 'line-color': LEGEND.fara, 'line-width': TRAKTGRANS_BREDD as any }, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' } },
    { id: 'ek-vida-gr-stripe', type: 'line', source: VIDA_KALLA.delar, paint: { 'line-color': LEGEND.gul, 'line-width': TRAKTGRANS_BREDD as any, 'line-dasharray': [2, 2] }, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' } },

    // Hänsynsytor — grön fyllning, snedstreck (man får inte köra in) och kontur. Vidas egen _farg används inte: färgen kommer ur färggruppen.
    { id: 'ek-vida-hansyn-fill', type: 'fill', source: VIDA_KALLA.geo, filter: HANSYNSYTA_FILTER as any, paint: { 'fill-color': FARG_NATUR, 'fill-opacity': fokusOpacitet(0.18) as any }, layout: { visibility: 'none' } },
    { id: 'ek-vida-hansyn-hatch', type: 'fill', source: VIDA_KALLA.geo, filter: HANSYNSYTA_FILTER as any, paint: { 'fill-pattern': snedstreckId('natur'), 'fill-opacity': FOKUS_HATCH_OPACITET as any }, layout: { visibility: 'none' } },
    { id: 'ek-vida-hansyn-line', type: 'line', source: VIDA_KALLA.geo, filter: HANSYNSYTA_FILTER as any, paint: { 'line-color': FARG_NATUR, 'line-width': 1.5, 'line-opacity': fokusOpacitet(1) as any }, layout: { visibility: 'none' } },
    ytaEtikettLager('ek-vida-hansyn-label', HANSYNSYTA_FILTER, ['concat', VIDA_ETIKETT.hansynsyta, ' ', ['to-string', ['coalesce', ['get', 'LOPNR'], '']]]),

    // Övrigt (Vidas TYP 71) — INGEN hänsyn (lib/vidaYtaTyp): tunn streckad ljus kant, ingen fyllning, ingen snedstreckning.
    { id: 'ek-vida-ovrigt-fill', type: 'fill', source: VIDA_KALLA.geo, filter: OVRIGT_YTA_FILTER as any, paint: { 'fill-color': OVRIGT_YTA_STIL.farg, 'fill-opacity': OVRIGT_YTA_STIL.traffFyllning }, layout: { visibility: 'none' } },
    { id: 'ek-vida-ovrigt-line', type: 'line', source: VIDA_KALLA.geo, filter: OVRIGT_YTA_FILTER as any, paint: { 'line-color': OVRIGT_YTA_STIL.farg, 'line-width': OVRIGT_YTA_STIL.kantBredd, 'line-dasharray': [...OVRIGT_YTA_STIL.streck], 'line-opacity': fokusOpacitet(1) as any }, layout: { visibility: 'none' } },
    ytaEtikettLager('ek-vida-ovrigt-label', OVRIGT_YTA_FILTER, ['concat', VIDA_ETIKETT.ovrigt, ' ', ['to-string', ['coalesce', ['get', 'LOPNR'], '']]]),

    // Nyckelbiotoper (Skogsstyrelsen) — svag grön fyllning, snedstreck och kontur.
    { id: 'ek-vida-nb-fill', type: 'fill', source: VIDA_KALLA.geo, filter: ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], paint: { 'fill-color': FARG_NATUR, 'fill-opacity': fokusOpacitet(0.10) as any }, layout: { visibility: 'none' } },
    { id: 'ek-vida-nb-line', type: 'line', source: VIDA_KALLA.geo, filter: ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], paint: { 'line-color': FARG_NATUR, 'line-width': 2.5, 'line-opacity': fokusOpacitet(1) as any }, layout: { visibility: 'none' } },
    { id: 'ek-vida-nb-hatch', type: 'fill', source: VIDA_KALLA.geo, filter: ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], paint: { 'fill-pattern': snedstreckId('natur'), 'fill-opacity': FOKUS_HATCH_OPACITET as any }, layout: { visibility: 'none' } },
    ytaEtikettLager('ek-vida-nb-label', ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], VIDA_ETIKETT.nyckelbiotop),

    // RAÄ-ytan (fornlämning) — brun fyllning med snedstreck. Konturen ritas av raaLinjeLager längre ned.
    { id: 'ek-vida-raa-fill', type: 'fill', source: VIDA_KALLA.geo, filter: ['==', ['get', '_lager'], 'L_RAA_POLY_101'], paint: { 'fill-color': FARG_KULTUR, 'fill-opacity': fokusOpacitet(0.14) as any }, layout: { visibility: 'none' } },
    { id: 'ek-vida-raa-hatch', type: 'fill', source: VIDA_KALLA.geo, filter: ['==', ['get', '_lager'], 'L_RAA_POLY_101'], paint: { 'fill-pattern': snedstreckId('kultur'), 'fill-opacity': FOKUS_HATCH_OPACITET as any }, layout: { visibility: 'none' } },
    ytaEtikettLager('ek-vida-raa-label', ['==', ['get', '_lager'], 'L_RAA_POLY_101'], VIDA_ETIKETT.raa_yta),

    // Vidas basvägar (brun heldragen). Kraftledningen ritas av kraftledningLager och filtreras bort här.
    { id: 'ek-vida-basvag-line', type: 'line', source: VIDA_KALLA.geo, filter: ['all', ['==', ['get', '_typ'], 'linje'], ['!', ['in', 'kraftled', FLB]]], paint: { 'line-color': ['coalesce', ['get', '_farg'], '#a16207'], 'line-width': 4 }, layout: { visibility: 'none', 'line-cap': 'round' } },
  ];

  // Kraftledningen: röd linje med mörk kant, korta stolpar och farosymbolen (lib/kartstil kraftledningLager).
  // UNDANTAG: den använder ALDRIG Vidas _farg — Vidas TColor för TYP 37 är svart, och ett svart streck i solljus är oläsbart.
  // Det är den enda linjen som kan döda någon. Alltid gruppens röd.
  for (const l of kraftledningLager(VIDA_KALLA.geo, 'ek-vida-kraftledning', ['all', ['==', ['get', '_typ'], 'linje'], ['in', 'kraftled', FLB]], false)) lager.push(l);

  // Vidas avlägg — VÅR avläggssymbol (samma bild som ett eget avlägg) med Vidas nummer som etikett. Larmkoordinaten ligger i
  // samma lager hos Vida men ritas av larm-pin, så den filtreras bort här (annars två markörer på samma punkt).
  lager.push(
    { id: 'ek-vida-punkt-circle', type: 'symbol', source: VIDA_KALLA.geo, filter: ['all', ['==', ['get', '_typ'], 'punkt'], ['!', ['in', 'larm', FLB]]], layout: { 'icon-image': 'marker-landing', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.15, 12, 0.2, 13, 0.3, 14, 0.4, 15, 0.5, 16, 0.6, 17, 0.75], 'icon-anchor': 'center', 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: 'none' }, paint: { 'icon-opacity': fokusOpacitet(1) as any } },
    { id: 'ek-vida-punkt-label', type: 'symbol', source: VIDA_KALLA.geo, filter: fokusEtikettFilter(['all', ['==', ['get', '_typ'], 'punkt'], ['!', ['in', 'larm', FLB]]]) as any, layout: { 'text-field': ['to-string', ['coalesce', ['get', 'EXTRA_LABE'], ['get', 'LOPNR'], '']], 'text-size': 11, 'text-font': ['Open Sans Bold'], 'text-offset': [0, 2.4], 'text-anchor': 'top', 'text-allow-overlap': true, 'text-optional': true, visibility: 'none' }, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,0.7)', 'text-halo-width': 1.2 } },
  );

  // RAÄ-lämningarna (lib/raaStil): linjen i kulturfärgen med vit kant, punkten som appens kultursymbol med R-märket, båda med
  // 44 px träffyta. EN källa med planeringsvyn — egna id:n, egen stil. Släckta här (rundvyns lagerknapp styr dem).
  for (const l of [...raaLinjeLager(VIDA_KALLA.geo, fokusOpacitet(1)), ...raaPunktLager(VIDA_KALLA.geo)]) {
    lager.push({ ...l, layout: { ...(l.layout ?? {}), visibility: 'none' } });
  }

  return lager;
}

/** Lagrens id, i ordning — rundvyn tänder och släcker dem, och städar dem vid avmontering. */
export function vidaKartLagerIdn(): string[] {
  return vidaKartLager().map((l) => l.id as string);
}
