import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { invokeAuthenticated } from "../src/services/api";

const fake = vi.hoisted(() => ({
  session: { user: { id: "owner-a" }, access_token: "access-for-a" } as {
    user: { id: string };
    access_token: string;
  } | null,
  invoke: vi.fn(async (_endpoint: string, _options: unknown): Promise<{ data: unknown; error: unknown }> => ({
    data: { ok: true },
    error: null,
  })),
}));
vi.mock("../src/services/auth/client", () => ({
  requireSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: fake.session } }) },
    functions: { invoke: fake.invoke },
  }),
}));
beforeEach(() => {
  fake.session = { user: { id: "owner-a" }, access_token: "access-for-a" };
  fake.invoke.mockReset();
  fake.invoke.mockResolvedValue({data:{ok:true},error:null});
});
describe("authenticated request account boundary", () => {
  it("explains off-topic journal rejection without exposing the provider response", async () => {
    fake.invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(JSON.stringify({ error: "JOURNAL_OFF_TOPIC: private provider detail" }), { status: 422 }) } });
    await expect(invokeAuthenticated("interpret-journal", {}, z.object({ ok: z.boolean() }))).rejects.toThrow("your own life reflections");
  });
  it("refuses an old account action before transmitting its private body", async () => {
    await expect(
      invokeAuthenticated(
        "plan-journey",
        { goal: "private prior goal" },
        z.object({ ok: z.boolean() }),
        "owner-b",
      ),
    ).rejects.toThrow("account changed");
    expect(fake.invoke).not.toHaveBeenCalled();
  });
  it("pins the bearer token of the verified caller and validates the response", async () => {
    await expect(
      invokeAuthenticated("sync", {}, z.object({ ok: z.boolean() }), "owner-a"),
    ).resolves.toEqual({ ok: true });
    expect(fake.invoke).toHaveBeenCalledWith(
      "sync",
      expect.objectContaining({
        headers: { Authorization: "Bearer access-for-a" },
      }),
    );
  });
  it("does not transmit data with no authenticated session", async () => {
    fake.session = null;
    await expect(
      invokeAuthenticated("sync", {}, z.object({ ok: z.boolean() }), "owner-a"),
    ).rejects.toThrow("Sign in");
    expect(fake.invoke).not.toHaveBeenCalled();
  });
});

it("shows only allowlisted AI diagnostics, never arbitrary backend error text", async () => {
 fake.invoke.mockResolvedValueOnce({data:null,error:{context:new Response(JSON.stringify({error:"AI_BILLING_REQUIRED: private provider body"}),{status:502})}} as never);
 await expect(invokeAuthenticated("interpret-update",{},z.object({ok:z.boolean()}))).rejects.toThrow("AI_BILLING_REQUIRED");
 fake.invoke.mockResolvedValueOnce({data:null,error:{context:new Response(JSON.stringify({error:"private prompt or token"}),{status:503})}} as never);
 await expect(invokeAuthenticated("interpret-update",{},z.object({ok:z.boolean()}))).rejects.toThrow("HTTP 503");
});
