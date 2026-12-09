// Klockans inloggning (säker hemkomst). Klockan har inget tangentbord för e-post och lösenord, så:
//  1. Föraren öppnar /hemkomst i Skogsystem (inloggad) och trycker "Koppla klockan" → sex siffror, giltiga i 10 minuter.
//  2. Siffrorna skrivs in på klockan → /api/hemkomst/koppla byter dem mot en lång slumpad token, som klockan sparar.
//  3. Klockan skickar token som "Authorization: Bearer <token>". Databasen har bara tokenens sha256.
// Server-only (node:crypto, service role).

import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const KOD_GILTIG_MIN = 10;

export const nyToken = (): string => randomBytes(32).toString('base64url');
export const tokenHash = (token: string): string => createHash('sha256').update(token).digest('hex');
export const nyKod = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const arKod = (k: unknown): k is string => typeof k === 'string' && /^[0-9]{6}$/.test(k);

export function bearerToken(authorization: string | null): string | null {
  const m = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(authorization ?? '');
  return m ? m[1] : null;
}

export function serviceKlient(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

/** Vilken medarbetare klockan tillhör, eller null (okänd, borttagen eller ingen token). Uppdaterar senast sedd. */
export async function klockansMedarbetare(sb: SupabaseClient, authorization: string | null): Promise<{ id: string; namn: string | null } | null> {
  const token = bearerToken(authorization);
  if (!token) return null;
  const r = await sb.from('hemkomst_klocka')
    .select('id, medarbetare_id, medarbetare:medarbetare_id(namn, aktiv)')
    .eq('token_hash', tokenHash(token)).is('borttagen_tid', null).maybeSingle();
  if (r.error || !r.data) return null;
  const med = (Array.isArray((r.data as any).medarbetare) ? (r.data as any).medarbetare[0] : (r.data as any).medarbetare) as { namn: string | null; aktiv: boolean | null } | null;
  if (med?.aktiv === false) return null;
  await sb.from('hemkomst_klocka').update({ senast_sedd_tid: new Date().toISOString() }).eq('id', (r.data as any).id);
  return { id: (r.data as any).medarbetare_id, namn: med?.namn ?? null };
}
