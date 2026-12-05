/**
 * GET /api/markeringar/foraldralosa?objekt=<id>&ids=<marker_id>,<marker_id> — raderingsloggen för markeringar som kommentarer pekar på men som inte finns längre
 * (Martin 2026-12-05). Bara admin: loggen säger vem som raderade. Svaret bär datan som krävs för att lägga tillbaka symbolen exakt där den satt.
 */
import { NextResponse } from "next/server";
import { kravRoll, ADMIN_ROLLER } from "@/lib/auth/server";
import { adminSupabase } from "@/lib/auth/admin";
import { lasRaderingsLogg } from "@/lib/markeringSkyddServer";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const vakt = await kravRoll(ADMIN_ROLLER);
  if (!vakt.ok) return vakt.res;
  const url = new URL(request.url);
  const objekt = url.searchParams.get("objekt") ?? "";
  if (!/^[0-9a-fA-F-]{36}$/.test(objekt)) return NextResponse.json({ ok: false, error: "Objekt saknas." }, { status: 400 });
  const ids = (url.searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const r = await lasRaderingsLogg(adminSupabase(), objekt, ids);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.fel }, { status: 500 });
  return NextResponse.json({ ok: true, rader: r.rader });
}
