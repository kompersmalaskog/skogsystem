// VIKTIGT LARMAR ALLTID (2026-12-04): byggarna i lib/larm/objekt ger ett larmobjekt för varje markering med en Viktigt-rad — men aldrig för hela traktdelen/området.
import { describe, expect, it } from 'vitest';
import { arUndantagen, linjeObjekt, symbolObjekt, vidaObjekt, ytaObjekt } from './objekt';
import { vidaNycklar } from '../vidaNycklar';
import { effektivRegel, innehallHash, larmar } from './larm';

const O = { lat: 56.5, lon: 14.7 };
const M_LAT = 1 / 111320;
const M_LON = 1 / (111320 * Math.cos(56.5 * Math.PI / 180));
const p = (ost: number, nord: number) => ({ lat: O.lat + nord * M_LAT, lon: O.lon + ost * M_LON });
const c = (ost: number, nord: number): [number, number] => [O.lon + ost * M_LON, O.lat + nord * M_LAT];
const ruta = (r: number): [number, number][] => [c(-r, -r), c(r, -r), c(r, r), c(-r, r), c(-r, -r)];
const VIKTIGT = 'Kör inte in i hänsynsområdet';

describe('symboler', () => {
  it.each(['manualfelling', 'felloutside', 'note', 'landing', 'eternitytree', 'highstump'])('%s med Viktigt larmar (tills kvitterat); utan Viktigt som förut', (typ) => {
    const med = symbolObjekt({ id: 1, type: typ, viktigt: VIKTIGT, lat: p(0, 30).lat, lon: p(0, 30).lon }, 'X', O, false);
    expect(med.viktigt).toBe(VIKTIGT); expect(med.undantagen).toBe(false);
    expect(larmar(med, false)).toBe(true); expect(larmar(med, true)).toBe(false);        // en gång per hinder: kvitterad = tyst
    const utan = symbolObjekt({ id: 1, type: typ, lat: p(0, 30).lat, lon: p(0, 30).lon }, 'X', O, false);
    expect(utan.viktigt).toBeNull();
    expect(larmar(utan, false)).toBe(['note'].includes(typ));                           // bara Info-noten larmade förut (tyst, utan ljud)
  });
  it('en symbol föraren själv just satt larmar aldrig, inte ens med Viktigt', () => {
    const o = symbolObjekt({ id: 1, type: 'manualfelling', viktigt: VIKTIGT, lat: O.lat, lon: O.lon }, 'X', O, true);
    expect(o.undantagen).toBe(true); expect(larmar(o, false)).toBe(false);
  });
  it('arUndantagen: larmfri symbol blir inte undantagen med Viktigt', () => {
    expect(arUndantagen('highstump', false, true)).toBe(false);
    expect(arUndantagen('highstump', false)).toBe(true);
    expect(arUndantagen('highstump', true, true)).toBe(true);
  });
  it('Viktigt ändrar hashen — men bara för objekt som har det (gamla kvittenser består)', () => {
    expect(innehallHash({ type: 'note', comment: 'a' })).toBe(innehallHash({ type: 'note', comment: 'a', viktigt: null }));
    expect(innehallHash({ type: 'note', comment: 'a', viktigt: 'x' })).not.toBe(innehallHash({ type: 'note', comment: 'a' }));
    expect(innehallHash({ type: 'note', viktigt: 'x' })).not.toBe(innehallHash({ type: 'note', viktigt: 'y' }));
  });
});

describe('linjer', () => {
  const kor = [p(0, 0), p(0, 100)];
  it('basväg med Viktigt larmar på avstånd till närmaste punkt; utan Viktigt är den ingen larmlinje', () => {
    expect(linjeObjekt({ id: 2, lineType: 'mainRoad', koordinater: kor }, p(20, 50))).toBeNull();
    const o = linjeObjekt({ id: 2, lineType: 'mainRoad', viktigt: VIKTIGT, koordinater: kor }, p(20, 50))!;
    expect(o.viktigt).toBe(VIKTIGT); expect(o.avstandM).toBeCloseTo(20, 0); expect(larmar(o, false)).toBe(true);
  });
  it('stenmur/ledning behåller sin egen grupp med Viktigt', () => {
    expect(linjeObjekt({ id: 3, lineType: 'stonewall', viktigt: VIKTIGT, koordinater: kor }, p(20, 50))!.grupp).toBe('kultur');
    expect(linjeObjekt({ id: 3, lineType: 'powerline', viktigt: VIKTIGT, koordinater: kor }, p(20, 50))!.grupp).toBe('fara');
  });
  it('traktgränsen är aldrig ett larmobjekt — dess Viktigt gäller hela området', () => {
    expect(linjeObjekt({ id: 4, lineType: 'boundary', viktigt: VIKTIGT, koordinater: kor }, p(20, 50))).toBeNull();
  });
});

describe('ytor', () => {
  it('"Fäll inte ut här" (ungskog) larmar aldrig — utom med Viktigt, då vid inkörning', () => {
    expect(ytaObjekt({ id: 5, zoneType: 'ungskog', ring: ruta(30).map(([lon, lat]) => ({ lat, lon })) }, O)).toBeNull();
    const o = ytaObjekt({ id: 5, zoneType: 'ungskog', viktigt: VIKTIGT, ring: ruta(30).map(([lon, lat]) => ({ lat, lon })) }, O)!;
    expect(o.inne).toBe(true); expect(larmar(o, false)).toBe(true);
  });
  it('yta utan känd typ men med Viktigt blir en Info-yta som larmar', () => {
    const o = ytaObjekt({ id: 6, zoneType: undefined, viktigt: VIKTIGT, ring: ruta(30).map(([lon, lat]) => ({ lat, lon })) }, O)!;
    expect(o.grupp).toBe('info'); expect(effektivRegel(o)).toBe('tills_kvitterat');
  });
});

describe('Vidas objekt', () => {
  const fc = {
    features: [
      { type: 'Feature', properties: { _lager: 'L_TRAKTDEL', _typ: 'traktdel', TRDEL_ID: 9, FLBESKR: 'Gallring' }, geometry: { type: 'Polygon', coordinates: [ruta(40)] } },
      { type: 'Feature', properties: { _lager: 'L_TILLAGGSPUNKTER', _typ: 'punkt', LOPNR: 3, EXTRA_LABE: '01-3', FLBESKR: 'Virkesavlägg' }, geometry: { type: 'Point', coordinates: c(20, 0) } },
      { type: 'Feature', properties: { _lager: 'SV_FASTIGHET', FASTIGHET: 'X 1:1' }, geometry: { type: 'Polygon', coordinates: [ruta(40)] } },
    ],
  };
  const nycklar = vidaNycklar(fc.features as any[]);
  it('traktdelen och fastigheten blir aldrig larmobjekt, inte ens med Viktigt ("Ring Vidar vid uppstart" larmar inte på avstånd)', () => {
    const per = new Map<string, string>([[nycklar[0]!, 'Ring Vidar vid uppstart'], [nycklar[2]!, 'x']]);
    const ut = vidaObjekt(fc, p(0, 0), 60, {}, per);
    expect(ut.some((o) => o.id.startsWith('vida:L_TRAKTDEL') || o.id.startsWith('vida:SV_FASTIGHET'))).toBe(false);
  });
  it('ett Vida-avlägg med Viktigt larmar (Info-grupp), utan Viktigt inte', () => {
    expect(vidaObjekt(fc, p(0, 0), 60, {}, null)).toHaveLength(0);
    const ut = vidaObjekt(fc, p(0, 0), 60, {}, new Map([[nycklar[1]!, 'Stäng grinden']]));
    expect(ut).toHaveLength(1); expect(ut[0]).toMatchObject({ viktigt: 'Stäng grinden', grupp: 'info' });
    expect(larmar(ut[0]!, false)).toBe(true);
  });
});
