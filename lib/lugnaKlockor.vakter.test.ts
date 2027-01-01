// "Lugna klockorna" (2026-12-01): källvakter som håller de tre klockorna borta från kartan. De läser components/planering/PlannerKarna.tsx (och de två filer som mäter) — utan dem kan en
// välmenande ändring sätta tillbaka en setData på en klocka eller en omskrivning av alla linjer vid varje GPS-position, och ingenting annat skulle larma.
import fs from 'node:fs';
import { KARTA_GRUND_KALLA } from './testStod/kartaGrundKalla';
import { KORVY_LARMKARTA_KALLA } from './testStod/korvyLarmKartaKalla';
import { KORORDNING_KARTA_KALLA } from './testStod/korordningKartaKalla';
import { KART_SYNK_KALLA } from './testStod/kartSynkKalla';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const las = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const page = las('components/planering/PlannerKarna.tsx') + '\n' + KARTA_GRUND_KALLA + '\n' + KORVY_LARMKARTA_KALLA + '\n' + KORORDNING_KARTA_KALLA + '\n' + KART_SYNK_KALLA;
/** Texten från och med en rubrik till nästa effekt-rubrik/kommentar på kolumn 2 (en effekts hela källa). */
function effekt(startText: string): string {
  const i = page.indexOf(startText);
  expect(i, `hittar inte "${startText}" i page.tsx`).toBeGreaterThan(-1);
  const slut = page.indexOf('\n  }, [', i);
  const dep = page.indexOf('\n', slut + 1);
  return page.slice(i, dep);
}

describe('1. körordningens pilar: ingen klocka som skriver kartans källa', () => {
  const kor = effekt('const src = map.getSource(KOR_KALLA) as any;');
  it('effekten för kor-source har ingen setInterval/setTimeout och skriver bara när signaturen ändrats', () => {
    expect(kor).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
    expect(kor).toContain('korStatiskSkrivenRef');
    expect(kor).toMatch(/senast\.sig === sig/);
    expect(kor).toContain('animeradePilar: animerad');
  });
  it('den gamla rita-klockan (setInterval(() => rita(Date.now() - t0), 200)) finns inte', () => {
    expect(page).not.toMatch(/setInterval\(\(\) => rita\(/);
    expect(page).not.toMatch(/rita\(Date\.now\(\) - t0\)/);
  });
  it('klockan som flyttar pilarna är KorPilAnim: feature-state, inte setData, och startar om bara när nu-vägen byts', () => {
    const i = page.indexOf('new KorPilAnim(');
    expect(i).toBeGreaterThan(-1);
    const blk = page.slice(page.lastIndexOf('useEffect(() => {', i), page.indexOf('\n  }, [', i) + 120);
    expect(blk).toContain('anim.tickFram(Date.now())');
    expect(blk).toContain('PIL_ANIM.TICK_MS');
    expect(blk).toMatch(/\[korNuNyckel, korvyActive, mapLibreReady, objektSaknarPosition\]/);
    expect(blk).not.toContain('korvyEffectivePos');   // en GPS-position får aldrig starta om klockan (förut nollades pilarnas tid vid varje position)
    expect(blk).not.toMatch(/\.setData\(/);
  });
  it('källan och lagret för de glidande pilarna skapas när kartan startar', () => {
    expect(page).toContain('map.addSource(KOR_PIL_ANIM_KALLA');
    expect(page).toContain('map.addLayer(korPilAnimLager())');
  });
});

describe('2. linjerna byggs inte om vid varje GPS-position', () => {
  const lin = effekt('// 1) Synka linjer → MapLibre lines-source');
  it('effekten beror på SVARET (linjerNaraNyckel), inte på currentPosition', () => {
    expect(lin).toContain('linjerNaraNyckel');
    const dep = lin.slice(lin.lastIndexOf('}, ['));
    expect(dep).not.toContain('currentPosition');
    expect(dep).toContain('linjerNaraNyckel');
  });
  it('ingen console.log vid varje synk, och ingen avståndsberäkning inne i källbygget', () => {
    expect(lin).not.toContain('console.log');
    expect(lin).not.toContain('haversineM');
  });
  it('avståndsberäkningen är den rena linjerNaraNyckel (lib/linjerNara)', () => {
    expect(page).toContain("import { linjerNaraNyckel as linjerNaraNyckelUr } from '../linjerNara'");   // importen bor sedan 4F-4 i useKartSynk
    expect(page).toContain('linjerNaraNyckelUr(linjeLatLon');
  });
});

describe('3. larmpulsen: kartans övergångar, ingen klocka', () => {
  const i = page.indexOf('// === KÖRVY: pulsen på det stora larmets objekt');
  const blk = page.slice(i, page.indexOf('// === KÖRVY: uppdatera maskin-source'));
  it('ingen setInterval och ingen setPaintProperty i en tick — andningen sköts av PulsDrivning', () => {
    expect(i).toBeGreaterThan(-1);
    expect(blk).not.toMatch(/setInterval|const tick = /);
    expect(blk).toContain('new PulsDrivning(map');
    expect(blk).toContain('drivning.start()');
    expect(blk).toContain('drivning.stop()');
  });
  it('datan skrivs bara när den ändrats (en yta eller punkt skrivs inte om vid varje position)', () => {
    expect(blk).toContain('pulsSkrivenRef');
    expect(blk).toMatch(/senast\.sig === sig/);
  });
  it('andningens klocka startar om bara när en puls börjar, slutar eller byter objekt (inte vid varje position)', () => {
    expect(blk).toMatch(/\}, \[pulsPa, pulsId, mapLibreReady\]\)/);
  });
});

describe('4. mätningen: första kartbild och sida utan dold tid', () => {
  it('sida-raden räknar bort dold tid och synlighet() börjar räkna när filen läses in', () => {
    const f = las('components/FartLoggStartare.tsx');
    expect(f).toContain('s.aktivMs(t)');
    expect(f).toMatch(/^synlighet\(\)/m);
  });
  it('kartan mäter första bilden en gång per sidladdning', () => {
    const m = las('components/MapLibreMap.tsx');
    expect(m).toContain('mataForstaKartbild(');
    expect(m).toMatch(/if \(!forstaKartanMatt\)/);
    expect(m).toContain('avbrytMatning?.()');
  });
});
