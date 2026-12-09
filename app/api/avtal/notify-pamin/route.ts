import { NextRequest, NextResponse } from "next/server";
import { kravRoll, ADMIN_ROLLER } from "@/lib/auth/server";
import { createClient } from "@supabase/supabase-js";
import { skickaPushTillMedarbetare } from "@/lib/push/skickaTillMedarbetare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/avtal/notify-pamin
 *
 * Kollar alla aktiva avtal med slut_datum 30/7/0 dagar bort. För varje
 * match som inte redan notifierats, skickar push till alla admin. Bokför i
 * avtal_pamin_skickad.
 *
 * Schema: Vercel-cron (vercel.json, 05:10 UTC) → Bearer CRON_SECRET, den enda bearer som middleware släpper igenom
 * utan session. Det gamla pg_cron-jobbet avtal-daily-notify skickade aldrig något: vault-secrets avtal_notify_* fanns
 * inte, så funktionen returnerade NULL varje dag medan cron-loggen sa "succeeded". AVTAL_NOTIFY_SECRET accepteras
 * fortfarande för manuell körning med bearer, men middleware släpper inte igenom den — en manuell körning görs som
 * inloggad admin.
 *
 * Pushen skickas DIREKT härifrån (lib/push/skickaTillMedarbetare), inte via fetch till /api/notify: den rutten kräver
 * en inloggad admin, fetchen bar ingen session och fick 401 varje gång — medan rutten ändå räknade utskicket som lyckat
 * och bokförde påminnelsen som skickad. Bokföringen sker nu bara när minst en admin faktiskt fick pushen; fick ingen
 * den svarar rutten 500 så det syns i cron-loggen, och påminnelsen kan skickas om samma dag.
 */

const KATEGORI_LABEL: Record<string, string> = {
  telefon: "Telefon",
  friskvard: "Friskvård",
  forsakring: "Försäkring",
  leasing: "Leasing",
  programvara: "Programvara",
  ovrigt: "Avtal",
};

function idagStr() { return new Date().toISOString().slice(0, 10); }
function addDagar(dagar: number) {
  const d = new Date();
  d.setDate(d.getDate() + dagar);
  return d.toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  // CRON_SECRET = Vercel-cron; AVTAL_NOTIFY_SECRET = manuell med bearer; annars en inloggad admin. Ingen nyckel i URL:en.
  const godkand = [process.env.CRON_SECRET, process.env.AVTAL_NOTIFY_SECRET]
    .some((s) => s && auth === `Bearer ${s}`);
  if (!godkand) {
    const vakt = await kravRoll(ADMIN_ROLLER);
    if (!vakt.ok) return vakt.res;
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  const { data: avtalLista, error } = await supabase
    .from("avtal")
    .select("id, namn, kategori, leverantor, slut_datum")
    .eq("aktiv", true)
    .not("slut_datum", "is", null);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const { data: mottagare } = await supabase
    .from("medarbetare")
    .select("id, namn")
    .in("roll", ["admin"])
    .eq("aktiv", true);

  const mål = [
    { dagar: 30, label: "om 30 dagar" },
    { dagar: 7, label: "om 7 dagar" },
    { dagar: 0, label: "idag" },
  ];

  const utskick: any[] = [];
  const hoppade: any[] = [];
  const ejLevererade: any[] = [];

  for (const a of avtalLista || []) {
    if (!a.slut_datum) continue;
    const träff = mål.find(m => addDagar(m.dagar) === a.slut_datum);
    if (!träff) continue;

    const { data: redan } = await supabase
      .from("avtal_pamin_skickad")
      .select("id")
      .eq("avtal_id", a.id)
      .eq("datum", a.slut_datum)
      .eq("dagar_fore", träff.dagar)
      .maybeSingle();
    if (redan) { hoppade.push({ avtal_id: a.id }); continue; }

    const title = träff.dagar === 0
      ? `${KATEGORI_LABEL[a.kategori] || 'Avtal'} går ut idag — ${a.namn}`
      : `${KATEGORI_LABEL[a.kategori] || 'Avtal'} ${träff.label} — ${a.namn}`;
    const body = `${a.leverantor ? a.leverantor + " · " : ""}${a.slut_datum}`;

    let levererad = false;
    for (const m of mottagare || []) {
      try {
        const u = await skickaPushTillMedarbetare(supabase, m.id, { title, body, url: "/avtal", tag: `avtal-pamin-${a.id}-${träff.dagar}` });
        utskick.push({ avtal_id: a.id, mottagare: m.namn, ok: u.ok, skickat: u.skickat, fel: u.fel });
        if (u.ok) levererad = true;
      } catch (e: any) {
        utskick.push({ avtal_id: a.id, mottagare: m.namn, ok: false, fel: e?.message || String(e) });
      }
    }

    // Bokför bara när någon fick pushen. Annars är påminnelsen inte skickad, och en omkörning samma dag ska få försöka igen.
    if (!levererad) { ejLevererade.push({ avtal_id: a.id, datum: a.slut_datum, dagar_fore: träff.dagar }); continue; }
    await supabase.from("avtal_pamin_skickad").insert({
      avtal_id: a.id,
      datum: a.slut_datum,
      dagar_fore: träff.dagar,
    });
  }

  // En påminnelse som skulle gått ut idag men inte nådde någon är ett fel — status 500 syns i cron-loggen.
  const ok = ejLevererade.length === 0;
  if (!ok) console.error("[avtal/notify-pamin] ingen fick pushen för:", JSON.stringify(ejLevererade));
  return NextResponse.json({
    ok,
    idag: idagStr(),
    utskick_antal: utskick.length,
    hoppade_antal: hoppade.length,
    ej_levererade_antal: ejLevererade.length,
    utskick,
    hoppade,
    ej_levererade: ejLevererade,
  }, { status: ok ? 200 : 500 });
}

export async function GET(req: NextRequest) { return POST(req); }
