// Scenarierna som golden.mjs kör. Ett scenario är en async-funktion (h, steg) → varje steg('namn') tar en ögonblicksbild.
// Nya PR:er i uppdelningen av page.tsx lägger sina scenarier här (eller i egna filer under scenarier/ som importeras nedan).
// Regler: ett scenario får inte bero på att ett annat körts före; ett scenario som inte hittar sin knapp loggar felet och
// fortsätter (samma fel FÖRE och EFTER = lika). Ingen tidsstyrd gissning: vänta på ett villkor (lugn/finns), inte "tills det borde vara klart".
import * as R from './rigg.mjs';

const TESTLAGE = (h) => h.lage === 'maskin' || h.lage === 'skordare';
const GPSLAGE = (h) => h.lage === 'enhetsk' || h.lage === 'enhetsko' || h.lage === 'planeringgps';

// Punkter inne i traktgränsen (hyttspår 2026-12-04, skördare) — GPS-lägena kör längs dem.
export const GPS_VAG = [
  [56.30138, 14.473077], [56.301554, 14.473032], [56.301771, 14.473322], [56.302097, 14.473901], [56.302209, 14.474492], [56.301935, 14.474322],
];

/** Testlägenas flyttar (flytt-1/-3/-5), [lat, lng]. Punkt 1 ligger 100 m från närmaste avlägg med flit (ingen Lossa där är rätt). Punkt 3 ligger ~25 m från avlägg 01-1 och punkt 5 ~25 m från
 *  avlägg 01-4 (Vidas virkesavlägg i fixturen objekt_geometri) — mitt i zonen (Lossa visas inom 50 m, `lib/skotarLass/zon.ts`), inte på kanten, och nära trakten så att klicket ryms i den 390 px
 *  breda vyn. Förut låg 3 och 5 på GPS_VAG (49–53 m resp. 19 m från 01-1; i touch flyttades positionen aldrig vid 5) — se README "Lossa-missarna". GPS-lägena kör fortfarande hela GPS_VAG. */
export const FLYTT_PUNKTER = [GPS_VAG[1], [56.301966, 14.474236], [56.302407, 14.474772]];

/** Första symbolen i markers-source av en given typ (eller vilken som helst) → [lng, lat]. */
async function symbol(h, typer) {
  return h.page.evaluate((t) => {
    const f = window.__gm().getStyle().sources['markers-source']?.data?.features || [];
    const val = f.find((x) => x.geometry.type === 'Point' && t.includes(x.properties?.type)) || f.find((x) => x.geometry.type === 'Point');
    return val ? val.geometry.coordinates : null;
  }, typer);
}

/** Samma sak som stangAllt men i EN sidanrop: stängknapparna trycks och väntan görs inne i sidan med dess egna timers.
 *  stangAllt gör ett 30-tal anrop (finns/tryck/sov) och varje anrop väntar på nästa bildruta; när programvaru-GL ritar en bildruta på 5–12 s
 *  (planeringsvyn, och Actions-runnern) tog en stängning över 200 s och scenariot `kort` hann bara ett steg. Ett anrop kostar högst en bildruta. */
async function stangAlltSnabb(h) {
  await h.page.evaluate(async () => {
    const sov = (ms) => new Promise((r) => setTimeout(r, ms));
    const stang = ['[data-testid="kartkort-stang"]', '[data-testid="info-stang"]', '[data-testid="plus-alla-stang"]', 'button[aria-label="Stäng meny"]'];
    const kvar = ['plus-bakgrund', 'plus-alla-panel', 'plus-panel-docka', 'marker-kort', 'objekt-info', 'trakt-kort', 'kartkort-stang'];
    const nagotKvar = () => kvar.some((id) => document.querySelector(`[data-testid="${id}"]`));
    for (let varv = 0; varv < 3; varv++) {
      for (const sel of stang) for (let i = 0; i < 3; i++) { const el = document.querySelector(sel); if (!el) break; el.click(); await sov(700); }
      const t0 = Date.now();
      while (Date.now() - t0 < 5000 && nagotKvar()) await sov(250);
      if (!nagotKvar()) return;
    }
  });
}

/** Stänger det som kan stå öppet, med appens egna stängknappar (Escape stänger inte kort och paneler). */
async function stangAllt(h) {
  const kvar = ['plus-bakgrund', 'plus-alla-panel', 'plus-panel-docka', 'marker-kort', 'objekt-info'];
  const nagotKvar = async () => { for (const id of kvar) if (await R.finns(h, `[data-testid="${id}"]`)) return true; return false; };
  // Stäng, vänta in utgångsanimationerna och kontrollera: ett tryck kan falla på en animation eller på ett kort som precis öppnades
  for (let varv = 0; varv < 3; varv++) {
    for (const sel of ['[data-testid="kartkort-stang"]', '[data-testid="info-stang"]', '[data-testid="plus-alla-stang"]', 'button[aria-label="Stäng meny"]']) {
      // Knappen kan försvinna (utgångsanimation) mellan kontrollen och trycket: ett uteblivet tryck är då inget fel
      for (let i = 0; i < 3 && (await R.finns(h, sel)); i++) { await R.tryckSel(h, sel, { timeout: R.T(1500) }).catch(() => {}); await R.sov(700); }
    }
    await h.page.keyboard.press('Escape');
    const t0 = Date.now();
    while (Date.now() - t0 < R.T(5000) && (await nagotKvar())) await R.sov(250);
    if (!(await nagotKvar())) return;
  }
}

/** Riskkortet i maskinläget ("Risker på trakten") täcker kartan tills "Jag har läst" trycks: ett tryck på kartan hamnar annars på kortet. */
async function lasRiskkort(h) {
  // klicket sker inne i sidan (samma onClick som ett tryck): ett fingertryck på knappens skärmplats kan annars falla på kartan under, där symbolen satts
  for (let i = 0; i < 3 && (await R.finns(h, '[data-testid="risk-kort-las"]')); i++) { await h.page.evaluate(() => document.querySelector('[data-testid="risk-kort-las"]')?.click()); await R.sov(900); }
}

/** Väntar (högst ms) tills något av väljarna syns; returnerar vilken. */
async function vantaNagon(h, sels, ms = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < R.T(ms)) { for (const s of sels) if (await R.finns(h, s)) return s; await R.sov(250); }
  return null;
}

/** Trycker på `sel` tills något av de förväntade elementen syns (ett tryck kan falla på en animation eller en dold knapp). Högst 4 försök; kastar inte. */
async function tryckTills(h, sel, forvantat, { forsok = 4, ms = 6000 } = {}) {
  const lista = Array.isArray(forvantat) ? forvantat : [forvantat];
  for (let i = 0; i < forsok; i++) {
    if (await vantaNagon(h, lista, 250)) return true;
    await R.tryckSel(h, sel, { timeout: R.T(10000) }).catch(() => {});
    if (await vantaNagon(h, lista, ms)) return true;
  }
  return false;
}


/**
 * "Hela trakten" öppnar sig av sig själv i körvyn när föraren inte läst den (appens egen regel), men NÄR beror på hur snabbt trakt-, kommentar- och
 * riskdata hunnit läsas — på en långsam körare kom den före ögonblicksbilden i den ena varianten och efter i den andra (enhetsko-touch, 2026-12-23).
 * Riggen avgör därför tillståndet själv: vänta in att överblicken öppnats (högst `ms`), läs den med "Börja köra" och stäng — och vänta sedan ut en
 * eventuell ny öppning (kvittot är nycklat på innehållet, som kan ändras när data läses klart) tills överblicken varit borta `lugnMs` i sträck.
 */
async function hanteraOversikt(h, { ms = 25000, lugnMs = 6000 } = {}) {
  const t0 = Date.now();
  let sistaStangd = 0;
  while (Date.now() - t0 < R.T(ms)) {
    if (await R.finns(h, '[data-testid="oversikt-rulla"]')) {
      if (await R.finns(h, '[data-testid="oversikt-last"]')) await R.tryckSel(h, '[data-testid="oversikt-last"]', { timeout: R.T(1500) }).catch(() => {});
      else await R.tryckSel(h, '[data-testid="info-stang"]', { timeout: R.T(1500) }).catch(() => {});
      await R.sov(R.T(1200));
      sistaStangd = Date.now();
      continue;
    }
    if (sistaStangd && Date.now() - sistaStangd > R.T(lugnMs)) return true;
    await R.sov(250);
  }
  return !!sistaStangd;
}

/** Överblickens innehåll växer medan trakt-, kommentar- och riskdata läses: vänta tills dess text och höjd stått stilla `lugnMs` i sträck (högst `ms`). */
async function vantaOversiktStilla(h, { ms = 20000, lugnMs = 3000 } = {}) {
  const t0 = Date.now();
  let sist = null, sedan = Date.now();
  while (Date.now() - t0 < R.T(ms)) {
    const nu = await h.page.evaluate(() => { const e = document.querySelector('[data-testid="oversikt-rulla"]'); return e ? `${e.innerText.length}:${e.scrollHeight}` : 'ingen'; }).catch(() => 'fel');
    if (nu !== sist) { sist = nu; sedan = Date.now(); } else if (Date.now() - sedan >= R.T(lugnMs)) return;
    await R.sov(500);
  }
}

/**
 * Larmplatsens rad i överblicken visar "100 m fågelväg" bara medan positionen är färsk (≤ 2 min) — en rad mer, 16 px förskjutning av allt under.
 * På en långsam körare gick fixens ålder över gränsen vid olika steg i de två varianterna. En ny fix 1 m bort (en fix på exakt samma plats räknas
 * som dubblett) strax före ögonblicksbilden gör tillståndet detsamma; sedan väntar vi in raden.
 */
async function friskPosition(h) {
  if (!GPSLAGE(h)) return;
  const [la, ln] = GPS_VAG[0];
  h.friskN = (h.friskN || 0) + 1;
  const d = (h.friskN % 2 ? 1 : -1) * 0.00001;
  await R.gps(h, la + d, ln);
  await R.gpsFram(h, la + d, ln, 6000, 8);
  await h.page.waitForFunction(() => /fågelväg/.test(document.querySelector('[data-testid="oversikt-larm-rad"]')?.innerText || ''), null, { timeout: R.T(6000) }).catch(() => {});
}

/** Väntar tills startsekvensen i körvyn (svart täcke, flygning) är klar. */
async function startFardig(h) {
  const t0 = Date.now();
  while (Date.now() - t0 < R.T(25000) && (await R.finns(h, '[data-testid="svart-innehall"]'))) await R.sov(300);
  await R.lugn(h, 1500);
}

export const SCENARIER = {
  /** Sidan öppnad, startsekvensen färdig. */
  async start(h, steg) {
    await startFardig(h);
    // GPS-lägena frågar "Börja avverka här?" när maskinen står i ett objekt — vänta in kortet så att "start" alltid tas med kortet uppe
    if (GPSLAGE(h)) { await vantaNagon(h, ['button:has-text("Ja")'], 25000); await vantaOversiktStilla(h); await friskPosition(h); await R.lugn(h, 1500); }
    await steg('start');
    if (GPSLAGE(h) && (await R.finns(h, 'button:has-text("Ja")'))) {
      await R.tryckSel(h, 'button:has-text("Ja")');
      await startFardig(h);
      // kameran flyger till maskinen (zoom 17,5): ta bilden först när flygningen är klar
      await h.page.waitForFunction(() => { const m = window.__gm && window.__gm(); return m && m.getZoom() >= 17; }, null, { timeout: R.T(25000) }).catch(() => {});
      await R.lugn(h, 1500);
      await hanteraOversikt(h);
      await R.lugn(h, 1500);
      await steg('start-bekraftad');
    }
  },

  /** Plusknappen: dockan eller panelen, flikarna Rita & mät och Lager, sedan stängt. */
  async plus(h, steg) {
    await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
    await R.lugn(h, 900);
    await steg('plus-oppen');
    // Telefon/maskin: dockan med "Alla" först; dator ≥ 900 px: panelen öppnas direkt. Vänta in det ena så att grenen inte avgörs av ett ögonblick.
    const vag = await vantaNagon(h, ['text="Alla"', '[data-testid="plus-alla-panel"]']);
    if (vag === 'text="Alla"') { await R.tryckText(h, 'Alla'); await R.lugn(h, 900); await steg('plus-alla'); }
    else if (vag) await steg('plus-alla');
    for (const flik of ['Rita & mät', 'Lager']) {
      if (await R.finns(h, `text="${flik}"`)) { await R.tryckText(h, flik); await R.lugn(h, 900); await steg('plus-' + flik.toLowerCase().replace(/[^a-zåäö]+/g, '-')); }
    }
    await stangAllt(h);
    await R.lugn(h, 600);
    await steg('plus-stangd');
  },

  /** Tryck på en symbol → markeringskortet, sedan bort. */
  async symboltryck(h, steg) {
    const s = await symbol(h, ['culturemonument', 'eternitytree', 'warning', 'note']);
    if (!s) { await steg('ingen-symbol'); return; }
    await h.page.evaluate(([a, b]) => window.__gm().jumpTo({ center: [a, b], zoom: 17.2 }), s);
    await R.lugn(h, 1500);
    await R.tryckPaKarta(h, s[0], s[1]);
    await vantaNagon(h, ['[data-testid="marker-kort"]', '[data-testid="kartkort-stang"]'], 6000);
    await R.lugn(h, 1200);
    await steg('symbol-kort');
    await stangAllt(h);
    await R.lugn(h, 600);
    await steg('symbol-stangd');
  },

  /** Enhet utan vald maskin (läge valjmaskin): frågan "Vilken maskin är det här?" → ett val → enheten har en maskin (4N-2: useEnhetMaskin). */
  async uppstart(h, steg) {
    await vantaNagon(h, ['[data-testid="vilken-maskin"]'], 30000);
    await R.lugn(h, 1500);
    await steg('uppstart-fraga');
    if (!(await R.finns(h, '[data-testid="maskinval-A130743"]'))) { await steg('uppstart-ingen-fraga'); return; }
    await R.tryckSel(h, '[data-testid="maskinval-A130743"]');
    await R.lugn(h, 3000);
    await steg('uppstart-vald');
    await startFardig(h);
    await R.lugn(h, 2500);
    await steg('uppstart-klar');
  },

  /**
   * Larmplatsens märke (steg 4N-1 del 3): märket ritas på kartan (bild, källa, lager — syns i lagerlistan och källornas hash), ett tryck på det öppnar popupen
   * "Larmkoordinat / mötesplats" (bara objektets egen går att trycka på), och ett tryck utanför stänger den.
   */
  async larm(h, steg) {
    await startFardig(h);
    await R.lugn(h, 1500);
    const p = await h.page.evaluate(() => {
      const f = window.__gm().getStyle().sources['larm-pin-source']?.data?.features || [];
      const v = f.find((x) => x.properties?.objektets) || f[0];
      return v ? v.geometry.coordinates : null;
    });
    await steg('larm-start');
    if (!p) { await steg('ingen-larmplats'); return; }
    await h.page.evaluate(([a, b]) => window.__gm().jumpTo({ center: [a, b], zoom: 17.2 }), p);
    await R.lugn(h, 1500);
    await steg('larm-kartan');
    await R.tryckPaKarta(h, p[0], p[1]);
    await vantaNagon(h, ['text="Larmkoordinat / mötesplats"'], 6000);
    await R.lugn(h, 1200);
    await steg('larm-popup');
    if (await R.finns(h, 'text="Larmkoordinat / mötesplats"')) { await R.tryckXY(h, 6, 6); await R.lugn(h, 800); }
    await steg('larm-stangd');
    await stangAllt(h);
    await R.lugn(h, 600);
  },

  /** Objektinfon (ⓘ) öppnas och stängs. */
  async info(h, steg) {
    // ⓘ-knappen göms medan ett kort eller en panel är öppen och kan ligga under en sen notis: stäng allt och försök igen
    let ok = false;
    for (let f = 0; f < 4 && !ok; f++) {
      await stangAllt(h);
      await R.lugn(h, 600);
      if (await R.finns(h, '[data-testid="objektinfo-knapp"]')) ok = true; else await R.sov(2000);
    }
    // Larmplatsens rad visar "100 m fågelväg" bara när positionen är färsk (≤ 2 min): på en långsam körare var den äldre än så i ena varianten och inte i andra
    // (en rad mer = 16 px förskjutning av allt under). En ny fix på samma plats strax före gör tillståndet detsamma.
    await tryckTills(h, '[data-testid="objektinfo-knapp"]', '[data-testid="objekt-info"]');
    await friskPosition(h);
    await R.lugn(h, 1500);
    await steg('info-oppen');
    await stangAllt(h);
    await R.lugn(h, 600);
    await steg('info-stangd');
  },

  /**
   * Körvyn kan inte startas från /planering utan vald maskin (steg 4N-0b). Tre saker som FÖRE hade och EFTER inte har, mätt som DOM (bild.dom):
   *  1) "Starta körning"-pillen (förare, planerad/oplanerad trakt), 2) Körvy-knappen i ⓘ-kortet (förare), 3) återgången till körvyn efter en auto-omladdning
   *  (sessionStorage planering_autoreload med korvyActive) — körvyn syns som `korvy-objektpill`. Kör med MOCK_ROLL=forare på mocken för förarens vyer.
   * I maskinlägena (maskin, skordare) ska körvyn öppnas som förut: där är pillen och återgången väntade (korvy-objektpill finns).
   */
  async korvystart(h, steg) {
    await startFardig(h);
    await R.lugn(h, 1500);
    await steg('start');
    for (let f = 0; f < 4; f++) { await stangAllt(h); await R.lugn(h, 600); if (await R.finns(h, '[data-testid="objektinfo-knapp"]')) break; await R.sov(2000); }
    if (await R.finns(h, '[data-testid="objektinfo-knapp"]')) {
      await tryckTills(h, '[data-testid="objektinfo-knapp"]', ['[data-testid="objekt-info"]', '[data-testid="oversikt-rulla"]']);
      await friskPosition(h);
      await R.lugn(h, 1500);
    }
    await steg('info-oppen');
    await stangAllt(h);
    await R.lugn(h, 600);
    // Återgången efter auto-omladdning: samma sessionStorage-post som autoUppdatering skriver (objekt, körvy, roll), färsk.
    // Rollen = maskinens egen (A130743 = skotare, Giant = skördare; i planeringsvyn spelar den ingen roll): en roll som strider mot maskinen vore en lopp mot startsekvensen.
    const roll = (h.lage === 'maskin' || h.lage === 'enhetsko') ? 'skotare' : 'skordare';
    await h.page.evaluate((r) => sessionStorage.setItem('planering_autoreload', JSON.stringify({ objektId: '7469112c-9247-4250-bf32-73d63a76e284', korvyActive: true, korvyForceRoll: r, ts: Date.now() })), roll);
    await h.page.reload({ waitUntil: 'domcontentloaded' });
    await h.page.waitForFunction(() => window.__gm && window.__gm(), null, { timeout: R.T(60000) });
    await startFardig(h);
    await R.lugn(h, 2500);
    await steg('aterstall');
  },

  /** Dra kartan, zooma med hjulet/nyp, Centrera. */
  async panorera(h, steg) {
    const c = await h.page.evaluate(() => { const r = window.__gm().getContainer().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await R.dra(h, c.x, c.y, c.x - 120, c.y + 60);
    await R.lugn(h, 900);
    await steg('dragen');
    if (h.inmatning === 'mus') { await h.page.mouse.move(c.x, c.y); await h.page.mouse.wheel(0, -300); } else await h.page.evaluate(() => window.__gm().zoomTo(window.__gm().getZoom() + 1, { duration: 0 }));
    await R.lugn(h, 900);
    await steg('zoomad');
    if (await R.finns(h, '[data-testid="centrera-knapp"], button[aria-label="Centrera på min position"]')) {
      await R.tryckSel(h, '[data-testid="centrera-knapp"], button[aria-label="Centrera på min position"]');
      await R.sov(1500);
      await R.lugn(h, 1500);
      await steg('centrerad');
    }
  },

  /** Maskinens position: riktig geolocation (GPS-lägena) eller "Flytta mig hit" (testlägena). */
  async position(h, steg) {
    if (GPSLAGE(h)) {
      for (let i = 0; i < GPS_VAG.length; i++) { await R.gps(h, GPS_VAG[i][0], GPS_VAG[i][1]); await R.gpsFram(h, GPS_VAG[i][0], GPS_VAG[i][1]); await R.lugn(h, 900); if (i % 2 === 1) await steg('gps-' + (i + 1)); }
      await steg('gps-klar');
    } else if (TESTLAGE(h) && (await R.finns(h, '[data-testid="test-flytta-mig"]'))) {
      // markeringar till tidslinjen (rigg.mjs TIDSLINJE): när trycken gjordes, så att man kan mäta hur lång tid det tar till Lossa-knappen syns
      const mark = (n) => h.page.evaluate((x) => { if (window.__tl && window.__tl.mark) window.__tl.mark(x); }, n).catch(() => {});
      await mark('tryck-flytta-mig');
      await R.tryckSel(h, '[data-testid="test-flytta-mig"]');
      // Testpositionen hålls färsk utifrån (rigg.mjs hallTestPosition): på en långsam körare släpar appens egen omsändning (var 3:e s) så att fixen blir äldre än 10 s
      // och Lossa försvinner strax före bilden. Scenariot väntar INTE på Lossa — det skulle dölja ett riktigt fel.
      let stoppa = () => {};
      try {
        for (let k = 0; k < FLYTT_PUNKTER.length; k++) {
          const i = 1 + 2 * k, [lat, lng] = FLYTT_PUNKTER[k];
          await mark('tryck-' + i); const q = await R.tryckPaKarta(h, lng, lat);
          // klicket måste ligga i vyn, annars flyttas ingenting (touch vid flytt-5 förr): det syns i tidslinjen i stället för att tyst ge samma läge som förra steget
          const vy = h.page.viewportSize();
          if (!(vy && q.x >= 0 && q.y >= 0 && q.x <= vy.width && q.y <= vy.height)) await mark('tryck-' + i + '-UTANFOR-VYN');
          stoppa(); stoppa = R.hallTestPosition(h, lng, lat);
          await R.lugn(h, 1200); await R.friskaTestPosition(h); await R.lugn(h, 400);
          await mark('bild-' + i); await steg('flytt-' + i);
        }
      } finally { stoppa(); }
    } else await steg('ingen-position');
  },

  /**
   * Rita/Mät (steg 4J): + › Alla › Rita & mät › Mät sträcka → tre punkter → ↩ → Klar → Avbryt, sedan Mät yta stängd på första punkten och "ett läge i taget"
   * (Mät sträcka under pågående Mät yta). Varje steg tar en ögonblicksbild av figurraden (figur-list) och mätlagret (measure-source) — det är det 4J flyttar.
   */
  async mat(h, steg) {
    // I körvyn (maskin/skordare) öppnar appen "Hela trakten" av sig själv över kartan och plusknappen: läs den ("Börja köra") innan något annat
    await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });
    const oppnaMat = async (testid) => {
      await stangAllt(h);
      await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
      await R.lugn(h, 900);
      // Bred skärm: panelen öppnas direkt. Telefon/maskin: dockan med "Alla" först.
      if (!(await R.finns(h, '[data-testid="plus-ark-flik-rita"]'))) {
        await vantaNagon(h, ['text="Alla"', '[data-testid="plus-ark-flik-rita"]']);
        if (!(await R.finns(h, '[data-testid="plus-ark-flik-rita"]')) && (await R.finns(h, 'text="Alla"'))) { await R.tryckText(h, 'Alla'); await R.lugn(h, 900); }
      }
      await R.tryckSel(h, '[data-testid="plus-ark-flik-rita"]', { timeout: R.T(8000) }).catch(() => {});
      await R.lugn(h, 700);
      // ett halvt ark på telefon rymmer inte alla rutor: rulla rutan i bild innan trycket (Playwright räknar en ruta utanför skärmen som synlig)
      await h.page.locator(`[data-testid="${testid}"]`).first().scrollIntoViewIfNeeded({ timeout: R.T(5000) }).catch(() => {});
      await R.lugn(h, 500);
      await R.tryckSel(h, `[data-testid="${testid}"]`, { timeout: R.T(8000) }).catch(() => {});
      await vantaNagon(h, ['[data-testid="figur-list"]'], 8000);
      await R.lugn(h, 1200);
    };
    const mitt = async () => h.page.evaluate(() => { const c = window.__gm().getCenter(); return [c.lng, c.lat]; });
    const punkt = async (dx, dy) => { const [lng, lat] = await mitt(); await R.tryckPaKarta(h, lng + dx, lat + dy); await R.lugn(h, 900); };

    await oppnaMat('plus-rita-strackan');
    await steg('mat-start');
    await punkt(0.0004, 0.0002); await punkt(0.0009, -0.0001); await punkt(0.0013, 0.0003);
    await steg('mat-3-punkter');
    if (await R.finns(h, '[data-testid="figur-angra"]')) { await R.tryckSel(h, '[data-testid="figur-angra"]'); await R.lugn(h, 900); }
    await steg('mat-angrad');
    await punkt(0.0013, 0.0003);
    if (await R.finns(h, '[data-testid="figur-klar"]')) { await R.tryckSel(h, '[data-testid="figur-klar"]'); await R.lugn(h, 900); }
    await steg('mat-klar');
    if (await R.finns(h, '[data-testid="figur-angra"]')) { await R.tryckSel(h, '[data-testid="figur-angra"]'); await R.lugn(h, 900); }
    await steg('mat-oppnad-igen');
    if (await R.finns(h, '[data-testid="figur-kasta"]')) { await R.tryckSel(h, '[data-testid="figur-kasta"]'); await R.lugn(h, 900); }
    await steg('mat-avbruten');

    await oppnaMat('plus-rita-matyta');
    // tre hörn, samma mitt som ovan; ett tryck på första hörnet stänger och låser ytan
    const [lng0, lat0] = await mitt();
    const hornen = [[0.0004, 0.0004], [0.0010, 0.0004], [0.0007, -0.0003]];
    for (const [dx, dy] of hornen) { await R.tryckPaKarta(h, lng0 + dx, lat0 + dy); await R.lugn(h, 900); }
    await steg('yta-3-hornen');
    await R.tryckPaKarta(h, lng0 + hornen[0][0], lat0 + hornen[0][1]); await R.lugn(h, 1200);
    await steg('yta-stangd');

    // ETT LÄGE I TAGET: Mät sträcka under pågående mätning startar om figuren med tom mätning
    if (await R.finns(h, '[data-testid="figur-angra"]')) { await R.tryckSel(h, '[data-testid="figur-angra"]'); await R.lugn(h, 900); }
    await oppnaMat('plus-rita-strackan');
    await steg('mat-byte');
    if (await R.finns(h, '[data-testid="figur-kasta"]')) { await R.tryckSel(h, '[data-testid="figur-kasta"]'); await R.lugn(h, 900); }
    await steg('mat-avslutad');
  },

  /**
   * Plusmenyn och lagerpanelen (steg 4L): + › Alla › Lager (bakgrund byts, ett överlägg tänds och släcks), sedan Rita & mät › Nytt område och Körordning (listan nertill, avbryt).
   * Varje steg tar en ögonblicksbild (kartans lager/källor, DOM i panelen) — det är det 4L flyttar (byggLager/byggRita/dockan/trycktPlusPost).
   */
  async plusmeny(h, steg) {
    await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });
    const oppna = async (flik) => {
      await stangAlltSnabb(h);
      await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
      await R.lugn(h, 900);
      if (!(await R.finns(h, `[data-testid="plus-ark-flik-${flik}"]`))) {
        await vantaNagon(h, ['text="Alla"', `[data-testid="plus-ark-flik-${flik}"]`]);
        if (!(await R.finns(h, `[data-testid="plus-ark-flik-${flik}"]`)) && (await R.finns(h, 'text="Alla"'))) { await R.tryckText(h, 'Alla'); await R.lugn(h, 900); }
      }
      // fliken är vald när panelens innehåll har data-flik = fliken: ett tryck som faller medan panelen glider görs om
      const arVald = () => h.page.evaluate((f) => document.querySelector('[data-testid="plus-ark-innehall"]')?.getAttribute('data-flik') === f, flik);
      for (let f = 0; f < 4 && !(await arVald()); f++) {
        await R.tryckSel(h, `[data-testid="plus-ark-flik-${flik}"]`, { timeout: R.T(8000) }).catch(() => {});
        const t0 = Date.now();
        while (Date.now() - t0 < R.T(4000) && !(await arVald())) await R.sov(250);
      }
      await R.lugn(h, 700);
      // Panelen måste faktiskt vara öppen på rätt flik: annars tas steget med stängd panel och resten av scenariot hamnar ett steg fel (planering mus 2026-12-27) — ett högljutt riggfel i stället
      if (!(await arVald())) throw new Error(`plusmeny: panelen blev inte öppen på fliken ${flik}`);
    };
    // Panelens innehåll är ~6 600 px högt: rulla raden i bild INNE i sidan (scrollIntoViewIfNeeded räckte inte) och vänta tills raden faktiskt ändrat sig
    // (data-pa 0/1 för en av/på-rad). Ett tryck som faller medan panelen glider görs om — annars hamnar resten av scenariot ett steg fel.
    const rulla = (sel) => h.page.evaluate((q) => {
      const e = document.querySelector(q); const c = document.querySelector('[data-testid="plus-ark-innehall"]');
      if (!e || !c) return false;
      const r = e.getBoundingClientRect(); const cr = c.getBoundingClientRect();
      c.scrollTop += r.top - cr.top - cr.height / 2 + r.height / 2;
      return true;
    }, sel);
    // Trycket görs EN gång per rad (en av/på-rad får aldrig klickas om: på en långsam körare tar en ritning minuter, och ett omtryck blir då en dubbeltoggel).
    // Efter trycket väntas länge på att data-pa ändrats. Bara om raden inte gick att trycka alls (saknas) hoppas steget över.
    const rad = async (sel, { vantaAndring = true } = {}) => {
      // En rad som saknas får aldrig hoppas över tyst (planering mus 2026-12-27: FÖRE hoppade över överlägget och Körordning, EFTER Nytt område → varje steg efter hamnade fel).
      // Raden väntas in; saknas den ändå är det ett riggfel med namn, inte ett steg som uteblir.
      if (!(await R.finns(h, sel))) {
        const t0 = Date.now();
        while (Date.now() - t0 < R.T(30000) && !(await R.finns(h, sel))) await R.sov(500);
        if (!(await R.finns(h, sel))) throw new Error(`plusmeny: raden ${sel} finns inte`);
      }
      const fore = await h.page.evaluate((q) => document.querySelector(q)?.getAttribute('data-pa') ?? null, sel);
      await rulla(sel);
      await R.lugn(h, 500);
      // Ett tryck som aldrig skickades (raden hann inte bli synlig inom tidsgränsen, tryckSel kastar FÖRE klicket) görs om — aldrig ett tryck som redan skickats.
      // Förut svaljdes felet tyst, och ett tappat klick gav en skillnad som inte fanns i appen (lokalt 2026-12-27: EFTER tappade OSM-klicket).
      let skickat = false;
      for (let f = 0; f < 4 && !skickat; f++) { try { await R.tryckSel(h, sel, { timeout: R.T(15000) }); skickat = true; } catch { await rulla(sel); await R.sov(1000); } }
      if (!skickat) throw new Error(`plusmeny: kunde inte trycka på ${sel}`);
      if (fore !== null && vantaAndring) {
        const t0 = Date.now();
        let nu = fore;
        while (Date.now() - t0 < R.T(30000) && nu === fore) { await R.sov(500); nu = await h.page.evaluate((q) => document.querySelector(q)?.getAttribute('data-pa') ?? null, sel); }
      }
      await R.lugn(h, 1500);
      return true;
    };
    // Listan nertill ("Nytt område") stängs med sin Avbryt tills den är borta
    const stangListan = async (sel, avbryt) => {
      for (let f = 0; f < 4 && (await R.finns(h, sel)); f++) {
        await h.page.evaluate((q) => document.querySelector(q)?.click(), avbryt);
        const t0 = Date.now();
        while (Date.now() - t0 < R.T(4000) && (await R.finns(h, sel))) await R.sov(250);
      }
      await R.lugn(h, 800);
    };

    await oppna('lager');
    await steg('lager-oppet');
    await rad('[data-testid="plus-lager-bakgrundskarta-osm"]');
    await steg('lager-bakgrund-osm');
    await rad('[data-testid="plus-lager-bakgrundskarta-satellite"]');
    await steg('lager-bakgrund-flygfoto');
    await rad('[data-testid="plus-lager-overlay-sks_markfuktighet"]');
    await steg('lager-overlagg-pa');
    await rad('[data-testid="plus-lager-overlay-sks_markfuktighet"]');
    await steg('lager-overlagg-av');

    await oppna('rita');
    await steg('rita-oppet');
    if (await rad('[data-testid="plus-rita-omrade"]')) {
      await steg('rita-omrade-list');
      await stangListan('[data-testid="omrade-list"]', '[data-testid="omrade-avbryt"]');
      await steg('rita-omrade-avbrutet');
    }
    await oppna('rita');
    if (await rad('[data-testid="plus-rita-korordning"]')) {
      await steg('rita-korordning');
      for (let f = 0; f < 4 && (await R.finns(h, '[data-testid="kor-klar"]')); f++) {
        await h.page.evaluate(() => document.querySelector('[data-testid="kor-klar"]')?.click());
        await R.sov(1500);
      }
      await R.lugn(h, 800);
      await steg('rita-korordning-klar');
    }
    await stangAlltSnabb(h);
    await R.lugn(h, 600);
    await steg('plusmeny-slut');
  },

  /**
   * Placera/ångra/radera (steg 4K-1): + › Alla › Varning → tryck på kartan (symbolen sätts) → tryck på symbolen (kortet) → Ta bort ("Symbol borttagen · Ångra") → Ångra
   * (symbolen tillbaka) → Ta bort igen och låt Ångra-raden gå ut. Varje steg tar en ögonblicksbild av markers-source (symbolerna) och kvittoraden — det 4K-1 flyttar.
   */
  async placera(h, steg) {
    await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });
    await stangAllt(h);
    await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
    await R.lugn(h, 900);
    if (!(await R.finns(h, '[data-testid="plus-ark-flik-rita"]'))) {
      await vantaNagon(h, ['text="Alla"', '[data-testid="plus-ark-flik-rita"]']);
      if (!(await R.finns(h, '[data-testid="plus-ark-flik-rita"]')) && (await R.finns(h, 'text="Alla"'))) { await R.tryckText(h, 'Alla'); await R.lugn(h, 900); }
    }
    if (await R.finns(h, '[data-testid="plus-ark-flik-symboler"]')) { await R.tryckSel(h, '[data-testid="plus-ark-flik-symboler"]').catch(() => {}); await R.lugn(h, 600); }
    const sym = '[data-testid="plus-alla-symbol:warning"]';
    // rulla panelens innehåll så att symbolen syns (scrollIntoViewIfNeeded räckte inte: knappen låg kvar 240 px under skärmkanten i en rullande panel)
    await h.page.evaluate((q) => {
      const e = document.querySelector(q); const c = document.querySelector('[data-testid="plus-ark-innehall"]');
      if (!e || !c) return;
      const r = e.getBoundingClientRect(); const cr = c.getBoundingClientRect();
      c.scrollTop += r.top - cr.top - cr.height / 2 + r.height / 2;
    }, sym);
    await R.lugn(h, 800);
    // ett tryck kan falla medan panelen glider: tryck tills listen "Tryck där … ska stå" syns
    // (trycks bara om panelen fortfarande är öppen — ett andra tryck på samma skärmplats efter att panelen stängts skulle sätta en symbol på kartan)
    for (let f = 0; f < 4 && !(await R.finns(h, 'text=/Tryck där/')) && (await R.finns(h, '[data-testid="plus-alla-panel"]')); f++) {
      await R.tryckSel(h, sym, { timeout: R.T(8000) }).catch(() => {});
      if (await vantaNagon(h, ['text=/Tryck där/'], 4000)) break;
    }
    await vantaNagon(h, ['text=/Tryck där/'], 4000);
    await R.lugn(h, 1200);
    await steg('placera-valt');
    const [lng, lat] = await h.page.evaluate(() => { const c = window.__gm().getCenter(); return [c.lng + 0.0003, c.lat + 0.0002]; });
    await lasRiskkort(h);
    await R.tryckPaKarta(h, lng, lat);
    await R.lugn(h, 1500);
    await lasRiskkort(h);
    await steg('placerad');
    // tryck på symbolen → markeringskortet
    await lasRiskkort(h);
    await R.tryckPaKarta(h, lng, lat);
    await vantaNagon(h, ['[data-testid="marker-kort-ta-bort"]'], 15000);
    await R.lugn(h, 900);
    await steg('placera-kort');
    // Ta bort → raden "Symbol borttagen · Ångra" står i 5 s, och på en långsam körare tar varje Playwright-anrop flera sekunder: både Ta bort och Ångra trycks därför
    // inne i sidan (samma onClick som ett tryck), utan att rigg-anrop ligger emellan.
    await h.page.evaluate(() => new Promise((klar) => {
      const t0 = performance.now();
      const tryck = (sel) => { const e = document.querySelector(sel); if (e) { e.click(); return true; } return false; };
      if (!tryck('[data-testid="marker-kort-ta-bort"]')) { klar(false); return; }
      const iv = setInterval(() => { if (tryck('[data-testid="korvy-kvitto-angra"]') || performance.now() - t0 > 8000) { clearInterval(iv); klar(true); } }, 30);
    }));
    await R.lugn(h, 1500);
    await steg('angrad');
    // igen, och låt Ångra-raden gå ut (BORTTAGEN_MS = 5 s): ögonblicksbilden tas först när raden är borta
    await lasRiskkort(h);
    await R.tryckPaKarta(h, lng, lat);
    await vantaNagon(h, ['[data-testid="marker-kort-ta-bort"]'], 15000);
    await R.lugn(h, 900);
    if (await R.finns(h, '[data-testid="marker-kort-ta-bort"]')) await R.tryckSel(h, '[data-testid="marker-kort-ta-bort"]');
    { const t0 = Date.now(); while (Date.now() - t0 < R.T(20000) && ((await R.finns(h, '[data-testid="korvy-kvitto"]')) || Date.now() - t0 < R.T(2000))) await R.sov(300); }
    await R.lugn(h, 1500);
    await steg('borta');
  },
  /** Riggens egenkontroll av tidsgränsen (ingår inte i ORDNING): ett scenario som aldrig tar ett steg ska ge ett namngivet scenariofel, inte hänga. */
  async hang() { await new Promise(() => {}); },
  /**
   * Kartkorten (steg 4K-2): trakt-kortet (Vidas hänsynsyta, avlägg, RAÄ-punkt) och markeringsmenyn (egen symbol, linje, zon) öppnas ur alla ingångar som finns i läget:
   * tryck på kartan, Hela trakten (maskinlägena: ⓘ › Visa hela trakten › en rad) och Om trakten (planeringsvyn: ⓘ › På trakten › typ › objekt).
   * Varje steg tar en ögonblicksbild (DOM med kortets knappar, adress, skrivningar) — det är kortens JSX det här flyttar.
   */
  async kort(h, steg) {
    await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });
    const kortSyns = () => vantaNagon(h, ['[data-testid="kartkort-stang"]', '[data-testid="trakt-kort"]', '[data-testid="marker-kort"]'], 6000);
    // en punkt INNE i första featuren som passar (polygon: medelpunkt av ringen, annars hörn mot medelpunkt; punkt/linje: punkten/mittpunkten av första segmentet)
    const hitta = (kalla, filter) => h.page.evaluate(([k, f]) => {
      const feats = window.__gm().getStyle().sources[k]?.data?.features || [];
      const inne = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
      const test = new Function('p', 'g', `return (${f})`);
      for (const ft of feats) {
        if (!test(ft.properties || {}, ft.geometry)) continue;
        const g = ft.geometry;
        if (g.type === 'Point') return g.coordinates;
        if (g.type === 'LineString') { const a = g.coordinates[0], b = g.coordinates[Math.min(1, g.coordinates.length - 1)]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
        const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
        if (!ring) continue;
        const mx = ring.reduce((a, c) => a + c[0], 0) / ring.length, my = ring.reduce((a, c) => a + c[1], 0) / ring.length;
        if (inne(ring, mx, my)) return [mx, my];
        for (const v of ring) for (const t of [0.5, 0.3, 0.7]) { const x = v[0] + (mx - v[0]) * t, y = v[1] + (my - v[1]) * t; if (inne(ring, x, y)) return [x, y]; }
        // smala och böjda ytor (hänsynsremsor): ett rutnät över ringens ruta, den punkt som ligger innanför och längst från kanten av ringens hörn
        const xs = ring.map((c) => c[0]), ys = ring.map((c) => c[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        let basta = null, bastaAv = -1;
        for (let a = 1; a < 20; a++) for (let b = 1; b < 20; b++) {
          const x = x0 + ((x1 - x0) * a) / 20, y = y0 + ((y1 - y0) * b) / 20;
          if (!inne(ring, x, y)) continue;
          const av = Math.min(...ring.map((c) => Math.hypot(c[0] - x, c[1] - y)));
          if (av > bastaAv) { bastaAv = av; basta = [x, y]; }
        }
        if (basta) return basta;
      }
      return null;
    }, [kalla, filter]);
    const sp = (t) => { if (process.env.GOLDEN_LOGG) console.error('     · ' + t); };
    const tryckKort = async (namn, kalla, filter, zoom = 17.4) => {
      sp(namn + ' hitta');
      // Vidas geometri läses asynkront: vänta in att källan har features innan "saknas" avgörs (första tryckningen kom annars före datan)
      let pkt = await hitta(kalla, filter);
      for (let t0 = Date.now(); !pkt && Date.now() - t0 < R.T(12000); ) { await R.sov(1000); pkt = await hitta(kalla, filter); }
      if (!pkt) { await steg(namn + '-saknas'); return; }
      sp(namn + ' stäng'); await stangAlltSnabb(h);
      sp(namn + ' flytta'); await h.page.evaluate(([a, b, z]) => window.__gm().jumpTo({ center: [a, b], zoom: z }), [pkt[0], pkt[1], zoom]);
      sp(namn + ' lugn'); await R.lugn(h, 1400);
      await lasRiskkort(h);
      sp(namn + ' tryck'); await R.tryckPaKarta(h, pkt[0], pkt[1]);
      sp(namn + ' vänta kort'); await kortSyns();
      await R.lugn(h, 1200);
      sp(namn + ' bild'); await steg(namn);
      sp(namn + ' stäng'); await stangAlltSnabb(h);
      await R.lugn(h, 600);
    };
    // 1. tryck på kartan: Vidas ytor och punkter (trakt-kortet) och egna markeringar (markeringsmenyn)
    await tryckKort('kort-hansyn', 'trakt-geo-source', `p._lager === 'L_TILLAGGSYTOR'`);
    await tryckKort('kort-avlagg', 'trakt-geo-source', `p._lager === 'L_TILLAGGSPUNKTER' && /avlägg/i.test(p.FLBESKR || '')`);
    await tryckKort('kort-raa', 'trakt-geo-source', `p._lager === 'L_RAA_POINT_101'`);
    await tryckKort('kort-symbol', 'markers-source', `g.type === 'Point'`);
    await tryckKort('kort-linje', 'lines-source', `g.type === 'LineString'`);
    await tryckKort('kort-zon', 'zones-source', `g.type === 'Polygon' || g.type === 'MultiPolygon'`);

    await stangAlltSnabb(h);
    await R.lugn(h, 600);
    await steg('kort-slut');
  },
  /**
   * 4N-3a (mätning): kör PLANERARENS gränssnitt så att täckningen (GOLDEN_TACKNING) får se det — objektlistan, ⓘ-kortets alla rader och undervyer, Klar med trakten?,
   * Rita & mät-verktygen och trakt-kortets Justera gräns / Redigera hörn. Ingår INTE i ORDNING (körs bara uttryckligen, för mätningen); ger inga jämförelsebilder
   * (bara ett par steg) — poängen är vilka rader i appen som körs. Varje åtgärd är bästa möjliga och kastar aldrig: samma scenario körs i maskinlägena, där knapparna
   * saknas, och då händer inget (det är just det som mäts). Kör helst med mocken startad med MOCK_OBJEKT_STATUS=planerad (då finns Klar med trakten?).
   */
  async planera(h, steg) {
    const klick = (sel) => h.page.evaluate((q) => { const e = document.querySelector(q); if (e) { e.click(); return true; } return false; }, sel).catch(() => false);
    const klickText = (t, inom = 'body') => h.page.evaluate(([txt, rot]) => {
      const r = document.querySelector(rot) || document.body;
      const el = [...r.querySelectorAll('button,[role="button"],a')].find((e) => e.offsetParent !== null && (e.innerText || '').trim().split('\n')[0].trim() === txt);
      if (el) { el.click(); return true; } return false;
    }, [t, inom]).catch(() => false);
    const vanta = (ms) => R.sov(R.T(ms));
    const ids = (re) => h.page.evaluate((src) => { const r = new RegExp(src); return [...new Set([...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')))].filter((x) => r.test(x)); }, re.source).catch(() => []);
    const omladda = async () => { await h.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); await R.vantaKarta(h).catch(() => {}); await hanteraOversikt(h, { ms: 8000, lugnMs: 2000 }).catch(() => {}); await vanta(1500); };
    let nr = 0;
    const tryck = async (f) => { const n = ++nr; const t0 = Date.now(); try { await f(); } catch (e) { process.stderr.write(`   planera: åtgärd ${n} föll: ${String(e.message || e).split('\n')[0].slice(0, 120)}\n`); } process.stderr.write(`   planera: åtgärd ${n} klar efter ${Math.round((Date.now() - t0) / 1000)} s\n`); };
    const oppnaInfo = async () => { await tryck(() => stangAlltSnabb(h)); await klick('[data-testid="objektinfo-knapp"]'); await vanta(1800); };

    // 1. objektlistan
    await tryck(async () => {
      await klick('[data-testid="objekt-pill"]'); await vanta(2200);
      await tryck(() => stangAlltSnabb(h));
      await klick('[data-testid="objekt-pill"]'); await vanta(1800);
      await klickText('Avslutade'); await vanta(1200);
      await klick('[data-testid="objekt-lista-stang"]'); await vanta(1000);
    });
    await steg('lista');

    // 2. ⓘ-kortets rader och deras undervyer: varje rad öppnas, de knappar som syns i undervyn trycks (utom de som öppnar andra fönster), sedan tillbaka
    const RADER = ['kort-mer', 'kort-pa-trakten', 'kort-vad-betyder-kartan', 'kort-cert', 'kort-vagdata', 'kort-markagare', 'kort-skotarlank-rad', 'kort-planerare-risker-rad', 'kort-larm'];
    for (const rad of RADER) {
      await tryck(async () => {
        await oppnaInfo();
        if (!(await klick(`[data-testid="${rad}"]`))) return;
        await vanta(1800);
        const under = await ids(/^(om-typ|om-post|mer-|kort-besok-(sms|lank|logg)|skotarlank-(av-pa|lage)|klar-|risker-|larm-)/);
        for (const id of under.slice(0, 5)) {
          if (/-(sida|visa|kopiera)$/.test(id)) continue;
          await klick(`[data-testid="${id}"]`); await vanta(1100);
          await klick('[data-testid="info-tillbaka"]'); await vanta(700);
          if (!(await R.finns(h, '[data-testid="objekt-info"]'))) await klick('[data-testid="objektinfo-knapp"]');
          await vanta(500);
          await klick(`[data-testid="${rad}"]`); await vanta(1200);
        }
      });
    }
    await steg('info-rader');

    // 3. Klar med trakten?: raden, Gå igenom, och de svar/steg som erbjuds
    await tryck(async () => {
      await omladda(); await oppnaInfo();
      if (!(await klick('[data-testid="kort-klar-rad"]'))) return;
      await vanta(1800);
      await klickText('Gå igenom'); await vanta(1500);
      for (let i = 0; i < 12; i++) {
        let tryckt = false;
        for (const t of ['Ja', 'Hoppa över', 'Nästa', 'Placera på kartan', 'Rita basväg', 'Bekräfta', 'Stämmer', 'Klar']) { if (await klickText(t)) { tryckt = true; await vanta(1100); break; } }
        if (!tryckt) break;
      }
      await klick('[data-testid="info-tillbaka"]'); await vanta(700);
    });
    await steg('klar-trakten');

    // 4. Rita & mät: varje ruta, några tryck på kartan, och stäng listan/läget
    const oppnaRita = async () => {
      await tryck(() => stangAlltSnabb(h));
      await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
      await R.lugn(h, 700);
      if (!(await R.finns(h, '[data-testid="plus-ark-flik-rita"]'))) { await vantaNagon(h, ['text="Alla"', '[data-testid="plus-ark-flik-rita"]']); if (await R.finns(h, 'text="Alla"')) { await R.tryckText(h, 'Alla').catch(() => {}); await R.lugn(h, 700); } }
      await R.tryckSel(h, '[data-testid="plus-ark-flik-rita"]', { timeout: R.T(6000) }).catch(() => {});
      await R.lugn(h, 600);
    };
    const mitt = () => h.page.evaluate(() => { const c = window.__gm().getCenter(); return [c.lng, c.lat]; });
    for (const rutan of ['plus-rita-linje', 'plus-rita-yta', 'plus-rita-omrade', 'plus-rita-pilar', 'plus-rita-stickvagar', 'plus-rita-redigera', 'plus-rita-korordning', 'plus-rita-strackan', 'plus-rita-matyta']) {
      await tryck(async () => {
        await oppnaRita();
        const fore = new Set(await ids(/./));
        await h.page.evaluate((q) => { const e = document.querySelector(`[data-testid="${q}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.click(); } }, rutan);
        await vanta(1500);
        const nya = (await ids(/./)).filter((x) => !fore.has(x));
        // en typlista (linje, yta, pilar): tryck första alternativet som dyker upp
        const val = nya.find((x) => /(linje|yta|zon|pil|typ|basvag|stickvag)/i.test(x) && !/list$|stang|avbryt|kasta/.test(x));
        if (val) { await klick(`[data-testid="${val}"]`); await vanta(1200); }
        await klick('[data-testid="basvag-steg-rita-starta"]'); await vanta(800);
        const [lng, lat] = await mitt();
        for (const [dx, dy] of [[0.0004, 0.0002], [0.0009, -0.0001], [0.0012, 0.0004]]) { await R.tryckPaKarta(h, lng + dx, lat + dy).catch(() => {}); await vanta(700); }
        for (const q of ['[data-testid$="-klar"]', '[data-testid$="-avbryt"]', '[data-testid$="-kasta"]', '[data-testid="figur-angra"]']) { await klick(q); await vanta(500); }
      });
    }
    await tryck(() => stangAlltSnabb(h));
    await steg('rita');

    // 5. trakt-kortet: Justera gräns och Redigera hörn
    await tryck(async () => {
      await omladda();
      const pkt = await h.page.evaluate(() => {
        const feats = window.__gm().getStyle().sources['trakt-geo-source']?.data?.features || [];
        const inne = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
        for (const ft of feats) {
          if (ft.properties?._lager !== 'L_TRAKTDEL') continue;
          const g = ft.geometry; const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null; if (!ring) continue;
          const xs = ring.map((c) => c[0]), ys = ring.map((c) => c[1]);
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          for (let a = 1; a < 20; a++) for (let b = 1; b < 20; b++) { const x = x0 + ((x1 - x0) * a) / 20, y = y0 + ((y1 - y0) * b) / 20; if (inne(ring, x, y)) return [x, y]; }
        }
        return null;
      });
      if (!pkt) return;
      await h.page.evaluate(([a, b]) => window.__gm().jumpTo({ center: [a, b], zoom: 16.4 }), pkt); await R.lugn(h, 1400);
      await R.tryckPaKarta(h, pkt[0], pkt[1]); await vantaNagon(h, ['[data-testid="trakt-kort"]', '[data-testid="kartkort-stang"]'], 6000); await vanta(1200);
      for (const t of ['Justera gräns', 'Redigera hörn', 'Ångra', 'Avbryt', 'Klar', 'Spara', 'Beräkna volym']) { if (await klickText(t)) await vanta(1400); }
    });
    await tryck(() => stangAlltSnabb(h));
    await steg('trakt-kort');
  },

  /** ⓘ-kortets propvägg (steg 4M): kortet, Mer, Klar med trakten? och tillbaka — samma vägar i planeringen och maskinläget (Hela trakten och Om trakten täcks av kortlista). */
  async info4m(h, steg) {
    const oppnaInfo = async () => { await stangAllt(h); await tryckTills(h, '[data-testid="objektinfo-knapp"]', '[data-testid="objekt-info"]'); await friskPosition(h); await R.lugn(h, 1200); };
    const tillbaka = async () => {
      if (await R.finns(h, '[data-testid="info-tillbaka"]')) await R.tryckSel(h, '[data-testid="info-tillbaka"]', { timeout: R.T(5000) }).catch(() => {});
      await R.lugn(h, 900);
    };
    await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });   // maskinläget: "Hela trakten" läses och stängs först (appens egen regel)
    await oppnaInfo();
    // MASKINLÄGET: ⓘ öppnar alltid Hela trakten; kortet nås via "Mer om trakten". Planeringen: ⓘ visar kortet direkt.
    if (await R.finns(h, '[data-testid="oversikt-rulla"]')) {
      await vantaOversiktStilla(h); await steg('4m-hela');
      if (await R.finns(h, '[data-testid="oversikt-mer"]')) {
        await h.page.locator('[data-testid="oversikt-mer"]').first().scrollIntoViewIfNeeded().catch(() => {}); await R.lugn(h, 600);
        await R.tryckSel(h, '[data-testid="oversikt-mer"]', { timeout: R.T(5000) }).catch(() => {});
        await vantaNagon(h, ['[data-testid="kort-mer"]', '[data-testid="kort-visa-hela"]'], 6000); await R.lugn(h, 1200);
      }
    }
    await steg('4m-kort');
    for (const [id, namn, vantaPa] of [['kort-mer', '4m-mer', ['[data-testid="mer-innehall"]', '[data-testid="info-titel"]']], ['kort-klar-rad', '4m-klar', ['[data-testid="info-titel"]', '[data-testid="klar-innehall"]']]]) {
      if (!(await R.finns(h, `[data-testid="${id}"]`))) { await steg(namn + '-saknas'); continue; }
      await R.tryckSel(h, `[data-testid="${id}"]`, { timeout: R.T(5000) }).catch(() => {});
      await vantaNagon(h, vantaPa, 6000); await R.lugn(h, 1200);
      await steg(namn);
      await tillbaka();
      if (!(await R.finns(h, '[data-testid="kort-mer"]'))) {
        await oppnaInfo();
        if (await R.finns(h, '[data-testid="oversikt-mer"]')) { await h.page.locator('[data-testid="oversikt-mer"]').first().scrollIntoViewIfNeeded().catch(() => {}); await R.lugn(h, 600); await R.tryckSel(h, '[data-testid="oversikt-mer"]', { timeout: R.T(5000) }).catch(() => {}); await vantaNagon(h, ['[data-testid="kort-mer"]'], 6000); await R.lugn(h, 900); }
      }
      await steg(namn + '-tillbaka');
    }
    await stangAllt(h);
    await R.lugn(h, 600);
    await steg('4m-slut');
  },
  /** Kartkorten via listorna (steg 4K-2): Hela trakten (maskinlägena: ⓘ › Visa hela trakten › en rad › kortet › ‹ Lista) och Om trakten (planeringsvyn: ⓘ › På trakten › typ › objekt). */
  async kortlista(h, steg) {
    await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });
    const kortSyns = () => vantaNagon(h, ['[data-testid="kartkort-stang"]', '[data-testid="trakt-kort"]', '[data-testid="marker-kort"]'], 6000);
    // Hela trakten (förarens ⓘ-kort): en rad öppnar kartkortet, "‹ Lista" går tillbaka
    const oppnaInfo = async () => { await stangAllt(h); await tryckTills(h, '[data-testid="objektinfo-knapp"]', '[data-testid="objekt-info"]'); await R.lugn(h, 1200); };
    if (TESTLAGE(h)) {
      await oppnaInfo();
      if (await R.finns(h, '[data-testid="kort-visa-hela"]')) {
        await R.tryckSel(h, '[data-testid="kort-visa-hela"]'); await vantaNagon(h, ['[data-testid="oversikt-rulla"]'], 8000); await vantaOversiktStilla(h); await steg('hela-oppen');
        const rad = h.page.locator('[data-testid^="oversikt-kart-"]:not([data-testid="oversikt-kart-text"]):not([data-testid="oversikt-kart-foto"])');
        const antal = Math.min(await rad.count(), 2);
        for (let i = 0; i < antal; i++) {
          await rad.nth(i).scrollIntoViewIfNeeded().catch(() => {});
          await rad.nth(i).click({ timeout: R.T(8000) }).catch(() => {});
          await kortSyns(); await R.lugn(h, 1200); await steg('hela-kort-' + i);
          if (await R.finns(h, 'button:has-text("Lista")')) { await R.tryckSel(h, 'button:has-text("Lista")', { timeout: R.T(5000) }).catch(() => {}); await vantaNagon(h, ['[data-testid="oversikt-rulla"]'], 6000); await R.lugn(h, 1000); await steg('hela-tillbaka-' + i); }
        }
      } else await steg('hela-saknas');
    }
    // Om trakten (planeringsvyn): ⓘ › På trakten › en typ › objektet
    if (!TESTLAGE(h)) {
      await oppnaInfo();
      if (await R.finns(h, '[data-testid="kort-pa-trakten"]')) {
        await R.tryckSel(h, '[data-testid="kort-pa-trakten"]'); await vantaNagon(h, ['[data-testid="om-innehall"]'], 8000); await R.lugn(h, 1000); await steg('om-oppen');
        const lista = h.page.locator('[data-testid^="om-typ-"]:not([data-testid="om-typ-text"]):not([data-testid="om-typ-lista"]):not([data-testid="om-typ-tom"])');
        const n = Math.min(await lista.count(), 2);
        for (let i = 0; i < n; i++) {
          await lista.nth(i).scrollIntoViewIfNeeded().catch(() => {});
          await lista.nth(i).click({ timeout: R.T(8000) }).catch(() => {});
          await R.lugn(h, 1000);
          if (await R.finns(h, '[data-testid="om-yta"]')) { await R.tryckSel(h, '[data-testid="om-yta"]', { timeout: R.T(5000) }).catch(() => {}); await kortSyns(); await R.lugn(h, 1000); }
          else if (await R.finns(h, '[data-testid="om-objekt-knapp"]')) { await R.tryckSel(h, '[data-testid="om-objekt-knapp"]', { timeout: R.T(5000) }).catch(() => {}); await R.lugn(h, 1000); }
          await steg('om-objekt-' + i);
          await oppnaInfo();
          if (await R.finns(h, '[data-testid="kort-pa-trakten"]')) { await R.tryckSel(h, '[data-testid="kort-pa-trakten"]'); await vantaNagon(h, ['[data-testid="om-innehall"]'], 8000); await R.lugn(h, 800); } else break;
        }
      } else await steg('om-saknas');
    }
    await stangAllt(h);
    await R.lugn(h, 600);
    await steg('kortlista-slut');
  },

  /**
   * GPS-driven kod i PLANERINGSVYN (4N-3a, omkörning): läge `planeringgps` = /planering utan vald maskin MED riktig geolocation (förare på telefon, planerare ute på trakten).
   * Ingår inte i ORDNING och ger inga jämförelsebilder — körs för täckningsmätningen. Bästa möjliga: ett steg som inte hittar sin knapp loggar och går vidare.
   * Täcker det som en mätning utan geolocation får att se ut som maskin-only: positionen längs vägen, Centrera/kompass, Spåra med GPS (linje och yta), Placera vid maskinen,
   * larmkoordinat "Använd min GPS-position", avverkat-räkningen (kräver skördarens spår) och brandrisk/väder.
   */
  async gpsverktyg(h, steg) {
    const klick = (sel) => h.page.evaluate((q) => { const e = document.querySelector(q); if (e) { e.click(); return true; } return false; }, sel).catch(() => false);
    const klickText = (re) => h.page.evaluate((src) => {
      const r = new RegExp(src, 'i');
      const el = [...document.querySelectorAll('button,[role="button"],[role="radio"],a')].find((e) => e.offsetParent !== null && r.test((e.innerText || e.getAttribute('aria-label') || '').trim()));
      if (el) { el.click(); return true; } return false;
    }, re.source).catch(() => false);
    const vanta = (ms) => R.sov(R.T(ms));
    const ids = (re) => h.page.evaluate((src) => { const r = new RegExp(src); return [...new Set([...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')))].filter((x) => r.test(x)); }, re.source).catch(() => []);
    let nr = 0;
    const tryck = async (f) => { const n = ++nr; const t0 = Date.now(); try { await f(); } catch (e) { process.stderr.write(`   gpsverktyg: åtgärd ${n} föll: ${String(e.message || e).split('\n')[0].slice(0, 120)}\n`); } process.stderr.write(`   gpsverktyg: åtgärd ${n} klar efter ${Math.round((Date.now() - t0) / 1000)} s\n`); };
    const flytta = async (punkter) => { for (const [la, ln] of punkter) { await R.gps(h, la, ln); await R.gpsFram(h, la, ln, 8000, 10); await R.lugn(h, 700); } };
    const oppnaRita = async () => {
      await tryck(() => stangAlltSnabb(h));
      await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
      await R.lugn(h, 700);
      if (!(await R.finns(h, '[data-testid="plus-ark-flik-rita"]'))) { await vantaNagon(h, ['text="Alla"', '[data-testid="plus-ark-flik-rita"]']); if (await R.finns(h, 'text="Alla"')) { await R.tryckText(h, 'Alla').catch(() => {}); await R.lugn(h, 700); } }
      await R.tryckSel(h, '[data-testid="plus-ark-flik-rita"]', { timeout: R.T(6000) }).catch(() => {});
      await R.lugn(h, 600);
    };

    // 1. positionen längs vägen, Centrera efter ett drag, håll in Centrera, kompassraden i lagerpanelen
    await tryck(async () => {
      await hanteraOversikt(h, { ms: 14000, lugnMs: 3000 });
      await flytta(GPS_VAG);
      await steg('gps-framme');
      const c = await h.page.evaluate(() => { const r = window.__gm().getContainer().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await R.dra(h, c.x, c.y, c.x - 140, c.y + 80); await R.lugn(h, 900);
      if (await R.finns(h, '[data-testid="centrera-knapp"]')) {
        const b = await h.page.evaluate(() => { const r = document.querySelector('[data-testid="centrera-knapp"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        await R.hall(h, b.x, b.y, 900); await R.lugn(h, 900);
        await klick('[data-testid="centrera-zoomval-bakgrund"]'); await vanta(500);
        await klick('[data-testid="centrera-knapp"]'); await R.lugn(h, 1200);
      }
      await steg('gps-centrerad');
    });
    await tryck(async () => {
      await oppnaRita();
      await R.tryckSel(h, '[data-testid="plus-ark-flik-lager"]', { timeout: R.T(6000) }).catch(() => {});
      await R.lugn(h, 700);
      for (const id of await ids(/^plus-lager-.*(kompass|gps|plats|position)/i)) { await klick(`[data-testid="${id}"]`); await vanta(900); await klick(`[data-testid="${id}"]`); await vanta(600); }
      await tryck(() => stangAlltSnabb(h));
    });

    // 2. Spåra med GPS: en linje (basväg), sedan en yta; GPS flyttas längs vägen medan spårningen pågår
    for (const vad of ['linje', 'yta']) {
      await tryck(async () => {
        await oppnaRita();
        await klick('[data-testid="plus-rita-gps"]'); await vanta(1500);
        const rader = (await ids(vad === 'linje' ? /^linje-rad-/ : /^yta-spar-/)).filter((x) => !/lista$/.test(x));
        if (rader[0]) { await klick(`[data-testid="${rader[0]}"]`); await vanta(1000); }
        await klick('[data-testid="basvag-steg-spara-starta"]'); await vanta(1500);
        await flytta([GPS_VAG[2], GPS_VAG[3], GPS_VAG[4], GPS_VAG[5], GPS_VAG[0]]);
        await steg('gps-spar-' + vad);
        for (const q of ['[data-testid$="-klar"]', '[data-testid="figur-klar"]']) { await klick(q); await vanta(800); }
        await klickText(/^(Klar|Spara)$/); await vanta(1200);
        await klickText(/^(Avbryt|Stäng)$/); await vanta(600);
      });
    }

    // 3. Placera en symbol "Vid maskinen" och larmkoordinatens "Använd min GPS-position"
    await tryck(async () => {
      await tryck(() => stangAlltSnabb(h));
      await tryckTills(h, 'button[aria-label="Öppna meny"]', ['[data-testid="plus-alla-panel"]', '[data-testid="plus-panel-docka"]', 'text="Alla"']);
      await R.lugn(h, 800);
      const dock = (await ids(/^plus-alla-/)).filter((x) => !/panel|stang|bakgrund/.test(x));
      if (dock[0]) { await klick(`[data-testid="${dock[0]}"]`); await vanta(1200); }
      await klickText(/^Vid maskinen$/); await vanta(1500);
      await klickText(/^(Ångra|Klar|×)$/); await vanta(800);
      await steg('gps-vid-maskinen');
    });
    await tryck(async () => {
      await tryck(() => stangAlltSnabb(h));
      await klick('[data-testid="objektinfo-knapp"]'); await vanta(1800);
      await klick('[data-testid="kort-larm"]'); await vanta(1600);
      await klickText(/Använd min (GPS|position)/); await vanta(5000);
      await klickText(/^(Avbryt|Stäng|Klar)$/); await vanta(800);
      await steg('gps-larm');
    });

    // 4. brandrisk, väder och avverkat i ⓘ med positionen känd
    await tryck(async () => {
      await tryck(() => stangAlltSnabb(h));
      await klick('[data-testid="objektinfo-knapp"]'); await vanta(2500);
      for (const t of [/brand/i, /väder/i, /Avverkat|Produktion/i]) { await klickText(t); await vanta(1200); }
      await steg('gps-info');
    });
    await tryck(() => stangAlltSnabb(h));
  },
};

export const ORDNING = ['start', 'plus', 'symboltryck', 'info', 'panorera', 'position', 'mat', 'placera', 'plusmeny', 'kort', 'kortlista', 'info4m', 'korvystart', 'larm'];   // 'uppstart' körs bara uttryckligen (läge valjmaskin)
