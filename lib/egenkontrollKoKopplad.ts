// Egenkontrollens kö kopplad till appen: Supabase-skrivningarna, IndexedDB, triggers och en lyssnare för sidan.
// Logiken (ordning, senaste vinner, försök igen) bor i lib/egenkontrollKo.ts.
//
// Skrivningarna gör EN förfrågan var (de gamla direktfunktionerna i lib/egenkontroll.ts läste först punkten för att se om rundan var avslutad,
// och frågade servern om användaren — tre förfrågningar på dåligt nät i stället för en). LÅSET ligger i databasen (egenkontroll_punkt_last,
// egenkontroll_last, bucketens policy): på en avslutad runda avvisar den skrivningen, och felet blir då "Rundan är avslutad" och posten ger upp.

import { supabase } from '@/lib/supabase';
import { skrivKoadFotoNotering, skrivKoadNoteringAndring, stubbeDom, taBortKoadNotering, tillNarmaste5 } from './egenkontroll';
import {
  skapaEgenkontrollKo, skapaIndexedDbKoLager, skapaMinnesKoLager,
  type EgenkontrollKo, type KoPost, type NyPost, type Utfall,
} from './egenkontrollKo';

const BUCKET = 'egenkontroll-foto';
export const EGENKONTROLL_KO_SKICKAD = 'egenkontroll-ko-skickad';

export type SkickadDetalj = { post: KoPost; rad: unknown };

const lyssnare = new Set<() => void>();
/** Sidan prenumererar: anropas varje gång något i kön ändras. */
export function prenumereraEgenkontrollKo(fn: () => void): () => void { lyssnare.add(fn); return () => { lyssnare.delete(fn); }; }
const meddela = () => lyssnare.forEach((fn) => { try { fn(); } catch { /* */ } });

// ── Klassning av fel ─────────────────────────────────────────────────────────────────────────────────────────────

type DbFel = { code?: string | null; message?: string | null } | null | undefined;

/** Ett databasfel som inte blir bättre av ett nytt försök: Postgres egna felkoder (23514 check, 42501 behörighet, P0001 trigger …). */
export function arBestaendeDbFel(e: DbFel): boolean {
  if (!e) return false;
  const kod = String(e.code ?? '');
  const text = String(e.message ?? '').toLowerCase();
  if (/fetch|network|load failed|timeout|jwt|token/.test(text)) return false;
  if (kod.startsWith('PGRST3')) return false;   // JWT/sessionen: förnyas, försök igen
  return /^[0-9A-Z]{5}$/.test(kod) && !kod.startsWith('08') && !kod.startsWith('57') && !kod.startsWith('53');
}

/** Text till föraren för ett beständigt databasfel. Låstriggern (rundan avslutad) känns igen på meddelandet. */
export function felText(e: DbFel): string {
  const text = String(e?.message ?? '');
  if (/avslutad/i.test(text)) return 'Rundan är avslutad och går inte att ändra.';
  if (e?.code === '42501') return 'Du har inte behörighet att ändra rundan.';
  return text || 'Okänt fel.';
}

function dbUtfall(error: DbFel, data: unknown, saknas: string): Utfall {
  if (error) return arBestaendeDbFel(error) ? { typ: 'ge_upp', fel: felText(error) } : { typ: 'igen', orsak: error.message ?? '' };
  if (!data) return { typ: 'ge_upp', fel: saknas };
  return { typ: 'ok', rad: data };
}

type StorageFel = { statusCode?: string | number; status?: number; message?: string } | null;

/** Lagringens svar: 'ok' (också "finns redan" — förra försöket kom fram), 'igen' (nät, server) eller ett fel att ge upp på. */
export function storageUtfall(error: StorageFel): 'ok' | 'igen' | { fel: string } {
  if (!error) return 'ok';
  const kod = Number(error.statusCode ?? error.status ?? 0);
  const text = String(error.message ?? '').toLowerCase();
  if (kod === 409 || /exists|duplicate/.test(text)) return 'ok';
  if (/fetch|network|load failed|timeout|jwt|token/.test(text)) return 'igen';
  if (kod === 400 || kod === 403 || kod === 413 || kod === 415) {
    if (kod === 403 || /row-level|policy/.test(text)) return { fel: 'Rundan är avslutad — fotot går inte att lägga till.' };
    if (kod === 413) return { fel: 'Fotot är för stort.' };
    return { fel: error.message || 'Fotot kunde inte sparas.' };
  }
  return 'igen';
}

// ── Skrivningarna ────────────────────────────────────────────────────────────────────────────────────────────────

const PUNKT_SAKNAS = 'Punkten finns inte längre i rundan.';

export async function skicka(p: KoPost): Promise<Utfall> {
  switch (p.typ) {
    case 'svar': {
      const { data, error } = await supabase.from('egenkontroll_punkt')
        .update({ status: p.status, avvikelse_typ: p.status === 'avvikelse' ? undefined : null, besvarad: p.tid })
        .eq('id', p.punktId).eq('del', p.del).select('*').maybeSingle();
      return dbUtfall(error, data, PUNKT_SAKNAS);
    }
    case 'angra': {
      const { data, error } = await supabase.from('egenkontroll_punkt')
        .update({ status: null, avvikelse_typ: null, besvarad: null })
        .eq('id', p.punktId).eq('del', p.del).eq('status', p.svar).select('*').maybeSingle();
      if (error) return dbUtfall(error, data, '');
      // Noll rader = svaret står redan på något annat (ändrat efteråt): det finns inget att ångra, och inget att säga.
      return { typ: 'ok', rad: data ?? undefined };
    }
    case 'avvikelse': {
      const { data, error } = await supabase.from('egenkontroll_punkt')
        .update({ status: 'avvikelse', avvikelse_typ: p.avvikelseTyp, kommentar: p.kommentar, lat: p.lat, lng: p.lng, besvarad: p.tid })
        .eq('id', p.punktId).eq('del', 'plan').select('*').maybeSingle();
      return dbUtfall(error, data, PUNKT_SAKNAS);
    }
    case 'kommentar': {
      const { data, error } = await supabase.from('egenkontroll_punkt')
        .update({ kommentar: p.kommentar }).eq('id', p.punktId).select('*').maybeSingle();
      return dbUtfall(error, data, PUNKT_SAKNAS);
    }
    case 'rundkommentar': {
      const { data, error } = await supabase.from('egenkontroll')
        .update({ kommentar: p.kommentar }).eq('id', p.rundaId).eq('status', 'pagaende').select('*').maybeSingle();
      return dbUtfall(error, data, 'Rundan är avslutad — kommentaren går inte att ändra.');
    }
    case 'observation': {
      const { data, error } = await supabase.from('egenkontroll_punkt').insert({
        id: p.punktId, egenkontroll_id: p.rundaId, ordning: 0, del: 'observation', kalla: 'observation', rubrik: 'Observation',
        status: p.ton, avvikelse_typ: p.obsTyp, kommentar: p.kommentar, lat: p.lat, lng: p.lng, besvarad: p.tid,
      }).select('*').maybeSingle();
      if (error?.code === '23505') return { typ: 'ok' };   // raden finns redan: förra försöket kom fram
      return dbUtfall(error, data, 'Observationen kunde inte läsas tillbaka.');
    }
    case 'foto': {
      let uppladdad = p.uppladdad;
      if (!uppladdad) {
        const { error } = await supabase.storage.from(BUCKET)
          .upload(p.sokvag, new Blob([p.buf], { type: p.mime }), { contentType: p.mime, upsert: false });
        const u = storageUtfall(error as StorageFel);
        if (u === 'igen') return { typ: 'igen', orsak: error?.message };
        if (u !== 'ok') return { typ: 'ge_upp', fel: u.fel };
        uppladdad = true;
      }
      // Ett foto hör till en punkt ELLER en provyta (constraintet foto_hor_till_en_sak), aldrig båda.
      const { data, error } = await supabase.from('egenkontroll_foto').insert({
        id: p.fotoId, egenkontroll_id: p.rundaId, sokvag: p.sokvag, lat: p.lat, lng: p.lng, tagen: p.tagen,
        ...(p.provytaId ? { provyta_id: p.provytaId } : { punkt_id: p.punktId }),
      }).select('*').maybeSingle();
      if (error?.code === '23505') return { typ: 'ok' };   // raden finns redan: förra försöket kom fram
      // Punkten finns inte än (en observation som väntar i kön): försök igen, ge inte upp.
      if (error?.code === '23503') return { typ: 'igen', orsak: 'punkten är inte sparad än', uppladdad };
      if (error) {
        const u = dbUtfall(error, data, '');
        return u.typ === 'igen' ? { ...u, uppladdad } : u;
      }
      return { typ: 'ok', rad: data };
    }
    case 'notering': {
      const { data, error } = await skrivKoadFotoNotering(supabase, p);
      if (error?.code === '23505') return { typ: 'ok' };   // raden finns redan: förra försöket kom fram
      // Fotots rad finns inte än (låstriggern säger "hör inte till rundan", annars främmande nyckel): försök igen, ge inte upp.
      if (error && (error.code === '23503' || /hor inte till/i.test(error.message ?? ''))) return { typ: 'igen', orsak: 'fotot är inte sparat än' };
      return dbUtfall(error, data, 'Noteringen kunde inte läsas tillbaka.');
    }
    case 'orsak': {
      const { data, error } = await supabase.from('egenkontroll_orsak').upsert({
        punkt_id: p.punktId, egenkontroll_id: p.rundaId, orsaker: p.orsaker, foreslaget: p.foreslaget, atgard: p.atgard,
      }, { onConflict: 'punkt_id' }).select('*').maybeSingle();
      // Observationen finns inte än (främmande nyckel / "hör inte till"), eller tabellen finns inte än (migrationen inte körd):
      // orsaken ligger kvar i telefonen och skickas när det går. Den kastas aldrig.
      if (error && (error.code === '23503' || error.code === '42P01' || error.code === 'PGRST205' || /hor inte till/i.test(error.message ?? ''))) {
        return { typ: 'igen', orsak: 'orsaken väntar på observationen' };
      }
      return dbUtfall(error, data, 'Orsaken kunde inte läsas tillbaka.');
    }
    case 'obsandra': {
      const { data, error } = await supabase.from('egenkontroll_punkt')
        .update({ status: p.ton, avvikelse_typ: p.obsTyp, kommentar: p.kommentar })
        .eq('id', p.punktId).eq('kalla', 'observation').select('*').maybeSingle();
      return dbUtfall(error, data, 'Observationen finns inte längre.');
    }
    case 'obsbort': {
      // Fotoraderna följer med raden (ON DELETE CASCADE). Filerna tas bort EFTER raden, best effort: en föräldralös fil är ofarlig,
      // en rad som pekar på en borttagen fil är det inte.
      const { data: foton } = await supabase.from('egenkontroll_foto').select('sokvag').eq('punkt_id', p.punktId);
      const { error } = await supabase.from('egenkontroll_punkt').delete().eq('id', p.punktId).eq('kalla', 'observation').select('id');
      if (error) return dbUtfall(error, null, '');
      // Noll rader = redan borta (förra försöket kom fram): det är det vi ville.
      const sokvagar = ((foton ?? []) as { sokvag?: string }[]).map((f) => f.sokvag).filter((x): x is string => !!x);
      if (sokvagar.length > 0) { try { await supabase.storage.from(BUCKET).remove(sokvagar); } catch { /* */ } }
      return { typ: 'ok', rad: { id: p.punktId, borttagen: true } };
    }
    case 'provyta': {
      const m = p.matning;
      const { data, error } = await supabase.from('egenkontroll_provyta').update({
        antal_frisk: m.antalFrisk, antal_skadad: m.antalSkadad, stickvagsbredd_m: m.stickvagsbreddM, stickvagsavstand_m: m.stickvagsavstandM,
        grundyta_m2_ha: m.grundytaM2Ha, markt_i_falt: m.markessnitslad, noggrannhet_m: m.noggrannhetM, kommentar: m.kommentar,
        overhoppad: false, matt: p.tid,
      }).eq('id', p.provytaId).select('*').maybeSingle();
      return dbUtfall(error, data, 'Provytan finns inte längre i rundan.');
    }
    case 'provytahopp': {
      const { data, error } = await supabase.from('egenkontroll_provyta')
        .update({ overhoppad: true, kommentar: p.skal, matt: p.tid }).eq('id', p.provytaId).select('*').maybeSingle();
      return dbUtfall(error, data, 'Provytan finns inte längre i rundan.');
    }
    case 'stubbe': {
      // 1. Bilden, 2. fotoraden med sitt värde (appens id: 23505 = redan sparad), 3. punktens medelvärde ur ALLA stubbfoton på punkten.
      // Ett omförsök efter steg 2 gör bara om steg 3, så medelvärdet kan aldrig glida ifrån sina foton.
      let uppladdad = p.uppladdad;
      if (!uppladdad) {
        const { error } = await supabase.storage.from(BUCKET)
          .upload(p.sokvag, new Blob([p.buf], { type: p.mime }), { contentType: p.mime, upsert: false });
        const u = storageUtfall(error as StorageFel);
        if (u === 'igen') return { typ: 'igen', orsak: error?.message };
        if (u !== 'ok') return { typ: 'ge_upp', fel: u.fel };
        uppladdad = true;
      }
      const { error: fotoFel } = await supabase.from('egenkontroll_foto').insert({
        id: p.fotoId, egenkontroll_id: p.rundaId, punkt_id: p.punktId, sokvag: p.sokvag, tackningsgrad: p.tackningsgrad,
        lat: p.lat, lng: p.lng, tagen: p.tagen,
      }).select('id').maybeSingle();
      if (fotoFel && fotoFel.code !== '23505') {
        const u = dbUtfall(fotoFel, null, '');
        return u.typ === 'igen' ? { ...u, uppladdad } : u;
      }
      const { data: alla, error: lasFel } = await supabase.from('egenkontroll_foto')
        .select('tackningsgrad').eq('punkt_id', p.punktId).not('tackningsgrad', 'is', null);
      if (lasFel) return { typ: 'igen', orsak: lasFel.message, uppladdad };
      const varden = ((alla ?? []) as { tackningsgrad: number }[]).map((r) => Number(r.tackningsgrad)).filter((v) => Number.isFinite(v));
      if (varden.length === 0) return { typ: 'igen', orsak: 'stubben kunde inte läsas tillbaka', uppladdad };
      const medel = tillNarmaste5(varden.reduce((a, b) => a + b, 0) / varden.length);
      const { data, error } = await supabase.from('egenkontroll_punkt')
        .update({ status: stubbeDom(medel).status, varde_bekraftat: medel, besvarad: p.tagen })
        .eq('id', p.punktId).eq('del', 'matning').select('*').maybeSingle();
      if (error) { const u = dbUtfall(error, data, ''); return u.typ === 'igen' ? { ...u, uppladdad } : u; }
      return data ? { typ: 'ok', rad: data } : { typ: 'ge_upp', fel: PUNKT_SAKNAS };
    }
    case 'noteringandra': {
      const { data, error } = await skrivKoadNoteringAndring(supabase, p);
      return dbUtfall(error, data, 'Noteringen finns inte längre.');
    }
    case 'noteringbort': {
      const { error } = await taBortKoadNotering(supabase, p.noteringId);
      // Noll rader = redan borta. Bara ett fel är ett fel.
      return error ? dbUtfall(error, null, '') : { typ: 'ok', rad: { id: p.noteringId, borttagen: true } };
    }
  }
}

// ── Kön i appen ──────────────────────────────────────────────────────────────────────────────────────────────────

let kon: Promise<EgenkontrollKo> | null = null;
function hamtaKo(): Promise<EgenkontrollKo> {
  if (!kon) {
    kon = (async () => {
      const lager = (await skapaIndexedDbKoLager()) ?? skapaMinnesKoLager();
      return skapaEgenkontrollKo({
        lager,
        skicka,
        // Utan session väntar kön (den gamla sessionen förnyas när nätet kommer). getSession läser lokalt — ingen förfrågan.
        kanSkicka: async () => { try { const { data } = await supabase.auth.getSession(); return !!data?.session; } catch { return false; } },
        paForandring: meddela,
        paSkickad: (post, rad) => {
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<SkickadDetalj>(EGENKONTROLL_KO_SKICKAD, { detail: { post, rad } }));
        },
      });
    })();
  }
  return kon;
}

/** Lägger till en sak i kön och försöker skicka direkt. Kastar bara om telefonen inte kan spara (inte för att nätet saknas). */
export async function laggIEgenkontrollKo(post: NyPost): Promise<void> {
  const ko = await hamtaKo();
  await ko.laggTill(post);
  void korEgenkontrollKo(true);
}

export async function egenkontrollKoPoster(rundaId?: string): Promise<KoPost[]> { return (await hamtaKo()).poster(rundaId); }
export async function slangEgenkontrollPost(nyckel: string): Promise<void> { return (await hamtaKo()).slang(nyckel); }

/** Ett varv. Web Locks: bara en flik skickar åt gången. */
export async function korEgenkontrollKo(tvinga = false): Promise<void> {
  try {
    const ko = await hamtaKo();
    const nav: any = typeof navigator === 'undefined' ? null : navigator;
    if (nav?.locks?.request) await nav.locks.request('egenkontroll-ko', { ifAvailable: !tvinga }, async (lock: unknown) => { if (lock) await ko.kor(tvinga); });
    else await ko.kor(tvinga);
  } catch { /* nästa trigger försöker igen */ }
}

/** Triggers: nu, när nätet kommer tillbaka, när appen blir synlig och var 10:e sekund. Anropas EN gång (global startare). */
export function startaEgenkontrollKoTriggers(): () => void {
  if (typeof window === 'undefined') return () => {};
  const online = () => { void korEgenkontrollKo(true); };
  const synlig = () => { if (document.visibilityState === 'visible') void korEgenkontrollKo(true); };
  const tick = () => { if (document.visibilityState === 'visible') void korEgenkontrollKo(false); };
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', synlig);
  const iv = window.setInterval(tick, 10_000);
  void korEgenkontrollKo(true);
  return () => { window.removeEventListener('online', online); document.removeEventListener('visibilitychange', synlig); window.clearInterval(iv); };
}
