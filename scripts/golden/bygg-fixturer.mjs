#!/usr/bin/env node
// Bygger scripts/golden/fixtures/*.json (mock-Supabasens svar) ur
//   • lib/__fixtures__/brokamala_*.json  (Vidas geometri och planerarens markeringar, prod 2026-11/12, bara SELECT)
//   • scripts/golden/fixtures-kalla/hyttspar.txt  (hyttspår, nedsamplade ur prod 2026-12-21, var 14:e punkt)
//   • små tabeller nedan (maskiner, kö …), avidentifierade: inga riktiga namn eller nummer på personer.
// fixtures/objekt.json är handtrimmad (objektraden utan de stora fälten) och skrivs inte av det här skriptet.
// Kör: node scripts/golden/bygg-fixturer.mjs   — samma indata ger byte för byte samma utdata.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HAR = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HAR, '../..');
const FIX = path.join(HAR, 'fixtures');
const LIB = path.join(REPO, 'lib/__fixtures__');
const OBJ = '7469112c-9247-4250-bf32-73d63a76e284';
const ANV = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const lasLib = (n) => JSON.parse(fs.readFileSync(path.join(LIB, n), 'utf8'));
const skriv = (n, v) => { fs.mkdirSync(path.dirname(path.join(FIX, n)), { recursive: true }); fs.writeFileSync(path.join(FIX, n + '.json'), JSON.stringify(v)); };
// Deterministiskt id ur ett löpnummer (inga slumpade uuid:n)
const uuid = (pre, i) => `${pre}-0000-4000-8000-${String(i).padStart(12, '0')}`;

// ── Vidas geometri (en rad, som objekt_geometri) ─────────────────────────────────────────────────────────────
const tryck = lasLib('brokamala_tryck_2026-11-23.json');
skriv('objekt_geometri', [{
  id: uuid('00000001', 1), objekt_id: OBJ, skapad: '2026-11-19T20:47:40+00:00',
  geometri: { type: 'FeatureCollection', features: tryck.features },
}]);

// ── Planerarens markeringar (planering_markeringar) ──────────────────────────────────────────────────────────
function typAv(m) {
  if (m.typ) return m.typ;
  if (m.isMarker) return 'symbol';
  if (m.lineType) return 'linje';
  if (m.isArrow) return 'pil';
  if (m.isZone || m.zoneType) return 'zon';
  return 'symbol';
}
const viktigt = lasLib('brokamala_viktigt_2026-12-04.json');
const markeringar = new Map();
for (const m of tryck.markeringar) markeringar.set(String(m.id), m);
for (const r of viktigt.rader) if (r.m && r.m.id != null) markeringar.set(String(r.m.id), { ...r.m, typ: typAv(r.m) });
let i = 0;
skriv('planering_markeringar', [...markeringar.entries()].map(([id, m]) => ({
  id: uuid('00000002', ++i), objekt_id: OBJ, marker_id: id, typ: typAv(m), data: { ...m, typ: typAv(m) },
  created_at: '2026-11-20T08:00:00+00:00', updated_at: '2026-12-04T08:00:00+00:00',
})));

// ── Kommentarer (kartkommentar): planerarens, med och utan Viktigt-rad ───────────────────────────────────────
let k = 0;
skriv('kartkommentar', viktigt.rader.filter((r) => r.nyckel).map((r) => ({
  id: uuid('00000003', ++k), objekt_id: OBJ, yta_nyckel: `marker:${r.nyckel}`, text: r.text || '', viktigt: r.viktigt || null,
  skapad_av: ADMIN, skapad_at: `2026-12-04T0${k % 9}:00:00+00:00`, andrad_at: `2026-12-04T0${k % 9}:00:00+00:00`,
  medarbetare: { namn: 'Golden Admin' },
})));

// ── Hyttspår (nedsamplade) ───────────────────────────────────────────────────────────────────────────────────
const rader = fs.readFileSync(path.join(HAR, 'fixtures-kalla/hyttspar.txt'), 'utf8').trim().split('\n');
skriv('hyttspar', rader.map((rad, n) => {
  const [datum, roll, pts] = rad.split('|');
  const points = pts.split(';').map((p) => { const [lat, lng, t] = p.split(','); return { lat: Number(lat), lng: Number(lng), tid: `${datum}T${t}.000Z` }; });
  return {
    id: uuid('00000004', n + 1), objekt_id: OBJ, roll, datum, points, status: 'completed', antal_punkter: points.length,
    maskin_id: roll === 'skordare' ? 'PONS20SDJAA270231' : 'A130743',
    skapad_at: `${datum}T05:00:00+00:00`, uppdaterad_at: `${datum}T16:00:00+00:00`, avslutad_at: `${datum}T16:00:00+00:00`,
  };
}));

// ── Små tabeller ─────────────────────────────────────────────────────────────────────────────────────────────
const maskin = (maskin_id, visningsnamn, modell, maskin_typ, tillverkare, extra = {}) => ({
  maskin_id, visningsnamn, modell, maskin_typ, tillverkare, chassi: maskin_id, aktiv_fran: '2025-07-01', aktiv_till: null,
  klarar_typ: 'bada', extramaskin: false, datakalla: 'auto', bekraftad: true, skotar_roll: null, kravprofil: null, sald: false, ...extra,
});
skriv('dim_maskin', [
  maskin('PONS20SDJAA270231', 'Giant', 'PONSSE Scorpion Giant 8W', 'Harvester', 'Ponsse', { kravprofil: 'VIDA' }),
  maskin('R64428', 'H8E -26', 'H8E', 'Harvester', 'Rottne', { aktiv_fran: '2026-03-16', kravprofil: 'BIOMETRIA' }),
  maskin('A130743', 'Elefant 26', 'Elephant King 2026', 'Forwarder', 'PONSSE', { aktiv_fran: '2026-08-13', klarar_typ: 'slutavverkning', skotar_roll: 'slutavverkning' }),
  maskin('A030353', 'Wisent', 'Wisent2015', 'Forwarder', 'PONSSE', { aktiv_fran: '2024-07-01', skotar_roll: 'allt' }),
  maskin('JD810E', '810E', '810E', 'Forwarder', 'John Deere', { aktiv_fran: '2015-12-01', datakalla: 'manuell', skotar_roll: 'gallring' }),
  maskin('R64101', 'H8E -23', 'H8E', 'Harvester', 'Rottne', { aktiv_till: '2026-03-11', sald: true }),
]);
skriv('maskin_ko', [
  { id: uuid('00000005', 1), ordning: 0, maskin_id: 'PONS20SDJAA270231', objekt_id: OBJ, created_at: '2026-12-01T00:00:00+00:00' },
  { id: uuid('00000005', 2), ordning: 0, maskin_id: 'A130743', objekt_id: OBJ, created_at: '2026-12-01T00:00:00+00:00' },
  { id: uuid('00000005', 3), ordning: 0, maskin_id: 'R64428', objekt_id: OBJ, created_at: '2026-12-01T00:00:00+00:00' },
]);
skriv('dim_objekt', [{
  objekt_id: '11294291', vo_nummer: '11294291', object_name: 'Brokamåla 1:5 V-H -26', bolag: 'Vida', huvudtyp: 'Slutavverkning', avtalsform: 'Au',
  maskin_id: 'A130743', tilldelad_skotare: 'A130743', exkludera: false, special: false, timpeng: false, egen_skotning: false, grot_anpassad: true,
  skordning_avslutad: null, skotning_avslutad: null, skordning_auto_skal: null, certifiering: 'FSC', object_key: '28',
  start_date: '2026-12-04T09:38:58', end_date: null,
}]);
const medarbetare = { id: ADMIN, user_id: ANV, namn: 'Golden Admin', fornamn: 'Golden', roll: 'admin', maskin_id: null, partner_user_id: null, aktiv: true, epost: 'golden-admin@example.invalid', telefon: null, foretagsledare: false, skyddsombud: false, kartlager: 'satellite' };
skriv('medarbetare', [medarbetare]);
skriv('medarbetare_namn', [{ id: ADMIN, fornamn: 'Golden' }]);
console.log('fixturer skrivna till', FIX);
