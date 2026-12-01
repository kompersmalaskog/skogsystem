// Markägarrapporten som PDF — det som skickas till markägaren (Martin 2026-10-21).
//
// SAMMA vymodell som sidan (byggRapportVy i vy.ts): varje text och varje tal i PDF:en står också på skärmen, så de
// kan aldrig säga olika saker. Här ritas bara. Ljus A4 (för utskrift och för mejl), samma ordning som sidan: svaret
// först, sedan frågorna, kartan på egen sida. Slutrapporten (2026-12-01) går till virkesköparen inför mötet med
// markägaren: inga kronor och inga volymer.
//
// pdf-lib som Månadsfacit och egenkontrollens A4; laddas dynamiskt så att den inte ligger i sidans bundle.
import type { RapportVy, Stapeldel, VyRad } from './vy';
import type { MarkagarRapport } from './types';
import { TRADSLAG_STIL, tradslagFarg, tradslagLabel } from '@/lib/tradslag';
import { kartLagen, kartText, prickRadie, ROT_FAKTOR } from './karta';
import { FARG } from '@/lib/design/tokens';

type Stam = MarkagarRapport['karta']['stammar'][number];

const A4 = { b: 595.28, h: 841.89 };
const MARG = 48;
const B = A4.b - 2 * MARG;
/** Typsteg i PDF:en: 40 / 17 / 13 / 11. Helvetica-Bold för rubriker och tal, Helvetica för brödtext. */
const STEG = { tal: 40, rubrik: 17, text: 13, micro: 11 };
const RAD_H = 42;
const FOT_Y = A4.h - MARG;
/** Flygfotots upplösning: 2 px per punkt (~144 dpi) — skarpt på skärm och utskrift, en JPEG på några hundra kB. */
const FOTO_PX_PER_PT = 2;

/** Standardfonterna klarar WinAnsi (å ä ö · – …). Minustecken → bindestreck, hårt mellanslag → mellanslag, ²/³ → 2/3 (se nedan), resten utanför → '?'. */
export function sanera(s: string): string {
  return s
    .replace(/−/g, '-')
    // ² och ³ FINNS i WinAnsi och i teckenintervallet nedan, men pdf-lib ritar
    // dem inte med StandardFonts.Helvetica: texten hamnar i filen (pdftotext
    // läser "m³fub") medan glyfen blir ett tomrum på papperet. Uppmätt
    // 2026-11-25 — markägarrapporten har därmed skrivit "1 746 m fub" till
    // markägare sedan den byggdes. Skriv dem som vanliga siffror i stället.
    .replace(/³/g, '3')
    .replace(/²/g, '2')
    .replace(/[  ]/g, ' ')
    .replace(/[^ -ÿ–—‘’“”…]/g, '?');
}

/** "21 oktober 2026". */
export function datumText(iso: string): string {
  const M = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const [ar, manad, dag] = iso.split('-').map(Number);
  return `${dag} ${M[manad - 1] ?? ''} ${ar}`;
}

function hex(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h.trim());
  if (!m) return [0.56, 0.56, 0.58];
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
}

/** EPSG:4326 → EPSG:3857 (Web Mercator), samma projektion som flygfotot från Lantmäteriet och sidans karta. */
export function tillMercator(lng: number, lat: number): [number, number] {
  const x = (lng * 20037508.34) / 180;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [x, (Math.log((1 + sin) / (1 - sin)) / 2) * 20037508.34 / Math.PI];
}

/** Rutan i Web Mercator som kartan visar (minX, minY, maxX, maxY) — flygfotot hämtas för exakt den. */
export type Ruta3857 = [number, number, number, number];

/**
 * Kartans punkter i PDF-koordinater. Projektionen är Web Mercator (lika skala i båda led), passad i en ruta med
 * bredden `b` och högst `maxH`, med 8 % marginal. Rutan fylls alltid i bredd: blir trakten för hög vidgas den i sidled,
 * så att flygfotot (`ruta`) täcker hela rutan utan att förvrängas och prickarna hamnar exakt på fotot.
 */
export function projicera(stammar: Stam[], b: number, maxH: number): { punkter: { x: number; y: number; s: Stam }[]; h: number; ruta: Ruta3857 | null } {
  const med = stammar.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng));
  if (med.length === 0) return { punkter: [], h: 0, ruta: null };
  const xy = med.map(s => tillMercator(s.lng, s.lat));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of xy) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  // En enda stam: ge rutan ~100 m.
  if (maxX - minX < 1) { minX -= 50; maxX += 50; }
  if (maxY - minY < 1) { minY -= 50; maxY += 50; }
  const padX = (maxX - minX) * 0.08, padY = (maxY - minY) * 0.08;
  minX -= padX; maxX += padX; minY -= padY; maxY += padY;
  const h = Math.min(maxH, b * (maxY - minY) / (maxX - minX));
  // Vidga rutan till rutans form (b × h), centrerat.
  const vill = b / h, har = (maxX - minX) / (maxY - minY);
  if (har < vill) { const extra = ((maxY - minY) * vill - (maxX - minX)) / 2; minX -= extra; maxX += extra; }
  else if (har > vill) { const extra = ((maxX - minX) / vill - (maxY - minY)) / 2; minY -= extra; maxY += extra; }
  const sx = b / (maxX - minX), sy = h / (maxY - minY);
  return {
    h,
    ruta: [minX, minY, maxX, maxY],
    punkter: med.map((s, i) => ({ x: (xy[i][0] - minX) * sx, y: (maxY - xy[i][1]) * sy, s })),
  };
}

/** Hämtar flygfotot för rutan som JPEG (bredd och höjd i pixlar). null = gick inte; kartan ritas då utan foto. */
export type HamtaFlygfoto = (ruta: Ruta3857, bredd: number, hojd: number) => Promise<Uint8Array | null>;

/** Hämtar ett foto (hänsynen) som JPEG beskuret till 4:3. null = gick inte; fotot och dess text utelämnas. */
export type HamtaBild = (url: string) => Promise<Uint8Array | null>;

export async function skapaMarkagarPdf(vy: RapportVy, stammar: Stam[], datum: string = new Date().toISOString().slice(0, 10), flygfoto?: HamtaFlygfoto, hamtaBild?: HamtaBild): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  type Farg = ReturnType<typeof rgb>;
  const doc = await PDFDocument.create();
  doc.setTitle(sanera(`Rapport ${vy.namn}`));
  doc.setProducer('Skogsystem');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const fet = await doc.embedFont(StandardFonts.HelveticaBold);
  type Font = typeof normal;

  const c = (h: string) => rgb(...hex(h));
  const F = { text: c('#111111'), sek: c('#6e6e73'), linje: c('#e5e5ea'), kort: c('#f2f2f7'), kant: c('#c7c7cc'), rod: c(FARG.rod), orange: c(FARG.orange) };

  let sida = doc.addPage([A4.b, A4.h]);
  let y = MARG;
  const sidor = [sida];
  const nySida = () => { sida = doc.addPage([A4.b, A4.h]); sidor.push(sida); y = MARG; };
  /** Byter sida om `h` inte ryms ovanför sidfoten. */
  const plats = (h: number) => { if (y + h > FOT_Y - STEG.micro - 16) nySida(); };

  const bredd = (s: string, st: number, f: Font) => f.widthOfTextAtSize(sanera(s), st);
  /** y från sidans överkant; versalernas överkant hamnar vid y. */
  const text = (s: string, x: number, yy: number, st: number, f: Font, farg: Farg) =>
    sida.drawText(sanera(s), { x, y: A4.h - yy - st * 0.76, size: st, font: f, color: farg });
  const hoger = (s: string, xH: number, yy: number, st: number, f: Font, farg: Farg) => text(s, xH - bredd(s, st, f), yy, st, f, farg);
  /** Radbryter på ord. */
  const bryt = (s: string, st: number, f: Font, max: number): string[] => {
    const ut: string[] = [];
    let rad = '';
    for (const ord of s.split(/\s+/).filter(Boolean)) {
      const prov = rad ? `${rad} ${ord}` : ord;
      if (rad && bredd(prov, st, f) > max) { ut.push(rad); rad = ord; } else rad = prov;
    }
    if (rad) ut.push(rad);
    return ut;
  };
  // Kolumnen som ritas i just nu: hela bredden, eller en av två spalter (träden och granarna står bredvid varandra).
  let kx = MARG;
  let kw = B;
  const stycke = (s: string, st: number, f: Font, farg: Farg, radavst = 1.35) => {
    const rader = bryt(s, st, f, kw);
    plats(rader.length * st * radavst);
    for (const r of rader) { text(r, kx, y, st, f, farg); y += st * radavst; }
  };
  const rundRekt = (x: number, yy: number, b: number, h: number, r: number, fyll: Farg, kant?: Farg) => {
    const k = r * 0.5523;
    const d = `M ${r} 0 H ${b - r} C ${b - r + k} 0 ${b} ${r - k} ${b} ${r} V ${h - r} C ${b} ${h - r + k} ${b - r + k} ${h} ${b - r} ${h} H ${r} C ${r - k} ${h} 0 ${h - r + k} 0 ${h - r} V ${r} C 0 ${r - k} ${r - k} 0 ${r} 0 Z`;
    sida.drawSvgPath(d, { x, y: A4.h - yy, color: fyll, borderColor: kant, borderWidth: kant ? 0.5 : 0 });
  };
  const prick = (x: number, yy: number, r: number, fyll: string) =>
    sida.drawCircle({ x, y: A4.h - yy, size: r, color: c(fyll), borderColor: F.kant, borderWidth: 0.5 });

  // ── Huvud: avsändare och mottagare ────────────────────────────────────────
  text('Kompersmåla Skog', MARG, y, STEG.text, fet, F.text);
  hoger(datumText(datum), MARG + B, y, STEG.text, normal, F.sek);
  y += STEG.text + 6;
  if (vy.mottagare) stycke(vy.mottagare, STEG.text, normal, F.sek);
  y += 26;

  // ── Svaret ────────────────────────────────────────────────────────────────
  stycke(vy.huvud, STEG.text, normal, F.sek);
  y += 6;
  text(vy.svar, MARG, y, STEG.tal, fet, F.text);
  y += STEG.tal + 10;
  stycke(vy.underSvar, STEG.rubrik, normal, F.text);
  y += 24;

  // ── Frågorna ──────────────────────────────────────────────────────────────
  const rubrik = (s: string) => { plats(STEG.rubrik + 14 + RAD_H * 2); text(s, kx, y, STEG.rubrik, fet, F.text); y += STEG.rubrik + 12; };
  const stapel = (delar: Stapeldel[]) => {
    const summa = delar.reduce((s, d) => s + Math.max(0, d.andel), 0);
    if (summa <= 0) return;
    const GAP = 2, H = 14;
    const tillgang = kw - GAP * (delar.length - 1);
    let x = kx;
    for (const d of delar) {
      const w = Math.max(3, (Math.max(0, d.andel) / summa) * tillgang);
      rundRekt(x, y, w, H, 3, c(d.farg), F.kant);
      x += w + GAP;
    }
    y += H + 8;
  };
  /** En rad: namn (fet) och förklaring under till vänster, talet och dess undertext till höger, tunn linje mellan raderna. */
  const rader = (lista: VyRad[], medPrick: boolean) => {
    lista.forEach((r, i) => {
      const x0 = kx + (medPrick && r.farg ? 18 : 0);
      // I en smal spalt får namnet och talet inte gå i varandra: texten till vänster bryts före talet.
      const hogerB = Math.max(r.hoger ? bredd(r.hoger, STEG.text, fet) : 0, r.hogerUnder ? bredd(r.hogerUnder, STEG.micro, normal) : 0);
      const vMax = kx + kw - x0 - (hogerB > 0 ? hogerB + 12 : 0);
      const namnR = bryt(r.namn, STEG.text, fet, vMax);
      const underR = r.under ? bryt(r.under, STEG.micro, normal, vMax) : [];
      const hojd = Math.max(RAD_H, 6 + namnR.length * (STEG.text + 3) + underR.length * (STEG.micro + 4) + 6);
      plats(hojd);
      if (medPrick && r.farg) prick(kx + 5, y + 11, 5, r.farg);
      let ty = y + 6;
      for (const t of namnR) { text(t, x0, ty, STEG.text, fet, F.text); ty += STEG.text + 3; }
      ty += 2;
      for (const t of underR) { text(t, x0, ty, STEG.micro, normal, F.sek); ty += STEG.micro + 4; }
      if (r.hoger) hoger(r.hoger, kx + kw, y + 6, STEG.text, fet, F.text);
      if (r.hogerUnder) hoger(r.hogerUnder, kx + kw, y + 6 + STEG.text + 5, STEG.micro, normal, F.sek);
      y += hojd;
      if (i < lista.length - 1) sida.drawLine({ start: { x: x0, y: A4.h - y }, end: { x: kx + kw, y: A4.h - y }, thickness: 0.5, color: F.linje });
    });
  };
  const not = (s: string | null | undefined) => { if (!s) return; y += 6; stycke(s, STEG.micro, normal, F.sek); };

  /** Två avsnitt bredvid varandra (som korten på sidan) — eller ett, i full bredd. */
  const SPALT_GAP = 28;
  const ipar = (vanster: (() => void) | null, hogerDel: (() => void) | null) => {
    const delar2 = [vanster, hogerDel].filter((f): f is () => void => !!f);
    if (delar2.length === 2) {
      kw = (B - SPALT_GAP) / 2;
      const topp = y;
      const forstaSida = sida;
      delar2[0]();
      const sidaVanster = sida, yVanster = y;
      // Bröt vänster spalt sidan börjar höger spalt överst på den nya sidan; annars bredvid.
      if (sida === forstaSida) y = topp; else y = MARG;
      kx = MARG + kw + SPALT_GAP;
      delar2[1]();
      if (sida === sidaVanster) y = Math.max(y, yVanster);
      kx = MARG; kw = B;
      y += 28;
    } else {
      delar2.forEach(f => { f(); y += 28; });
    }
  };

  if (vy.virket) {
    const v = vy.virket;
    rubrik('Vad blev virket?');
    stapel(v.stapel);
    rader(v.rader, true);
    for (const t of v.fakta) { y += 4; stycke(t, STEG.text, normal, F.text); }
    not(v.not);
    y += 28;
  }

  // Avsnitten står två och två, i sidans ordning; ett avsnitt som inte finns lämnar plats åt nästa.
  const avsnitt: Array<() => void> = [];
  if (vy.trad) avsnitt.push(() => {
    rubrik('Vilka träd växte här?');
    stapel(vy.trad!.stapel);
    rader(vy.trad!.rader, true);
  });
  if (vy.grovlek) avsnitt.push(() => {
    const g = vy.grovlek!;
    rubrik('Hur grova var träden?');
    const etikettB = Math.max(...g.rader.map(r => bredd(r.namn, STEG.micro, normal))) + 8;
    const talB = Math.max(...g.rader.map(r => bredd(r.hoger, STEG.micro, fet))) + 8;
    for (const r of g.rader) {
      plats(22);
      text(r.namn, kx, y + 2, STEG.micro, normal, F.sek);
      const max = kw - etikettB - talB;
      rundRekt(kx + etikettB, y + 1, Math.max(2, r.andel * max), 10, 2, F.sek);
      hoger(r.hoger, kx + kw, y + 1, STEG.micro, fet, F.text);
      y += 22;
    }
    not(g.not);
  });
  if (vy.granar) avsnitt.push(() => {
    const g = vy.granar!;
    rubrik('Var granarna friska?');
    if (g.bild) {
      plats(40);
      const gran = c(tradslagFarg('Gran'));
      const lista = [...Array(g.bild.friska).fill(false), ...Array(g.bild.rotade).fill(true)] as boolean[];
      lista.forEach((rotad, i) => {
        const x = kx + i * 28;
        // Samma gran som på sidan (viewBox 40 × 52), skalad till 24 × 31.
        sida.drawSvgPath('M20 2 7 22h7L4 38h32l-10-16h7z', { x, y: A4.h - y, scale: 0.6, color: rotad ? F.kant : gran });
        sida.drawRectangle({ x: x + 10.2, y: A4.h - y - 30, width: 3.6, height: 7.2, color: rotad ? F.orange : F.sek });
      });
      y += 40;
    }
    stycke(g.rubrik, STEG.rubrik, fet, F.text);
    if (g.text) stycke(g.text, STEG.text, normal, F.sek);
    if (g.avkap) { y += 4; stycke(g.avkap, STEG.text, normal, F.text); }
  });
  if (vy.nar) avsnitt.push(() => {
    rubrik('När avverkades skogen?');
    rader(vy.nar!.rader, false);
  });
  if (vy.matning) avsnitt.push(() => {
    rubrik('Mättes virket rätt?');
    rader(vy.matning!.rader, false);
  });
  if (vy.kontakt) avsnitt.push(() => {
    rubrik('Frågor?');
    rader(vy.kontakt!.rader, false);
  });
  for (let i = 0; i < avsnitt.length; i += 2) ipar(avsnitt[i], avsnitt[i + 1] ?? null);

  if (vy.hansyn) {
    const h = vy.hansyn;
    rubrik('Vad sparades i skogen?');
    rader(h.rader, false);
    if (h.foton.length > 0 && hamtaBild) {
      y += 10;
      const per = 3, gap = 12, bw = (B - gap * (per - 1)) / per, bh = bw * 0.75;
      const bilder = await Promise.all(h.foton.map(f => hamtaBild(f.url).catch(() => null)));
      let kol = 0;
      for (let i = 0; i < h.foton.length; i++) {
        const jpg = bilder[i];
        if (!jpg) continue;
        if (kol === 0) plats(bh + 34);
        const x = MARG + kol * (bw + gap);
        try {
          // hamtaBild ger fotot redan beskuret till 4:3 — samma ruta som på sidan.
          const bild = await doc.embedJpg(jpg);
          sida.drawImage(bild, { x, y: A4.h - y - bh, width: bw, height: bh });
        } catch { /* fotot hoppas över */ }
        const texter = bryt(h.foton[i].text, STEG.micro, normal, bw).slice(0, 2);
        texter.forEach((t, j) => text(t, x, y + bh + 6 + j * 13, STEG.micro, normal, F.sek));
        kol += 1;
        if (kol === per) { kol = 0; y += bh + 34; }
      }
      if (kol > 0) y += bh + 34;
    }
  }

  // ── Kartan, på egen sida ──────────────────────────────────────────────────
  const { punkter, h: kartH, ruta } = projicera(stammar, B, FOT_Y - MARG - 120);
  if (punkter.length > 0) {
    nySida();
    text('Här växte träden', MARG, y, STEG.rubrik, fet, F.text);
    y += STEG.rubrik + 6;
    // Samma val som sidans karta: rötan när det finns röta, annars trädslagen (lib/markagarrapport/karta.ts).
    const lage = kartLagen(stammar)[0];
    text(kartText(lage, stammar), MARG, y, STEG.micro, normal, F.sek);
    y += STEG.micro + 14;
    const y0 = y;
    rundRekt(MARG, y0, B, kartH, 8, F.kort);
    // Flygfotot bakom prickarna (Lantmäteriets ortofoto, samma som sidans karta). Går det inte att hämta ritas
    // kartan ändå — prickarna är kartan — och en rad under säger att fotot saknas.
    let fotoSaknas = false;
    let harFoto = false;
    if (flygfoto && ruta) {
      let jpg: Uint8Array | null = null;
      try { jpg = await flygfoto(ruta, Math.round(B * FOTO_PX_PER_PT), Math.round(kartH * FOTO_PX_PER_PT)); } catch { jpg = null; }
      if (jpg) {
        try {
          const bild = await doc.embedJpg(jpg);
          sida.drawImage(bild, { x: MARG, y: A4.h - y0 - kartH, width: B, height: kartH });
          // Lätt ljusare slöja så att prickarna syns mot mörk skog.
          // Mörkare slöja: prickarna ska bära bilden, inte skogen (vita friska träd och röd röta syns mot den).
          sida.drawRectangle({ x: MARG, y: A4.h - y0 - kartH, width: B, height: kartH, color: rgb(0, 0, 0), opacity: 0.3 });
          harFoto = true;
        } catch { fotoSaknas = true; }
      } else fotoSaknas = true;
    }
    const r = prickRadie(punkter.length, B, kartH, 0.6, 2.2);
    const fargCache = new Map<string, { fyll: Farg; kant: Farg | undefined }>();
    const stil = (t: string | null) => {
      const nyckel = t ?? '';
      let f = fargCache.get(nyckel);
      if (!f) {
        const namn = tradslagLabel(t ?? '');
        f = { fyll: c(tradslagFarg(namn)), kant: c('#1c1c1e') };
        fargCache.set(nyckel, f);
      }
      return f;
    };
    // Friska träd: vita på flygfotot, grå på den ljusa reservytan (vitt syns inte mot ljusgrått).
    const vit = c('#ffffff');
    const frisk = harFoto ? vit : c('#8e8e93');
    for (const p of punkter) {
      const pos = { x: MARG + p.x, y: A4.h - (y0 + p.y) };
      if (lage === 'rota') {
        if (p.s.rot_typ == null) sida.drawCircle({ ...pos, size: r, color: frisk, opacity: 0.8 });
        else sida.drawCircle({ ...pos, size: r * ROT_FAKTOR, color: F.rod });
      } else {
        const f = stil(p.s.tradslag);
        sida.drawCircle({ ...pos, size: r, color: f.fyll, borderColor: f.kant, borderWidth: 0.25 });
      }
    }
    // Omgångarnas namn ("Augusti", "September") vid omgångens mitt — samma projektion som prickarna.
    if (ruta && vy.kartEtiketter.length > 0) {
      const [minX, minY, maxX, maxY] = ruta;
      for (const e of vy.kartEtiketter) {
        const [mx, my] = tillMercator(e.lng, e.lat);
        const st = STEG.text;
        const w = bredd(e.text, st, fet);
        // Inom kartans ruta, aldrig avklippt vid kanten.
        const px = Math.min(Math.max(MARG + ((mx - minX) / (maxX - minX)) * B, MARG + w / 2 + 10), MARG + B - w / 2 - 10);
        const py = Math.min(Math.max(y0 + ((maxY - my) / (maxY - minY)) * kartH, y0 + st), y0 + kartH - st);
        rundRekt(px - w / 2 - 6, py - st / 2 - 4, w + 12, st + 8, 4, rgb(0, 0, 0));
        text(e.text, px - w / 2, py - st / 2, st, fet, rgb(1, 1, 1));
      }
    }
    y = y0 + kartH + 12;
    if (fotoSaknas) { text('Flygfotot gick inte att hämta – prickarna visar var träden stod.', MARG, y, STEG.micro, normal, F.sek); y += STEG.micro + 10; }
    // Teckenförklaring — färgen bär aldrig ensam.
    let x = MARG;
    const del = (namn: string, fyll: string | null, ring?: boolean) => {
      if (ring) sida.drawCircle({ x: x + 5, y: A4.h - (y + 5), size: 4, borderColor: F.rod, borderWidth: 1.2 });
      else if (fyll) prick(x + 5, y + 5, 4.5, fyll);
      text(namn, x + 14, y, STEG.micro, normal, F.sek);
      x += 14 + bredd(namn, STEG.micro, normal) + 16;
    };
    if (lage === 'rota') {
      del('Gran med röta', FARG.rod);
      del('Friskt träd', harFoto ? '#ffffff' : '#8e8e93');
    } else {
      del('Gran', tradslagFarg('Gran'));
      del('Tall', tradslagFarg('Tall'));
      del('Björk', TRADSLAG_STIL['Björk'].fyll);
      del('Annat löv', TRADSLAG_STIL['Övrigt löv'].fyll);
    }
  }

  // ── Sidfot på varje sida ──────────────────────────────────────────────────
  sidor.forEach((s, i) => {
    const t = sanera(`Kompersmåla Skog · Rapport ${vy.namn}${sidor.length > 1 ? ` · sida ${i + 1} av ${sidor.length}` : ''}`);
    const w = normal.widthOfTextAtSize(t, STEG.micro);
    s.drawText(t, { x: (A4.b - w) / 2, y: A4.h - FOT_Y, size: STEG.micro, font: normal, color: F.sek });
  });
  return doc.save();
}
