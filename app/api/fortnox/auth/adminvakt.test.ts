// Fortnox-kopplingen (OAuth start + återhopp) får bara göras av admin.
// Rutterna är undantagna i middleware, så vakten MÅSTE sitta i rutterna.
import { describe, it, expect, vi, beforeEach } from "vitest";

const g = vi.hoisted(() => ({ roll: null as null | "admin" | "forare" | "utloggad", byten: 0, sparade: 0 }));

vi.mock("@/lib/auth/server", async () => {
  const { NextResponse } = await import("next/server");
  return {
    ADMIN_ROLLER: ["admin"],
    kravRoll: async () => {
      if (g.roll === "utloggad") return { ok: false, res: NextResponse.json({}, { status: 401 }) };
      if (g.roll !== "admin") return { ok: false, res: NextResponse.json({}, { status: 403 }) };
      return { ok: true, session: { user: { id: "u", email: "a@b" }, medarbetareId: "m", roll: "admin" } };
    },
  };
});
vi.mock("@/lib/lonesystem/server", () => ({
  säkraKopplingFinns: async () => "k1",
  fortnoxRedirectUri: () => "https://app.example.se/api/fortnox/callback",
  sparaTokens: async () => { g.sparade++; },
}));
vi.mock("@/lib/lonesystem/fortnox", () => ({
  buildFortnoxAuthUrl: (s: string) => `https://apps.fortnox.se/oauth-v1/auth?state=${s}`,
  exchangeFortnoxCode: async () => { g.byten++; return { access_token: "a", refresh_token: "r", expires_in: 3600 }; },
}));

import { GET as starta } from "./route";
import { GET as aterhopp } from "../callback/route";
import { NextRequest } from "next/server";

const callback = () => new NextRequest("https://app.example.se/api/fortnox/callback?code=c&state=s", { headers: { cookie: "fortnox_state=s" } });

beforeEach(() => { g.byten = 0; g.sparade = 0; });

describe("Fortnox-kopplingen är bara för admin", () => {
  it.each(["utloggad", "forare"] as const)("%s kan inte starta kopplingen", async (roll) => {
    g.roll = roll;
    const r = await starta(new Request("https://app.example.se/api/fortnox/auth"));
    expect([401, 403]).toContain(r.status);
    expect(r.headers.get("location")).toBeNull();
  });
  it("admin skickas till Fortnox", async () => {
    g.roll = "admin";
    const r = await starta(new Request("https://app.example.se/api/fortnox/auth"));
    expect(r.headers.get("location")).toMatch(/^https:\/\/apps\.fortnox\.se\//);
  });
  it.each(["utloggad", "forare"] as const)("%s: återhoppet byter aldrig koden mot nycklar", async (roll) => {
    g.roll = roll;
    const r = await aterhopp(callback());
    expect(r.headers.get("location")).toMatch(/lonesystem_fel=/);
    expect(g.byten).toBe(0);
    expect(g.sparade).toBe(0);
  });
  it("admin: återhoppet sparar nycklarna", async () => {
    g.roll = "admin";
    const r = await aterhopp(callback());
    expect(r.headers.get("location")).toMatch(/lonesystem_ok=1/);
    expect(g.sparade).toBe(1);
  });
});
