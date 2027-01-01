// Symboler och kommentarer får aldrig försvinna eller dubbleras (Martin 2026-12-05): vakter mot sidans inkoppling. Beteendet bevisas av de rena testerna
// (markeringSkydd*.test.ts, markeringSynkKo.radera.test.ts, SQL-testet); här låses att sidan faktiskt går genom dem — ingen raderingsväg förbi frågan, ingen utsättning förbi dubbeltrycksskyddet.
import { join } from 'node:path';
import { PLUS_MENY_KALLA } from './testStod/plusMenyKalla';
import { RIT_KLICK_KALLA } from './testStod/ritKlickKalla';
import { MARKERING_HANTERING_KALLA } from './testStod/markeringHanteringKalla';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KART_KORT_VYER_KALLA } from './testStod/kartKortVyerKalla';
import { PLANERING_OBJEKTINFO_KALLA } from './testStod/planeringObjektInfoKalla';

const fil = (p: string) => readFileSync(p, 'utf8');
const sida = ((fil('components/planering/PlannerKarna.tsx') + '\n' + PLANERING_OBJEKTINFO_KALLA) + '\n' + KART_KORT_VYER_KALLA) + '\n' + MARKERING_HANTERING_KALLA + '\n' + PLUS_MENY_KALLA;

describe('dubbeltryck', () => {
  it('placeraSymbol (EN väg för all symbolplacering) kollar dubblett FÖRE den skapar markeringen, och visar kvittot med Ångra på den som redan sattes', () => {
    const ps = sida.slice(sida.indexOf('const placeraSymbol = ('), sida.indexOf('placeraSymbolRef.current = placeraSymbol;'));
    expect(ps).toContain('finnDubblett<any>(');
    expect(ps.indexOf('finnDubblett')).toBeLessThan(ps.indexOf('nySymbolUtsattning(typ, id, x, y)'));
    expect(ps).toMatch(/if \(dubblett\) \{[\s\S]*visaKvitto\(kvittoRubrik\(symbolNamn\(typ\)\), 'ok', Number\(dubblett\.id\)\);[\s\S]*return;\s*\}/);
    expect(ps).toContain('senastSattRef.current.push({ id, type: typ, x, y });');   // två tryck i samma bildruta ser inte varandras setMarkers
    expect(ps).toContain("loggaHamtning('markering:dubbeltryck'");
  });
  it('alla utsättningar går genom placeraSymbol (kartans tryck, räknarna, långtryck)', () => {
    expect(RIT_KLICK_KALLA).toContain('placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng);');   // tryck på kartan (lib/karta/ritKlick.ts)
    expect(sida).toContain('if (punkt) placeraSymbol(post.id, punkt.lat, punkt.lng);');
    expect(sida).toContain("placeraSymbol(typ, kan.pos.lat, kan.pos.lon)");
  });
  it('körvyn visar kvittot "<symbol> satt" med Ångra efter varje utsättning', () => {
    expect(sida).toContain("if (korvyActive || (klarGaller && typ !== 'firewood')) visaKvitto(osakerM ? `${kvittoRubrik(symbolNamn(typ))} · osäker ±${osakerM} m` : kvittoRubrik(symbolNamn(typ)), 'ok', id);");
  });
});

describe('ingen kommentar blir föräldralös: alla raderingsvägar för en symbol går genom frågan', () => {
  it('markörkortets Ta bort, prick-kortets Ta bort, Förläng och Översiktens Ta bort frågar via medKommentarFraga', () => {
    expect(sida).toContain('const deleteMarker = (id: string | number) => medKommentarFraga(');
    expect(sida).toMatch(/const taBortPrick = \(\) => \{[\s\S]*medKommentarFraga\(\(markersRef\.current as any\[\]\)\.find/);
    expect(sida).toMatch(/medKommentarFraga\(marker, \(\) => \{\s*\/\/ linjen ritas om som en NY/);
    expect(sida).toContain('medKommentarFraga(selectedOversiktVag, () => {');
    expect(sida).toContain('medKommentarFraga(selectedOversiktItem, () => {');
  });
  it('frågan erbjuder Flytta och Ta bort, och Ta bort bara när alla kommentarer får tas bort', () => {
    expect(sida).toContain('onRadera={raderaMedKommentar}');
    expect(sida).toContain('onFlytta={raderaKommentarFraga.rader.some((r) => !r.aldre) ? raderaOchFlytta : undefined}');
    expect(sida).toContain('kanTaBort={raderaKommentarFraga.rader.filter((r) => !r.aldre).every((r) => r.kanRadera)}');
  });
  it('Ta bort väntar in Ångra-tiden (Ångra ger tillbaka symbolen MED kommentaren); ett område har ingen Ångra och rensas direkt', () => {
    expect(sida).toContain('kommentarStadRef.current.set(f.markerId, setTimeout(stada, BORTTAGEN_MS + 700));');
    expect(sida).toContain('if (f.omrade) { stada(); return; }');
    expect(sida).toMatch(/const stad = kommentarStadRef\.current\.get\(stadId\); if \(stad\) \{ clearTimeout\(stad\); kommentarStadRef\.current\.delete\(stadId\); \}/);
    expect(sida).toContain('if (parkeradKommentarRef.current?.fran === nyckelFor(b.marker)) parkeradKommentarRef.current = null;');
  });
  it('Flytta: nästa NYA markering som den här enheten satte efter raderingen får kommentarerna (inte en som kom från en annan skärm)', () => {
    expect(sida).toContain("Number(m.id) >= p.tid && !m.andradAv && (m.isMarker || m.isLine || m.isZone || m.isArrow)");
    expect(sida).toContain('void flyttaKommentar(p.fran, nyckelFor(ny))');
  });
  it('flytten skickar först den lokala kön (raderingen ska ha nått servern) — databasen flyttar bara från en markering som inte finns kvar', () => {
    expect(sida).toContain('try { await skickaVantandeForst(8000); } catch { /* kön försöker igen själv */ }\n    return kkRef.current.flytta(fran, till);');
    const mig = readFileSync(join(process.cwd(), 'supabase/migrations/20261206164154_markeringar_aldrig_foraldralosa.sql'), 'utf8');
    expect(mig).toContain("where objekt_id = p_objekt and marker_id = v_fran_id");
    expect(mig).toContain("errcode = '55000'");
  });
  it('en sammanslagen basväg tar med sig den absorberades kommentarer', () => {
    expect(sida).toContain('void flyttaKommentar(markerNyckel(absorberad.id), markerNyckel(overlevare.id));');
  });
});

describe('Kommentarer utan symbol', () => {
  it('räknas först när markeringarna lästs från servern och kommentarerna lästs, bara för det här objektet, och bara för planeraren', () => {
    expect(sida).toContain('if (!isAdminRiktig || !valtObjekt?.id || !kk.laddad || kk.lasFel || !markersLoaded || markeringarLaddarInte || markersUppdateradAt == null) return [];');
    expect(sida).toContain('kk.rader.filter((r: any) => r.objekt_id === oid && !r.vantar)');   // (r: any): typad när koden flyttade till hooken (steg 4K-1)
    expect(sida).toContain("foraldralosa: foraldralosa.length > 0 && kortRoll === 'planerare' && !maskinlage && !maskinSomParam");
  });
  it('Återställ lägger tillbaka symbolen (samma id) via markeringskön; Ta bort tar bort kommentarerna', () => {
    expect(sida).toContain('const m = markeringUrLogg(logg);');
    expect(sida).toContain("setMarkers((prev: any[]) => (prev.some((x: any) => String(x.id) === grupp.markerId) ? prev : [...prev, m]));");
    expect(sida).toContain('for (const k of grupp.kommentarer) kkRef.current.radera(k.id);');
  });
  it('raden finns på planerarens kort med antalet', () => {
    const kort = fil('components/planering/ObjektKort.tsx');
    expect(kort).toContain('data-testid') ; expect(kort).toContain('testid="kort-foraldralosa"');
    expect(kort).toContain('`Kommentarer utan symbol · ${p.foraldralosa.antal}`');
  });
});

describe('raderingsloggen', () => {
  it('sidan skickar vy och maskin med varje radering; kön skickar dem vidare via radera_markering', () => {
    expect(sida).toContain('vy: raderingsVy({ testlage: !!testlage, maskinlage, korvyActive, skotarKorvy }),');
    expect(sida).toContain('maskin: testlage?.maskinId ?? enhetMaskinId ?? null,');
    const hook = fil('lib/hooks/useMarkeringarSynk.ts');
    expect(hook).toContain('laggMarkeringDelete(oid, mid, inRef.current.raderingsKontext?.() ?? null)');
    const ko = fil('lib/markeringSynkKo.ts');
    expect(ko).toContain("supabase.rpc('radera_markering', { p_objekt: objektId, p_marker: markerId, p_vy: kontext.vy, p_maskin: kontext.maskin })");
    expect(ko).toContain("r.error.code === 'PGRST202' || r.error.code === '42883'");
  });
  it('listan hämtar loggen via en admin-rutt med service-nyckeln, och kravRoll är första satsen', () => {
    const rutt = fil('app/api/markeringar/foraldralosa/route.ts');
    expect(rutt.indexOf('kravRoll(ADMIN_ROLLER)')).toBeGreaterThan(-1);
    expect(rutt.indexOf('kravRoll(ADMIN_ROLLER)')).toBeLessThan(rutt.indexOf('adminSupabase()'));
    expect(fil('lib/markeringSkyddServer.ts')).toContain(".eq('objekt_id', objektId)");
  });
  it('migrationen: radera_markering körs som anroparen (RLS gäller), flytten kräver medarbetare och bara egna nycklar, anon har inget', () => {
    const sql = fil('supabase/migrations/20261206164154_markeringar_aldrig_foraldralosa.sql');
    expect(sql).toMatch(/radera_markering[\s\S]*security invoker/);
    expect(sql).toContain("if public.korvy_min_medarbetare() is null then");
    expect(sql).toContain("^(marker|omrade):");
    expect(sql).toContain('revoke all on function public.radera_markering(uuid, text, text, text) from public, anon;');
    expect(sql).toContain('revoke all on function public.kartkommentar_flytta(uuid, text, text) from public, anon;');
  });
});
