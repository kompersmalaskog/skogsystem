import { describe, expect, it } from 'vitest';
import { huggareRadInnehall } from './HuggareIKorvyn';
import { FARG } from '@/lib/design/tokens';
import type { Huggare } from '@/lib/hemkomst/huggare';

const h = (avstand_m: number, hors = true): Huggare => ({ lat: 56.7, lng: 15.5, avstand_m, alder_s: hors ? 5 : 300, hors, senast: '2026-12-21T09:38:00Z' });

describe('huggareRadInnehall', () => {
  it('långt bort: ingen rad, ingen ram (bara pricken på kartan)', () => {
    expect(huggareRadInnehall([h(300)], false)).toBeNull();
  });
  it('inom 70 m: röd rad och röd ram', () => {
    expect(huggareRadInnehall([h(43)], false)).toEqual({ text: 'Huggare 45 m', farg: FARG.rod, ram: true });
  });
  it('hörs inte men senast nära: grå rad med klockslaget, aldrig rött', () => {
    const r = huggareRadInnehall([h(43, false)], false);
    expect(r).toEqual({ text: 'Huggaren hörs inte · senast 10:38', farg: FARG.text3, ram: false });
  });
  it('läsfel medan en huggare syns säger det; utan huggare säger det inget', () => {
    expect(huggareRadInnehall([h(300)], true)?.text).toBe('Huggaren kunde inte läsas');
    expect(huggareRadInnehall([], true)).toBeNull();
  });
});
