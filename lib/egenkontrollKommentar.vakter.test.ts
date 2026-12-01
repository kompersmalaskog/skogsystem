// KÄLLVAKTER för planerarens kommentarer i egenkontrollens rundvy (2026-12-01).
//
// Varför källvakter: rundvyns klickhanterare och lagerinkoppling bor i `RundKarta.tsx` och körs ALDRIG i jsdom (sidans
// render-tester stubbar kartan) och inte heller i Chromium-mätningen (den ritar lagren, inte komponenten). Det som kan gå
// sönder tyst är därför inkopplingen: ett hörnlager som bara läggs på EN källa, en bubbla som inte går före det den ligger
// på, en kontrollpunkt vars kommentar inte går att öppna, eller bilder som aldrig registreras.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  KOMMENTAR_HORN_KONTEXT, KOMMENTAR_HORN_KONTROLL, KOMMENTAR_KALLA,
  KOMMENTAR_TRAFF_LAGER, KOMMENTAR_TRAFF_OVAN_LAGER, kommentarLagerIdn,
} from './egenkontrollKommentar';

const las = (p: string) => readFileSync(p, 'utf8');
const KARTA = las('app/egenkontroll/RundKarta.tsx');
const SIDA = las('app/egenkontroll/[objektId]/page.tsx');
const KORT = las('app/egenkontroll/KommentarKort.tsx');

describe('RundKarta kopplar in bubblorna', () => {
  it('BÅDA hörnlagren läggs till — ett per symbolkälla', () => {
    expect(KARTA).toContain('for (const spec of [...kommentarHornLager(), ...kommentarFriLager()]) laggTillLager(map, spec);');
    expect(kommentarLagerIdn()).toContain(KOMMENTAR_HORN_KONTEXT);
    expect(kommentarLagerIdn()).toContain(KOMMENTAR_HORN_KONTROLL);
  });

  it('källan sätts och uppdateras — ett lager utan data ritar ingenting', () => {
    expect(KARTA).toContain(`map.addSource(KOMMENTAR_KALLA, { type: 'geojson', data: kommentarGeo });`);
    expect(KARTA).toContain('map.getSource(KOMMENTAR_KALLA)?.setData(kommentarGeo);');
    expect(KOMMENTAR_KALLA).toBe('ek-kommentar');
  });

  it('bilderna registreras FÖRE datan — en bubbla utan bild ritas inte alls', () => {
    const forst = KARTA.indexOf('laggTillTeckenBilder(map);');
    expect(forst, 'laggTillTeckenBilder anropas aldrig').toBeGreaterThan(0);
    expect(forst).toBeLessThan(KARTA.indexOf('map.addSource(KOMMENTAR_KALLA'));
    // Och en gång till i setData-effekten: ett nytt slag (orange Viktigt) behöver sin bild när datan byts.
    expect(KARTA.split('laggTillTeckenBilder(map);').length - 1).toBeGreaterThanOrEqual(2);
  });

  it('en bubbla går FÖRE det den ligger på (den står ofta utanför, 22 px över ytans namn)', () => {
    const bubbla = KARTA.indexOf('const bubbelIdn = KOMMENTAR_TRAFF_LAGERLISTA.filter((id) => map.getLayer(id));');
    expect(bubbla, 'bubblornas träffytor frågas inte vid tryck').toBeGreaterThan(0);
    // Före kontrollpunkternas egen träff, annars öppnar trycket ytan under.
    expect(bubbla).toBeLessThan(KARTA.indexOf('const traff = valjTraff(kandidater);'));
    expect(KARTA).toContain(`if (n) { onValjKommentarRef.current(n); return; }`);
    expect([KOMMENTAR_TRAFF_LAGER, KOMMENTAR_TRAFF_OVAN_LAGER].every((id) => id.startsWith('ek-'))).toBe(true);
  });

  it('en KONTROLLPUNKT med kommentar markeras OCH öppnar kortet — dockans rad visar bara snapshotens text', () => {
    expect(KARTA).toContain('r.feature.properties.kommentarNyckel = nyckel;');
    expect(KARTA).toContain('if (n) onValjKommentarRef.current?.(n);');
    // Punkten markeras först: trycket stjäls aldrig från uppgiften.
    const valj = KARTA.indexOf('onValjPunktRef.current?.(traff.id);');
    expect(valj).toBeLessThan(KARTA.indexOf('if (n) onValjKommentarRef.current?.(n);'));
  });

  it('en KONTEXTSYMBOL med kommentar går att öppna, trots att kontexten annars inte är tryckbar', () => {
    expect(KARTA).toContain(`{ layers: ['ek-k-sym'] },`);
    // BÅDA vägarna: när inget annat lyssnar på tryck, OCH när ingen kontrollpunkt/provyta/notering låg under fingret.
    // Bara en av dem räcker inte — faller den andra bort är kontextens kommentar onåbar i just det läget.
    expect(KARTA).toContain(`      if (!traff) { kontextKommentar(map, e.point); return; }`);
    expect(KARTA.split('kontextKommentar(map, e.point);').length - 1, 'kontextens kommentar öppnas inte från båda tryckvägarna').toBe(2);
  });

  it('hörnbubblan sätts bara på symboler — linjer och ytor får sin fristående bubbla', () => {
    expect(KARTA).toContain(`if (tecken && f.properties.kind === 'symbol') { f.properties.kommentar = tecken; f.properties.kommentarNyckel = nyckel; }`);
    expect(KARTA).toContain('egna: teckenEgna([...kontextMed.kommentarEgna, ...kontroll.kommentarEgna]),');
  });

  it('Vidas traktdelar och objekt kommer med — annars saknar hänsynen bubbla', () => {
    expect(KARTA).toContain('traktdelar: traktdelDelytor(vidaRaa as any[]).map((d) => ({ partKey: d.partKey, ring: d.ringLngLat as [number, number][] })),');
    expect(KARTA).toContain('vida: { features: vidaRaa as any[] },');
  });

  it('kontrollpunkternas hörnlager följer punkternas lagerval — en släckt punkt har ingen bubbla', () => {
    expect(KARTA).toContain(`for (const id of [...kontrollLagerIdn(), 'ek-avvikelse', KOMMENTAR_HORN_KONTROLL]) satt(id, punkterPa);`);
  });
});

describe('sidan läser raderna och ritar kortet', () => {
  it('nycklarna och Viktigt-nycklarna skickas till kartan, och valet tillbaka', () => {
    expect(SIDA).toContain('kommentarNycklar={kommentarNycklar}');
    expect(SIDA).toContain('viktigtNycklar={viktigtNycklar}');
    expect(SIDA).toContain('onValjKommentar={setKommentarNyckel}');
    expect(SIDA).toContain('const viktigtNycklar = useMemo(() => new Set(viktigtPerNyckel(kommentarer).keys()), [kommentarer]);');
  });

  it('kortet byggs av den rena modellen, med markeringen uppslagen på SAMMA nyckel som bubblan', () => {
    expect(SIDA).toContain('return kommentarKortVy({ nyckel: kommentarNyckel, kommentarer, markering, forfattare: forfattarText });');
    expect(SIDA).toContain('const markering = kontext.find((m) => kommentarNyckelFor(m.data, m.marker_id) === kommentarNyckel)');
    // Kontrollpunkterna slås upp på samma sätt — annars saknar en basväg sitt kort.
    expect(SIDA).toContain('?? vy?.punkter.map((p) => ({ data: p.geometri_snapshot, marker_id: p.markering_marker_id }))');
  });

  it('en läsning som FALLER sägs i klartext', () => {
    expect(SIDA).toContain('data-testid="ek-kommentar-fel"');
    expect(SIDA).toContain('Planerarens kommentarer kunde inte läsas');
  });

  it('kortet är BARA LÄSNING — ingen Spara, inget fält, ingen rättning', () => {
    for (const forbjudet of ['onSpara', '<textarea', 'onAndra', 'Spara']) {
      expect(KORT, `kortet har ${forbjudet} — planerarens kommentar ändras i planeringsvyn`).not.toContain(forbjudet);
    }
  });

  it('kortet använder appens EN kommentarruta — annars ser rundvyn annorlunda ut än kartkortet', () => {
    expect(KORT).toContain(`import { KommentarVisning } from '@/components/planering/KommentarRuta';`);
    expect(KORT).toContain('<KommentarVisning key={r.id} forfattare={r.forfattare} text={r.text} viktigt={r.viktigt} />');
  });
});
