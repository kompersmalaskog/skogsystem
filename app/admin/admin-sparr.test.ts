import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Bara rollen admin kommer in i /admin — samma som databasens ar_admin(). Sidan släppte förut in
 * 'chef' också, men reglerna på gs_avtal, atk_val, lönesystem-tabellerna och medarbetare släpper bara
 * igenom admin, så en chef hade sett en nästan tom admin.
 */
let roll: string | null = "admin";
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { email: "x@example.se" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: roll ? { id: "m1", namn: "X", roll } : null }) }) }) }),
  }),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error("REDIRECT:" + u); },
  notFound: () => { throw new Error("NOTFOUND"); },
}));
vi.mock("@/components/admin/AdminClient", () => ({ default: () => null }));
vi.mock("@/lib/markagarrapport/aggregate", () => ({ aggregateMarkagarRapport: async () => ({ status: "objekt_saknas" }) }));
vi.mock("@/components/markagarrapport/SkogenKarta", () => ({ default: () => null }));
vi.mock("@/lib/markagarrapport/lista", () => ({ hamtaListRader: async () => ({ rader: [], fel: null }) }));
vi.mock("@/lib/larm/larmVisadeLas", () => ({ lasTrakter: async () => ({ trakter: [], fel: null }), lasTraktRader: async () => ({ rader: [], objektNamn: null, namn: new Map(), maskiner: {}, fel: null }) }));
vi.mock("@/lib/objektoversikt/las", () => ({ lasUnderlag: async () => ({ underlag: null, fel: "objekten" }), lasProduktion: async () => ({ data: [], error: null }) }));

import AdminPage from "./page";
import MarkagarLista from "./markagarrapport/page";
import MarkagarObjekt from "./markagarrapport/[objekt_id]/page";
import MarkagarLayout from "./markagarrapport/layout";
import OversiktLista from "./objektoversikt/page";
import OversiktObjekt from "./objektoversikt/[objekt_id]/page";
import OversiktLayout from "./objektoversikt/layout";
import LarmVisadePage from "./larm-visade/page";

const sidor: [string, () => Promise<unknown>][] = [
  ["/admin", () => AdminPage()],
  ["/admin/markagarrapport", () => MarkagarLista()],
  ["/admin/markagarrapport (layouten med listan)", () => MarkagarLayout({ children: null })],
  ["/admin/markagarrapport/[objekt_id]", () => MarkagarObjekt({ params: Promise.resolve({ objekt_id: "1" }) })],
  ["/admin/objektoversikt", () => OversiktLista()],
  ["/admin/objektoversikt (layouten med listan)", () => OversiktLayout({ children: null })],
  ["/admin/objektoversikt/[objekt_id]", () => OversiktObjekt({ params: Promise.resolve({ objekt_id: "1" }) })],
  ["/admin/larm-visade", () => LarmVisadePage({ searchParams: Promise.resolve({}) })],
  ["/admin/larm-visade?objekt=<id>", () => LarmVisadePage({ searchParams: Promise.resolve({ objekt: "o1" }) })],
];

describe.each(sidor)("%s", (_namn, ropa) => {
  beforeEach(() => { roll = "admin"; });
  it("förare skickas till /arbetsrapport", async () => {
    roll = "forare";
    await expect(ropa()).rejects.toThrow("REDIRECT:/arbetsrapport");
  });
  it("chef skickas också till /arbetsrapport (rollen finns inte i admin)", async () => {
    roll = "chef";
    await expect(ropa()).rejects.toThrow("REDIRECT:/arbetsrapport");
  });
  it("admin kommer in", async () => {
    roll = "admin";
    const fel: any = await ropa().then(() => null, (e) => e);
    expect(String(fel?.message ?? "")).not.toMatch(/REDIRECT:\/arbetsrapport/);
  });
});
