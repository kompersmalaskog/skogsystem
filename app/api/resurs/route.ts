import { NextRequest, NextResponse } from "next/server";
import { autentisera, supaService, kanRedigera, selectResurs, ekonomiUtanRatt } from "@/lib/resurs-auth";
import { kontrolltyperForResurs, type Resurstyp } from "@/lib/kontrolltyper";
import { giltigtBesiktningsDatum, kravBesiktning } from "@/lib/fordon/vy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Kontroller som ska finnas för en ny resurs skapas automatiskt ur
// kontrolltyperna (intervall från standard; datum/mätarvärde sätts först vid
// registrerad åtgärd → age-only tills dess). Ger KOMMANDE något att fyllas av.
//
// Besiktningen får sitt datum direkt (nasta_forfall = "besiktigas senast"): utan det är den auto-skapade kontrollen
// en tom rad som säger "Datum saknas", och datumet är hela anledningen att fordonet läggs in. Vet man inte datumet
// sätts inget — den raden ÄR "Datum saknas", valt medvetet i formuläret.
function defaultKontroller(resurs_id: string, typ: Resurstyp, besiktningForfall: string | null) {
  return kontrolltyperForResurs(typ).map((kt) => {
    const enhet = kt.enhet(typ);
    const iv = kt.standardintervall(typ);
    return {
      resurs_id,
      typ: kt.nyckel,
      ...(kt.nyckel === "besiktning" && besiktningForfall ? { nasta_forfall: besiktningForfall } : {}),
      intervall_manader: enhet === "manader" ? iv : null,
      intervall_timmar: enhet === "timmar" ? iv : null,
      intervall_km: enhet === "km" ? iv : null,
    };
  });
}

// Fält en klient får sätta vid skapande (ekonomi ingår men gate:as separat).
const SKRIVBARA = [
  "namn", "typ", "regnr", "serienr", "marke", "modell", "arsmodell",
  "avstalld", "matarstallning", "matare_avlast", "anteckning",
  "har_vinterhjul", "hjul_forvaring",
  "inkopsdatum", "inkopspris",
] as const;

export async function GET() {
  const { user, roll } = await autentisera();
  if (!user) return NextResponse.json({ ok: false, error: "Ej inloggad" }, { status: 401 });

  const supabase = supaService();
  // Fältfiltrering i select() (#3, läsriktning) + kontroller inbäddade.
  const { data, error } = await supabase
    .from("resurs")
    .select(`${selectResurs(roll)}, kontroll(*)`)
    .eq("aktiv", true)
    .order("typ")
    .order("namn");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, resurs: data || [] });
}

export async function POST(req: NextRequest) {
  const { user, roll } = await autentisera();
  if (!user) return NextResponse.json({ ok: false, error: "Ej inloggad" }, { status: 401 });
  if (!kanRedigera(roll)) return NextResponse.json({ ok: false, error: "Kräver admin" }, { status: 403 });

  const body = await req.json();
  if (ekonomiUtanRatt(roll, body)) {
    return NextResponse.json({ ok: false, error: "Ekonomifält kräver admin" }, { status: 403 });
  }

  const payload: any = {};
  for (const k of SKRIVBARA) if (k in body) payload[k] = body[k];
  payload.namn = String(payload.namn || "").trim();
  if (payload.regnr) payload.regnr = String(payload.regnr).toUpperCase().replace(/\s+/g, "");
  if (!payload.namn || !payload.typ) {
    return NextResponse.json({ ok: false, error: "namn och typ krävs" }, { status: 400 });
  }

  // Besiktningen kräver ett svar för fordon på hjul: ett datum, eller ett uttryckligt "vet inte".
  // En tyst tom ruta är inget svar — då skapas inget fordon.
  let besiktningForfall: string | null = null;
  if (kravBesiktning(payload.typ)) {
    const idag = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
    if (typeof body.besiktning_forfall === "string" && body.besiktning_forfall) {
      if (!giltigtBesiktningsDatum(body.besiktning_forfall, idag)) {
        return NextResponse.json({ ok: false, error: "besiktning_forfall är inget giltigt datum" }, { status: 400 });
      }
      besiktningForfall = body.besiktning_forfall;
    } else if (body.besiktning_vet_inte !== true) {
      return NextResponse.json({ ok: false, error: "besiktning krävs: ange besiktning_forfall eller besiktning_vet_inte" }, { status: 400 });
    }
  }

  const supabase = supaService();
  const { data, error } = await supabase.from("resurs").insert(payload).select("id, typ").single();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  // Auto-skapa kontroller för den nya resursen.
  const kontroller = defaultKontroller(data.id, data.typ as Resurstyp, besiktningForfall);
  if (kontroller.length) {
    const { error: kFel } = await supabase.from("kontroll").insert(kontroller);
    if (kFel) return NextResponse.json({ ok: false, error: `Resurs skapad men kontroller misslyckades: ${kFel.message}` }, { status: 500 });
  }

  // Läs tillbaka fält-filtrerat + kontroller.
  const { data: full } = await supabase.from("resurs").select(`${selectResurs(roll)}, kontroll(*)`).eq("id", data.id).single();
  return NextResponse.json({ ok: true, resurs: full });
}
