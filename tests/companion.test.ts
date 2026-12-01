import { describe, it, expect } from "vitest";
import { uuid, emptyData, createJourney } from "../src/core/engine";
import { defaultSchedule } from "../src/core/schedule";
import {
  emptyCompanion,
  RoadmapNodeSchema,
  type Companion,
  type Operation,
} from "../src/core/companion-schema";
import {
  applyProposal,
  undoProposal,
  nodeValue,
  nodePercent,
  nodeComplete,
  nextSteps,
  habitPeriod,
  habitStreak,
  companionInsights,
  validateCompanion,
  completionForecast,
} from "../src/core/companion";
import { interpretMock, makeProposal } from "../src/core/companion-intake";
import { exportBackup, mergeBackup } from "../src/core/backup";
import { PersistedDataSchema } from "../src/core/schema";
const today = "2026-11-30",
  owner = uuid();
function node(patch: Record<string, unknown> = {}) {
  return RoadmapNodeSchema.parse({
    id: uuid(),
    title: "Atomic Habits",
    kind: "goal",
    metric: "position",
    unit: "pages",
    baseline: 84,
    target: 320,
    ...patch,
  });
}
function seed() {
  const n = node();
  return { n, c: { ...emptyCompanion(), nodes: [n] } };
}
function apply(c: Companion, operations: Operation[]) {
  return applyProposal(
    c,
    makeProposal(c, owner, operations, "Reviewed update"),
    owner,
  );
}
function activity(
  nodeId: string,
  value = 18,
  mode: "delta" | "absolute" | "reread" | "complete" | "observation" = "delta",
  date = today,
) {
  return {
    id: uuid(),
    date,
    minutes: 20,
    note: "",
    contributions: [{ nodeId, value, mode, unit: "pages" }],
    habitIds: [],
    voided: false,
  };
}
describe("adaptive companion: reviewed reading vertical slice", () => {
  it("creates an annual roadmap without logging a future intention", () => {
    const c = emptyCompanion();
    const p = interpretMock(
      "I want to read twelve books next year",
      c,
      owner,
      today,
    );
    expect(p.operations).toHaveLength(1);
    expect(c.nodes).toHaveLength(0);
    const saved = applyProposal(c, p, owner);
    expect(saved.nodes[0]?.target).toBe(12);
    expect(saved.nodes[0]?.deadline).toBe("2027-12-31");
    expect(saved.activities).toHaveLength(0);
  });
  it("distinguishes delta and absolute position, without treating baseline as work", () => {
    const { c, n } = seed();
    const delta = interpretMock(
      "I read another eighteen pages",
      c,
      owner,
      today,
      n.id,
    );
    expect(nodeValue(c, n.id)).toBe(84);
    const next = applyProposal(c, delta, owner);
    expect(nodeValue(next, n.id)).toBe(102);
    const absolute = interpretMock(
      "I'm on page 110 now",
      next,
      owner,
      today,
      n.id,
    );
    expect(nodeValue(applyProposal(next, absolute, owner), n.id)).toBe(110);
    expect(companionInsights(c, today).activities).toBe(0);
  });
  it("records rereading without advancing position", () => {
    const { c, n } = seed();
    expect(
      nodeValue(
        applyProposal(
          c,
          interpretMock("I reread 18 pages", c, owner, today, n.id),
          owner,
        ),
        n.id,
      ),
    ).toBe(84);
  });
  it("does not credit intentions, hypothetical work, or cancellation", () => {
    const { c, n } = seed();
    for (const text of [
      "I want to read twenty pages",
      "If I read twenty pages",
      "Never mind",
      "I didn't read twenty pages",
      "I intended to read twenty pages",
    ]) {
      const p = interpretMock(text, c, owner, today, n.id);
      expect(p.operations).toHaveLength(0);
    }
  });
  it("preserves ambiguity rather than guessing a book", () => {
    const { c } = seed();
    c.nodes.push(node({ title: "Deep Work" }));
    const p = interpretMock("I read eighteen pages", c, owner, today);
    expect(p.questions.length).toBeGreaterThan(0);
    expect(p.operations).toHaveLength(0);
  });
  it("counts a completed child only after explicit completion", () => {
    const { c, n } = seed();
    const root = node({
      title: "Read twelve books",
      kind: "journey",
      metric: "children",
      unit: "books",
      baseline: 0,
      target: 12,
    });
    c.nodes.push(root);
    n.parentId = root.id;
    const atEnd = apply(c, [
      { type: "activity", value: activity(n.id, 320, "absolute") },
    ]);
    expect(nodeValue(atEnd, root.id)).toBe(0);
    const complete = apply(atEnd, [
      { type: "activity", value: activity(n.id, 320, "complete") },
    ]);
    expect(nodeValue(complete, root.id)).toBe(1);
    expect(nodeComplete(complete, n.id)).toBe(true);
  });
  it("supports multiple books independently", () => {
    const { c, n } = seed();
    const second = node({ title: "Deep Work", baseline: 0, target: 200 });
    c.nodes.push(second);
    const next = apply(c, [{ type: "activity", value: activity(n.id) }]);
    expect(nodeValue(next, n.id)).toBe(102);
    expect(nodeValue(next, second.id)).toBe(0);
  });
  it("shows reading position against total pages even when starting partway through", () => {
    const { c, n } = seed();
    expect(nodePercent(c, n)).toBe((84 / 320) * 100);
    expect(companionInsights(c, today).activities).toBe(0);
  });
  it("is idempotent on double confirmation and rejects stale/cross-owner proposals", () => {
    const { c, n } = seed();
    const p = makeProposal(
      c,
      owner,
      [{ type: "activity", value: activity(n.id) }],
      "read",
    );
    const next = applyProposal(c, p, owner);
    expect(applyProposal(next, p, owner)).toBe(next);
    expect(() => applyProposal(next, { ...p, id: uuid() }, owner)).toThrow(
      /changed/,
    );
    expect(() => applyProposal(c, p, uuid())).toThrow(/account/);
  });
  it("rejects invalid amounts, unit mismatch, orphan links, and overflow atomically", () => {
    const { c, n } = seed();
    for (const a of [
      { ...activity(n.id), minutes: -1 },
      {
        ...activity(n.id),
        contributions: [
          { nodeId: n.id, mode: "delta", value: 1000, unit: "pages" },
        ],
      },
      { ...activity(uuid()) },
      {
        ...activity(n.id),
        contributions: [{ nodeId: n.id, mode: "delta", value: 1, unit: "km" }],
      },
    ])
      expect(() =>
        apply(c, [
          { type: "activity", value: a as ReturnType<typeof activity> },
        ]),
      ).toThrow();
    expect(c.activities).toHaveLength(0);
  });
  it("rejects cycles and incorrect metric operations", () => {
    const { c, n } = seed();
    expect(() =>
      apply(c, [{ type: "node", value: { ...n, parentId: n.id } }]),
    ).toThrow(/cycle/);
    expect(() =>
      apply(c, [{ type: "node", value: { ...n, dependencies: [n.id] } }]),
    ).toThrow(/cycle/);
    expect(() =>
      apply(c, [
        { type: "node", value: node({ metric: "deliverable" }) },
        { type: "activity", value: activity(n.id, 30, "observation") },
      ]),
    ).toThrow();
  });
  it("corrects existing logs without double counting and preserves originals", () => {
    const { c, n } = seed();
    const original = activity(n.id, 50);
    const first = apply(c, [{ type: "activity", value: original }]);
    const correction = { ...activity(n.id, 15), supersedes: original.id };
    const second = apply(first, [{ type: "activity", value: correction }]);
    expect(second.activities).toHaveLength(2);
    expect(nodeValue(second, n.id)).toBe(99);
    expect(companionInsights(second, today).minutes).toBe(20);
  });
  it("supports guarded undo without making confirmed IDs replayable", () => {
    const { c, n } = seed();
    const p = makeProposal(
      c,
      owner,
      [{ type: "activity", value: activity(n.id) }],
      "read",
    );
    const next = applyProposal(c, p, owner);
    const undone = undoProposal(next, p.id);
    expect(nodeValue(undone, n.id)).toBe(84);
    expect(applyProposal(undone, p, owner)).toBe(undone);
    expect(() => undoProposal(undone, p.id)).toThrow();
    const later = apply(next, [
      { type: "checkin", value: { id: uuid(), date: today, note: "" } },
    ]);
    expect(() => undoProposal(later, p.id)).toThrow(/latest/);
  });
  it("preserves uncertain time as missing instead of inventing session minutes", () => {
    const { c, n } = seed();
    const p = interpretMock("I read 18 pages", c, owner, today, n.id);
    const op = p.operations.find((o) => o.type === "activity");
    expect(op?.value.minutes).toBeUndefined();
  });
});
describe("roadmap planning evidence and historical commitments", () => {
  it("keeps book-length corrections independent of old completion observations", () => {
    const { c, n } = seed();
    const done = apply(c, [
      { type: "activity", value: activity(n.id, 320, "complete") },
    ]);
    const edited = apply(done, [
      { type: "node", value: { ...n, target: 340 } },
    ]);
    expect(nodeValue(edited, n.id)).toBe(320);
    expect(nodeComplete(edited, n.id)).toBe(false);
    expect(done.activities[0]?.contributions[0]?.value).toBe(320);
  });
  it("keeps a future roadmap out of today's suggestions", () => {
    const { c, n } = seed();
    n.startDate = "2027-01-01";
    expect(nextSteps(c, today).steps).toHaveLength(0);
  });
  it("does not confuse finishing a chapter with finishing a book", () => {
    const { c, n } = seed();
    const p = interpretMock(
      "I finished a chapter of Atomic Habits",
      c,
      owner,
      today,
      n.id,
    );
    expect(p.questions.length).toBeGreaterThan(0);
    expect(p.operations.some((op) => op.type === "activity")).toBe(false);
  });
  it("interprets compound duration words without losing the hour", () => {
    const { c, n } = seed();
    const p = interpretMock(
      "I read eighteen pages for one hour and twenty-five minutes",
      c,
      owner,
      today,
      n.id,
    );
    const a = p.operations.find((op) => op.type === "activity");
    expect(a?.value.minutes).toBe(85);
  });
  it("counts finished books through checkpoints once using explicit aggregation", () => {
    const { c, n } = seed();
    const root = node({
      kind: "journey",
      metric: "children",
      aggregation: "completed_books",
      unit: "books",
      baseline: 0,
      target: 12,
    });
    const checkpoint = node({
      kind: "checkpoint",
      metric: "children",
      baseline: 0,
      target: 1,
      parentId: root.id,
    });
    n.parentId = checkpoint.id;
    c.nodes.push(root, checkpoint);
    const next = apply(c, [
      { type: "activity", value: activity(n.id, 320, "complete") },
    ]);
    expect(nodeValue(next, root.id)).toBe(1);
  });
  it("preserves historical weekly targets after a schedule revision", () => {
    const c = emptyCompanion();
    const h = {
      id: uuid(),
      title: "Read",
      nodeIds: [],
      frequency: "weekly" as const,
      weekdays: [1, 2, 3, 4, 5],
      times: 3,
      minimum: 1,
      unit: "occurrences" as const,
      start: "2026-11-01",
    };
    c.habits.push(h);
    const next = apply(c, [{ type: "habit", value: { ...h, times: 5 } }]);
    expect(habitPeriod(next, next.habits[0]!, today).target).toBe(3);
    expect(habitPeriod(next, next.habits[0]!, "2026-12-07").target).toBe(5);
  });
  it("requires several dated observations before estimating completion", () => {
    const { c, n } = seed();
    expect(completionForecast(c, n, today)).toBeNull();
    for (const date of ["2026-11-23", "2026-11-25", "2026-11-28"])
      c.activities.push(activity(n.id, 10, "delta", date));
    expect(completionForecast(c, n, today)).not.toBeNull();
  });
});
describe("habits, capacity, outcomes and wellbeing", () => {
  it("counts shared activity time once and each habit at most once a day", () => {
    const { c, n } = seed();
    const second = node({
      title: "Other",
      metric: "cumulative",
      baseline: 0,
      target: 1000,
    });
    c.nodes.push(second);
    const h = {
      id: uuid(),
      title: "Read regularly",
      nodeIds: [n.id],
      frequency: "weekly" as const,
      weekdays: [1, 2, 3, 4, 5],
      times: 3,
      minimum: 10,
      unit: "minutes" as const,
      start: today,
    };
    c.habits.push(h);
    const a = {
      ...activity(n.id),
      habitIds: [h.id],
      contributions: [
        ...activity(n.id).contributions,
        { nodeId: second.id, value: 18, mode: "delta" as const, unit: "pages" },
      ],
    };
    const next = apply(c, [{ type: "activity", value: a }]);
    expect(companionInsights(next, today).minutes).toBe(20);
    expect(habitPeriod(next, h, today).completed).toBe(1);
    expect(habitPeriod(next, h, "2026-12-01").completed).toBe(1);
  });
  it("preserves partial work below the habit threshold", () => {
    const c = emptyCompanion();
    const h = {
      id: uuid(),
      title: "Practice",
      nodeIds: [],
      frequency: "daily" as const,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      times: 1,
      minimum: 10,
      unit: "minutes" as const,
      start: today,
    };
    c.habits.push(h);
    const next = apply(c, [
      {
        type: "activity",
        value: {
          id: uuid(),
          date: today,
          minutes: 5,
          contributions: [],
          habitIds: [h.id],
          note: "",
          voided: false,
        },
      },
    ]);
    expect(habitPeriod(next, h, today)).toMatchObject({
      completed: 0,
      partial: true,
    });
  });
  it("pauses suggestions without adding artificial completed days", () => {
    const { c, n } = seed();
    c.breaks.push({
      id: uuid(),
      nodeId: n.id,
      start: today,
      end: "2026-12-03",
    });
    expect(nextSteps(c, today).steps).toHaveLength(0);
    expect(nextSteps(c, "2026-12-04").steps.length).toBe(1);
  });
  it("does not overallocate across journeys or existing plans", () => {
    const { c } = seed();
    c.nodes.push(node({ title: "Second" }), node({ title: "Third" }));
    const result = nextSteps(c, today, 20);
    expect(result.conflict).toBe(true);
    expect(
      result.steps.reduce((s, x) => s + x.minutes, 0) + 20,
    ).toBeLessThanOrEqual(45);
  });
  it("does not use mood to silently lower goals or infer mood from absence", () => {
    const { c, n } = seed();
    const p = interpretMock(
      "I only did ten minutes today. I was exhausted.",
      c,
      owner,
      today,
      n.id,
    );
    expect(p.operations.some((o) => o.type === "checkin")).toBe(true);
    expect(p.operations.some((o) => o.type === "node")).toBe(false);
    expect(
      interpretMock("I did not open the app", c, owner, today).operations.some(
        (o) => o.type === "checkin",
      ),
    ).toBe(false);
  });
  it("uses explicit availability only when allowed", () => {
    const { c } = seed();
    c.checkIns.push({ id: uuid(), date: today, availableMinutes: 5, note: "" });
    expect(nextSteps(c, today).capacity).toBe(45);
    c.settings.useCheckIns = true;
    expect(nextSteps(c, today).capacity).toBe(5);
  });
  it("deletes checkins from undo snapshots as well", () => {
    let c = emptyCompanion();
    c = apply(c, [
      {
        type: "checkin",
        value: { id: uuid(), date: today, note: "sensitive" },
      },
    ]);
    c = apply(c, [{ type: "delete-checkins" }]);
    expect(c.checkIns).toHaveLength(0);
    expect(
      c.history.every((h) => JSON.parse(h.before).checkIns.length === 0),
    ).toBe(true);
    expect(undoProposal(c, c.history.at(-1)!.id).checkIns).toHaveLength(0);
  });
  it("supports decreasing observations and deliverables without converting time to completion", () => {
    const c = emptyCompanion();
    const run = node({
      title: "5k time",
      metric: "observation",
      unit: "minutes",
      baseline: 40,
      target: 30,
      direction: "decrease",
    });
    const project = node({
      title: "Ship project",
      metric: "deliverable",
      unit: "deliverables",
      baseline: 0,
      target: 1,
    });
    c.nodes.push(run, project);
    const next = apply(c, [
      {
        type: "activity",
        value: {
          ...activity(run.id, 29, "observation"),
          contributions: [
            { nodeId: run.id, mode: "observation", value: 29, unit: "minutes" },
          ],
        },
      },
      {
        type: "activity",
        value: {
          id: uuid(),
          date: today,
          minutes: 40,
          note: "effort only",
          contributions: [],
          habitIds: [],
          voided: false,
        },
      },
    ]);
    expect(nodeComplete(next, run.id)).toBe(true);
    expect(nodeComplete(next, project.id)).toBe(false);
  });
  it("excludes planned rest from streaks", () => {
    const c = emptyCompanion();
    const n = node();
    c.nodes.push(n);
    const h = {
      id: uuid(),
      title: "Read",
      nodeIds: [n.id],
      frequency: "daily" as const,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      times: 1,
      minimum: 1,
      unit: "occurrences" as const,
      start: "2026-11-28",
    };
    c.habits.push(h);
    c.breaks.push({
      id: uuid(),
      nodeId: n.id,
      start: "2026-11-29",
      end: "2026-11-29",
    });
    c.activities.push({
      ...activity(n.id, 1, "delta", "2026-11-28"),
      habitIds: [h.id],
    });
    expect(habitStreak(c, h, today)).toBe(1);
  });
});
describe("additive migration and portable backups", () => {
  it("keeps all v1 records, owners, outbox and cursor intact", () => {
    const old = emptyData();
    old.schemaVersion = 1;
    delete old.companion;
    old.syncCursor = "123";
    old.journeys.push(
      createJourney(
        {
          title: "Old goal",
          description: "",
          category: "learning",
          startDate: today,
          targetDate: "2027-01-01",
          currentValue: 3,
          targetValue: 10,
          unit: "lessons",
          measurement: "modules",
          difficulty: "gentle",
          sessionMinutes: 20,
          schedule: defaultSchedule(),
        },
        old.ownerId,
      ),
    );
    const before = JSON.stringify(old);
    const parsed = PersistedDataSchema.parse(JSON.parse(before));
    expect(parsed.journeys).toEqual(old.journeys);
    expect(parsed.ownerId).toBe(old.ownerId);
    expect(parsed.outbox).toEqual(old.outbox);
    expect(parsed.syncCursor).toBe("123");
    expect(JSON.stringify(old)).toBe(before);
  });
  it("round-trips companion state and disables sensitive sharing on import", () => {
    const data = emptyData();
    const { c, n } = seed();
    c.settings.shareCheckInsWithAI = true;
    data.companion = apply(c, [{ type: "activity", value: activity(n.id) }]);
    const backup = exportBackup(data);
    const merged = mergeBackup(emptyData(), backup);
    expect(nodeValue(merged.companion!, n.id)).toBe(102);
    expect(merged.companion!.settings.shareCheckInsWithAI).toBe(false);
    expect(merged.companion!.history).toHaveLength(0);
    validateCompanion(merged.companion!);
  });
});

it("records and corrects an experience without manufacturing goal or mood progress", () => {
  const c = seed().c;
  const experience = {
    id: uuid(),
    date: today,
    note: "",
    contributions: [],
    habitIds: [],
    voided: false,
    experience: { title: "Visited the botanical garden", place: "Kolkata" },
  };
  const saved = apply(c, [{ type: "activity", value: experience }]);
  expect(saved.activities[0]?.experience?.place).toBe("Kolkata");
  expect(saved.checkIns).toHaveLength(0);
  expect(nodeValue(saved, c.nodes[0]!.id)).toBe(nodeValue(c, c.nodes[0]!.id));
  const corrected = apply(saved, [
    {
      type: "activity",
      value: {
        ...experience,
        id: uuid(),
        supersedes: experience.id,
        experience: { title: "Visited the museum" },
      },
    },
  ]);
  expect(companionInsights(corrected, today).activities).toBe(1);
});
