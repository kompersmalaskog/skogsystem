import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { buildFortnoxAuthUrl } from "@/lib/lonesystem/fortnox";
import { säkraKopplingFinns, fortnoxRedirectUri } from "@/lib/lonesystem/server";
import { kravRoll, ADMIN_ROLLER } from "@/lib/auth/server";

/**
 * Startar Fortnox OAuth-flödet.
 * Genererar state, sparar i httpOnly cookie (10 min), redirectar till Fortnox.
 *
 * BARA ADMIN (Martin 2026-12-11: ekonomin ska bara admin se). Rutten är
 * undantagen i middleware (ingen omdirigering till /login), så vakten måste
 * sitta här — annars kunde vem som helst koppla appen mot ett annat
 * Fortnox-konto och skriva över företagets nycklar.
 */
export async function GET(req: Request) {
  const vakt = await kravRoll(ADMIN_ROLLER);
  if (!vakt.ok) return vakt.res;
  try {
    await säkraKopplingFinns();
    const state = crypto.randomBytes(32).toString("hex");
    const redirectUri = fortnoxRedirectUri(req);
    const authUrl = buildFortnoxAuthUrl(state, redirectUri);

    const res = NextResponse.redirect(authUrl);
    res.cookies.set("fortnox_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/fortnox",
      maxAge: 600, // 10 min
    });
    return res;
  } catch (e: any) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 500 });
  }
}
