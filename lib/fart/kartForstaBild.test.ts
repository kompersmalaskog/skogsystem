import { describe, expect, it, vi } from 'vitest';
import { FORSTA_BILD_MAX_MS, FORSTA_BILD_NAMN, mataForstaKartbild } from './kartForstaBild';
import type { FartRad } from './fartLogg';

function karta() {
  const l: Record<string, Array<() => void>> = { load: [], idle: [] };
  return { k: { once: (typ: 'load' | 'idle', f: () => void) => { l[typ].push(f); } }, avfyra: (typ: 'load' | 'idle') => l[typ].splice(0).forEach((f) => f()) };
}

describe('mataForstaKartbild', () => {
  it('en rad när kartan är klar (idle): ms = tid sedan sidstart, med load och skapad i detaljerna', () => {
    let nu = 300; const rader: FartRad[] = []; const { k, avfyra } = karta();
    mataForstaKartbild({ karta: k, vy: '/planering', nu: () => nu, synlighet: null, rapportera: (r) => rader.push(r) });
    nu = 900; avfyra('load'); nu = 2400; avfyra('idle');
    expect(rader).toEqual([{ slag: 'karta', namn: FORSTA_BILD_NAMN, ms: 2400, vy: '/planering', detalj: { skapad: 300, load: 900, idle: 2400 } }]);
  });
  it('den tid fönstret var dolt räknas inte och syns som `dold` (annars blir en app som startar bakom Opti en rad på minuter)', () => {
    let nu = 100; const rader: FartRad[] = []; const { k, avfyra } = karta();
    const syn = { aktivMs: (t: number) => t - 600_000 + 0, dolt: () => 600_000 };
    syn.aktivMs = (t) => Math.max(0, t - 600_000);
    mataForstaKartbild({ karta: k, vy: '/planering', nu: () => nu, synlighet: syn, rapportera: (r) => rader.push(r) });
    nu = 601_800; avfyra('idle');
    expect(rader[0].ms).toBe(1800);
    expect(rader[0].detalj).toMatchObject({ dold: 600_000, idle: 1800 });
  });
  it('blir kartan aldrig klar skrivs en rad efter taket med aldrig = 1 — och en klar karta skriver ingen andra rad', () => {
    vi.useFakeTimers();
    try {
      const rader: FartRad[] = []; const { k, avfyra } = karta();
      mataForstaKartbild({ karta: k, vy: '/planering', nu: () => 0, synlighet: null, rapportera: (r) => rader.push(r) });
      vi.advanceTimersByTime(FORSTA_BILD_MAX_MS + 1);
      expect(rader.length).toBe(1);
      expect(rader[0]).toMatchObject({ ms: FORSTA_BILD_MAX_MS, detalj: { aldrig: 1 } });
      avfyra('idle');
      expect(rader.length).toBe(1);
    } finally { vi.useRealTimers(); }
  });
  it('avbruten (kartan togs bort) = ingen rad', () => {
    vi.useFakeTimers();
    try {
      const rader: FartRad[] = []; const { k, avfyra } = karta();
      const avbryt = mataForstaKartbild({ karta: k, vy: '/x', nu: () => 0, synlighet: null, rapportera: (r) => rader.push(r) });
      avbryt(); avfyra('idle'); vi.advanceTimersByTime(FORSTA_BILD_MAX_MS * 2);
      expect(rader).toEqual([]);
    } finally { vi.useRealTimers(); }
  });
});
