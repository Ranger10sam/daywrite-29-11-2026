const formatters = new Map<string, Intl.DateTimeFormat>();
/** Resolve an IANA-zone wall clock. DST gaps are skipped rather than shifted. */
export function wallClockInstant(
  date: string,
  time: string,
  timezone: string,
): Date | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  )
    return null;
  const civil = new Date(`${date}T00:00:00Z`);
  if (
    !Number.isFinite(civil.getTime()) ||
    civil.toISOString().slice(0, 10) !== date
  )
    return null;
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  civil.setUTCHours(hour, minute, 0, 0);
  const target = civil.getTime();
  let formatter: Intl.DateTimeFormat;
  try {
    formatter =
      formatters.get(timezone) ??
      new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
    if (!formatters.has(timezone)) {
      if (formatters.size >= 64)
        formatters.delete(formatters.keys().next().value!);
      formatters.set(timezone, formatter);
    }
  } catch {
    return null;
  }
  const partsAt = (instant: number) => {
    const fields = Object.fromEntries(
      formatter
        .formatToParts(new Date(instant))
        .map((part) => [part.type, part.value]),
    );
    const value = new Date(0);
    value.setUTCFullYear(
      Number(fields.year),
      Number(fields.month) - 1,
      Number(fields.day),
    );
    value.setUTCHours(Number(fields.hour), Number(fields.minute), 0, 0);
    return value.getTime();
  };
  let instant = target;
  for (let i = 0; i < 4; i++) instant += target - partsAt(instant);
  return partsAt(instant) === target ? new Date(instant) : null;
}
