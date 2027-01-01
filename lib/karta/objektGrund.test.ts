// Steg 2B: de sista modulnivåbitarna ur components/planering/PlannerKarna.tsx (typer, maskinhjälpare, sortimentsnamn, objekthämtning).
// Flyttat ordagrant — här låses beteendet och att sidan inte längre bär egna kopior.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ROLL_MASKINTYP, maskinAktiv, maskinKlararTyp, maskinModell } from './maskinHjalp';
import { kortSortiment } from './sortimentNamn';
import type { DimMaskin } from './objektTyper';

const page = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const m = (over: Partial<DimMaskin> = {}): DimMaskin => ({ maskin_id: 'A1', modell: 'H8E', visningsnamn: null, tillverkare: null, maskin_typ: 'Harvester', klarar_typ: null, extramaskin: null, aktiv_till: null, ...over });

describe('maskinHjalp', () => {
  it('rollens maskintyp', () => {
    expect(ROLL_MASKINTYP).toEqual({ skordare: 'Harvester', skotare: 'Forwarder' });
  });
  it('aktiv = ingen slutdag, eller slutdag idag eller senare', () => {
    expect(maskinAktiv(m(), '2026-12-08')).toBe(true);
    expect(maskinAktiv(m({ aktiv_till: '2026-12-08' }), '2026-12-08')).toBe(true);
    expect(maskinAktiv(m({ aktiv_till: '2026-12-07' }), '2026-12-08')).toBe(false);
  });
  it('klarar typ: okänt göms aldrig, bada klarar allt, annars exakt träff', () => {
    expect(maskinKlararTyp(null, 'gallring')).toBe(true);
    expect(maskinKlararTyp('bada', 'gallring')).toBe(true);
    expect(maskinKlararTyp('gallring', null)).toBe(true);
    expect(maskinKlararTyp('gallring', 'gallring')).toBe(true);
    expect(maskinKlararTyp('gallring', 'slutavverkning')).toBe(false);
  });
  it('modellnamn: visningsnamn före modell före id', () => {
    expect(maskinModell(m({ visningsnamn: ' Giant ' }))).toBe('Giant');
    expect(maskinModell(m())).toBe('H8E');
    expect(maskinModell(m({ modell: null }))).toBe('A1');
    expect(maskinModell(null)).toBe('');
  });
});

describe('sortimentNamn', () => {
  it('kortar "Björk Massa: BjörkmavFall_V3" till "Björk massa"', () => {
    expect(kortSortiment('Björk Massa: BjörkmavFall_V3')).toBe('Björk massa');
    expect(kortSortiment('Unclassified')).toBe('Unclassified');
    expect(kortSortiment('')).toBe('');
  });
});

describe('objektHamta', () => {
  it('fel är fel, saknas är saknas, träff är träff', async () => {
    const svar: { data: any; error: any }[] = [{ data: null, error: { message: 'x' } }, { data: null, error: null }, { data: { id: 'o1' }, error: null }];
    vi.resetModules();
    vi.doMock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => svar.shift() }) }) }) } }));
    const { hamtaPlaneringsObjekt } = await import('./objektHamta');
    expect(await hamtaPlaneringsObjekt('o1')).toEqual({ typ: 'fel' });
    expect(await hamtaPlaneringsObjekt('o1')).toEqual({ typ: 'saknas' });
    expect(await hamtaPlaneringsObjekt('o1')).toEqual({ typ: 'hittad', objekt: { id: 'o1' } });
    vi.doUnmock('@/lib/supabase');
  });
});

describe('sidan bär inga egna kopior', () => {
  it('inga interface-/funktionsdeklarationer kvar på modulnivå för de flyttade', () => {
    for (const n of ['ChecklistItem', 'TmaRoadHit', 'TmaCheckResult', 'SmhiWeather', 'TraktAnalysisHit', 'TraktAnalysisResult', 'TraktData', 'PrognosSettings', 'ManuellPrognos', 'DimMaskin'])
      expect(page).not.toMatch(new RegExp(`^interface ${n}\\b`, 'm'));
    for (const n of ['maskinAktiv', 'maskinKlararTyp', 'maskinModell', 'kortSortiment'])
      expect(page).not.toMatch(new RegExp(`^function ${n}\\b`, 'm'));
    expect(page).not.toMatch(/^async function hamtaPlaneringsObjekt/m);
    expect(page).not.toMatch(/^const ROLL_MASKINTYP/m);
    expect(page).toContain("from '../../lib/karta/objektTyper'");
    expect(page).toContain("from '../../lib/karta/maskinHjalp'");
  });
});
