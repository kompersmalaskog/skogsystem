// Minikarta (TESTSIDA): kartrutor till canvasen. Samma adress som kartan i appen (`flygfotoMall`), så rutorna kommer ur samma servercache och — när
// "Ladda ner trakten" har sparat dem — ur enhetens egen cache (service workern). Ingen egen nedladdning här. Små rutor, ett litet minne.

export const RUTOR_MAX = 120;
export const FEL_VANTA_MS = 30_000;

export class RutCache {
  private bilder = new Map<string, HTMLImageElement>();
  private fel = new Map<string, number>();
  constructor(private mall: string, private paLaddad: () => void, private nu: () => number = Date.now) {}

  adress(z: number, x: number, y: number): string { return this.mall.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)); }

  /** Färdig bild eller null (startar laddningen). */
  hamta(z: number, x: number, y: number): HTMLImageElement | null {
    const k = `${z}/${x}/${y}`;
    const b = this.bilder.get(k);
    if (b) { this.bilder.delete(k); this.bilder.set(k, b); return b.complete && b.naturalWidth > 0 ? b : null; }
    const f = this.fel.get(k);
    if (f != null && this.nu() - f < FEL_VANTA_MS) return null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => this.paLaddad();
    img.onerror = () => { this.bilder.delete(k); this.fel.set(k, this.nu()); };
    img.src = this.adress(z, x, y);
    this.bilder.set(k, img);
    while (this.bilder.size > RUTOR_MAX) { const aldst = this.bilder.keys().next().value as string; this.bilder.delete(aldst); }
    return null;
  }
  storlek(): number { return this.bilder.size; }
}
