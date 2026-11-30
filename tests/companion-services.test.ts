import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { emptyCompanion, ProposalSchema } from "../src/core/companion-schema";
import { uuid } from "../src/core/engine";
import { interpretUpdate, syncCompanion } from "../src/services/companion";
const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  client: vi.fn(),
  rpc: vi.fn(),
  session: vi.fn(),
}));
vi.mock("../src/services/api", () => ({ invokeAuthenticated: mocks.invoke }));
vi.mock("../src/services/auth/client", () => ({ getSupabase: mocks.client }));
const owner = uuid();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("EXPO_PUBLIC_AI_MODE", "remote");
  mocks.client.mockReturnValue({
    rpc: mocks.rpc,
    auth: { getSession: mocks.session },
  });
  mocks.session.mockResolvedValue({
    data: { session: { user: { id: owner } } },
  });
});
afterEach(() => vi.unstubAllEnvs());
it("keeps private history, notes and checkins out of default AI context", async () => {
  const c = emptyCompanion();
  c.checkIns.push({
    id: uuid(),
    date: "2026-11-30",
    mood: "low",
    note: "private",
  });
  mocks.invoke.mockResolvedValue(
    ProposalSchema.parse({
      id: uuid(),
      ownerId: owner,
      baseRevision: 0,
      source: "remote",
      text: "test",
      summary: "Review",
      questions: [],
      operations: [],
    }),
  );
  await interpretUpdate("I read 18 pages", c, owner, "2026-11-30");
  const input = mocks.invoke.mock.calls[0]![1];
  expect(input.context.checkIns).toEqual([]);
  expect(input.context.history).toEqual([]);
});
it("blocks likely sensitive text before remote transmission without consent", async () => {
  await expect(
    interpretUpdate("I felt sad today", emptyCompanion(), owner, "2026-11-30"),
  ).rejects.toThrow(/wellbeing/);
  expect(mocks.invoke).not.toHaveBeenCalled();
});
it("preserves the caller's draft and progress on remote failure", async () => {
  const c = emptyCompanion();
  mocks.invoke.mockRejectedValue(new Error("offline"));
  await expect(
    interpretUpdate("I read 18 pages", c, owner, "2026-11-30"),
  ).rejects.toThrow("offline");
  expect(c.activities).toHaveLength(0);
});
it("does not send a previous account's workspace", async () => {
  mocks.session.mockResolvedValue({
    data: { session: { user: { id: uuid() } } },
  });
  await expect(
    syncCompanion({ ...emptyCompanion(), dirty: true }, owner),
  ).rejects.toThrow(/current account/);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("reports a CAS conflict without clearing dirty local data", async () => {
  const c = { ...emptyCompanion(), dirty: true };
  mocks.rpc.mockResolvedValue({
    data: { version: 2, conflict: true, workspace: null },
    error: null,
  });
  await expect(syncCompanion(c, owner)).rejects.toThrow(/another device/);
  expect(c.dirty).toBe(true);
});
it("keeps checkins and local transcript notes out of cloud writes", async () => {
  const c = { ...emptyCompanion(), dirty: true };
  c.checkIns.push({ id: uuid(), date: "2026-11-30", note: "private" });
  c.activities.push({
    id: uuid(),
    date: "2026-11-30",
    note: "private transcript",
    contributions: [],
    habitIds: [],
    voided: false,
  });
  mocks.rpc.mockImplementation(async (_name, input) => ({
    data: { version: 1, conflict: false, workspace: input.p_workspace },
    error: null,
  }));
  const saved = await syncCompanion(c, owner);
  const sent = mocks.rpc.mock.calls[0]![1].p_workspace;
  expect(sent.checkIns).toEqual([]);
  expect(sent.activities[0].note).toBe("");
  expect(saved.activities[0]?.note).toBe("private transcript");
  expect(saved.checkIns[0]?.note).toBe("private");
  expect(saved.dirty).toBe(false);
});
