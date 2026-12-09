import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arKorforbud, byggFordonVy, byggListVy, korforbudText, listUnder } from './vy';
import type { Resurs } from '@/lib/kontroller-format';

// Idag = 2026-11-06 (lokal tid), som i vy.test.ts.
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 6, 12, 0, 0)); });
afterEach(() => { vi.useRealTimers(); });

function k(id: string, typ: string, nasta_forfall: string | null) {
  return { id, typ, aktiv: true, nasta_forfall, intervall_manader: null, intervall_timmar: null, intervall_km: null, senast_utford: null, senast_matarstallning: null, nasta_matarvarde: null };
}
function fordon(namn: string, kontroll: any[]): Resurs {
  return { id: namn, namn, typ: 'lastbil', regnr: null, marke: null, modell: null, arsmodell: null, matarstallning: null, anteckning: null, kontroll };
}

describe('Körförbud — bara en besiktning vars datum passerat', () => {
  it('passerat datum: körförbud i text, i listan och på fordonet', () => {
    const r = fordon('Volvo FH', [k('1', 'besiktning', '2026-10-25')]); // 12 dagar sen
    const vy = byggListVy([r]);
    expect(vy.forsenade[0].korforbud).toBe(true);
    expect(listUnder(vy.forsenade[0])).toBe('Besiktning · körförbud sedan 12 dagar');
    expect(byggFordonVy(r).korforbud).toBe('Körförbud sedan 12 dagar – besiktningen har gått ut');
  });

  it('"i går" och ental skrivs som människor säger det', () => {
    expect(korforbudText(-1)).toBe('Körförbud sedan i går');
    expect(korforbudText(-2)).toBe('Körförbud sedan 2 dagar');
  });

  it('sista giltiga dagen är försenad i appen men INTE körförbud', () => {
    const r = fordon('Volvo FH', [k('1', 'besiktning', '2026-11-06')]); // idag
    const p = byggListVy([r]).forsenade[0];
    expect(p.lage).toBe('forsenad');
    expect(p.dagar).toBe(0);
    expect(p.korforbud).toBe(false);
    expect(listUnder(p)).toBe('Besiktning · idag');
    expect(byggFordonVy(r).korforbud).toBeNull();
  });

  it('en försenad försäkring eller brandkontroll är inget körförbud', () => {
    const r = fordon('Volvo FH', [k('1', 'forsakring', '2026-10-01'), k('2', 'brandskydd', '2026-10-01')]);
    expect(byggListVy([r]).forsenade.every(p => !p.korforbud)).toBe(true);
    expect(byggFordonVy(r).korforbud).toBeNull();
    expect(arKorforbud('forsakring', 'forsenad', -30)).toBe(false);
  });

  it('besiktning som inte passerat eller saknar datum är inget körförbud', () => {
    expect(arKorforbud('besiktning', 'snart', 10)).toBe(false);
    expect(arKorforbud('besiktning', 'ok', 200)).toBe(false);
    expect(arKorforbud('besiktning', 'saknar', null)).toBe(false);
  });

  it('körförbudet står utskrivet även när en försäkring är mest försenad', () => {
    const r = fordon('Volvo FH', [k('1', 'besiktning', '2026-11-01'), k('2', 'forsakring', '2026-09-01')]);
    const vy = byggFordonVy(r);
    expect(vy.svar.rubrik).toBe('Försäkring är försenad');
    expect(vy.korforbud).toBe('Körförbud sedan 5 dagar – besiktningen har gått ut');
  });
});
