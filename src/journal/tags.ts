// One canonical spelling per tag prevents duplicate chips and fragmented metrics.
export function normalizeTags(values: string[]) {
  return [
    ...new Set(
      values
        .map((v) =>
          v
            .trim()
            .replace(/^#+/, "")
            .trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase()
            .slice(0, 32),
        )
        .filter(Boolean),
    ),
  ].slice(0, 12);
}
