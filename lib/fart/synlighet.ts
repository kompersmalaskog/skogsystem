// TID MED SYNLIGT FÖNSTER (2026-12-01). "sida"-raderna i fart_logg mätte tiden från att sidan började laddas till första ritade bildruta — men webbläsaren ritar INGA bildrutor i ett dolt
// fönster (en maskindator där appen startar bakom Opti, en telefon där appen startas i bakgrunden). Bildrutan kom först när någon tittade, och raden blev minuter lång: de flesta
// av raderna som slog i taket 600 000 ms (10 min) var inte en sidladdning utan ett fönster som låg bakom ett annat. Här räknas bort den tid fönstret var dolt.
//
// aktivMs(t): `t` (performance.now()) minus all tid fönstret varit dolt sedan modulen laddades. dolt(): hur mycket (0 = aldrig dolt).
export interface SynlighetDok { visibilityState: string; addEventListener(typ: 'visibilitychange', f: () => void): void }

export class Synlighet {
  private doltMs = 0;
  private doltFran: number | null = null;

  /** `nu()` = performance.now(). Ett fönster som är dolt redan nu räknas som dolt sedan start (tid 0). */
  constructor(private readonly dok: SynlighetDok, private readonly nu: () => number) {
    if (dok.visibilityState === 'hidden') this.doltFran = 0;
    dok.addEventListener('visibilitychange', () => this.byte());
  }

  private byte(): void {
    const n = this.nu();
    if (this.dok.visibilityState === 'hidden') { if (this.doltFran == null) this.doltFran = n; }
    else if (this.doltFran != null) { this.doltMs += n - this.doltFran; this.doltFran = null; }
  }

  /** All tid fönstret varit dolt (pågående dolt period räknas med fram till `t`). */
  dolt(t: number = this.nu()): number { return this.doltMs + (this.doltFran != null ? Math.max(0, t - this.doltFran) : 0); }

  /** Tid sedan sidan började laddas, utan den tid fönstret var dolt. */
  aktivMs(t: number): number { return Math.max(0, t - this.dolt(t)); }
}

let delad: Synlighet | null = null;
/** Den gemensamma mätaren för sidan (skapas första gången någon frågar; i ett test eller på servern finns den inte). */
export function synlighet(): Synlighet | null {
  if (delad) return delad;
  if (typeof document === 'undefined' || typeof performance === 'undefined') return null;
  delad = new Synlighet(document, () => performance.now());
  return delad;
}
