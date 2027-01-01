import { describe, it, expect } from 'vitest';
import { klassaDirekt } from './paritetRegel.mjs';

const S = (...r) => new Set(r);
const sida = (rader, brus = []) => ({ rader: S(...rader), brus: S(...brus) });

describe('paritet: direkt jämförelse FÖRE↔EFTER', () => {
  it('identiskt: ingenting nytt eller borta', () => {
    expect(klassaDirekt(sida(['def:a:z']), sida(['def:a:z']))).toEqual({ ny: [], borta: [], brus: [] });
  });
  it('en rad som är stabil i EFTER och aldrig finns i FÖRE är NY', () => {
    expect(klassaDirekt(sida([]), sida(['def:nytt:z'])).ny).toEqual(['def:nytt:z']);
  });
  it('en rad som är stabil i FÖRE och aldrig finns i EFTER är BORTA', () => {
    expect(klassaDirekt(sida(['def:borta:z']), sida([])).borta).toEqual(['def:borta:z']);
  });
  it('en rad som flimrar i FÖRE men är stabil i EFTER är brus, inte NY (#1436: identisk kod gav 10 nya)', () => {
    const r = klassaDirekt(sida([], ['markers-layer:f']), sida(['markers-layer:f']));
    expect(r.ny).toEqual([]);
    expect(r.brus).toEqual(['markers-layer:f']);
  });
  it('en rad som är stabil i FÖRE men flimrar i EFTER är brus, inte BORTA', () => {
    const r = klassaDirekt(sida(['arrows-hit:z']), sida([], ['arrows-hit:z']));
    expect(r.borta).toEqual([]);
    expect(r.brus).toEqual(['arrows-hit:z']);
  });
  it('flimmer på båda sidor är brus', () => {
    expect(klassaDirekt(sida([], ['x']), sida([], ['x']))).toEqual({ ny: [], borta: [], brus: ['x'] });
  });
  it('en äkta ny skillnad fångas fortfarande bredvid brus', () => {
    const r = klassaDirekt(sida(['gemensam'], ['flimrar']), sida(['gemensam', 'def:ny:p', 'flimrar']));
    expect(r.ny).toEqual(['def:ny:p']);
    expect(r.borta).toEqual([]);
  });
  it('saknas brus-mängden (ett par) räknas allt som stabilt', () => {
    expect(klassaDirekt({ rader: S('a') }, { rader: S('a', 'b') }).ny).toEqual(['b']);
  });
});
