// Var ligger skördarens råa HPR-fil för en rapport? (Martin 2026-12-01)
//
// Rapporten läser hpr_filer (objekt_nyckel), men rådatan sparas av fördelningsimporten i Storage
// (`raw-files`, `hpr_files.storage_path`) per harvest_object. Kopplingen är filnamnet: maskinens
// HPR-fil heter "<objektnamn>_<maskin>_<ÅÅÅÅMMDDttmmss>[_n].hpr", och harvest_objects bär samma
// objektnamn och en nyckel "<maskin>:<ObjectKey>". Filerna är kumulativa: den med flest stockar
// per objekt är hela avverkningen.
import type { SupabaseClient } from '@supabase/supabase-js';

/** Objektnamn och maskin ur maskinens filnamn. null om namnet inte följer mönstret. */
export function delaFilnamn(filnamn: string): { namn: string; maskin: string } | null {
  const m = /^(.+)_([A-Z0-9]+)_\d{14}(?:_\d+)?\.hpr$/i.exec(filnamn.trim());
  return m ? { namn: m[1], maskin: m[2] } : null;
}

export type HprKalla = { storagePath: string; objektNamn: string; objectKey: string; stockar: number };

/** Rapportens råfiler: en per maskinobjekt (den med flest stockar). Tom lista = ingen råfil sparad. */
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
        .select('storage_path, log_count').eq('object_key', o.object_key)
        .order('log_count', { ascending: false }).limit(1);
      if (fe) throw fe;
      const fil = (f ?? [])[0] as { storage_path: string | null; log_count: number | null } | undefined;
      // En backfill pekar på OneDrive ("onedrive:…") — den filen finns inte i Storage.
      if (fil?.storage_path && !fil.storage_path.startsWith('onedrive:')) {
        ut.push({ storagePath: fil.storage_path, objektNamn: o.object_name, objectKey: o.object_key, stockar: fil.log_count ?? 0 });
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
