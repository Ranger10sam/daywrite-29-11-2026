import { describe, it, expect } from "vitest";
import { sanitizeAnalytics } from "../src/services/analytics";
import { encryptBackup, decryptBackup } from "../src/services/backup/encrypted";
import {
  serverGrantsPro,
  liveServerGrantsPro,
  type ServerEntitlementRow,
} from "../src/services/billing/entitlements";
import {
  inQuietHours,
  wallClockInstant,
  reminderCandidates,
} from "../src/services/notifications/rules";
import { defaultSchedule } from "../src/core/schedule";
import { splitSecureValue } from "../src/services/auth/chunks";
import type { Journey, Mission, Preferences } from "../src/core/types";
import {
  achievementSchema,
  achievementShareText,
} from "../src/services/sharing/schema";

const now = Date.parse("2026-11-29T12:00:00Z");
const row: ServerEntitlementRow = {
  active: true,
  expires_at: "2026-12-29T12:00:00Z",
  verified_at: "2026-11-29T11:00:00Z",
  environment: "PRODUCTION",
};
describe("secure native session chunks", () => {
  it("bounds UTF-8 bytes without splitting Unicode codepoints", () => {
    const session = "अनुभव🌱".repeat(1000);
    const chunks = splitSecureValue(session);
    expect(chunks.join("")).toBe(session);
    expect(
      chunks.every((chunk) => new TextEncoder().encode(chunk).length <= 1800),
    ).toBe(true);
    expect(chunks.every((chunk) => !/[\uD800-\uDBFF]$/.test(chunk))).toBe(true);
  });
  it("rejects an oversized session before writing any chunks", () => {
    expect(() => splitSecureValue("x".repeat(1800 * 64 + 1))).toThrow(
      /storage limit/,
    );
  });
});
describe("validated entitlement policy", () => {
  it("requires explicit server authorization for genuine sandbox purchases and respects authoritative denial", () => {
    const sandbox = { ...row, environment: "SANDBOX" as const };
    expect(liveServerGrantsPro(sandbox, true, now)).toBe(true);
    expect(liveServerGrantsPro(sandbox, false, now)).toBe(false);
    expect(liveServerGrantsPro(sandbox, null, now)).toBe(false);
    expect(liveServerGrantsPro(row, false, now)).toBe(false);
  });
  it("requires current authoritative verification and active future expiry", () => {
    expect(serverGrantsPro(row, false, now)).toBe(true);
    expect(serverGrantsPro(null, false, now)).toBe(false);
    expect(serverGrantsPro({ ...row, active: false }, false, now)).toBe(false);
    expect(
      serverGrantsPro(
        { ...row, expires_at: "2026-11-29T12:00:00Z" },
        false,
        now,
      ),
    ).toBe(false);
    expect(
      serverGrantsPro(
        { ...row, verified_at: "2026-09-01T00:00:00Z" },
        false,
        now,
      ),
    ).toBe(false);
    expect(
      serverGrantsPro(
        { ...row, verified_at: "2027-01-01T00:00:00Z" },
        false,
        now,
      ),
    ).toBe(false);
  });
  it("never grants sandbox subscriptions in production", () => {
    expect(
      serverGrantsPro({ ...row, environment: "SANDBOX" }, false, now),
    ).toBe(false);
    expect(serverGrantsPro({ ...row, environment: "SANDBOX" }, true, now)).toBe(
      true,
    );
  });
});
describe("backup authenticated encryption", () => {
  it("roundtrips Unicode and refuses wrong passwords and altered ciphertext", async () => {
    const plaintext = JSON.stringify({
      title: "One day closer — नमस्ते",
      progress: 12,
    });
    const encrypted = await encryptBackup(
      plaintext,
      "a strong password for testing",
    );
    expect(encrypted).not.toContain("नमस्ते");
    expect(
      await decryptBackup(encrypted, "a strong password for testing"),
    ).toBe(plaintext);
    await expect(
      decryptBackup(encrypted, "a different password"),
    ).rejects.toThrow(/password|changed/);
    const envelope = JSON.parse(encrypted) as { ciphertext: string };
    envelope.ciphertext =
      (envelope.ciphertext.startsWith("00") ? "ff" : "00") +
      envelope.ciphertext.slice(2);
    await expect(
      decryptBackup(JSON.stringify(envelope), "a strong password for testing"),
    ).rejects.toThrow(/password|changed/);
  }, 30000);
  it("rejects unsafe parameters and weak passwords before deriving keys", async () => {
    await expect(encryptBackup("{}", "short")).rejects.toThrow(/password/);
    await expect(
      decryptBackup(
        JSON.stringify({
          format: "daywrite.encrypted",
          iterations: 999999999999,
        }),
        "long enough password",
      ),
    ).rejects.toThrow(/supported/);
  });
});
describe("private analytics", () => {
  it("drops arbitrary text, emails, notes, identifiers and non-finite values", () => {
    expect(
      sanitizeAnalytics({
        category: "reading",
        tier: "pro",
        minutes: 20,
        count: NaN,
        note: "private",
        email: "private@example.com",
        id: "private",
        description: "private",
      }),
    ).toEqual({ category: "reading", tier: "pro", minutes: 20 });
  });
});
describe("achievement sharing privacy", () => {
  const card = {
    title: "A private journey title",
    achievement: "I took a meaningful step",
    currentValue: 4321,
    targetValue: 9999,
    unit: "pages",
    date: "2026-11-29",
    displayName: "",
  };
  it("omits hidden progress and an omitted display name from shared text", () => {
    const text = achievementShareText({
      ...card,
      includeProgress: false,
      targetValue: 0,
    });
    expect(text).not.toContain("4321");
    expect(text).not.toContain("pages");
    expect(text).not.toContain("undefined");
    expect(text).toContain(card.achievement);
  });
  it("rejects unknown private fields and invalid visible progress", () => {
    expect(
      achievementSchema.safeParse({ ...card, privateNotes: "Secret journal" })
        .success,
    ).toBe(false);
    expect(
      achievementSchema.safeParse({ ...card, targetValue: 0 }).success,
    ).toBe(false);
    expect(achievementShareText(card)).toContain("4321 / 9999 pages");
  });
});
describe("notification wall clock and quiet hours", () => {
  it("supports overnight quiet hours", () => {
    expect(inQuietHours("23:00", "22:00", "08:00")).toBe(true);
    expect(inQuietHours("07:59", "22:00", "08:00")).toBe(true);
    expect(inQuietHours("08:00", "22:00", "08:00")).toBe(false);
    expect(inQuietHours("12:00", "22:00", "08:00")).toBe(false);
  });
  it("resolves IANA zones and skips DST gaps", () => {
    expect(
      wallClockInstant("2026-11-29", "18:00", "Asia/Kolkata")?.toISOString(),
    ).toBe("2026-11-29T12:30:00.000Z");
    expect(
      wallClockInstant("2026-03-08", "02:30", "America/New_York"),
    ).toBeNull();
    expect(
      wallClockInstant(
        "2026-03-09",
        "02:30",
        "America/New_York",
      )?.toISOString(),
    ).toBe("2026-03-09T06:30:00.000Z");
  });
  it("does not schedule rest-day reminders without an occurrence, completed work, or disabled categories", () => {
    const journey = {
      id: "j1",
      title: "Read",
      category: "reading",
      status: "active",
      schedule: { ...defaultSchedule("UTC"), time: "18:00" },
      milestones: [],
      currentValue: 0,
    } as unknown as Journey;
    const preferences = {
      notifications: true,
      timezone: "UTC",
      reminderTime: "19:00",
      quietHours: { start: "22:00", end: "08:00" },
      reminderCategories: {
        mission: true,
        incomplete: false,
        milestone: false,
        reflection: false,
        rescue: false,
        celebration: false,
      },
    } as Preferences;
    const mission = {
      id: "m1",
      journeyId: "j1",
      title: "Read",
      date: "2026-11-29",
      minutes: 20,
      status: "scheduled",
    } as Mission;
    expect(
      reminderCandidates([journey], [], preferences, new Date(now)),
    ).toHaveLength(0);
    expect(
      reminderCandidates([journey], [mission], preferences, new Date(now)),
    ).toHaveLength(1);
    expect(
      reminderCandidates(
        [journey],
        [{ ...mission, status: "completed" }],
        preferences,
        new Date(now),
      ),
    ).toHaveLength(0);
    expect(
      reminderCandidates(
        [journey],
        [mission],
        { ...preferences, notifications: false },
        new Date(now),
      ),
    ).toHaveLength(0);
  });
});
