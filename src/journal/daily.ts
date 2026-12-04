import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Entry, DaySummary } from "./model.ts";

export function dayRevision(entries: Entry[]) {
  return bytesToHex(
    sha256(
      new TextEncoder().encode(
        JSON.stringify([...entries].sort((a, b) => a.id.localeCompare(b.id))),
      ),
    ),
  );
}
export function pendingSummaryDates(
  entries: Entry[],
  summaries: DaySummary[],
  today: string,
) {
  return [
    ...new Set(
      entries.filter((entry) => entry.date < today).map((entry) => entry.date),
    ),
  ]
    .sort()
    .reverse()
    .filter((date) => {
      const summary = summaries.find((item) => item.date === date);
      return (
        !summary ||
        summary.revision !==
          dayRevision(entries.filter((entry) => entry.date === date))
      );
    });
}

export const AUTO_RECAP_DAYS = 7;

function shiftDate(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

// Automatic sharing requires an explicit opt-in, including on older installs.
export function recapsEnabled(consent: boolean | undefined) {
  return consent === true;
}

export function automaticSummaryDates(
  entries: Entry[],
  summaries: DaySummary[],
  today: string,
  days = AUTO_RECAP_DAYS,
) {
  const oldest = shiftDate(today, -days);
  return pendingSummaryDates(entries, summaries, today).filter(
    (date) => date >= oldest,
  );
}

export function retryDelay(failures: number) {
  return Math.min(60_000 * 2 ** Math.max(0, failures - 1), 30 * 60_000);
}

export function reflectionBatches<T>(items: T[], maxCharacters = 14000): T[][] {
  const batches: T[][] = [];
  let batch: T[] = [];
  let size = 0;
  for (const item of items) {
    const length = JSON.stringify(item).length;
    if (
      (size + length > maxCharacters || batch.length >= 100) &&
      batch.length
    ) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(item);
    size += length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
