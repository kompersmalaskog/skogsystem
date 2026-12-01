// KÖRPILARNA GLIDER UTAN ATT KARTAN FÅR NY DATA (2026-12-01, "Lugna klockorna").
//
// Förut: en klocka var 200 ms räknade om nu-vägens pilar och skrev dem till kartans källa (setData). Varje skrivning lät kartan läsa in källan på nytt och lägga om ALLA
// symbollager (hundratals symboler och etiketter) — fem gånger i sekunden så länge körvyn stod på en väg i körordningen. Det var den största enskilda orsaken till de långa
// uppgifterna i maskinerna.
//
// Nu: pilarnas alla möjliga platser (en punkt var ~0,96 m längs vägen, lib/korordning pilFaser) skrivs till källan EN gång när nu-vägen byts. Klockan här flyttar bara vilka
// punkter som syns (feature-state `syn`, lagret läser den som icon-opacity) — kartan läser ingenting på nytt och placerar inga symboler om. Utseende, hastighet (4,8 m/s) och takt
// (var 200 ms) är desamma. Klockan sover medan vägen ligger utanför bilden.
import { pilFasVid, type LngLat } from './korordning';
import { KOR_PIL_ANIM_KALLA, korPilFeatures } from './korordningKarta';

/** Det av kartan som klockan använder (MapLibre-kartan uppfyller det; testerna ger en låtsaskarta). */
export interface PilKarta {
  getSource(id: string): any;
  setFeatureState(feature: { source: string; id: number }, state: Record<string, unknown>): unknown;
  removeFeatureState(feature: { source: string; id?: number }): unknown;
  getBounds?(): { getWest(): number; getEast(): number; getSouth(): number; getNorth(): number };
}

export interface PilIn { id: string; coords: readonly LngLat[]; bak: boolean }

/** Var N:e tick (= en gång i sekunden) kontrolleras om vägen alls syns i bilden. */
export const SYNLIG_VAR_N_TICK = 5;
/** Marginal runt bilden (grader, ~110 m) så en pil som precis glider in aldrig väntar på nästa kontroll. */
const MARGINAL_GRADER = 0.001;

export class KorPilAnim {
  private faser = 0;
  private steg = 0;
  private antal = 0;
  private fas = -1;
  private tick = 0;
  private synlig = true;
  private bbox: [number, number, number, number];
  private startad = false;

  constructor(private readonly karta: PilKarta, private readonly ind: PilIn, private readonly kalla: string = KOR_PIL_ANIM_KALLA) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [lng, lat] of ind.coords) { if (lng < w) w = lng; if (lng > e) e = lng; if (lat < s) s = lat; if (lat > n) n = lat; }
    this.bbox = [w, s, e, n];
  }

  /** Skriver pilarnas platser till källan (en gång) och visar fasen för `tMs`. false = vägen är för kort för pilar (inget skrivs). */
  start(tMs: number): boolean {
    const f = korPilFeatures(this.ind.coords, this.ind.bak, this.ind.id);
    const src = this.karta.getSource(this.kalla);
    if (!f || !src) return false;
    this.faser = f.faser; this.steg = f.steg; this.antal = f.antal;
    try {
      this.karta.removeFeatureState({ source: this.kalla });   // en förra väg kan ha lämnat tillstånd på samma nummer
      src.setData({ type: 'FeatureCollection', features: f.features });
    } catch { return false; }
    this.startad = true;
    this.fas = -1;
    this.kontrolleraSynlig();
    this.visa(pilFasVid(tMs, this.steg, this.faser));
    return true;
  }

  /** Flyttar pilarna till fasen för `tMs`. Skriver ingenting om fasen är densamma eller vägen inte syns. */
  tickFram(tMs: number): void {
    if (!this.startad) return;
    if (this.tick++ % SYNLIG_VAR_N_TICK === 0) this.kontrolleraSynlig();
    if (!this.synlig) return;
    const k = pilFasVid(tMs, this.steg, this.faser);
    if (k !== this.fas) this.visa(k);
  }

  /** Rensar: inga pilar kvar på kartan och inget tillstånd. */
  stop(): void {
    if (!this.startad) return;
    this.startad = false;
    try { this.karta.removeFeatureState({ source: this.kalla }); } catch { /* kartan är på väg bort */ }
    try { this.karta.getSource(this.kalla)?.setData({ type: 'FeatureCollection', features: [] }); } catch { /* kartan är på väg bort */ }
  }

  private visa(k: number): void {
    const forra = this.fas;
    try {
      for (let m = 0; m < this.antal; m++) {
        if (forra >= 0) this.karta.setFeatureState({ source: this.kalla, id: forra + m * this.faser }, { syn: false });
        this.karta.setFeatureState({ source: this.kalla, id: k + m * this.faser }, { syn: true });
      }
      this.fas = k;
    } catch { /* kartan är på väg bort: nästa tick försöker igen */ }
  }

  private kontrolleraSynlig(): void {
    const b = this.karta.getBounds?.();
    if (!b) { this.synlig = true; return; }
    const [w, s, e, n] = this.bbox;
    const syns = !(e < b.getWest() - MARGINAL_GRADER || w > b.getEast() + MARGINAL_GRADER || n < b.getSouth() - MARGINAL_GRADER || s > b.getNorth() + MARGINAL_GRADER);
    this.synlig = syns;
  }
}
