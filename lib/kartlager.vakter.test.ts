// Kartlagret per användare: källvakter för kopplingen i planeringssidan och migrationen. Beteendet testas i useKartlager.test.tsx och kartlager.test.ts.
import { describe, expect, it } from 'vitest';
import { PLUS_MENY_KALLA } from './testStod/plusMenyKalla';
import { KARTA_GRUND_KALLA } from './testStod/kartaGrundKalla';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { KARTLAGER } from './kartlager';
import { KORVY_KARTLAGER_KALLA } from './testStod/korvyKartlagerKalla';
import { KARTBAS_STATE_KALLA } from './testStod/kartBasKalla';

const rot = join(__dirname, '..');
const las = (rel: string) => readFileSync(join(rot, rel), 'utf8');
const page = las('components/planering/PlannerKarna.tsx') + '\n' + KARTA_GRUND_KALLA + '\n' + KORVY_KARTLAGER_KALLA + '\n' + PLUS_MENY_KALLA + '\n' + KARTBAS_STATE_KALLA;

describe('kartlagret per användare: planeringssidan', () => {
  it('mapType kommer ur useKartlager (konto + enhet, Flygfoto som standard) — inte ett eget useState med Karta som standard', () => {
    expect(page).toContain('const [mapType, setMapType] = useKartlager();');
    expect(page).not.toMatch(/useState<'osm' \| 'satellite' \| 'terrain' \| 'lantmateriet'>\('lantmateriet'\)/);
  });
  it('körvyn följer SAMMA lager: ingen egen osparad baskarta, körvyns whitelist visar det valda lagret och lagervalet byter mapType (på ETT ställe, se nedan)', () => {
    expect(page).toContain('const korvyBasKarta = mapType;');
    expect(page).not.toContain('setKorvyBasKarta');
    expect(page).toContain('const SHOW = new Set<string>([KARTLAGER_LAGER_ID[korvyBasKarta]]);');
  });
  it('lagervalet bor på ETT ställe i körvyn: + › Alla › Lager. Inte i objektinfon (ⓘ) och inte i Mer › Baskarta / Mer › Lager', () => {
    const kort = las('lib/objektKort.ts');
    // Mer (ⓘ): inga rader eller ingångar för baskarta/lager
    expect(kort).not.toMatch(/id: 'baskarta'/);
    expect(kort).not.toMatch(/id: 'lager'/);
    expect(kort).not.toContain('basKartaText');
    expect(kort).not.toContain('vaxlaBaskarta');
    expect(kort).not.toMatch(/\blager: \(\) => void/);
    // Sidan: ingen koppling från Mer till kartlagret
    expect(page).not.toContain('vaxlaBaskarta');
    expect(page).not.toContain('basKartaText');
    expect(page).not.toMatch(/^\s*lager: efter\(/m);
    expect(page).not.toContain('nastaBaskarta');
    // Den enda rutan som byter lager i körvyn är plusarkets Bakgrundskarta
    expect(page).toContain("onTryck: () => setMapType(t.id),");
    // Den gamla Fler val-menyns Karttyp-rad göms i körvyn
    expect(page).toMatch(/\{!korvyActive && <div\s+onClick=\{\(\) => \{\s+if \(mapType === 'lantmateriet'\) setMapType\('satellite'\)/);
    // Och ingen annan fil än plusarket/sidan skriver kartlagret
    for (const f of ['components/planering/ObjektInfo.tsx', 'components/planering/MerMeny.tsx', 'components/planering/ObjektKort.tsx']) {
      expect(las(f), f).not.toMatch(/setMapType|useKartlager|Baskarta/);
    }
  });
  it('lämnar körvyn efter att lagret bytts där: det valda lagret är synligt, inte det som var synligt när körvyn startade', () => {
    expect(page).toMatch(/for \(const \[kl, lagerId\] of Object\.entries\(KARTLAGER_LAGER_ID\)\) \{[\s\S]{0,200}kl === korvyBasKarta \? 'visible' : 'none'/);
  });
  it('stilens baslager startar synliga efter det valda lagret (ingen blixt av fel lager före kartan är redo)', () => {
    for (const rad of [
      "{ id: 'osm-layer', type: 'raster' as const, source: 'osm', paint: kartBasPaint('osm'), layout: { visibility: (mapType === 'osm' ? 'visible' : 'none')",
      "layout: { visibility: (mapType === 'satellite' ? 'visible' : 'none')",
      "layout: { visibility: (mapType === 'lantmateriet' ? 'visible' : 'none')",
      "layout: { visibility: (mapType === 'terrain' ? 'visible' : 'none')",
    ]) expect(page, rad).toContain(rad);
  });
  it('kartan utan valt objekt (maskinläget, första gången) är översikten — den följer INTE kartvalet (Martin 2026-11-17)', () => {
    expect(page).not.toMatch(/<ObjektKartaTom [^>]*kartlager/);
  });
  it('varje byte går genom setMapType (hookens välj) — Lager-listan och Karttyp-raden sparar därmed också', () => {
    expect(page).toContain("onTryck: () => setMapType(t.id),");
    expect(page).toContain("if (mapType === 'lantmateriet') setMapType('satellite');"); // gamla menyn (utanför körvyn)
  });
});

describe('kartlagret per användare: migrationen (körs vid release)', () => {
  const dir = join(rot, 'supabase/migrations');
  const filer = readdirSync(dir).filter((f) => /^\d+_kartlager_\d_.*\.sql$/.test(f)).sort();
  const sql = filer.map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  it('tre delar: kolumn, funktion, rättigheter', () => {
    expect(filer.map((f) => f.replace(/^\d+_/, ''))).toEqual(['kartlager_1_kolumn.sql', 'kartlager_2_satt.sql', 'kartlager_3_grant.sql']);
  });
  it('kolumnen är nullable (null = aldrig valt → Flygfoto) och bara de fyra lagren tillåts; ingen backfill', () => {
    expect(sql).toMatch(/add column if not exists kartlager text check \(kartlager is null or kartlager in \('satellite', 'lantmateriet', 'terrain', 'osm'\)\)/);
    expect(sql).not.toMatch(/^\s*update\s+medarbetare\s+set\s+kartlager\s*=\s*'[a-z]+'\s*;/im);   // ingen backfill: befintliga användare lämnas null
  });
  it('RPC:n skriver bara kartlager på EGEN rad (auth.uid()), validerar värdet och är stängd för anon', () => {
    expect(sql).toContain('update medarbetare set kartlager = p_lager where user_id = auth.uid();');
    expect(sql).toMatch(/if auth\.uid\(\) is null then raise exception/);
    expect(sql).toMatch(/p_lager not in \('satellite', 'lantmateriet', 'terrain', 'osm'\)/);
    expect(sql).toContain('revoke execute on function satt_kartlager(text) from public, anon;');
    expect(sql).toContain('grant execute on function satt_kartlager(text) to authenticated;');
  });
  it('klienten läser och skriver bara den kolumnen/RPC:n', () => {
    const hook = las('lib/hooks/useKartlager.ts');
    expect(hook).toContain(".select('kartlager')");
    expect(hook).toContain("supabase.rpc('satt_kartlager', { p_lager: kopia.val })");
    expect(hook).not.toMatch(/\.update\(|\.upsert\(|\.insert\(/);
  });
});

describe('kartlagret Ritad: migrationen vidgar kolumnen och RPC:n (Martin 2026-10-31)', () => {
  const dir = join(rot, 'supabase/migrations');
  const fil = readdirSync(dir).find((f) => /^\d+_kartlager_ritad\.sql$/.test(f));
  const sql = fil ? readFileSync(join(dir, fil), 'utf8') : '';
  it('finns, och tar emot de fem lagren i både kolumnen och RPC:n', () => {
    expect(fil).toBeTruthy();
    expect(sql).toMatch(/kartlager in \('satellite', 'lantmateriet', 'terrain', 'osm', 'ritad'\)/);
    expect(sql).toMatch(/p_lager not in \('satellite', 'lantmateriet', 'terrain', 'osm', 'ritad'\)/);
    expect(sql).toContain('update medarbetare set kartlager = p_lager where user_id = auth.uid();');
  });
  it('ändrar inga rader', () => {
    expect(sql).not.toMatch(/^\s*update\s+medarbetare\s+set\s+kartlager\s*=\s*'/im);
  });
});

describe('kartlagret Mörk: migrationen vidgar kolumnen och RPC:n (Martin 2026-11-06)', () => {
  const dir = join(rot, 'supabase/migrations');
  const fil = readdirSync(dir).find((f) => /^\d+_kartlager_mork\.sql$/.test(f));
  const sql = fil ? readFileSync(join(dir, fil), 'utf8') : '';
  it('finns, och tar emot de sex lagren i både kolumnen och RPC:n — samma lista som appen', () => {
    expect(fil).toBeTruthy();
    const lista = KARTLAGER.map((l) => `'${l}'`).join(', ');
    expect(sql).toContain(`kartlager in (${lista})`);
    expect(sql).toContain(`p_lager not in (${lista})`);
    expect(sql).not.toMatch(/^\s*update\s+medarbetare\s+set\s+kartlager\s*=\s*'/im);
  });
});

describe('IR som bakgrundsval är borta, men IR-lagret som tänds finns kvar (Martin 2026-11-21)', () => {
  const lasFil = (f: string) => readFileSync(join(rot, f), 'utf8');
  it('ingen bakgrundskod nämner ir-layer, KARTRUTA_MALL_IR eller layer=ir, och den körda IR-migrationen ligger kvar ofarlig', () => {
    for (const f of ['components/planering/PlannerKarna.tsx', 'lib/kartlager.ts', 'lib/kartBas.ts', 'lib/objektKarta.ts', 'lib/mapLayers.ts', 'lib/kartNedladdning.ts', 'app/api/forarkarta/route.ts']) {
      const t = lasFil(f);
      expect(t, f).not.toMatch(/ir-layer|KARTRUTA_MALL_IR|layer=ir\b/);
    }
    // Migrationen är körd i prod och ligger kvar oförändrad: den tillåter bara 'ir' och ändrar inga rader — ingen ny migration.
    const fil = readdirSync(join(rot, 'supabase/migrations')).filter((n) => /kartlager_ir/.test(n));
    expect(fil).toEqual(['20261121180001_kartlager_ir.sql']);
    const sql = readFileSync(join(rot, 'supabase/migrations', fil[0]), 'utf8');
    expect(sql).not.toMatch(/^\s*update\s+medarbetare\s+set\s+kartlager\s*=\s*'/im);
  });
  it('ritunderlaget Ortofoto IR (lm_ortofoto_ir) finns kvar som lager att tända, via wms-proxy', () => {
    expect(lasFil('lib/mapLayers.ts')).toMatch(/id: 'lm_ortofoto_ir'[^\n]*layers: 'Ortofoto_IR'/);
    expect(lasFil('app/api/wms-proxy/route.ts')).toMatch(/lm_ortofoto_ir:/);
    expect(lasFil('components/planering/PlannerKarna.tsx') + '\n' + KARTA_GRUND_KALLA).toMatch(/'lm_ortofoto_ir'/);
  });
});
