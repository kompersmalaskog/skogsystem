// Utkasten när man ritar på ett foto innan det sparats: samma regler som en sparad notering, och köposterna bär fotots id.
import { describe, expect, it } from 'vitest';
import { andraUtkast, skapaUtkast, utkastText, utkastTillPoster } from './egenkontrollFotoUtkast';
import { koFil } from './egenkontrollKo';

const RUTA = { bredd: 0.3, hojd: 0.05 };
const ny = (over: Record<string, unknown> = {}) => ({
  id: 'n1', egenkontrollId: 'e1', verktyg: 'punkt' as const, etikett: '  Stenmur  ', avsikt: 'blev' as const, koordinater: [[0.5, 0.5]] as [number, number][],
  foto: { fotoId: 'f1', bildHojd: 4 / 3, dx: 0.1, dy: 0.05, ruta: RUTA }, ...over,
});

describe('skapaUtkast', () => {
  it('ger en notering på fotot med rensad text och klämd förskjutning', () => {
    const [n] = skapaUtkast([], ny() as any, 't');
    expect(n).toMatchObject({ id: 'n1', underlag: 'foto', foto_id: 'f1', typ: 'punkt', pil: false, etikett: 'Stenmur', avsikt: 'blev' });
    expect(n.etikett_dx).toBeCloseTo(0.1);
  });
  it('en förskjutning som skulle lägga etiketten utanför bilden klämms', () => {
    const [n] = skapaUtkast([], ny({ foto: { fotoId: 'f1', bildHojd: 4 / 3, dx: 1.9, dy: 0, ruta: RUTA } }) as any);
    expect(n.etikett_dx!).toBeLessThan(0.5);
  });
  it('pil blir linje med pil', () => {
    const [n] = skapaUtkast([], ny({ verktyg: 'pil', koordinater: [[0.1, 0.1], [0.4, 0.4]] }) as any);
    expect([n.typ, n.pil]).toEqual(['linje', true]);
  });
  it('samma id igen ersätter, aldrig två', () => {
    const l = skapaUtkast(skapaUtkast([], ny() as any), ny({ etikett: 'Ny text' }) as any);
    expect(l.map((n) => n.etikett)).toEqual(['Ny text']);
  });
  it('tom text och utan foto kastar med samma text som en sparad notering', () => {
    expect(() => skapaUtkast([], ny({ etikett: '   ' }) as any)).toThrow('Skriv vad noteringen ska säga.');
    expect(() => skapaUtkast([], ny({ foto: undefined }) as any)).toThrow(/Bilden gick inte/);
  });
});

describe('andraUtkast', () => {
  const lista = skapaUtkast([], ny() as any);
  it('ändrar texten och avsikten', () => {
    const [n] = andraUtkast(lista, 'n1', { etikett: 'Annat', avsikt: 'skulle' });
    expect([n.etikett, n.avsikt]).toEqual(['Annat', 'skulle']);
  });
  it('tom text tar bort', () => {
    expect(andraUtkast(lista, 'n1', { etikett: ' ', avsikt: 'blev' })).toEqual([]);
  });
  it('en flyttad etikett klämms', () => {
    const [n] = andraUtkast(lista, 'n1', { etikett: 'Stenmur', avsikt: 'blev', forskjutning: { u: 0.5, v: 0.5, bildHojd: 4 / 3, dx: 1.9, dy: 0, ruta: RUTA } });
    expect(n.etikett_dx!).toBeLessThan(0.5);
  });
});

describe('köposterna', () => {
  it('bär fotots id och hamnar i fotots fil (skickas efter fotot)', () => {
    const [p] = utkastTillPoster(skapaUtkast([], ny() as any), 'e1', 'f1');
    expect(p).toMatchObject({ typ: 'notering', rundaId: 'e1', noteringId: 'n1', fotoId: 'f1', ntyp: 'punkt', etikett: 'Stenmur' });
    expect(koFil(p as any)).toBe(koFil({ typ: 'foto', rundaId: 'e1', fotoId: 'f1' }));
  });
  it('knappens text', () => {
    expect([utkastText(0), utkastText(1), utkastText(3)]).toEqual(['Skriv på bilden', 'Skriv på bilden · 1 notering', 'Skriv på bilden · 3 noteringar']);
  });
});
