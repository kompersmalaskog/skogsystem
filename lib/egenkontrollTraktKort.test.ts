// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { byggEkTraktKort, ekFaror, ekSkydd, lasTraktLast, sparaTraktLast } from './egenkontrollTraktKort';

const origo = { lat: 56.05, lng: 14.05, zoom: 16 };

describe('byggEkTraktKort', () => {
  it('Vidas text, cert, larmkoordinat och kartans markeringar med kommentar', () => {
    const k = byggEkTraktKort({
      objekt: { cert: 'FSC PEFC', areal: 2.5, anteckningar: 'Spara ekarna.', larmkoordinat_lat: 56.1, larmkoordinat_lng: 14.2 },
      objektTyp: 'slutavverkning',
      kontext: [
        { data: { type: 'eternitytree', x: 10, y: 10, comment: 'Den stora eken' }, marker_id: '1790000000000' },
        { data: { lineType: 'boundary', path: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, marker_id: '2' },
      ],
      origo, kommentarer: [], vidaFeatures: [], objektId: 'ob1',
    });
    expect(k.under).toBe('Slutavverkning · FSC och PEFC · 2,5 ha');
    expect(k.tillForaren.map((t) => t.text)).toEqual(['Spara ekarna.']);
    expect(k.certLage).toEqual({ lage: 'cert', namn: 'FSC och PEFC' });
    expect(k.larm?.satt).toBe(true);
    expect(k.markeringar).toHaveLength(1);   // traktgränsen är ingen rad
    expect(k.markeringar[0].namn).toBe('Evighetsträd');
    expect(k.markeringar[0].kommentarer?.[0]?.text).toBe('Den stora eken');
    expect(k.markeringar[0].lat).not.toBeNull();
  });

  it('utan origo inga markeringar (ingen gissad plats); utan objektrad inget larm', () => {
    const k = byggEkTraktKort({ objekt: null, objektTyp: null, kontext: [{ data: { type: 'warning', x: 1, y: 1 }, marker_id: '3' }], origo: null, kommentarer: [], vidaFeatures: [], objektId: 'ob1' });
    expect(k.markeringar).toEqual([]);
    expect(k.larm).toBeNull();
    expect(k.certLage.lage).toBe('okand');
  });

  it('faror = Vidas linjer utom basväg; skydd: aldrig körd = inte, aldrig "inget hittat"', () => {
    expect(ekFaror([{ properties: { _typ: 'linje', FLBESKR: 'Kraftledning' } }, { properties: { _typ: 'linje', FLBESKR: 'Basväg' } }])).toEqual(['Kraftledning']);
    expect(ekSkydd(null).lage).toBe('inte');
    expect(ekSkydd({ trakt_analys: { at: '2026-11-01', fynd: [], fel: [] } }).lage).toBe('inga');
  });

  it('kvittot gäller per runda', () => {
    localStorage.clear();
    expect(lasTraktLast('a')).toBe(false);
    sparaTraktLast('a');
    expect(lasTraktLast('a')).toBe(true);
    expect(lasTraktLast('b')).toBe(false);
  });
});

import { dagSpann, maskinRader } from './egenkontrollTraktKort';
import { maskinerUrSpar } from './egenkontroll';

describe('vilken maskin körde här', () => {
  it('körspårets dagar per roll och maskin — Tröjemåla: Giant 19–20 nov, 810E 20–24 nov', () => {
    const m = maskinerUrSpar([
      { maskin_id: 'JD810E', roll: 'skotare', datum: '2026-11-24' },
      { maskin_id: 'PONS20SDJAA270231', roll: 'skordare', datum: '2026-11-19' },
      { maskin_id: 'JD810E', roll: 'skotare', datum: '2026-11-20' },
      { maskin_id: 'PONS20SDJAA270231', roll: 'skordare', datum: '2026-11-20' },
      { maskin_id: 'X', roll: 'lastbil', datum: '2026-11-20' },
    ], new Map([['PONS20SDJAA270231', 'Giant'], ['JD810E', '810E']]));
    expect(maskinRader(m)).toEqual([
      { id: 'maskin-skordare', etikett: 'Skördare', text: 'Giant 19–20 nov' },
      { id: 'maskin-skotare', etikett: 'Skotare', text: '810E 20–24 nov' },
    ]);
  });
  it('inget spår eller läsfel = ingen rad; okänt namn sägs', () => {
    expect(maskinRader(null)).toEqual([]);
    expect(maskinRader([])).toEqual([]);
    expect(maskinerUrSpar([{ maskin_id: 'Z', roll: 'skordare', datum: '2026-11-01' }], new Map())[0].namn).toBe('Okänd maskin');
  });
  it('datumspann', () => {
    expect(dagSpann('2026-11-19', '2026-11-19')).toBe('19 nov');
    expect(dagSpann('2026-11-30', '2026-12-02')).toBe('30 nov–2 dec');
  });
});
