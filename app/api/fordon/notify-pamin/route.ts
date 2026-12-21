import { NextRequest, NextResponse } from "next/server";
import { kravRoll, ADMIN_ROLLER } from "@/lib/auth/server";
import { createClient } from "@supabase/supabase-js";
import { KONTROLLTYPER, arFordonKontroll, type Kontrolltypnyckel } from "@/lib/kontrolltyper";
import { skickaPushTillMedarbetare } from "@/lib/push/skickaTillMedarbetare";
import { dagarKvar, paminnelseSteg, paminnelseRubrik } from "@/lib/paminnelse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/fordon/notify-pamin
 *
 * Läser `kontroll`. För varje aktiv kontroll (på aktiv resurs) vars nasta_forfall är högst 30/7/0 dagar bort skickas
 * push till alla admin — TRÖSKEL, inte exakt dag (lib/paminnelse.ts): det tätaste steget som gäller, en gång per
 * (kontroll, datum, steg) via fordon_pamin_skickad(kontroll_id, datum, dagar_fore). En missad dag eller ett fordon som
 * läggs in med 27 dagar kvar får alltså sin påminnelse vid nästa körning i stället för att tyst passera. Mätarbaserade
 * kontroller (nasta_forfall NULL) hanteras inte här — de har inget datum att schemalägga mot.
 *
 * Pushen skickas DIREKT härifrån (lib/push/skickaTillMedarbetare), inte via fetch till /api/notify: den rutten kräver
 * en inloggad admin och middleware släpper bara igenom en bearer, så fetchen fick 401 varje gång och ingen push gick
 * någonsin ut — samtidigt som dedup-raden skrevs, så påminnelsen var förbrukad. Dedup-raden skrivs nu bara när minst
 * en admin faktiskt fick pushen. Fick ingen den (inga enheter, VAPID saknas, alla misslyckades) svarar rutten 500, så
 * det syns i cron-loggen, och påminnelsen kan skickas om samma dag.
 *
 * Autentisering: Vercel-cron (vercel.json, 05:00 UTC) skickar Authorization:
 * Bearer $CRON_SECRET automatiskt — det är den enda bearer som middleware
 * släpper igenom utan session. pg_cron-jobbet fordon-daily-notify skickade
 * Bearer <vault fordon_notify_secret> och fick 401 "Ej inloggad" av
 * middleware varje morgon sedan API-låsningen (#489/#490) — påminnelserna
 * var döda utan att cronet märkte det (net.http_post = "succeeded").
 * FORDON_NOTIFY_SECRET accepteras fortfarande för manuell körning.
 */

function idagStr() {
  return new Date().toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  // CRON_SECRET = Vercel-cron (samma mönster som fortnox/sync-*); FORDON_NOTIFY_SECRET = manuell/pg_cron.
  const godkand = [process.env.CRON_SECRET, process.env.FORDON_NOTIFY_SECRET]
    .some((s) => s && auth === `Bearer ${s}`);
  if (!godkand) {
    // Manuell körning: bara en inloggad admin. Ingen nyckel i URL:en.
    const vakt = await kravRoll(ADMIN_ROLLER);
    if (!vakt.ok) return vakt.res;
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  // Kontroller med datummål + tillhörande resurs.
  const { data: kontroller, error: kErr } = await supabase
    .from("kontroll")
    .select("id, typ, nasta_forfall, aktiv, resurs:resurs_id ( id, namn, regnr, aktiv )")
    .eq("aktiv", true)
    .not("nasta_forfall", "is", null);
  if (kErr) return NextResponse.json({ ok: false, error: kErr.message }, { status: 500 });

  const { data: mottagare } = await supabase
    .from("medarbetare")
    .select("id, namn")
    .in("roll", ["admin"])
    .eq("aktiv", true);

  const utskick: any[] = [];
  const hoppade: any[] = [];
  const fel: any[] = [];
  const ejLevererade: any[] = [];
  const idag = idagStr();

  for (const k of kontroller || []) {
    const resurs: any = Array.isArray((k as any).resurs) ? (k as any).resurs[0] : (k as any).resurs;
    if (!resurs || !resurs.aktiv) continue;
    // Service visas inte längre i Fordon (Martin 2026-11-06) — ingen påminnelse om den heller.
    if (!arFordonKontroll((k as any).typ)) continue;

    const datum: string = (k as any).nasta_forfall;
    const kvar = dagarKvar(datum, idag);
    const steg = paminnelseSteg(kvar);
    if (steg === null) continue;

    // Dedup på kontroll_id (#5).
    const { data: finnsRedan } = await supabase
      .from("fordon_pamin_skickad")
      .select("id")
      .eq("kontroll_id", (k as any).id)
      .eq("datum", datum)
      .eq("dagar_fore", steg)
      .maybeSingle();
    if (finnsRedan) {
      hoppade.push({ kontroll_id: (k as any).id, datum, dagar_fore: steg });
      continue;
    }

    const etikett = KONTROLLTYPER[(k as any).typ as Kontrolltypnyckel]?.etikett || (k as any).typ;
    const identifierare = resurs.regnr || resurs.namn;
    const title = paminnelseRubrik(etikett, kvar, identifierare);
    const body = `${resurs.namn}${resurs.regnr ? ` (${resurs.regnr})` : ""} · ${datum}`;

    let levererad = false;
    for (const m of mottagare || []) {
      try {
        const u = await skickaPushTillMedarbetare(supabase, m.id, { title, body, url: "/kontroller", tag: `fordon-pamin-${(k as any).id}-${steg}` }, { typ: "fordon_pamin", kalla: `fordon-pamin:${(k as any).id}:${steg}:${m.id}` });
        utskick.push({ kontroll_id: (k as any).id, datum, dagar_fore: steg, mottagare: m.namn, ok: u.ok, skickat: u.skickat, fel: u.fel });
        if (u.ok) levererad = true;
      } catch (e: any) {
        fel.push({ kontroll_id: (k as any).id, datum, dagar_fore: steg, mottagare: m.namn, error: e?.message || String(e) });
      }
    }

    // Bokför bara när någon fick pushen. Annars är påminnelsen inte skickad, och en omkörning samma dag ska få försöka igen.
    if (!levererad) {
      ejLevererade.push({ kontroll_id: (k as any).id, datum, dagar_fore: steg });
      continue;
    }
    await supabase.from("fordon_pamin_skickad").insert({
      kontroll_id: (k as any).id,
      handelse_typ: (k as any).typ,
      datum,
      dagar_fore: steg,
    });
  }

  // En påminnelse som skulle gått ut idag men inte nådde någon är ett fel — status 500 syns i cron-loggen.
  const ok = ejLevererade.length === 0;
  if (!ok) console.error("[fordon/notify-pamin] ingen fick pushen för:", JSON.stringify(ejLevererade));
  return NextResponse.json({
    ok,
    kört_vid: new Date().toISOString(),
    idag,
    utskick_antal: utskick.length,
    hoppade_antal: hoppade.length,
    ej_levererade_antal: ejLevererade.length,
    fel_antal: fel.length,
    utskick,
    hoppade,
    ej_levererade: ejLevererade,
    fel,
  }, { status: ok ? 200 : 500 });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
