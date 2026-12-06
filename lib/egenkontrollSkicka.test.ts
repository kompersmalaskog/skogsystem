import { describe, expect, it } from 'vitest';
import { bildSidaRader, bildUrl, dagText, skickaKrav, skickaNotisText, valjKordeMaskin, vaderText, vemKordeText, type KordeMaskin } from './egenkontrollSkicka';

const giant: KordeMaskin = { roll: 'skordare', maskin_id: 'PONS', namn: 'Giant', forare: 'Stefan', datum: '2026-11-03' };
const elefant: KordeMaskin = { roll: 'skotare', maskin_id: 'A130743', namn: 'Elefant 26', forare: 'Daniel', datum: '2026-11-06' };

describe('vem körde här', () => {
  it('körspår → skotaren, stubbar → skördaren', () => {
    const k = { maskiner: [giant, elefant], regn: null };
    expect(valjKordeMaskin('korspar', k)?.maskin_id).toBe('A130743');
    expect(valjKordeMaskin('stubbhojd', k)?.maskin_id).toBe('PONS');
  });
  it('rollen saknas på platsen → den som var där senast', () => {
    expect(valjKordeMaskin('korspar', { maskiner: [giant], regn: null })?.maskin_id).toBe('PONS');
    expect(valjKordeMaskin('annat', { maskiner: [giant, elefant], regn: null })?.maskin_id).toBe('A130743');
  });
  it('ingen maskin = null, aldrig en gissning', () => {
    expect(valjKordeMaskin('korspar', { maskiner: [], regn: null })).toBeNull();
    expect(valjKordeMaskin('korspar', null)).toBeNull();
  });
  it('raden', () => {
    expect(vemKordeText(elefant)).toBe('Elefant 26 · Daniel · fre 6 nov');
    expect(dagText('2026-11-06')).toBe('fre 6 nov');
    expect(vemKordeText({ ...elefant, forare: null })).toBe('Elefant 26 · fre 6 nov');
  });
});

describe('vädret', () => {
  it('mm dagen innan, inget väder = null', () => {
    expect(vaderText({ datum: '2026-11-05', mm: 18.2 })).toBe('Regn 18 mm dagen innan');
    expect(vaderText({ datum: '2026-11-05', mm: 0.2 })).toBe('Inget regn dagen innan');
    expect(vaderText(null)).toBeNull();
  });
});

describe('får bilden skickas', () => {
  it('kräver förare och en rad', () => {
    expect(skickaKrav({ maskin: elefant, text: 'Djupt spår' })).toEqual({ kan: true, till: 'Daniel' });
    expect(skickaKrav({ maskin: elefant, text: '   ' }).kan).toBe(false);
    expect(skickaKrav({ maskin: { ...elefant, forare: null }, text: 'x' }).kan).toBe(false);
    expect(skickaKrav({ maskin: null, text: 'x' }).kan).toBe(false);
  });
});

describe('notisen', () => {
  it('dåligt: där och när han körde, och regnet', () => {
    expect(skickaNotisText({ avsandare: 'Martin', text: 'Djupt spår, 40 cm', omdome: 'avvikelse', objektNamn: 'Brokamåla 1:5', kordeDatum: '2026-11-06', regnMm: 18 }))
      .toEqual({ title: 'Martin: Djupt spår, 40 cm', body: 'Brokamåla 1:5 · där du körde fre 6 nov, efter 18 mm regn. Tryck för att se bilden.' });
  });
  it('bra: bara trakten', () => {
    expect(skickaNotisText({ avsandare: 'Martin', text: 'Snyggt sparade utvecklingsträd', omdome: 'bra', objektNamn: 'Brokamåla 1:5', kordeDatum: '2026-11-06', regnMm: 18 }).body)
      .toBe('Brokamåla 1:5 · Bra');
  });
  it('inget regn står inte', () => {
    expect(skickaNotisText({ avsandare: 'M', text: 't', omdome: 'avvikelse', objektNamn: null, kordeDatum: '2026-11-06', regnMm: 0 }).body)
      .toBe('Egenkontrollen · där du körde fre 6 nov. Tryck för att se bilden.');
  });
  it('adressen', () => expect(bildUrl('abc')).toBe('/egenkontroll-bild/abc'));
});

describe('förarens sida', () => {
  it('raderna', () => {
    expect(bildSidaRader({ id: 'x', punkt_id: 'p', maskin_namn: 'Elefant 26', korde_datum: '2026-11-06', regn_mm: 18, objekt_namn: 'Brokamåla 1:5', omdome: 'avvikelse', text: 't', skickad_av: 'm', skickad_at: '', sett_at: null }))
      .toEqual(['Brokamåla 1:5 · Dåligt', 'Elefant 26 · du körde här fre 6 nov', '18 mm regn dagen innan']);
  });
});
