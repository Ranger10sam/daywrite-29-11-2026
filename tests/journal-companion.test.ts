import { describe, expect, it } from "vitest";
import { EntrySchema, privateReflection } from "../src/journal/model";
import {
  companionContext,
  groundedCompanion,
  spacesFor,
} from "../src/journal/companion";
import { SpaceSchema } from "../src/journal/companionModel";
const owner = "37f69ed2-66ab-47a7-9a4d-8895d88d9020";
const id = "192253b8-4919-44c5-9373-2c365c8ad177";
const other = "293253b8-4919-44c5-9373-2c365c8ad178";
const page = (patch: Record<string, unknown> = {}) =>
  EntrySchema.parse({
    ...privateReflection("I practiced singing", "joyful"),
    id,
    ownerId: owner,
    date: "2026-12-01",
    createdAt: "2026-12-01T08:00:00Z",
    text: "I practiced singing",
    source: "ai",
    ...patch,
  });
const space = {
  title: "Practice singing",
  cue: "After tea, five minutes",
  kind: "habit" as const,
  date: "2026-12-01",
  time: "19:00",
  notify: false,
  active: true,
};
describe("journal companion boundaries", () => {
  it("keeps old entries valid and roundtrips activity metadata", () => {
    expect(page().space).toBeUndefined();
    expect(
      EntrySchema.parse(JSON.parse(JSON.stringify(page({ space })))).space,
    ).toEqual(space);
    expect(SpaceSchema.safeParse({ ...space, time: "25:30" }).success).toBe(
      false,
    );
  });
  it("counts a habit once per date, resets the next day and respects pause/start", () => {
    const pages = [
      page({ space }),
      page({ id: other, completedSpaceIds: [id] }),
    ];
    expect(spacesFor(pages, owner, "2026-12-01")[0]?.done).toBe(true);
    expect(spacesFor(pages, owner, "2026-12-02")[0]?.done).toBe(false);
    expect(
      spacesFor(
        [page({ space: { ...space, active: false } })],
        owner,
        "2026-12-01",
      ),
    ).toEqual([]);
    expect(spacesFor(pages, owner, "2026-11-30")).toEqual([]);
  });
  it("one-time reminders stay completed on subsequent days", () => {
    expect(
      spacesFor(
        [
          page({ space: { ...space, kind: "once" } }),
          page({ id: other, completedSpaceIds: [id] }),
        ],
        owner,
        "2026-12-02",
      )[0]?.done,
    ).toBe(true);
  });
  it("never shares another owner's or private/future pages as AI history", () => {
    const context = companionContext(
      [
        page(),
        page({ id: other, ownerId: other, space }),
        page({ source: "manual" }),
        page({ date: "2026-12-03" }),
      ],
      owner,
      "2026-12-01",
    );
    expect(context.pages).toHaveLength(1);
    expect(context.spaces).toEqual([]);
    expect(
      companionContext(
        Array.from({ length: 20 }, () => page()),
        owner,
        "2026-12-01",
      ).pages,
    ).toHaveLength(12);
  });
  it("requires existing IDs and exact evidence for a reviewable completion", () => {
    const context = companionContext([page({ space })], owner, "2026-12-01");
    const result = groundedCompanion(
      {
        suggestion: null,
        matches: [
          { id, evidence: "practiced singing" },
          { id: other, evidence: "practiced singing" },
          { id, evidence: "invented quote" },
        ],
        revisit: null,
      },
      context,
      "I practiced singing",
    );
    expect(result?.matches).toEqual([{ id, evidence: "practiced singing" }]);
  });
  it("rejects invented citations and accepts only supplied history", () => {
    const context = companionContext([page()], owner, "2026-12-01");
    const response = {
      suggestion: null,
      matches: [],
      revisit: { text: "Music has appeared before.", entryIds: [id] },
    };
    expect(groundedCompanion(response, context, "music")?.revisit).toEqual(
      response.revisit,
    );
    expect(
      groundedCompanion(
        { ...response, revisit: { text: "invented", entryIds: [other] } },
        context,
        "music",
      )?.revisit,
    ).toBeNull();
  });
});
