import type { Entry } from "./model.ts";
export const moodPalette = {
  joyful: "#E8AC46",
  calm: "#7DA896",
  neutral: "#9695B1",
  tense: "#DE906D",
  low: "#B18CA9",
};
export function shiftDay(date: string, amount: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}
// Categorical daily mode, not an averaged wellbeing score. Ties use the latest entry.
export function moodDays(entries: Entry[], today: string, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const date = shiftDay(today, i - count + 1);
    const pages = entries
      .filter((e) => e.date === date)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const counts = new Map<string, number>();
    for (const e of pages)
      if (e.mood) counts.set(e.mood, (counts.get(e.mood) || 0) + 1);
    const max = Math.max(0, ...counts.values());
    return {
      date,
      count: pages.length,
      mood:
        pages.find((e) => e.mood && counts.get(e.mood) === max)?.mood || null,
    };
  });
}
