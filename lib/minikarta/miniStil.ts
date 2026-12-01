// MINIKARTA: hur den RIKTIGA kartan ritas medan den ligger i det lilla fönstret (steg 2, Martin 2026-11-30). Det är samma karta, samma lager och samma regler som
// stora kartan — bara utseendet är renare: ingen text, inga pratbubblor utom orange Viktigt, körspår som tunna linjer, symboler något mindre.
//
// Så här: en tabell av REGLER per lager (slag + egenskap + en funktion orig → mini). `MiniStil.tillampa(karta)` läser vad sidan satt, skriver miniversionen och
// minns originalet; sidan får sätta om egenskapen när den vill (följ-effekter, lagerval, körvyn) — då ser vi att värdet inte längre är vårt, tar det som det nya
// originalet och lägger miniversionen på igen (körs vid varje `styledata` och var 2:a sekund). `aterstall` sätter tillbaka exakt det sidan hade.
// Ingenting här ändrar data, larm eller några beräkningar — bara hur lagren ritas.

import { TJOCKLEK_FAKTOR, arStandardTjocklek, type SparTjocklek } from '../korsparTjocklek';
import { UTE_FILTER } from '../sparStil';

export const MINI_IKON_FAKTOR = 0.8;

const lika = (a: any, b: any): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Orange Viktigt är den enda pratbubblan som finns kvar (lib/kommentarTecken: slagen `viktigt` och `viktigtfoto`). */
export const VIKTIGT_SLAG = ['viktigt', 'viktigtfoto'] as const;
const BARA_VIKTIGT = ['in', ['get', 'kommentar'], ['literal', [...VIKTIGT_SLAG]]];

/** Körspår: tunna linjer (ett par pixlar), inte band. Bredden i pixlar, växer lite med zoomen. */
export const MINI_SPAR_BREDD: any = ['interpolate', ['linear'], ['zoom'], 13, 1.4, 16, 2.2, 18, 3.2];
export const MINI_SPAR_MITT_BREDD: any = ['interpolate', ['linear'], ['zoom'], 13, 0.6, 16, 0.9, 18, 1.4];

/** Minikartans spårbredd med förarens tjocklek (lib/korsparTjocklek): samma tre stopp, skördarens band och skotarens band (`ute`) var sin faktor. Standard = de gamla uttrycken. */
export function miniSparBredd(tj: SparTjocklek | null | undefined): any {
  if (arStandardTjocklek(tj)) return MINI_SPAR_BREDD;
  const fS = TJOCKLEK_FAKTOR[tj!.skordare], fT = TJOCKLEK_FAKTOR[tj!.skotare];
  const ut: any[] = MINI_SPAR_BREDD.slice(0, 3);
  for (let i = 3; i < MINI_SPAR_BREDD.length; i += 2) ut.push(MINI_SPAR_BREDD[i], ['case', UTE_FILTER, Math.round(MINI_SPAR_BREDD[i + 1] * fT * 1000) / 1000, Math.round(MINI_SPAR_BREDD[i + 1] * fS * 1000) / 1000]);
  return ut;
}
/** Mittlinjen är skotarens spår: dess tunna bredd följer skotarens tjocklek. */
export function miniSparMittBredd(tj: SparTjocklek | null | undefined): any {
  if (arStandardTjocklek(tj) || tj!.skotare === 'mellan') return MINI_SPAR_MITT_BREDD;
  return skalaUttryck(MINI_SPAR_MITT_BREDD, TJOCKLEK_FAKTOR[tj!.skotare]);
}

/**
 * Skalar ett tal-uttryck med en faktor, med bevarad zoom-struktur: `zoom` får bara stå som indata i ett interpolate/step högst upp, så faktorn läggs i
 * STOPPEN (utdata), aldrig utanför. Okända uttryck lämnas orörda — hellre oförändrat än ett ogiltigt uttryck.
 */
export function skalaUttryck(e: any, f: number): any {
  if (typeof e === 'number') return Math.round(e * f * 1000) / 1000;
  if (!Array.isArray(e)) return e;
  const [op, ...rest] = e;
  if (op === 'interpolate' || op === 'interpolate-hcl' || op === 'interpolate-lab') {
    // [op, interpolation, indata, z1, v1, z2, v2 …]
    const huvud = e.slice(0, 3);
    const stopp = e.slice(3);
    for (let i = 1; i < stopp.length; i += 2) stopp[i] = skalaUttryck(stopp[i], f);
    return [...huvud, ...stopp];
  }
  if (op === 'step') {
    // ['step', indata, v0, z1, v1 …]
    const ut = [...e];
    ut[2] = skalaUttryck(ut[2], f);
    for (let i = 4; i < ut.length; i += 2) ut[i] = skalaUttryck(ut[i], f);
    return ut;
  }
  if (op === 'case') {
    // ['case', c1, v1, c2, v2 …, annars]
    const ut = [...e];
    for (let i = 2; i < ut.length - 1; i += 2) ut[i] = skalaUttryck(ut[i], f);
    ut[ut.length - 1] = skalaUttryck(ut[ut.length - 1], f);
    return ut;
  }
  if (op === 'match') {
    // ['match', indata, l1, v1, l2, v2 …, annars]
    const ut = [...e];
    for (let i = 3; i < ut.length - 1; i += 2) ut[i] = skalaUttryck(ut[i], f);
    ut[ut.length - 1] = skalaUttryck(ut[ut.length - 1], f);
    return ut;
  }
  if (op === '*') {
    // ['*', 7, ['case', …]]: vägarnas bredd (nu-vägen ×1,5) — skala den första konstanten, uttrycket rörs inte.
    const i = JSON.stringify(e).includes('"zoom"') ? -1 : e.findIndex((x: any, k: number) => k > 0 && typeof x === 'number');
    if (i > 0) { const ut = [...e]; ut[i] = Math.round(ut[i] * f * 1000) / 1000; return ut; }
    return e;
  }
  if (op === 'literal' && typeof rest[0] === 'number') return ['literal', skalaUttryck(rest[0], f)];
  return e;
}

/** Skalar en bredd eller opacitet: tal rakt av, zoom-uttryck stopp för stopp (skalaUttryck), annat uttryck som `['*', f, uttryck]`. Ett uttryck som inte går att skala lämnas orört. */
export function skalaTal(o: any, f: number): any {
  if (o == null) return Math.round(f * 1000) / 1000;
  if (typeof o === 'number') return Math.round(o * f * 1000) / 1000;
  const r = skalaUttryck(o, f);
  if (!lika(r, o)) return r;
  if (JSON.stringify(o).includes('"zoom"')) return o;   // 'zoom' får bara stå i ett interpolate/step högst upp
  return ['*', f, o];
}

export type Slag = 'layout' | 'paint' | 'filter';
export interface Regel { slag: Slag; prop: string; mini: (orig: any) => any }

/** Hur mycket renare minikartan är (Martin 2026-11-30, Brokamåla): vägar och linjer tunnare, hänsynsytor med svag fyllning och kant — så faror, kultur/RAÄ och maskinens pil syns. */
export const MINI_LINJE_FAKTOR = 0.5;
/** Vägar (basväg, stickväg, stig) — kant, bas och streck — är det som dominerade Brokamåla: ännu tunnare, så faror, kultur/RAÄ och maskinens pil sticker ut. */
export const MINI_VAG_FAKTOR = 0.3;
const VAG_LAGER = /^line-(mainRoad|sideRoad[A-Za-z]*|trail)-/;
export const MINI_HANSYN_FYLLNING = 0.4;
export const MINI_HANSYN_STRECK = 0.35;
export const MINI_HANSYN_KANT = 0.6;
/** Traktgränsens snitsel (kant, röd bas, gult streck): tunnare men tydlig — den är trakten, inte en fara. */
export const MINI_GRANS_FAKTOR = 0.6;
const GRANS_LINJE = /^trakt-gr-(casing|line|stripe)$/;
/** Vägar och andra linjer som tonas (tunnare): planeringens `line-*`-lager, körvyns och Vidas basvägar, stickvägar, diken, naturvård. */
const TONA_LINJE = /^(line-|lines-korvy-|trakt-basvag|zone-outline|trakt-hansyn-line|trakt-nb-line|trakt-ovrigt-line)/;
/** … utom det som ska sticka ut eller inte är en synlig linje: ledningar, kultur (stenmur), körordning/backväg, träffytor, verktyg, spår (har egen regel). */
const BEHALL_LINJE = /(powerline|kraftledning|stonewall|korupp|^line-kor-|backvag|hitbox|traff|fall|measure|drawing|hornedit|linjered|larm|hyttspar|planspar)/;
/** Hänsynsytor: svag fyllning (planeringens egna och Vidas hänsyn/nyckelbiotop), snedstrecket ännu svagare. Fornlämning/kultur (`raa`) och fara tonas inte. */
const HANSYN_FYLL = /^(zone-fill|trakt-hansyn-fill|trakt-nb-fill)$/;
const HANSYN_STRECK = /^(zone-hatch|trakt-hansyn-hatch|trakt-nb-hatch)/;

/** Lager som aldrig rörs: maskinens egen position och larmets pulser (det är dem föraren ska se). */
const OROERDA = /^(gps-|larm-|maskin-|fall-|figur-|measure-)/;
/** Fristående bubbla och dess träffyta. */
const BUBBLOR = new Set(['markers-kommentar', 'markers-kommentar-fri']);
const BUBBEL_TRAFF = /^markers-kommentar-traff/;
/** Körspårens lager (lib/sparStil kartSpar + lib/korsparLager). */
const SPAR = /^(hyttspar|planspar)-/;

const och = (orig: any, extra: any) => (orig == null ? extra : Array.isArray(orig) && orig[0] === 'all' ? [...orig, extra] : ['all', orig, extra]);

/** Reglerna för ETT lager. `harText`/`harIkon` = vad lagret har satt just nu. */
export function reglerFor(id: string, typ: string, harText: boolean, harIkon: boolean, tj?: SparTjocklek | null): Regel[] {
  if (OROERDA.test(id)) return [];
  const r: Regel[] = [];
  if (typ === 'symbol') {
    // 1) Ingen text på kartan (namn, nummer, etiketter): info kommer i kortet vid tryck.
    if (harText) r.push({ slag: 'layout', prop: 'text-field', mini: () => '' });
    // 2) Pratbubblor: bara orange Viktigt.
    if (BUBBLOR.has(id)) r.push({ slag: 'filter', prop: 'filter', mini: (o) => och(o, BARA_VIKTIGT) });
    // 3) Symboler något mindre (bubblan i hörnet följer symbolen, så den skalas lika).
    if (harIkon) r.push({ slag: 'layout', prop: 'icon-size', mini: (o) => skalaUttryck(o ?? 1, MINI_IKON_FAKTOR) });
  } else if (typ === 'circle' && BUBBEL_TRAFF.test(id)) {
    r.push({ slag: 'filter', prop: 'filter', mini: (o) => och(o, BARA_VIKTIGT) });
  } else if (typ === 'fill' && HANSYN_FYLL.test(id)) {
    r.push({ slag: 'paint', prop: 'fill-opacity', mini: (o) => skalaTal(o, MINI_HANSYN_FYLLNING) });
  } else if (typ === 'fill' && HANSYN_STRECK.test(id)) {
    r.push({ slag: 'paint', prop: 'fill-opacity', mini: (o) => skalaTal(o, MINI_HANSYN_STRECK) });
  } else if (typ === 'line' && !SPAR.test(id) && TONA_LINJE.test(id) && !BEHALL_LINJE.test(id)) {
    r.push({ slag: 'paint', prop: 'line-width', mini: (o) => skalaTal(o ?? 1, VAG_LAGER.test(id) ? MINI_VAG_FAKTOR : MINI_LINJE_FAKTOR) });
    if (/^(zone-outline|trakt-hansyn-line|trakt-nb-line)/.test(id)) r.push({ slag: 'paint', prop: 'line-opacity', mini: (o) => skalaTal(o ?? 1, MINI_HANSYN_KANT) });
  } else if (typ === 'line' && GRANS_LINJE.test(id)) {
    r.push({ slag: 'paint', prop: 'line-width', mini: (o) => skalaTal(o ?? 1, MINI_GRANS_FAKTOR) });
  } else if (typ === 'line' && SPAR.test(id)) {
    // Körspår som tunna linjer: den mjuka ytterkanten och kantlinjen göms, bandet blir en tunn linje, mittlinjen en tunnare.
    if (/-(kant|casing)$/.test(id)) r.push({ slag: 'layout', prop: 'visibility', mini: () => 'none' });
    else r.push({ slag: 'paint', prop: 'line-width', mini: () => (/-mitt$/.test(id) ? miniSparMittBredd(tj) : miniSparBredd(tj)) });
  }
  return r;
}

/** Det ett lager kan läsas ur (kartans publika metoder, men som en liten port så att reglerna kan testas utan en riktig karta). */
export interface KartaLas {
  lagerIds(): string[];
  typ(id: string): string | null;
  las(id: string, slag: Slag, prop: string): any;
  satt(id: string, slag: Slag, prop: string, v: any): void;
}

export class MiniStil {
  /** lager|slag|prop → vad sidan hade (orig) och vad vi satte (mitt). */
  private sparat = new Map<string, { id: string; slag: Slag; prop: string; orig: any; mitt: any }>();
  /** Förarens spårtjocklek (lib/korsparTjocklek), läst vid varje tillämpning — ändras valet lägger nästa tillämpning (högst 2 s) på den nya bredden. */
  constructor(private tjocklek: () => SparTjocklek | null = () => null) {}

  /** Lägger miniversionen på alla lager. Returnerar hur många egenskaper som sattes (0 = redan klart). */
  tillampa(k: KartaLas): number {
    let andrade = 0;
    for (const id of k.lagerIds()) {
      const typ = k.typ(id);
      if (!typ) continue;
      const harText = typ === 'symbol' && k.las(id, 'layout', 'text-field') != null && !lika(k.las(id, 'layout', 'text-field'), '');
      const harIkon = typ === 'symbol' && k.las(id, 'layout', 'icon-image') != null;
      // text-field som vi redan satt till '' räknas som "har text" via sparat-posten, så regeln ligger kvar.
      const harTextEllerSatt = harText || this.sparat.has(`${id}|layout|text-field`);
      for (const rg of reglerFor(id, typ, harTextEllerSatt, harIkon, this.tjocklek())) {
        const nyckel = `${id}|${rg.slag}|${rg.prop}`;
        const nu = k.las(id, rg.slag, rg.prop);
        const s = this.sparat.get(nyckel);
        if (s && lika(nu, s.mitt)) {                         // fortfarande vår — men reglerna kan ha ändrats (förarens tjocklek): lägg den nya miniversionen på det vi minns som originalet
          const ny = rg.mini(s.orig);
          if (lika(ny, s.mitt)) continue;
          try { k.satt(id, rg.slag, rg.prop, ny); s.mitt = ny; andrade++; } catch { /* */ }
          continue;
        }
        const mitt = rg.mini(nu);
        if (lika(mitt, nu)) { this.sparat.delete(nyckel); continue; }
        try { k.satt(id, rg.slag, rg.prop, mitt); } catch { continue; }   // ogiltigt för just det här lagret: lämna det som det är
        this.sparat.set(nyckel, { id, slag: rg.slag, prop: rg.prop, orig: nu, mitt });
        andrade++;
      }
    }
    return andrade;
  }

  /** Sätter tillbaka det sidan hade. En egenskap som sidan själv ändrat sedan vi satte den rörs inte (den är redan sidans). */
  aterstall(k: KartaLas): number {
    let n = 0;
    const ids = new Set(k.lagerIds());
    for (const s of Array.from(this.sparat.values())) {
      if (!ids.has(s.id)) continue;
      try {
        if (lika(k.las(s.id, s.slag, s.prop), s.mitt)) { k.satt(s.id, s.slag, s.prop, s.orig ?? (s.slag === 'filter' ? null : undefined)); n++; }
      } catch { /* */ }
    }
    this.sparat.clear();
    return n;
  }

  /** För test och logg: vad som är satt just nu. */
  antal(): number { return this.sparat.size; }
}

/** Adapter mot en riktig MapLibre-karta. */
export function kartaLas(map: any): KartaLas {
  return {
    lagerIds: () => { try { return (map.getLayersOrder?.() as string[]) ?? []; } catch { return []; } },
    typ: (id) => { try { return map.getLayer(id)?.type ?? null; } catch { return null; } },
    las: (id, slag, prop) => {
      try {
        if (slag === 'layout') return map.getLayoutProperty(id, prop);
        if (slag === 'paint') return map.getPaintProperty(id, prop);
        return map.getFilter(id);
      } catch { return undefined; }
    },
    satt: (id, slag, prop, v) => {
      if (slag === 'layout') map.setLayoutProperty(id, prop, v);
      else if (slag === 'paint') map.setPaintProperty(id, prop, v);
      else map.setFilter(id, v ?? null);
    },
  };
}
