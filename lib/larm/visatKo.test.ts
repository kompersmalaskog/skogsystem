import { beforeEach, describe, expect, it } from 'vitest';
import { VISAT_KO_NYCKEL, laggSett, laggVisad, lasVisatKo, nollstallKolumnflagga, patchaVisad, skickaVisatKo, type Lagring, type VisatRad } from './visatKo';

function lagring(): Lagring & { data: Record<string, string> } { const data: Record<string, string> = {}; return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }; }
const rad = (id: string, extra: Partial<VisatRad> = {}): VisatRad => ({ id, objekt_id: 'o1', marker_id: 'm1', forare_id: 'f1', forare_namn: 'Oskar', maskin_id: 'R64428', marker_type: 'steep', marker_name: 'Brant', grupp: 'fara', avstand_m: 12, okvitterad: true, visad_at: '2026-12-01T07:20:00.000Z', ...extra });

/** En låtsasdatabas som minns raderna och kan ställas in att fela. */
function db(opt: { fel?: () => { code: string } | null } = {}) {
  const tabell: Record<string, any> = {};
  const anrop: string[] = [];
  return {
    tabell, anrop,
    rpc: async (_fn: string, a: any) => { anrop.push('rpc'); const f = opt.fel?.(); if (f) return { error: f }; const t = tabell[a.p_id]; if (t && t.sett_at == null) { t.sett_at = a.p_tid; return { data: true, error: null }; } return { data: false, error: null }; },
    from: () => ({
      insert: async (r: any) => { anrop.push('insert'); const f = opt.fel?.(); if (f) return { error: f }; if (tabell[r.id]) return { error: { code: '23505' } }; tabell[r.id] = { ...r, sett_at: null }; return { error: null }; },
    }),
  };
}

describe('visade larm: lokal kö', () => {
  let l: ReturnType<typeof lagring>;
  beforeEach(() => { l = lagring(); });

  it('en visning ligger i kön tills servern tagit emot den — och skickas sedan en gång', async () => {
    laggVisad(rad('a'), l);
    expect(lasVisatKo(l)).toHaveLength(1);
    const d = db();
    expect(await skickaVisatKo(d, l)).toBe(0);
    expect(d.tabell.a.marker_name).toBe('Brant'); expect(lasVisatKo(l)).toHaveLength(0);
  });

  it('utan nät: posten ligger kvar och skickas när nätet är tillbaka (ingen dubblett)', async () => {
    laggVisad(rad('a'), l);
    const av = db({ fel: () => ({ code: '' }) });
    expect(await skickaVisatKo(av, l)).toBe(1);
    expect(lasVisatKo(l)[0].forsok).toBe(1);
    const pa = db();
    expect(await skickaVisatKo(pa, l)).toBe(0);
    expect(Object.keys(pa.tabell)).toEqual(['a']);
  });

  it('samma id skickat två gånger (23505) räknas som skickat', async () => {
    const d = db();
    laggVisad(rad('a'), l); await skickaVisatKo(d, l);
    laggVisad(rad('a'), l);   // samma id igen: ignoreras i kön
    expect(lasVisatKo(l)).toHaveLength(1);
    d.tabell.a && (await skickaVisatKo(d, l));
    expect(Object.keys(d.tabell)).toEqual(['a']);
  });

  it('Sett på en visning som väntar i kön följer med i samma skickning', async () => {
    laggVisad(rad('a'), l); laggSett('a', '2026-12-01T07:20:05.000Z', l);
    const d = db(); await skickaVisatKo(d, l);
    expect(d.tabell.a.sett_at).toBe('2026-12-01T07:20:05.000Z');
  });

  it('Sett efter att visningen redan skickats hittar fortfarande sin rad', async () => {
    const d = db();
    laggVisad(rad('a'), l); await skickaVisatKo(d, l);
    laggSett('a', '2026-12-01T07:21:00.000Z', l);
    await skickaVisatKo(d, l);
    expect(d.tabell.a.sett_at).toBe('2026-12-01T07:21:00.000Z');
  });

  it('Sett på en okänd visning gör ingenting', async () => {
    laggSett('finns-inte', '2026-12-01T07:21:00.000Z', l);
    expect(lasVisatKo(l)).toHaveLength(0);
  });

  it('en post som aldrig kan lyckas (behörighet) ges upp och blockerar inte nästa', async () => {
    laggVisad(rad('a'), l); laggVisad(rad('b', { marker_id: 'm2' }), l);
    let n = 0;
    const d = db({ fel: () => (n++ === 0 ? { code: '42501' } : null) });
    expect(await skickaVisatKo(d, l)).toBe(0);
    expect(Object.keys(d.tabell)).toEqual(['b']);
  });

  it('ett fel som kan bli bättre stoppar kön men tappar ingenting', async () => {
    laggVisad(rad('a'), l); laggVisad(rad('b'), l);
    const d = db({ fel: () => ({ code: '' }) });
    expect(await skickaVisatKo(d, l)).toBe(2);
    expect(lasVisatKo(l).map((p) => p.rad.id)).toEqual(['a', 'b']);
  });

  it('kön är begränsad: den äldsta slängs över taket', () => {
    for (let i = 0; i < 520; i++) laggVisad(rad(`id${i}`), l);
    const ko = lasVisatKo(l);
    expect(ko).toHaveLength(500); expect(ko[0].rad.id).toBe('id20');
  });

  it('trasig lagring ger tom kö, inte ett fel', () => {
    l.data[VISAT_KO_NYCKEL] = '{inte json';
    expect(() => lasVisatKo(l)).not.toThrow();
  });
});

describe('visade larm: synlighet (syntes larmet för föraren?)', () => {
  const syn = { app_syntes: false, fonster_synligt: false, fonster_aktivt: false, minikarta_oppen: true, karta_i_mini: false };
  let l: ReturnType<typeof lagring>;
  beforeEach(() => { l = lagring(); nollstallKolumnflagga(); });

  it('synlighetsfälten följer med raden till databasen', async () => {
    laggVisad(rad('s', syn), l);
    const d = db(); await skickaVisatKo(d, l);
    expect(d.tabell.s).toMatchObject(syn);
  });
  it('databasen saknar kolumnerna (migrationen inte körd): visningen skickas ändå, utan dem — och tappas aldrig', async () => {
    laggVisad(rad('a', syn), l);
    const tabell: Record<string, any> = {}; let forsok = 0;
    const d = { rpc: async () => ({ error: null }), from: () => ({ insert: async (r: any) => { forsok++; if ('app_syntes' in r) return { error: { code: 'PGRST204' } }; tabell[r.id] = r; return { error: null }; } }) };
    expect(await skickaVisatKo(d, l)).toBe(0);
    expect(forsok).toBe(3);   // med allt → utan mätkolumnerna (fortfarande fel) → utan alla
    expect(tabell.a.marker_name).toBe('Brant'); expect('app_syntes' in tabell.a).toBe(false);
  });
  it('bara mätkolumnerna saknas (äldre synlighetsmigration körd): app_syntes och resten bevaras, bara de tre nya tas bort', async () => {
    laggVisad(rad('a', { ...syn, dokument_synligt: true, rad_ritad: true, ram_ritad: false }), l);
    const tabell: Record<string, any> = {}; let forsok = 0;
    const d = { rpc: async () => ({ error: null }), from: () => ({ insert: async (r: any) => { forsok++; if ('rad_ritad' in r) return { error: { code: 'PGRST204' } }; tabell[r.id] = r; return { error: null }; } }) };
    expect(await skickaVisatKo(d, l)).toBe(0);
    expect(forsok).toBe(2);
    expect(tabell.a.app_syntes).toBe(false); expect(tabell.a.minikarta_oppen).toBe(true);
    expect('rad_ritad' in tabell.a || 'ram_ritad' in tabell.a || 'dokument_synligt' in tabell.a).toBe(false);
  });
  it('patchaVisad lägger mätningen på en visning som väntar i kön, men aldrig på en som redan skickats', async () => {
    laggVisad(rad('p', { ...syn, app_syntes: null }), l);
    expect(patchaVisad('p', { rad_ritad: true, app_syntes: true }, l)).toBe(true);
    expect(lasVisatKo(l)[0].rad).toMatchObject({ rad_ritad: true, app_syntes: true });
    await skickaVisatKo(db(), l);
    expect(patchaVisad('p', { rad_ritad: false }, l)).toBe(false);
    expect(patchaVisad('okand', { rad_ritad: false }, l)).toBe(false);
  });
  it('patchaVisad rör inte en rad som redan nått servern men ligger kvar i kön för sitt Sett', async () => {
    laggVisad(rad('q', syn), l); laggSett('q', '2026-12-14T10:00:00Z', l);
    const d = { rpc: async () => ({ error: { code: 'ETIMEDOUT' } }), from: () => ({ insert: async () => ({ error: null }) }) };
    expect(await skickaVisatKo(d, l)).toBe(1);   // raden skickad, Sett väntar
    expect(patchaVisad('q', { rad_ritad: true }, l)).toBe(false);
    expect(lasVisatKo(l)[0].rad.rad_ritad).toBeUndefined();
  });
  it('kolumnerna saknas: nästa visning skickas direkt utan dem (ett försök, inte två)', async () => {
    laggVisad(rad('a', syn), l); laggVisad(rad('b', syn), l);
    const sedda: any[] = [];
    const d = { rpc: async () => ({ error: null }), from: () => ({ insert: async (r: any) => { sedda.push(r); return 'app_syntes' in r ? { error: { code: '42703' } } : { error: null }; } }) };
    await skickaVisatKo(d, l);
    expect(sedda.map((r) => 'app_syntes' in r)).toEqual([true, true, false, false]);   // a: med → fel → utan mätkolumner (fel) → utan alla; b: direkt utan alla
  });
  it('ett annat fel (inget nät) får inte tolkas som saknade kolumner', async () => {
    laggVisad(rad('a', syn), l);
    const sedda: any[] = [];
    const d = { rpc: async () => ({ error: null }), from: () => ({ insert: async (r: any) => { sedda.push(r); return { error: { code: 'ETIMEDOUT' } }; } }) };
    expect(await skickaVisatKo(d, l)).toBe(1);
    expect(sedda).toHaveLength(1); expect('app_syntes' in sedda[0]).toBe(true);
  });
});

