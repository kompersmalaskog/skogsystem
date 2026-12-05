import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { kravRoll, ADMIN_ROLLER } from "@/lib/auth/server";
import { idagStockholm } from "@/lib/grotvy/format";
import { koaTidskravPaminnelser } from "@/lib/tidskrav/paminnelse-ko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET|POST /api/tidskrav/paminnelse
 *
 * Köar push-påminnelser om markägarens tidskrav (1 månad, 2 veckor och 1 vecka före, och dagen efter när tiden gått) till alla admin.
 * /api/notis/flush (var 5:e minut) bygger texten och skickar. Logik: lib/tidskrav/paminnelse + paminnelse-ko.
 *
 * Schema: Vercel-cron 05:05 UTC (vercel.json) → Bearer CRON_SECRET, SKARPT. En inloggad admin kan anropa rutten i webbläsaren — då är det
 * en TORRKÖRNING (inget köas) om inte ?skarp=1 anges; ?dry=1 ger alltid torrkörning. Svaret är rapporten som JSON. ok:false → 500.
 */
async function behorighet(req: NextRequest): Promise<{ svar: NextResponse | null; arCron: boolean }> {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") === `Bearer ${secret}`) return { svar: null, arCron: true };
  const vakt = await kravRoll(ADMIN_ROLLER);
  return vakt.ok ? { svar: null, arCron: false } : { svar: vakt.res, arCron: false };
}

async function kor(req: NextRequest) {
  const { svar, arCron } = await behorighet(req);
  if (svar) return svar;
  const url = new URL(req.url);
  const dry = url.searchParams.get("dry") === "1" || (!arCron && url.searchParams.get("skarp") !== "1");
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const rapport = await koaTidskravPaminnelser(sb, { idag: idagStockholm(), dry });
  if (!rapport.ok) console.error("[tidskrav/paminnelse]", rapport.fel);
  else console.info(`[tidskrav/paminnelse] ${dry ? "torr" : "skarp"} ${rapport.idag}: ${rapport.kandidater.length} påminnelser, ${rapport.koade.length} köade, ${rapport.redanKoade.length} fanns redan`);
  return NextResponse.json({ lage: dry ? "torrkörning — inget köades" : "skarp", ...rapport }, { status: rapport.ok ? 200 : 500 });
}

export async function GET(req: NextRequest) { return kor(req); }
export async function POST(req: NextRequest) { return kor(req); }
