// Minikarta (TESTSIDA): loggen Martin läser av i hytten. Sparas i enheten (localStorage) så att den överlever att fönstret/sidan laddas om — det är just
// då vi vill veta VARFÖR något stängdes. Högst `MAX` rader. Ett fel i lagringen gör ingenting.

export interface LoggRad { t: number; text: string }
export const LOGG_NYCKEL = 'minikarta_test_logg_v1';
export const LOGG_MAX = 100;

export const klockText = (t: number): string => {
  const d = new Date(t);
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
export const radText = (r: LoggRad): string => `${klockText(r.t)}  ${r.text}`;

type Minne = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export class Logg {
  private rader_: LoggRad[] = [];
  private lyssnare = new Set<() => void>();
  constructor(private minne: Minne | null = null, private max = LOGG_MAX) {}

  /**
   * Tar bort den gamla sparade loggen. Den skrevs hela, som en sträng, vid VARJE rad (300 rader ≈ 44 000 → 86 000 tecken på två timmar, synkront på huvudtråden) och
   * ingen läser den längre sedan testsidan togs bort (H8-mätningen 2026-12-03). Nu ligger loggen bara i minnet; nycklarna för minikartan följer med till fart_logg.
   */
  static stada(minne: Minne | null): void { try { minne?.removeItem(LOGG_NYCKEL); } catch { /* */ } }

  /** Raderna från förra körningen (läses en gång vid start, ligger kvar överst med en avskiljare). */
  laddaFran(): LoggRad[] {
    try { const r = this.minne?.getItem(LOGG_NYCKEL); const v = r ? JSON.parse(r) : null; return Array.isArray(v) ? v.filter((x) => x && typeof x.t === 'number' && typeof x.text === 'string') : []; } catch { return []; }
  }
  start(foregaende: LoggRad[]): void { this.rader_ = foregaende; this.lagra(); this.avisera(); }

  add(text: string, nu = Date.now()): void {
    this.rader_.push({ t: nu, text });
    if (this.rader_.length > this.max) this.rader_.splice(0, this.rader_.length - this.max);
    this.lagra(); this.avisera();
  }
  rader(): readonly LoggRad[] { return this.rader_; }
  text(): string { return this.rader_.map(radText).join('\n'); }
  rensa(): void { this.rader_ = []; try { this.minne?.removeItem(LOGG_NYCKEL); } catch { /* */ } this.avisera(); }
  prenumerera(f: () => void): () => void { this.lyssnare.add(f); return () => { this.lyssnare.delete(f); }; }

  private lagra(): void { try { this.minne?.setItem(LOGG_NYCKEL, JSON.stringify(this.rader_)); } catch { /* */ } }
  private avisera(): void { for (const f of Array.from(this.lyssnare)) { try { f(); } catch { /* */ } } }
}
