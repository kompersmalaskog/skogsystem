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

/** En bit text under namnet. Orange = något att göra (oplanerad, ingen maskin, löftet närmar sig); annars grått. */
export interface Del { text: string; orange?: boolean }
export interface Rad {
  id: string; namn: string;
  /** Höger: "2 660 m³" — eller "volym saknas" (dämpad). */
  volymText: string; volymSaknas: boolean;
  /** 0–1 när trakten pågår och volym finns: en stapel för skördat. */
  andel: number | null;
  /** EN rad under namnet i Per månad: "Skördat 38 % · skotat 1 %" · "Giant · nästa" · "Oplanerad · Ingen maskin". */
  underManad: Del[];
  /** EN rad under namnet i Per maskin: "Skördat 38 %" · "Gallring" · "Oplanerad". */
  underMaskin: Del[];
}
export interface Grupp { nyckel: string; rubrik: string; rader: Rad[] }
export interface KategoriSektion { kategori: Kategori; rubrik: string; tal: string; under: Del[]; grupper: Grupp[] }
export interface MaskinSektion { id: string; namn: string; under: string; rader: (Rad & { nr: number })[]; /** Tom kö — maskinen har inget nästa jobb (Martin 2026-12-05: Giant och Elefanten försvann ur listan). */ tomKo: boolean }
export interface Overblick {
  /** Svaret: "6 120 m³" kvar att köra (null när ingen trakt har volym). */
  tal: string | null; under: Del[];
  perManad: KategoriSektion[];
  /** Skördare först, sedan skotare; ALLA aktiva maskiner — en tom kö står med som "Inget i kön". */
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
/** Skördningen är klar (objekt.fas ur timjobbet): det som återstår är skotarens. */
const SKORDAD = new Set(['skotas', 'vantar_skotare']);
export const arSkordad = (o: OverblickObjekt) => PAGAR.has(o.status ?? '') && SKORDAD.has(o.fas ?? '');

export function raknadVolym(o: OverblickObjekt, f: Framsteg | undefined): number | null {
  if (arSkordad(o)) return 0;
  if (o.volym == null || !(o.volym > 0)) return null;
  if (PAGAR.has(o.status ?? '') && f) return Math.max(0, o.volym - f.skordat);
  return o.volym;
}

function manadRubrik(ar: number, man: number, idag: string): string {
  const namn = versal(MANAD[man - 1]);
  return ar === Number(idag.slice(0, 4)) ? namn : `${namn} ${ar}`;
}

const procent = (a: number, b: number) => `${Math.min(100, Math.round((a / b) * 100))} %`;

/** Summan: talet + "varav 600 oplanerat" (orange) + "1 utan volym" (grå). */
function summa(rader: readonly { o: OverblickObjekt; v: number | null }[]): { tal: string | null; under: Del[] } {
  const med = rader.filter((r) => r.v != null);
  const alla = med.reduce((s, r) => s + r.v!, 0);
  const opl = med.filter((r) => r.o.status === 'oplanerad').reduce((s, r) => s + r.v!, 0);
  const under: Del[] = [];
  if (opl > 0) under.push({ text: opl === alla ? 'allt oplanerat' : `varav ${fmt(opl)} oplanerat`, orange: true });
  const utan = rader.length - med.length;
  if (utan) under.push({ text: `${utan} utan volym` });
  return { tal: med.length ? `${fmt(alla)} m³` : null, under };
}

export function byggOverblick(d: Indata): Overblick {
  const oppna = d.objekt.filter((o) => OPPNA.has(o.status ?? ''));
  const namn = new Map(d.maskiner.map((m) => [m.id, m.namn]));
  const roll = new Map(d.maskiner.map((m) => [m.id, m.roll]));
  const perMaskinKo = new Map<string, KoRad[]>();
  for (const k of [...d.ko].sort((a, b) => a.ordning - b.ordning)) perMaskinKo.set(k.maskin_id, [...(perMaskinKo.get(k.maskin_id) ?? []), k]);
  // Plats i kön räknas bland öppna trakter som inte redan körs: "nästa" = den maskinen tar efter det den kör nu.
  const plats = new Map<string, { maskin: string; nr: number; skotare: boolean }[]>();
  perMaskinKo.forEach((rader, mid) => {
    rader.filter((k) => oppna.some((o) => o.id === k.objekt_id && !PAGAR.has(o.status ?? '')))
      .forEach((k, i) => plats.set(k.objekt_id, [...(plats.get(k.objekt_id) ?? []), { maskin: namn.get(mid) ?? mid, nr: i + 1, skotare: roll.get(mid) === 'skotare' }]));
  });

  const rad = (o: OverblickObjekt): Rad => {
    const f = d.framsteg?.get(o.id);
    const pagar = PAGAR.has(o.status ?? '');
    const ko = (plats.get(o.id) ?? []).sort((a, b) => Number(a.skotare) - Number(b.skotare) || a.maskin.localeCompare(b.maskin, 'sv'));
    const kraven = d.krav.filter((k) => k.objekt_id === o.id && !k.klar_at).sort((a, b) => a.datum.localeCompare(b.datum));
    const kl = kraven[0] ? lage(kraven[0], o, d.idag) : null;
    // Markägarens löfte står bara när det närmar sig eller gått — annars syns det i Lovat markägarna.
    const lofte: Del[] = kl && (kl.ton === 'rod' || kl.ton === 'orange') ? [{ text: `Lovat ${narText(kraven[0], d.idag)}`, orange: true }] : [];
    const egen: Del[] = o.egen_skotning ? [{ text: 'egen skotning' }] : [];
    let hur: Del[] = []; let andel: number | null = null;
    if (pagar) {
      if (arSkordad(o)) {
        // Skördningen är klar: hur långt skotaren kommit mot det som skördats, aldrig mot Vidas volym.
        hur = [{ text: 'Skördad' }];
        if (!o.egen_skotning && d.framsteg && f && f.skordat > 0) { andel = Math.min(1, f.skotat / f.skordat); hur.push({ text: `skotat ${procent(f.skotat, f.skordat)}` }); }
      } else if (!d.framsteg) hur = [{ text: 'Pågår' }];
      else if (o.volym && o.volym > 0) {
        const s = f?.skordat ?? 0; andel = Math.min(1, s / o.volym);
        hur = [{ text: `Skördat ${procent(s, o.volym)}` }];
        if (!o.egen_skotning) hur.push({ text: `skotat ${procent(f?.skotat ?? 0, o.volym)}` });
      } else hur = [{ text: 'Pågår' }];
    }
    const opl: Del[] = o.status === 'oplanerad' ? [{ text: 'Oplanerad', orange: true }] : [];
    const maskinDel: Del[] = ko.length
      ? [{ text: ko.map((p) => `${p.nr === 1 ? 'Nästa' : versal(ordtal(p.nr))} för ${p.maskin}`).join(', ') }]
      : [{ text: 'Ingen maskin', orange: true }];
    const v = raknadVolym(o, f);
    const kat = kategoriFor(o.typ);
    return {
      id: o.id, namn: o.namn,
      volymText: v == null ? 'volym saknas' : pagar && v === 0 ? 'skördad' : `${fmt(v)} m³`, volymSaknas: v == null,
      andel,
      underManad: pagar ? [...hur, ...egen, ...lofte] : [...opl, ...maskinDel, ...egen, ...lofte],
      underMaskin: pagar ? [...hur, ...lofte] : [{ text: KATEGORIER.find(([k]) => k === kat)![1] }, ...opl, ...lofte],
    };
  };

  const perManad: KategoriSektion[] = [];
  for (const [kat, katText] of KATEGORIER) {
    const iKat = oppna.filter((o) => kategoriFor(o.typ) === kat);
    if (!iKat.length) continue;
    const grupper: Grupp[] = [];
    const bygg = (nyckel: string, rubrik: string, lista: OverblickObjekt[]) => {
      if (lista.length) grupper.push({ nyckel, rubrik, rader: [...lista].sort((a, b) => a.namn.localeCompare(b.namn, 'sv')).map(rad) });
    };
    bygg(`${kat}|pagar`, 'Pågår nu', iKat.filter((o) => PAGAR.has(o.status ?? '')));
    const resten = iKat.filter((o) => !PAGAR.has(o.status ?? ''));
    const manader = [...new Set(resten.filter((o) => o.ar && o.manad).map((o) => o.ar! * 100 + o.manad!))].sort((a, b) => a - b);
    for (const ym of manader) bygg(`${kat}|${ym}`, manadRubrik(Math.floor(ym / 100), ym % 100, d.idag), resten.filter((o) => o.ar! * 100 + o.manad! === ym));
    bygg(`${kat}|ingen`, 'Ingen månad', resten.filter((o) => !(o.ar && o.manad)));
    const sum = summa(iKat.map((o) => ({ o, v: raknadVolym(o, d.framsteg?.get(o.id)) })));
    perManad.push({ kategori: kat, rubrik: katText, tal: sum.tal ?? '–', under: sum.under, grupper });
  }

  const perMaskin: MaskinSektion[] = (['skordare', 'skotare'] as const).flatMap((r) => d.maskiner.filter((m) => m.roll === r).flatMap((m) => {
    const lista = (perMaskinKo.get(m.id) ?? []).map((k) => oppna.find((o) => o.id === k.objekt_id)).filter((o): o is OverblickObjekt => !!o);
    const nuNamn = d.nu.get(m.id) ? d.objekt.find((o) => o.id === d.nu.get(m.id))?.namn : null;
    return [{
      id: m.id, namn: m.namn,
      under: [r === 'skordare' ? 'Skördare' : 'Skotare', nuNamn ? `står på ${nuNamn}` : null].filter(Boolean).join(' · '),
      rader: lista.map((o, i) => ({ ...rad(o), nr: i + 1 })),
      tomKo: lista.length === 0,
    }];
  }));

  const sum = summa(oppna.map((o) => ({ o, v: raknadVolym(o, d.framsteg?.get(o.id)) })));
  return { tal: sum.tal, under: sum.under, perManad, perMaskin, framstegFel: d.framsteg == null };
}
