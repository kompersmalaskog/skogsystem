// Var ligger skördarens råa HPR-fil för en rapport? (Martin 2026-12-01)
//
// Rapporten läser hpr_filer (objekt_nyckel), men rådatan sparas av fördelningsimporten i Storage
// (`raw-files`, `hpr_files.storage_path`) per harvest_object. Kopplingen är filnamnet: maskinens
// HPR-fil heter "<objektnamn>_<maskin>_<ÅÅÅÅMMDDttmmss>[_n].hpr", och harvest_objects bär samma
// objektnamn och en nyckel "<maskin>:<ObjectKey>". Filerna är kumulativa och en stor avverkning
// ligger i flera filer från samma export — se valjExport.
import type { SupabaseClient } from '@supabase/supabase-js';

/** Objektnamn och maskin ur maskinens filnamn. null om namnet inte följer mönstret. */
export function delaFilnamn(filnamn: string): { namn: string; maskin: string } | null {
  const m = /^(.+)_([A-Z0-9]+)_\d{14}(?:_\d+)?\.hpr$/i.exec(filnamn.trim());
  return m ? { namn: m[1], maskin: m[2] } : null;
}

export type HprFilRad = { storage_path: string | null; log_count: number | null; creation_date: string | null };

/**
 * Filerna i den mest kompletta exporten. Ponssen delar en stor avverkning på FLERA filer med samma
 * klockslag (Tåget: 13 170 + 6 461 = 19 631 stockar), så en export = alla filer med samma
 * creation_date. Filerna är kumulativa: exporten med flest stockar sammanlagt är hela avverkningen,
 * lika många → den senaste. En backfill pekar på OneDrive ("onedrive:…") och finns inte i Storage.
 */
export function valjExport(rader: HprFilRad[]): HprFilRad[] {
  const grupper = new Map<string, HprFilRad[]>();
  for (const r of rader) {
    if (!r.storage_path || r.storage_path.startsWith('onedrive:')) continue;
    const k = r.creation_date ?? '';
    const g = grupper.get(k) ?? [];
    if (!g.some(x => x.storage_path === r.storage_path)) g.push(r);
    grupper.set(k, g);
  }
  let bast: { k: string; sum: number; filer: HprFilRad[] } | null = null;
  for (const [k, filer] of grupper) {
    const sum = filer.reduce((s, f) => s + (f.log_count ?? 0), 0);
    if (!bast || sum > bast.sum || (sum === bast.sum && k > bast.k)) bast = { k, sum, filer };
  }
  return bast ? [...bast.filer].sort((a, b) => (b.log_count ?? 0) - (a.log_count ?? 0)) : [];
}

export type HprKalla ={ storagePath: string; objektNamn: string; objectKey: string; stockar: number };

/** Rapportens råfiler: alla delar av den mest kompletta exporten, per maskinobjekt. Tom lista = ingen råfil sparad. */
export async function hittaHprKallor(sb: SupabaseClient, objektIdText: string): Promise<HprKalla[]> {
  const mk = /^(.+)_(\d+)$/.exec(objektIdText);
  let rader: { filnamn: string | null }[] = [];
  if (/^\d+$/.test(objektIdText)) {
    const { data, error } = await sb.from('hpr_filer').select('filnamn, objekt_nyckel').like('objekt_nyckel', `%:${objektIdText}`);
    if (error) throw error;
    rader = (data ?? []) as { filnamn: string | null }[];
  } else if (mk) {
    const { data, error } = await sb.from('hpr_filer').select('filnamn').eq('objekt_nyckel', `${mk[1]}:k${mk[2]}`);
    if (error) throw error;
    rader = (data ?? []) as { filnamn: string | null }[];
  }
  const par = new Map<string, { namn: string; maskin: string }>();
  for (const r of rader) {
    const d = r.filnamn ? delaFilnamn(r.filnamn) : null;
    if (d) par.set(`${d.maskin}|${d.namn}`, d);
  }

  const ut: HprKalla[] = [];
  for (const { namn, maskin } of par.values()) {
    const { data: obj, error: oe } = await sb.from('harvest_objects')
      .select('object_key, object_name').eq('object_name', namn).like('object_key', `${maskin}:%`);
    if (oe) throw oe;
    for (const o of (obj ?? []) as { object_key: string; object_name: string }[]) {
      const { data: f, error: fe } = await sb.from('hpr_files')
        .select('storage_path, log_count, creation_date').eq('object_key', o.object_key);
      if (fe) throw fe;
      for (const fil of valjExport((f ?? []) as HprFilRad[])) {
        ut.push({ storagePath: fil.storage_path as string, objektNamn: o.object_name, objectKey: o.object_key, stockar: fil.log_count ?? 0 });
      }
    }
  }
  return ut;
}

/** Filnamnet markägaren får: inget klockslag, inget maskinnummer. */
export function utFilnamn(objektNamn: string): string {
  const rent = objektNamn.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `Skördardata ${rent}.hpr`;
}
