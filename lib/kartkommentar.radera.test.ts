// Frågan före radering (Martin 2026-11-26): vilka kommentarer räknas — kartkommentarer på nyckeln, markeringens äldre kommentar och en ren Viktigt-rad; tomma rader räknas inte.
import { readFileSync } from 'node:fs';
import { MARKERING_HANTERING_KALLA } from './testStod/markeringHanteringKalla';
import { describe, expect, it } from 'vitest';
import { kommentarerForRadering, type KommentarVy } from './kartkommentar';
import { KART_KORT_VYER_KALLA } from './testStod/kartKortVyerKalla';

const rad = (id: string, nyckel: string, text: string, viktigt: string | null = null): KommentarVy => ({
  id, objekt_id: 'o1', yta_nyckel: nyckel, text, viktigt, skapad_av: 'm1', namn: 'Martin Hjert', skapad_at: '2026-11-25T10:00:00Z', andrad_at: '2026-11-25T10:00:00Z', vantar: false,
});
const i = { objektId: 'o1' };

describe('kommentarerForRadering', () => {
  it('ingen kommentar = ingen fråga (tom lista)', () => {
    expect(kommentarerForRadering({ ...i, rader: [], nyckel: 'marker:1' })).toEqual([]);
    expect(kommentarerForRadering({ ...i, rader: [rad('a', 'marker:2', 'annan markering')], nyckel: 'marker:1' })).toEqual([]);
    expect(kommentarerForRadering({ ...i, rader: [rad('a', 'marker:1', '   ')], nyckel: 'marker:1' })).toEqual([]);   // en tom rad är ingen kommentar
  });
  it('en kommentar på markeringen räknas, med text och författare', () => {
    const r = kommentarerForRadering({ ...i, rader: [rad('a', 'marker:1', 'Kör sakta vid bron')], nyckel: 'marker:1', nu: new Date('2026-11-25T12:00:00Z') });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'a', text: 'Kör sakta vid bron', viktigt: null });
    expect(r[0].forfattare).toContain('Martin');
  });
  it('en kommentar med BARA Viktigt-rad räknas (utan Övrigt), Viktigt står överst', () => {
    const r = kommentarerForRadering({ ...i, rader: [rad('a', 'marker:1', 'Vanlig'), rad('b', 'marker:1', '', 'Bro smal')], nyckel: 'marker:1' });
    expect(r.map((x) => [x.id, x.text, x.viktigt])).toEqual([['b', '', 'Bro smal'], ['a', 'Vanlig', null]]);
  });
  it('markeringens äldre kommentar (före kartkommentarerna) räknas också', () => {
    const r = kommentarerForRadering({ ...i, rader: [], nyckel: 'marker:1', aldreText: 'Gammal text' });
    expect(r).toHaveLength(1); expect(r[0].text).toBe('Gammal text'); expect(r[0].forfattare).toBeNull();
    expect(kommentarerForRadering({ ...i, rader: [], nyckel: 'marker:1', aldreText: '  ' })).toEqual([]);
  });
});

describe('sidan frågar före radering', () => {
  const sida = (readFileSync('components/planering/PlannerKarna.tsx', 'utf8') + '\n' + KART_KORT_VYER_KALLA) + '\n' + MARKERING_HANTERING_KALLA;
  it('markörkortets Ta bort, trakt-kortets Radera och översiktens Ta bort går genom frågan', () => {
    expect(sida).toContain('const deleteMarker = (id: string | number) => medKommentarFraga(');
    expect(sida).toContain('const raderaMarkering = (id: string | number) => {');
    expect(sida).toMatch(/onClick=\{\(\) => medKommentarFraga\(selectedOversiktVag, \(\) => \{/);
    expect(sida).toMatch(/onClick=\{\(\) => medKommentarFraga\(selectedOversiktItem, \(\) => \{/);
    expect(sida).toContain('onClick={() => deleteMarker(marker.id)}');
  });
  it('utan kommentar raderas direkt; med kommentar visas frågan och raderingen körs först vid Radera ändå', () => {
    expect(sida).toContain('if (rader.length === 0) { utfor(); return; }');
    expect(sida).toContain('setRaderaKommentarFraga({ rader, utfor, nyckel, markerId: String(id), omrade: nyckel.startsWith(\'omrade:\') });');
    expect(sida).toMatch(/<RaderaKommentarFraga rader=\{raderaKommentarFraga\.rader\} onAvbryt=\{\(\) => setRaderaKommentarFraga\(null\)\}/);
    expect(sida).toContain('onRadera={raderaMedKommentar}');   // utfor() körs först när man svarat (raderaMedKommentar / raderaOchFlytta)
    expect(sida).toMatch(/const raderaMedKommentar = \(\) => \{[\s\S]*?f\.utfor\(\);/);
  });
  it('egna områden frågar på sin nyckel omrade:<id>, övriga på marker:<id>', () => {
    expect(sida).toContain("marker.lineType === 'boundary' ? `omrade:${marker.id}` : markerNyckel(marker?.id)");
  });
});

describe('kommentarerForRadering bär vem som får radera och vad som följer med markeringen (Martin 2026-12-05)', () => {
  const kv = (id: string, skapad_av: string | null) => ({ id, objekt_id: 'o1', yta_nyckel: 'marker:9', text: 'Kör sakta', viktigt: null, skapad_av, namn: 'Martin', skapad_at: '2026-11-01T10:00:00Z', andrad_at: '2026-11-01T10:00:00Z', vantar: false });
  it('en egen kommentar får raderas; någon annans inte (utom av admin)', () => {
    const rader = [kv('a', 'jag'), kv('b', 'annan')];
    const forare = kommentarerForRadering({ rader, nyckel: 'marker:9', objektId: 'o1', minId: 'jag', arAdmin: false });
    expect(forare.map((r) => [r.id, r.kanRadera])).toEqual([['a', true], ['b', false]]);
    const admin = kommentarerForRadering({ rader, nyckel: 'marker:9', objektId: 'o1', minId: 'jag', arAdmin: true });
    expect(admin.every((r) => r.kanRadera)).toBe(true);
  });
  it('markeringens äldre kommentarfält är märkt aldre: det följer med markeringen och kan inte flyttas', () => {
    const r = kommentarerForRadering({ rader: [kv('a', 'jag')], nyckel: 'marker:9', objektId: 'o1', aldreText: 'Gammal text', minId: 'jag', arAdmin: false });
    expect(r.find((x) => x.aldre)?.text).toBe('Gammal text');
    expect(r.find((x) => x.id === 'a')?.aldre).toBe(false);
  });
});
