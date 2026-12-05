// "INNAN DU BÖRJAR" I EGENKONTROLLEN (Martin 2026-12-05: "den listan till höger vill jag bara se innan jag börjar trakten, sen ska
// den försvinna — och jag måste veta vad som är sagt om trakten"). Samma kort som förarens Hela trakten (components/planering/
// TraktOversikt) — det besiktaren kontrollerar mot är exakt det föraren fick läsa. Den här filen bygger kortets underlag ur det
// egenkontrollen redan läser (objektraden, planeringens markeringar, kartkommentarerna, Vidas leverans). Ren och testad.
//
// Medvetet INTE med (sägs i PR:en): planerarens riskbedömning (förslagen räknas ur hela planeringskartan), larmplatsens val bland flera,
// vägarnas riskbedömning, brandrisk och nya-sedan-sist. Kortet visar det som går att visa ärligt; inget gissas.

import { markeringNamn } from '@/app/oversikt/markeringar';
import { kontextFeature } from '@/lib/egenkontrollkarta';
import { kommentarNyckel } from '@/lib/egenkontrollKommentar';
import { kortKommentarer, type KommentarVy } from '@/lib/kartkommentar';
import type { Origo } from '@/lib/kartkoordinater';
import { tillForaren, type KartMarkering, type MarkeringsSlag, type OmKommentar, type TillForarenPost } from '@/lib/objektKort';
import { lasTraktAnalys } from '@/lib/traktAnalys/markning';
import { certLage, oversiktUnder, type CertLage, type SkyddRad } from '@/lib/traktOversikt';
import { typLabel, type ObjektTyp } from '@/lib/objekt/typ';

/** Kvittot gäller per runda: "Börja rundan" en gång, nästa runda visas kortet igen. */
export const EK_TRAKT_LAST_NYCKEL = 'ek_trakt_last_v1';

export function lasTraktLast(rundaId: string, lager: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): boolean {
  try { return lager?.getItem(`${EK_TRAKT_LAST_NYCKEL}:${rundaId}`) === '1'; } catch { return false; }
}
export function sparaTraktLast(rundaId: string, lager: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): void {
  try { lager?.setItem(`${EK_TRAKT_LAST_NYCKEL}:${rundaId}`, '1'); } catch { /* utan lagring visas kortet igen nästa gång — inget går sönder */ }
}

const certTyper = (cert: unknown): string[] => {
  const t = String(cert ?? '').toUpperCase();
  return ['FSC', 'PEFC'].filter((c) => t.includes(c));
};

const KIND_SLAG: Record<string, MarkeringsSlag> = { symbol: 'symbol', linje: 'linje', zon: 'zon' };

function mitt(koord: number[][]): { lat: number; lng: number } | null {
  if (!koord.length) return null;
  const p = koord[Math.floor(koord.length / 2)];
  return { lat: p[1], lng: p[0] };
}

/** Planeringens markeringar som kortets rader. Traktgränsen och pilarna är inga rader (som i maskinen). Utan origo: inga rader. */
export function ekKartMarkeringar(i: {
  kontext: ReadonlyArray<{ data: unknown; marker_id?: string | null }>;
  origo: Origo | null;
  kommentarer: readonly KommentarVy[];
  objektId: string;
}): KartMarkering[] {
  if (!i.origo) return [];
  const ut: KartMarkering[] = [];
  i.kontext.forEach((rad, ordning) => {
    const d = (rad.data ?? {}) as Record<string, unknown>;
    if (d.lineType === 'boundary') return;
    const f = kontextFeature(rad.data, i.origo!);
    if (!f) return;
    const slag = KIND_SLAG[String((f.properties as Record<string, unknown>).kind)];
    if (!slag) return;
    const g = f.geometry as { type: string; coordinates: any };
    const koord: number[][] = g.type === 'Point' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'LineString' ? g.coordinates : [];
    const pos = g.type === 'Point' ? { lat: g.coordinates[1], lng: g.coordinates[0] } : mitt(koord);
    const nyckel = kommentarNyckel(rad.data, rad.marker_id);
    const kommentarer: OmKommentar[] = nyckel
      ? kortKommentarer({ rader: i.kommentarer, nyckel, objektId: i.objektId, aldreText: typeof d.comment === 'string' ? d.comment : null, minId: null, arAdmin: false })
        .map((k) => ({ id: k.id, text: k.text, viktigt: k.viktigt ?? null, forfattare: k.forfattare, vantar: k.vantar }))
      : [];
    const tid = Number(rad.marker_id);
    ut.push({
      id: String(rad.marker_id ?? `ek-${ordning}`), slag, typ: String((f.properties as Record<string, unknown>).typ ?? ''), namn: markeringNamn(d),
      comment: typeof d.comment === 'string' ? d.comment.trim() : '', kommentarer,
      photoPath: typeof d.photoPath === 'string' ? d.photoPath : null, photoData: null, photoTs: null,
      lat: pos?.lat ?? null, lng: pos?.lng ?? null,
      geometri: slag === 'symbol' ? undefined : koord.map((p) => ({ lat: p[1], lng: p[0] })),
      antal: slag === 'symbol' && typeof d.antal === 'number' ? d.antal : null,
      skapad: Number.isFinite(tid) && tid > 1e11 ? tid : null, ordning,
    });
  });
  return ut;
}

/** Kommentarerna på själva trakten (traktdelar och egna områden) — de gäller hela trakten. */
export function ekHelaTrakten(kommentarer: readonly KommentarVy[], objektId: string): OmKommentar[] {
  const nycklar = [...new Set(kommentarer.map((k) => k.yta_nyckel).filter((n) => n.startsWith('traktdel:')))];
  return nycklar.flatMap((nyckel) => kortKommentarer({ rader: kommentarer, nyckel, objektId, minId: null, arAdmin: false })
    .map((k) => ({ id: k.id, text: k.text, viktigt: k.viktigt ?? null, forfattare: k.forfattare, vantar: k.vantar })));
}

/** Vidas farliga linjer (kraftledning) — samma regel som maskinens kort: alla linjer i leveransen utom basvägar. */
export function ekFaror(vidaFeatures: readonly any[]): string[] {
  const namn = new Set<string>();
  for (const f of vidaFeatures) {
    if (f?.properties?._typ === 'linje') {
      const b = String(f.properties.FLBESKR || '').trim();
      if (b && !/basväg/i.test(b)) namn.add(b);
    }
  }
  return [...namn];
}

/** Traktanalysen på objektraden (samma som Översikten läser). Aldrig körd = 'inte', aldrig "inget hittat". */
export function ekSkydd(objekt: { trakt_analys?: unknown } | null): { lage: 'inte' | 'inga' | 'finns'; rader: SkyddRad[] } {
  const a = lasTraktAnalys(objekt);
  if (a.lage !== 'klar') return { lage: 'inte', rader: [] };
  if (!a.fynd.length) return { lage: a.ofullstandig ? 'inte' : 'inga', rader: [] };
  const sett = new Set<string>();
  const rader: SkyddRad[] = [];
  for (const f of a.fynd) {
    if (sett.has(f.text)) continue;
    sett.add(f.text);
    rader.push({ namn: f.text, text: null });
  }
  return { lage: 'finns', rader };
}

export interface EkTraktKort {
  under: string;
  larm: { satt: boolean; koordinat: string; beskrivning: string } | null;
  faror: string[];
  skydd: { lage: 'inte' | 'inga' | 'finns'; rader: SkyddRad[] };
  certLage: CertLage;
  tillForaren: TillForarenPost[];
  helaTrakten: OmKommentar[];
  markeringar: KartMarkering[];
}

const fix = (v: unknown): number | null => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : null; };

/** Hela kortets underlag. `objekt` = raden ur objekt (select *); null = den gick inte att läsa (kortet visar då bara kartans markeringar). */
export function byggEkTraktKort(i: {
  objekt: Record<string, unknown> | null;
  objektTyp: string | null;
  kontext: ReadonlyArray<{ data: unknown; marker_id?: string | null }>;
  origo: Origo | null;
  kommentarer: readonly KommentarVy[];
  vidaFeatures: readonly any[];
  objektId: string;
}): EkTraktKort {
  const o = i.objekt ?? {};
  const typer = certTyper(o.cert);
  const areal = fix(o.areal);
  const llat = fix(o.larmkoordinat_lat);
  const llng = fix(o.larmkoordinat_lng);
  return {
    under: oversiktUnder(i.objektTyp ? typLabel(i.objektTyp as ObjektTyp) : null, typer, areal),
    larm: i.objekt ? {
      satt: llat != null && llng != null,
      koordinat: llat != null && llng != null ? `${llat.toFixed(5)}, ${llng.toFixed(5)}` : '',
      beskrivning: String(o.larmkoordinat_beskrivning ?? '').trim(),
    } : null,
    faror: ekFaror(i.vidaFeatures),
    skydd: ekSkydd(i.objekt as { trakt_analys?: unknown } | null),
    certLage: certLage(o.cert as string | null, typer),
    tillForaren: tillForaren({ vida: typeof o.anteckningar === 'string' ? o.anteckningar : null, vidaStruket: Array.isArray(o.vida_struket) ? (o.vida_struket as any) : [] }),
    helaTrakten: ekHelaTrakten(i.kommentarer, i.objektId),
    markeringar: ekKartMarkeringar({ kontext: i.kontext, origo: i.origo, kommentarer: i.kommentarer, objektId: i.objektId }),
  };
}

// ── Vilken maskin körde här (Martin 2026-12-05: "jag vill ju veta vilken maskin som var där") ────────────────────────────
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const dag = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return { d, m: MAN[m - 1] ?? '' }; };
/** "19 nov", "19–20 nov", "30 nov–2 dec". */
export function dagSpann(fran: string, till: string): string {
  const a = dag(fran); const b = dag(till);
  if (fran === till) return `${a.d} ${a.m}`;
  return a.m === b.m ? `${a.d}–${b.d} ${a.m}` : `${a.d} ${a.m}–${b.d} ${b.m}`;
}
/** En rad per roll: "Skördare · Giant 19–20 nov" (flera maskiner i samma roll på samma rad). Inget spår = ingen rad, aldrig en gissning. */
export function maskinRader(maskiner: ReadonlyArray<{ roll: 'skordare' | 'skotare'; namn: string; fran: string; till: string }> | null | undefined): { id: string; etikett: string; text: string }[] {
  if (!maskiner?.length) return [];
  const ut: { id: string; etikett: string; text: string }[] = [];
  for (const roll of ['skordare', 'skotare'] as const) {
    const m = maskiner.filter((x) => x.roll === roll);
    if (!m.length) continue;
    ut.push({ id: `maskin-${roll}`, etikett: roll === 'skordare' ? 'Skördare' : 'Skotare', text: m.map((x) => `${x.namn} ${dagSpann(x.fran, x.till)}`).join(', ') });
  }
  return ut;
}
