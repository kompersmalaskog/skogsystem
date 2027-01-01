// Steg 2B-2: högarnas tårtbild (ritaHogTarta) flyttades ordagrant ur components/planering/PlannerKarna.tsx.
// Facit (fixtur) är de canvas-anrop ORIGINALKODEN gjorde för fyra fall (blandat sortiment, tomt sortiment i björkfärg och granfärg, annan storlek).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import golden from './__fixtures__/hogTarta_golden.json';
import { ritaHogTarta } from './hogTarta';
import { HOG_TRADSLAG_FARG } from '../tradslag';

import { PRODUKTIONSHOGAR_KALLA } from '../testStod/produktionshogarKalla';
const page = readFileSync('components/planering/PlannerKarna.tsx', 'utf8') + '\n' + PRODUKTIONSHOGAR_KALLA;
const FALL = [
  { sv: { 'Gran Timmer: X': 5, 'Gran Massa: Y': 3, 'Björk Massa: Z': 1 }, size: 48, fb: '#6b7c3a' },
  { sv: {}, size: 48, fb: HOG_TRADSLAG_FARG['BJÖRK'] },
  { sv: {}, size: 48, fb: HOG_TRADSLAG_FARG['GRAN'] },
  { sv: { 'Tall Kubb: A': 2 }, size: 32, fb: '#123456' },
] as const;

function kor(sv: Record<string, number>, size: number, fb: string) {
  const log: any[] = [];
  const rund = (x: any) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
  const grad = () => ({ addColorStop: (...a: any[]) => log.push(['stop', ...a]) });
  const ctx: any = new Proxy({}, {
    get: (t: any, k: string) => (k === 'createLinearGradient' || k === 'createRadialGradient')
      ? (...a: any[]) => { log.push([k, ...a.map(rund)]); return grad(); }
      : k === 'getImageData' ? (...a: any[]) => { log.push([k, ...a]); return { width: a[2], height: a[3] }; }
      : t[k] ?? ((...a: any[]) => log.push([k, ...a.map(rund)])),
    set: (_t: any, k: string, v: any) => { log.push(['set', k, typeof v === 'string' || typeof v === 'number' ? v : 'grad']); return true; },
  });
  const canvas: any = { getContext: () => ctx };
  const dokument = (globalThis as any).document;
  (globalThis as any).document = { createElement: () => canvas };
  try {
    const out = ritaHogTarta(sv, size, fb);
    return { size: [canvas.width, canvas.height], out, log };
  } finally {
    (globalThis as any).document = dokument;
  }
}

describe('ritaHogTarta', () => {
  FALL.forEach((c, i) => {
    it(`fall ${i + 1}: samma canvas-anrop som originalkoden`, () => {
      expect(JSON.parse(JSON.stringify(kor(c.sv as any, c.size, c.fb)))).toEqual(golden[i]);
    });
  });
  it('sidan bär ingen egen tårtritning, bara referensen till den flyttade', () => {
    expect(page).not.toContain("ctx.fillStyle = 'rgba(0,0,0,0.35)'");
    expect(page).toContain('const generatePieIcon = ritaHogTarta;');
    expect(page).toContain("from '../../lib/karta/hogTarta'");
  });
});
