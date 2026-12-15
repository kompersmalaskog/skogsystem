import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { kravRoll, ADMIN_ROLLER } from "@/lib/auth/server";
import { getFortnoxClient, serverSupabase } from "@/lib/lonesystem/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/fortnox/sync-supplier-invoices
 *
 * Ögonblicksbild av Fortnox EJ BOKFÖRDA leverantörsfakturor → fortnox_lev_faktura_rader.
 * Alla rader skrivs med ett nytt synk_id, sedan tas tidigare ögonblicksbilder bort — en faktura som
 * bokförts sedan förra natten försvinner alltså härifrån (och finns då i fortnox_voucher_rows).
 *
 * Kräver scopen "supplierinvoice" (lib/lonesystem/fortnox.ts). En token utan den svarar 403: då skrivs
 * läget 'saknar_behorighet' och ingenting tas bort — vyn visar då ingen rad, aldrig "0 fakturor".
 *
 * Auktorisering: Bearer <FORTNOX_SYNC_SECRET> / <CRON_SECRET> (cron) eller en inloggad admin.
 */

function auktoriseradCron(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") || "";
  for (const secret of [process.env.FORTNOX_SYNC_SECRET, process.env.CRON_SECRET]) {
    if (secret && auth === `Bearer ${secret}`) return true;
  }
  return false;
}

type ListItem = { GivenNumber: number | string };
type Detalj = {
  SupplierInvoice?: {
    GivenNumber: number | string;
    SupplierName?: string | null;
    InvoiceDate: string;
    SupplierInvoiceRows?: Array<{
      Account?: number | string | null;
      Debit?: number | string | null;
      Credit?: number | string | null;
      CostCenter?: string | null;
      Project?: string | null;
    }>;
  };
};

class SaknarBehorighet extends Error {}

export async function POST(req: NextRequest) {
  const start = Date.now();
  if (!auktoriseradCron(req) && !(await kravRoll(ADMIN_ROLLER)).ok) {
    return NextResponse.json({ ok: false, error: "Obehörig" }, { status: 401 });
  }
  const supabase = serverSupabase();
  await supabase
    .from("fortnox_sync_state")
    .update({ lev_last_sync_at: new Date().toISOString(), lev_last_status: "pågår", lev_last_error: null })
    .eq("id", 1);

  try {
    const client = (await getFortnoxClient()) as any;
    const accessToken: string = client.accessToken;
    async function fortnox(path: string): Promise<any> {
      const r = await fetch(`https://api.fortnox.se${path}`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        cache: "no-store",
      });
      if (r.status === 403) throw new SaknarBehorighet(`Fortnox ${path} → 403`);
      if (!r.ok) throw new Error(`Fortnox ${path} → HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
      return r.json();
    }

    const lista: ListItem[] = [];
    for (let page = 1; page <= 30; page++) {
      const data = await fortnox(`/3/supplierinvoices?filter=unbooked&limit=500&page=${page}`);
      const sida: ListItem[] = data.SupplierInvoices || [];
      lista.push(...sida);
      const totalPages = data.MetaInformation?.["@TotalPages"] || 1;
      if (page >= totalPages || sida.length === 0) break;
    }

    const synkId = randomUUID();
    const rader: any[] = [];
    for (const f of lista) {
      const d: Detalj = await fortnox(`/3/supplierinvoices/${encodeURIComponent(String(f.GivenNumber))}`);
      const v = d.SupplierInvoice;
      if (!v) continue;
      (v.SupplierInvoiceRows || []).forEach((r, i) => {
        const konto = r.Account == null ? "" : String(r.Account).trim();
        if (!/^\d{4}$/.test(konto)) return; // rader utan konto (text) bär inga pengar
        rader.push({
          synk_id: synkId,
          given_number: Number(v.GivenNumber),
          leverantor: v.SupplierName || null,
          fakturadatum: v.InvoiceDate,
          row_num: i + 1,
          account: konto,
          debit: Number(r.Debit) || 0,
          credit: Number(r.Credit) || 0,
          costcenter: r.CostCenter || null,
          project: r.Project || null,
        });
      });
    }

    for (let i = 0; i < rader.length; i += 500) {
      const { error } = await supabase.from("fortnox_lev_faktura_rader").insert(rader.slice(i, i + 500));
      if (error) throw new Error(`DB insert: ${error.message}`);
    }
    // Den nya bilden gäller från och med nu; först därefter tas de gamla bort.
    await supabase.from("fortnox_sync_state").update({
      lev_last_sync_at: new Date().toISOString(),
      lev_last_status: "ok",
      lev_last_error: null,
      lev_count: lista.length,
      lev_synk_id: synkId,
    }).eq("id", 1);
    const { error: delErr } = await supabase.from("fortnox_lev_faktura_rader").delete().neq("synk_id", synkId);
    if (delErr) throw new Error(`DB delete: ${delErr.message}`);

    return NextResponse.json({ ok: true, fakturor: lista.length, rader: rader.length, duration_sek: Math.round((Date.now() - start) / 1000) });
  } catch (e: any) {
    const saknar = e instanceof SaknarBehorighet;
    await supabase.from("fortnox_sync_state").update({
      lev_last_status: saknar ? "saknar_behorighet" : "fel",
      lev_last_error: e?.message || String(e),
    }).eq("id", 1);
    return NextResponse.json(
      { ok: false, error: saknar ? "Fortnox-kopplingen saknar behörighet för leverantörsfakturor — godkänn kopplingen igen under Admin → Lönesystem." : (e?.message || String(e)) },
      { status: saknar ? 403 : 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
