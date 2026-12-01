// "Larm visade" läses bara av admin (Martin 2026-12-01): ingen vy utanför Admin får läsa larm_visat, och migrationen släpper bara admin till SELECT.
import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

describe('larm_visat läses bara i Admin', () => {
  it('bara admin-läsningen (lib/larm/larmVisadeLas.ts) och skrivkön (visatKo.ts) nämner tabellen', () => {
    const traffar = execSync(`grep -rlE "from\\(.larm_visat.\\)|larm_visat_sett.," app components lib --include=*.ts --include=*.tsx || true`, { encoding: 'utf8' }).split('\n').filter(Boolean).filter((f) => !/\.test\.tsx?$/.test(f));
    expect(traffar.sort()).toEqual(['lib/larm/larmVisadeLas.ts', 'lib/larm/visatKo.ts'].sort());
  });
  it('Uppföljning och förarens vyer känner inte till larmen', () => {
    const t = execSync(`grep -rli "larmVisade\\|larm_visat\\|Larm visade" app/uppfoljning app/arbetsrapport components/startsida components/uppfoljning 2>/dev/null || true`, { encoding: 'utf8' });
    expect(t.trim()).toBe('');
  });
  it('migrationen: SELECT bara för admin, ingen update-policy, Sett via funktionen', () => {
    const m = readFileSync('supabase/migrations/20261201190000_larm_visat_och_maskinforare.sql', 'utf8');
    expect(m).toMatch(/create policy larm_visat_sel[^;]*using \(public\.ar_admin\(\)\);/);
    expect(m).not.toMatch(/create policy larm_visat_upd/);
    expect(m).toContain('larm_visat_sett');
  });
});
