// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { kopplaMusTillHuvuddokument } from './pipKarta';

/** Ett andra dokument som stand-in för PiP-fönstret. */
function fonster() {
  const d = document.implementation.createHTMLDocument('pip');
  const yta = d.createElement('div'); d.body.appendChild(yta);
  return { w: { document: d } as unknown as Window, d, yta };
}
const mus = (typ: string, x: number, y: number, d: Document) => d.dispatchEvent(new MouseEvent(typ, { bubbles: true, clientX: x, clientY: y, button: 0, buttons: 1 }));

describe('musen i minifönstret går vidare till huvuddokumentet (MapLibre lyssnar där)', () => {
  it('drag som börjar på kartytan: mousemove och mouseup kommer fram med samma koordinater', () => {
    const { w, d, yta } = fonster(); const hus = document.implementation.createHTMLDocument('hus');
    const fick: string[] = []; for (const t of ['mousemove', 'mouseup']) hus.addEventListener(t, (e) => fick.push(`${t}:${(e as MouseEvent).clientX},${(e as MouseEvent).clientY}`));
    kopplaMusTillHuvuddokument(w, yta, hus);
    yta.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10, button: 0 }));
    mus('mousemove', 40, 30, d); mus('mouseup', 60, 50, d);
    expect(fick).toEqual(['mousemove:40,30', 'mouseup:60,50']);
  });
  it('utan nedtryck på kartytan skickas ingenting, och efter mouseup är det slut', () => {
    const { w, d, yta } = fonster(); const hus = document.implementation.createHTMLDocument('hus');
    let n = 0; for (const t of ['mousemove', 'mouseup']) hus.addEventListener(t, () => n++);
    kopplaMusTillHuvuddokument(w, yta, hus);
    mus('mousemove', 1, 1, d); expect(n).toBe(0);
    yta.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    mus('mouseup', 2, 2, d); expect(n).toBe(1);
    mus('mousemove', 3, 3, d); expect(n).toBe(1);
  });
  it('städfunktionen tar bort lyssnarna', () => {
    const { w, d, yta } = fonster(); const hus = document.implementation.createHTMLDocument('hus');
    let n = 0; hus.addEventListener('mousemove', () => n++);
    const stad = kopplaMusTillHuvuddokument(w, yta, hus);
    stad();
    yta.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); mus('mousemove', 1, 1, d);
    expect(n).toBe(0);
  });
});
