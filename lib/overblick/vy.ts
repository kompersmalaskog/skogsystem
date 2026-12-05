// ÖVERBLICK — alla trakter som inte är körda, på ett ställe (Martin 2026-12-05: "en lista lite snabbt vad som är inlagt, vad vi kör på,
// hur långt vi kommit", "gallring slutavverkning grot energiklippning uppdelat", "vilka objekt som ska tas i vilken ordning per maskin").
// REN vymodell: Översiktens data går in (objekt, kön, maskinerna, skördat/skotat, markägarens krav), text och tal kommer ut. Ingen läsning här.
//
// TVÅ VINKLAR av samma trakter:
//   Per månad  — kategori (Slutavverkning, Gallring, GROT, Energiklippning) → Pågår nu, månaderna i ordning, Ingen månad sist.
//   Per maskin — skördare och skotare, var och en med sin kö i ordning (maskin_ko.ordning), och vad den står på nu.
// VOLYM: Vidas volym (objekt.volym). En trakt som pågår räknas på det som är KVAR att skörda (volym − skördat, aldrig under 0), så en halvkörd
// trakt inte väger fullt i summan. Saknas volym står "volym saknas" — aldrig 0 m³ — och den räknas inte i summan (antalet sägs).
// PLANERAT/OPLANERAT = objekt.status ('oplanerad' mot resten), samma ord som planeringsvyn.

import { VAD, lage, narText, type Tidskrav } from '@/lib/tidskrav/tidskrav';

export type Kategori = 'slutavverkning' | 'gallring' | 'grot' | 'energiklippning' | 'ovrigt';
export const KATEGORIER: readonly (readonly [Kategori, string])[] = [...VAD, ['ovrigt', 'Övrigt']] as const;

export interface OverblickObjekt {
  id: string; namn: string; typ: string | null; status: string | null;
  ar: number | null; manad: number | null; volym: number | null;
  fas?: string | null; egen_skotning?: boolean | null;
}
export interface KoRad { maskin_id: string; objekt_id: string; ordning: number }
export interface OverblickMaskin { id: string; namn: string; roll: 'skordare' | 'skotare' | null }
/** Skördat och skotat på trakten (m³fub) — null = kunde inte läsas, saknas = inget kört. */
export type Framsteg = { skordat: number; skotat: number };

export interface Indata {
  objekt: readonly OverblickObjekt[];
  ko: readonly KoRad[];
  maskiner: readonly OverblickMaskin[];
  /** Vad maskinen står på nu (Översiktens position/förslag); saknas = vet inte. */
  nu: ReadonlyMap<string, string>;
  framsteg: ReadonlyMap<string, Framsteg> | null;
  krav: readonly Tidskrav[];
  idag: string;
}

export interface Rad {
  id: string; namn: string; kategori: Kategori; kategoriText: string;
  /** "H8E -26 · 1:a · Wisent · 2:a" — eller "Ingen maskin" (orange). */
  maskiner: string; ingenMaskin: boolean;
  /** "Oplanerad" (orange) · "Skördat 1 145 av 1 620 m³" · "Planerad". */
  lage: string; lageOrange: boolean;
  /** 0–1 när trakten pågår och volym finns; annars null (ingen stapel). */
  andel: number | null;
  /** Andra raden när trakten pågår: "Skotat 673 m³" / "Egen skotning". */
  extra: string | null;
  volymText: string;
  /** Markägarens krav: "Lovat senast 20 dec · 14 dagar kvar" — orange när det närmar sig eller gått. */
  lofte: string | null; lofteOrange: boolean;
}
export interface Grupp { nyckel: string; rubrik: string; summa: string; rader: Rad[] }
export interface KategoriSektion { kategori: Kategori; rubrik: string; summa: string; grupper: Grupp[] }
export interface MaskinSektion { roll: 'skordare' | 'skotare'; rubrik: string; maskiner: { id: string; namn: string; under: string; rader: (Rad & { nr: number; nu: boolean })[] }[] }
export interface Overblick {
  svar: string; summa: string;
  perManad: KategoriSektion[];
  perMaskin: MaskinSektion[];
  /** Skördat/skotat kunde inte läsas: "hur långt" saknas och sägs. */
  framstegFel: boolean;
}

const OPPNA = new Set(['oplanerad', 'planerad', 'pagaende', 'skotning']);
const PAGAR = new Set(['pagaende', 'skotning']);
const MANAD = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

export const fmt = (n: number) => Math.round(n).toLocaleString('sv-SE').replace(/ /g, ' ');
const ordtal = (n: number) => { const t = n % 100, e = n % 10; return `${n}:${(e === 1 || e === 2) && t !== 11 && t !== 12 ? 'a' : 'e'}`; };
const versal = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function kategoriFor(typ: string | null | undefined): Kategori {
  const t = (typ ?? '').toLowerCase();
  if (t.startsWith('slutavv')) return 'slutavverkning';
  if (t.startsWith('gallr')) return 'gallring';
  if (t === 'grot') return 'grot';
  if (t.startsWith('energi')) return 'energiklippning';
  return 'ovrigt';
}

/** Volymen som räknas: pågående = kvar att skörda; okänd = null. */
export function raknadVolym(o: OverblickObjekt, f: Framsteg | undefined): number | null {
  if (o.volym == null || !(o.volym > 0)) return null;
  if (PAGAR.has(o.status ?? '') && f) return Math.max(0, o.volym - f.skordat);
  return o.volym;
}

function manadRubrik(ar: number, man: number, idag: string): string {
  const namn = versal(MANAD[man - 1]);
  return ar === Number(idag.slice(0, 4)) ? namn : `${namn} ${ar}`;
}

/** "5 680 m³ · planerat 4 618 · oplanerat 1 062" (+ "· 2 utan volym"). */
function summaText(rader: readonly { o: OverblickObjekt; v: number | null }[]): string {
  const med = rader.filter((r) => r.v != null);
  const plan = med.filter((r) => r.o.status !== 'oplanerad').reduce((s, r) => s + r.v!, 0);
  const opl = med.filter((r) => r.o.status === 'oplanerad').reduce((s, r) => s + r.v!, 0);
  const delar = [`${fmt(plan + opl)} m³`];
  if (plan > 0 && opl > 0) delar.push(`planerat ${fmt(plan)}`, `oplanerat ${fmt(opl)}`);
  else if (opl > 0 && med.length) delar.push('allt oplanerat');
  const utan = rader.length - med.length;
  if (utan) delar.push(`${utan} utan volym`);
  return med.length ? delar.join(' · ') : (utan ? `${utan === 1 ? '1 trakt' : `${utan} trakter`} utan volym` : '');
}

export function byggOverblick(d: Indata): Overblick {
  const oppna = d.objekt.filter((o) => OPPNA.has(o.status ?? ''));
  const namn = new Map(d.maskiner.map((m) => [m.id, m.namn]));
  // Kön per maskin i ordning → "H8E -26 · 1:a"
  const perMaskinKo = new Map<string, KoRad[]>();
  for (const k of [...d.ko].sort((a, b) => a.ordning - b.ordning)) perMaskinKo.set(k.maskin_id, [...(perMaskinKo.get(k.maskin_id) ?? []), k]);
  const roll = new Map(d.maskiner.map((m) => [m.id, m.roll]));
  const plats = new Map<string, { maskin: string; nr: number; skotare: boolean }[]>();
  perMaskinKo.forEach((rader, mid) => {
    const synliga = rader.filter((k) => oppna.some((o) => o.id === k.objekt_id));
    synliga.forEach((k, i) => plats.set(k.objekt_id, [...(plats.get(k.objekt_id) ?? []), { maskin: namn.get(mid) ?? mid, nr: i + 1, skotare: roll.get(mid) === 'skotare' }]));
  });
  const nuPa = new Set(d.nu.values());

  const rad = (o: OverblickObjekt): Rad => {
    const kat = kategoriFor(o.typ);
    const f = d.framsteg?.get(o.id);
    const ko = (plats.get(o.id) ?? []).sort((a, b) => Number(a.skotare) - Number(b.skotare) || a.maskin.localeCompare(b.maskin, 'sv')); // skördaren först
    const pagar = PAGAR.has(o.status ?? '');
    let lageText: string; let lageOrange = false; let andel: number | null = null; let extra: string | null = null;
    if (o.status === 'oplanerad') { lageText = 'Oplanerad'; lageOrange = true; }
    else if (pagar) {
      if (!d.framsteg) lageText = 'Pågår';
      else if (o.volym && o.volym > 0) { const s = f?.skordat ?? 0; andel = Math.min(1, s / o.volym); lageText = `Skördat ${fmt(s)} av ${fmt(o.volym)} m³`; }
      else lageText = f?.skordat ? `Skördat ${fmt(f.skordat)} m³` : 'Pågår';
      if (o.egen_skotning) extra = 'Egen skotning';
      else if (d.framsteg && f && f.skotat > 0) extra = `Skotat ${fmt(f.skotat)} m³`;
    } else { lageText = nuPa.has(o.id) ? 'Maskinen står här' : 'Planerad'; }
    if (!pagar && o.egen_skotning) extra = 'Egen skotning';
    const krav = d.krav.filter((k) => k.objekt_id === o.id && !k.klar_at).sort((a, b) => a.datum.localeCompare(b.datum))[0];
    const kl = krav ? lage(krav, o, d.idag) : null;
    const v = raknadVolym(o, f);
    return {
      id: o.id, namn: o.namn, kategori: kat, kategoriText: KATEGORIER.find(([k]) => k === kat)![1],
      maskiner: ko.length ? ko.map((p) => `${p.maskin} · ${ordtal(p.nr)}`).join(' · ') : 'Ingen maskin', ingenMaskin: !ko.length,
      lage: lageText, lageOrange, andel, extra,
      volymText: v != null ? `${fmt(v)} m³${pagar && o.volym ? ' kvar' : ''}` : 'volym saknas',
      lofte: krav ? `Lovat ${narText(krav, d.idag)}${kl && kl.text && kl.ton !== 'tyst' ? ` · ${kl.text}` : ''}` : null,
      lofteOrange: kl != null && (kl.ton === 'rod' || kl.ton === 'orange'),
    };
  };

  // PER MÅNAD: kategori → Pågår nu, månaderna, Ingen månad.
  const perManad: KategoriSektion[] = [];
  for (const [kat, katText] of KATEGORIER) {
    const iKat = oppna.filter((o) => kategoriFor(o.typ) === kat);
    if (!iKat.length) continue;
    const grupper: Grupp[] = [];
    const bygg = (nyckel: string, rubrik: string, lista: OverblickObjekt[]) => {
      if (!lista.length) return;
      const sorterad = [...lista].sort((a, b) => a.namn.localeCompare(b.namn, 'sv'));
      grupper.push({ nyckel, rubrik, summa: summaText(sorterad.map((o) => ({ o, v: raknadVolym(o, d.framsteg?.get(o.id)) }))), rader: sorterad.map(rad) });
    };
    bygg(`${kat}|pagar`, 'Pågår nu', iKat.filter((o) => PAGAR.has(o.status ?? '')));
    const resten = iKat.filter((o) => !PAGAR.has(o.status ?? ''));
    const manader = [...new Set(resten.filter((o) => o.ar && o.manad).map((o) => o.ar! * 100 + o.manad!))].sort((a, b) => a - b);
    for (const ym of manader) bygg(`${kat}|${ym}`, manadRubrik(Math.floor(ym / 100), ym % 100, d.idag), resten.filter((o) => o.ar! * 100 + o.manad! === ym));
    bygg(`${kat}|ingen`, 'Ingen månad', resten.filter((o) => !(o.ar && o.manad)));
    perManad.push({ kategori: kat, rubrik: katText, summa: summaText(iKat.map((o) => ({ o, v: raknadVolym(o, d.framsteg?.get(o.id)) }))), grupper });
  }

  // PER MASKIN: skördare, sedan skotare; kön i ordning. Maskiner utan kö visas inte.
  const perMaskin: MaskinSektion[] = (['skordare', 'skotare'] as const).map((roll) => ({
    roll, rubrik: roll === 'skordare' ? 'Skördare' : 'Skotare',
    maskiner: d.maskiner.filter((m) => m.roll === roll).flatMap((m) => {
      const rader = (perMaskinKo.get(m.id) ?? []).map((k) => oppna.find((o) => o.id === k.objekt_id)).filter((o): o is OverblickObjekt => !!o);
      if (!rader.length) return [];
      const nuId = d.nu.get(m.id) ?? null;
      const nuNamn = nuId ? d.objekt.find((o) => o.id === nuId)?.namn : null;
      const summa = rader.reduce((s, o) => s + (raknadVolym(o, d.framsteg?.get(o.id)) ?? 0), 0);
      return [{
        id: m.id, namn: m.namn,
        under: [`${rader.length === 1 ? '1 trakt' : `${rader.length} trakter`} · ${fmt(summa)} m³`, nuNamn ? `står på ${nuNamn}` : null].filter(Boolean).join(' · '),
        rader: rader.map((o, i) => ({ ...rad(o), nr: i + 1, nu: o.id === nuId })),
      }];
    }),
  })).filter((s) => s.maskiner.length);

  const alla = oppna.map((o) => ({ o, v: raknadVolym(o, d.framsteg?.get(o.id)) }));
  const pagarN = oppna.filter((o) => PAGAR.has(o.status ?? '')).length;
  const oplN = oppna.filter((o) => o.status === 'oplanerad').length;
  return {
    svar: oppna.length ? `${oppna.length} trakter · ${pagarN} pågår · ${oplN} oplanerade` : 'Inga trakter kvar att köra',
    summa: summaText(alla),
    perManad, perMaskin,
    framstegFel: d.framsteg == null,
  };
}
