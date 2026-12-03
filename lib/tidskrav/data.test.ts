import { describe, it, expect } from 'vitest';
import { lasTidskrav, skapaTidskrav, bockaTidskrav, taBortTidskrav, TIDSKRAV_TABELL } from './data';

// En fejk-klient som svarar det man ger den och minns vad som frågades.
function klient(svar: { data: unknown; error: unknown } | ((anrop: string[]) => { data: unknown; error: unknown })) {
  const anrop: string[] = [];
  const kedja: any = new Proxy({}, {
    get(_t, namn: string) {
      if (namn === 'then') return (ok: (v: unknown) => void) => ok(typeof svar === 'function' ? svar(anrop) : svar);
      return (...args: unknown[]) => { anrop.push(`${namn}(${args.map((a) => JSON.stringify(a)).join(',')})`); return kedja; };
    },
  });
  return { sb: { from: (t: string) => { anrop.push(`from(${t})`); return kedja; } }, anrop };
}

describe('läsningen', () => {
  it('tabellen saknas = "saknas", aldrig en tom lista', async () => {
    const { sb } = klient({ data: null, error: { code: 'PGRST205', message: 'Could not find the table public.markagare_tidskrav in the schema cache' } });
    expect(await lasTidskrav(sb)).toEqual({ typ: 'saknas' });
  });
  it('annat fel = fel, aldrig en tom lista', async () => {
    const { sb } = klient({ data: null, error: { code: '500', message: 'nät' } });
    expect((await lasTidskrav(sb)).typ).toBe('fel');
  });
  it('läser i sidor tills en sida är kort', async () => {
    let n = 0;
    const { sb, anrop } = klient(() => ({ data: Array.from({ length: n++ === 0 ? 1000 : 3 }, (_, i) => ({ id: String(i) })), error: null }));
    const r = await lasTidskrav(sb);
    expect(r.typ === 'ok' && r.krav.length).toBe(1003);
    expect(anrop.filter((a) => a.startsWith('range'))).toEqual(['range(0,999)', 'range(1000,1999)']);
    expect(anrop[0]).toBe(`from(${TIDSKRAV_TABELL})`);
  });
});

describe('skrivningarna läser tillbaka raden', () => {
  it('noll rader tillbaka (RLS) är ett fel, aldrig "sparat"', async () => {
    const { sb } = klient({ data: [], error: null });
    expect((await skapaTidskrav(sb, { vad: 'gallring' })).ok).toBe(false);
    expect((await bockaTidskrav(sb, 'x', true)).ok).toBe(false);
    expect((await taBortTidskrav(sb, 'x')).ok).toBe(false);
  });
  it('nekad = säger vem som får', async () => {
    const { sb } = klient({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    expect(await skapaTidskrav(sb, {})).toEqual({ ok: false, text: 'Bara admin kan lägga in markägarens krav.' });
  });
  it('sparad = raden som databasen har', async () => {
    const { sb, anrop } = klient({ data: [{ id: 'ny', vad: 'gallring' }], error: null });
    expect(await skapaTidskrav(sb, { vad: 'gallring' })).toEqual({ ok: true, krav: { id: 'ny', vad: 'gallring' } });
    expect(anrop.some((a) => a.startsWith('select('))).toBe(true);
  });
  it('avbocka skickar en tid, öppna igen skickar null', async () => {
    const { sb, anrop } = klient({ data: [{ id: 'x' }], error: null });
    await bockaTidskrav(sb, 'x', false);
    expect(anrop).toContain('update({"klar_at":null})');
  });
});

describe('vakt: EN väg till tabellen', () => {
  it('bara lib/tidskrav/data.ts har tabellnamnet som sträng i appens kod (andra vyer läser via data.ts och tolkar via tidskrav.ts)', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const traffar: string[] = [];
    const gå = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (n === 'node_modules' || n.startsWith('.')) continue;
        if (statSync(p).isDirectory()) gå(p);
        else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && /from\(\s*['"]markagare_tidskrav['"]|=\s*['"]markagare_tidskrav['"]/.test(readFileSync(p, 'utf8'))) traffar.push(p);
      }
    };
    for (const d of ['app', 'lib', 'components']) gå(d);
    expect(traffar).toEqual([join('lib', 'tidskrav', 'data.ts')]);
  });
});

describe('ändra', () => {
  it('skickar bara vad, när, datum och anteckning; läser tillbaka raden', async () => {
    const { andraTidskrav } = await import('./data');
    const { sb, anrop } = klient({ data: [{ id: 'x', vad: 'gallring' }], error: null });
    expect(await andraTidskrav(sb, 'x', { vad: 'gallring', nar_typ: 'senast', datum: '2027-03-15', anteckning: null })).toEqual({ ok: true, krav: { id: 'x', vad: 'gallring' } });
    expect(anrop).toContain('update({"vad":"gallring","nar_typ":"senast","datum":"2027-03-15","anteckning":null})');
    expect(anrop).toContain('eq("id","x")');
  });
});
