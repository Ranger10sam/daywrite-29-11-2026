import {
  CompanionSchema,
  CompanionContentSchema,
  ProposalSchema,
  type Companion,
  type RoadmapNode,
  type Activity,
  type Habit,
} from "./companion-schema";
import { addDays, daysBetween, weekday, localDate } from "./schedule";

export function liveActivities(c: Companion): Activity[] {
  const superseded = new Set(
    c.activities
      .filter((a) => !a.voided)
      .map((a) => a.supersedes)
      .filter(Boolean),
  );
  return c.activities.filter((a) => !a.voided && !superseded.has(a.id));
}
export function nodeValue(c: Companion, id: string): number {
  const node = c.nodes.find((n) => n.id === id);
  if (!node) return 0;
  if (node.metric === "children")
    return (
      node.baseline +
      c.nodes.filter((n) => {
        if (node.aggregation !== "completed_books")
          return n.parentId === id && nodeComplete(c, n.id);
        let parent = n.parentId;
        const seen = new Set<string>();
        while (parent && !seen.has(parent)) {
          if (parent === id)
            return (
              n.metric === "position" &&
              n.unit === "pages" &&
              nodeComplete(c, n.id) &&
              liveActivities(c).some(
                (a) =>
                  (!node.startDate || a.date >= node.startDate) &&
                  (!node.deadline || a.date <= node.deadline) &&
                  a.contributions.some(
                    (x) => x.nodeId === n.id && x.mode === "complete",
                  ),
              )
            );
          seen.add(parent);
          parent = c.nodes.find((x) => x.id === parent)?.parentId;
        }
        return false;
      }).length
    );
  let value = node.baseline;
  for (const activity of [...liveActivities(c)].sort((a, b) =>
    a.date.localeCompare(b.date),
  )) {
    for (const item of activity.contributions.filter((x) => x.nodeId === id)) {
      if (item.mode === "delta") value += item.value;
      if (item.mode === "absolute" || item.mode === "observation")
        value = item.value;
      if (
        item.mode === "complete" &&
        (node.metric === "deliverable" || node.metric === "position")
      )
        value = item.value;
    }
  }
  return value;
}
export function nodeComplete(c: Companion, id: string): boolean {
  const n = c.nodes.find((n) => n.id === id);
  if (!n) return false;
  if (n.metric === "position")
    return (
      liveActivities(c).some((a) =>
        a.contributions.some(
          (x) =>
            x.nodeId === id && x.mode === "complete" && x.value >= n.target,
        ),
      ) && nodeValue(c, id) >= n.target
    );
  const value = nodeValue(c, id);
  return n.direction === "decrease" ? value <= n.target : value >= n.target;
}
export function nodePercent(c: Companion, n: RoadmapNode): number {
  if (n.metric !== "observation")
    return Math.max(0, Math.min(100, (nodeValue(c, n.id) / n.target) * 100));
  const span = n.target - n.baseline;
  return Math.max(
    0,
    Math.min(
      100,
      span === 0
        ? nodeComplete(c, n.id)
          ? 100
          : 0
        : ((nodeValue(c, n.id) - n.baseline) / span) * 100,
    ),
  );
}
export function isUnavailable(c: Companion, id: string, date: string): boolean {
  const node = c.nodes.find((n) => n.id === id);
  return (
    !!node &&
    (node.paused ||
      (!!node.startDate && date < node.startDate) ||
      c.breaks.some(
        (b) => b.nodeId === id && b.start <= date && (!b.end || b.end >= date),
      ) ||
      (!!node.parentId && isUnavailable(c, node.parentId, date)))
  );
}
export function validateCompanion(c: Companion): void {
  const nodes = new Map(c.nodes.map((n) => [n.id, n]));
  for (const list of [c.nodes, c.activities, c.habits, c.breaks, c.checkIns])
    if (new Set(list.map((x) => x.id)).size !== list.length)
      throw new Error("Duplicate record identifiers.");
  for (const node of c.nodes) {
    if (
      node.metric === "children" &&
      (!Number.isInteger(node.target) || !Number.isInteger(node.baseline))
    )
      throw new Error(
        "Completed-child targets and baselines must be whole counts.",
      );
    if (node.startDate && node.deadline && node.startDate > node.deadline)
      throw new Error("A goal's target date must follow its start date.");
    const visit = (id: string, path: Set<string>) => {
      if (path.has(id))
        throw new Error("Roadmap relationships must not form a cycle.");
      const n = nodes.get(id);
      if (!n) throw new Error("A linked goal no longer exists.");
      const next = new Set(path).add(id);
      for (const ref of [
        ...(n.parentId ? [n.parentId] : []),
        ...n.dependencies,
      ])
        visit(ref, next);
    };
    visit(node.id, new Set());
    if (
      node.metric === "position" &&
      (node.baseline > node.target || node.direction !== "increase")
    )
      throw new Error("Book baseline must fit its total pages.");
    if (node.metric === "children" && node.direction !== "increase")
      throw new Error("Completed-child targets must increase.");
  }
  for (const habit of c.habits)
    if (habit.nodeIds.some((id) => !nodes.has(id)))
      throw new Error("Habit references an unknown goal.");
  for (const b of c.breaks)
    if (!nodes.has(b.nodeId))
      throw new Error("Break references an unknown journey.");
  const activityIds = new Set(c.activities.map((a) => a.id));
  const corrected = new Set<string>();
  for (const a of c.activities) {
    if (a.supersedes && !a.voided) {
      if (corrected.has(a.supersedes))
        throw new Error("An activity has conflicting corrections.");
      corrected.add(a.supersedes);
    }
    const seen = new Set<string>([a.id]);
    let previous = a.supersedes;
    while (previous) {
      if (seen.has(previous))
        throw new Error("Correction history must not form a cycle.");
      seen.add(previous);
      previous = c.activities.find((x) => x.id === previous)?.supersedes;
    }
    if (
      a.supersedes &&
      (!activityIds.has(a.supersedes) || a.supersedes === a.id)
    )
      throw new Error("Correction must reference an existing activity.");
    if (a.habitIds.some((id) => !c.habits.some((h) => h.id === id)))
      throw new Error("Unknown habit contribution.");
    if (
      new Set(a.contributions.map((x) => x.nodeId)).size !==
        a.contributions.length ||
      new Set(a.habitIds).size !== a.habitIds.length
    )
      throw new Error("An activity can credit each goal or habit only once.");
    for (const x of a.contributions) {
      const n = nodes.get(x.nodeId);
      if (!n || n.unit !== x.unit)
        throw new Error("Contribution unit must match its goal.");
      const allowed: Record<RoadmapNode["metric"], string[]> = {
        cumulative: ["delta"],
        position: ["delta", "absolute", "reread", "complete"],
        observation: ["observation"],
        deliverable: ["complete"],
        children: [],
      };
      if (!allowed[n.metric].includes(x.mode))
        throw new Error(
          "This contribution does not match the goal's measurement model.",
        );
    }
  }
  for (const n of c.nodes)
    if (n.metric === "position" && nodeValue(c, n.id) > n.target)
      throw new Error(
        `Reading position exceeds total pages for ${n.title}. Review the amount or edit the book length.`,
      );
}
export function applyProposal(
  input: Companion,
  raw: unknown,
  ownerId: string,
  today = localDate(),
): Companion {
  const p = ProposalSchema.parse(raw);
  if (p.ownerId !== ownerId)
    throw new Error("Your account changed. Review in the current account.");
  if (input.appliedIds.includes(p.id)) return input;
  if (p.baseRevision !== input.revision)
    throw new Error(
      "Your roadmap changed. Interpret or review this draft again.",
    );
  if (p.questions.length)
    throw new Error("Resolve the questions before confirming this draft.");
  if (!p.operations.length) throw new Error("There are no changes to save.");
  const c = CompanionSchema.parse(JSON.parse(JSON.stringify(input)));
  const upsert = <T extends { id: string }>(list: T[], value: T) => {
    const index = list.findIndex((x) => x.id === value.id);
    if (index < 0) list.push(value);
    else list[index] = value;
  };
  for (const op of p.operations) {
    if (op.type === "node") upsert(c.nodes, op.value);
    if (op.type === "habit") {
      const old = c.habits.find((h) => h.id === op.value.id);
      const effectiveFrom =
        old?.frequency === "weekly"
          ? addDays(today, 7 - ((weekday(today) + 6) % 7))
          : today;
      const until = addDays(effectiveFrom, -1);
      const history = old
        ? [
            ...(old.scheduleHistory ?? []),
            ...((old.effectiveFrom ?? old.start) <= until
              ? [
                  {
                    from: old.effectiveFrom ?? old.start,
                    until,
                    frequency: old.frequency,
                    weekdays: old.weekdays,
                    times: old.times,
                    minimum: old.minimum,
                    unit: old.unit,
                    nodeIds: old.nodeIds,
                  },
                ]
              : []),
          ]
        : [];
      upsert(c.habits, {
        ...op.value,
        effectiveFrom: old ? effectiveFrom : op.value.start,
        scheduleHistory: history,
      });
    }
    if (op.type === "break") upsert(c.breaks, op.value);
    if (op.type === "checkin") upsert(c.checkIns, op.value);
    if (op.type === "settings") c.settings = op.value;
    if (op.type === "delete-checkins") c.checkIns = [];
    if (op.type === "activity") {
      if (op.value.date > today)
        throw new Error(
          "Completed activity cannot be dated in the future. Add a planned action instead.",
        );
      if (c.activities.some((a) => a.id === op.value.id))
        throw new Error("Use a correction to change an existing activity.");
      if (
        op.value.supersedes &&
        !liveActivities(c).some((a) => a.id === op.value.supersedes)
      )
        throw new Error("This activity was already corrected.");
      c.activities.push(op.value);
    }
  }
  for (const op of p.operations)
    if (op.type === "activity")
      for (const x of op.value.contributions)
        if (
          x.mode === "complete" &&
          x.value !== c.nodes.find((n) => n.id === x.nodeId)?.target
        )
          throw new Error(
            "New completion must explicitly match the reviewed goal target.",
          );
  validateCompanion(c);
  c.revision++;
  c.dirty = true;
  c.appliedIds.push(p.id);
  const deletingCheckIns = p.operations.some(
    (op) => op.type === "delete-checkins",
  );
  const history = deletingCheckIns
    ? c.history.map((h) => ({
        ...h,
        label: "Earlier update (check-in details removed)",
        before: JSON.stringify({ ...JSON.parse(h.before), checkIns: [] }),
      }))
    : c.history;
  const before = CompanionContentSchema.parse(input);
  if (deletingCheckIns) before.checkIns = [];
  c.history = [
    ...history,
    {
      id: p.id,
      revision: c.revision,
      label: p.summary.slice(0, 300),
      before: JSON.stringify(before),
      undone: false,
    },
  ].slice(-20);
  return c;
}
export function undoProposal(c: Companion, id: string): Companion {
  const receipt = c.history.find((h) => h.id === id);
  if (!receipt || receipt.undone || receipt.revision !== c.revision)
    throw new Error(
      "Only the latest unchanged update can be undone. Use a correction for older activity.",
    );
  const before = CompanionContentSchema.parse(JSON.parse(receipt.before));
  return CompanionSchema.parse({
    ...before,
    revision: c.revision + 1,
    serverVersion: c.serverVersion,
    dirty: true,
    appliedIds: c.appliedIds,
    history: c.history.map((h) => (h.id === id ? { ...h, undone: true } : h)),
  });
}
export function habitPeriod(c: Companion, h: Habit, today: string) {
  const historical = h.scheduleHistory?.find(
    (s) => s.from <= today && s.until >= today,
  );
  if (historical) h = { ...h, ...historical };
  const start =
    h.frequency === "weekly"
      ? addDays(today, -((weekday(today) + 6) % 7))
      : today;
  const end = h.frequency === "weekly" ? addDays(start, 6) : today;
  const eligible = Array.from(
    { length: h.frequency === "weekly" ? 7 : 1 },
    (_, i) => addDays(start, i),
  ).filter(
    (d) =>
      d >= h.start &&
      h.weekdays.includes(weekday(d)) &&
      (!h.nodeIds.length || !h.nodeIds.every((id) => isUnavailable(c, id, d))),
  );
  const dates = new Map<string, number>();
  for (const a of liveActivities(c).filter(
    (a) =>
      a.date >= start &&
      a.date <= end &&
      a.date >= h.start &&
      a.habitIds.includes(h.id),
  ))
    dates.set(
      a.date,
      (dates.get(a.date) ?? 0) + (h.unit === "minutes" ? (a.minutes ?? 0) : 1),
    );
  const qualifying = [...dates].filter(
    ([date, value]) =>
      value >= h.minimum &&
      (!h.nodeIds.length ||
        !h.nodeIds.every((id) => isUnavailable(c, id, date))),
  );
  const paused =
    !!h.nodeIds.length && h.nodeIds.every((id) => isUnavailable(c, id, today));
  const expected = today >= h.start && h.weekdays.includes(weekday(today));
  return {
    start,
    end,
    completed: qualifying.length,
    target:
      h.frequency === "weekly"
        ? Math.min(h.times, eligible.length)
        : eligible.length
          ? 1
          : 0,
    partial: [...dates.values()].some((v) => v > 0 && v < h.minimum),
    paused,
    expected,
    closed: today > end,
  };
}
export function habitStreak(c: Companion, h: Habit, today: string): number {
  let streak = 0;
  let cursor =
    h.frequency === "weekly"
      ? addDays(today, -((weekday(today) + 6) % 7) - 7)
      : addDays(today, -1);
  for (
    let i = 0;
    i < 3660 && cursor >= h.start;
    i++, cursor = addDays(cursor, h.frequency === "weekly" ? -7 : -1)
  ) {
    const period = habitPeriod(c, h, cursor);
    if (period.target === 0) continue;
    if (h.frequency !== "weekly" && !h.weekdays.includes(weekday(cursor)))
      continue;
    const days = Array.from(
      { length: h.frequency === "weekly" ? 7 : 1 },
      (_, i) => addDays(period.start, i),
    );
    if (
      h.nodeIds.length &&
      days.every((d) => h.nodeIds.every((id) => isUnavailable(c, id, d)))
    )
      continue;
    if (period.completed < period.target) break;
    streak++;
  }
  return streak;
}
export function nextSteps(c: Companion, today: string, legacyMinutes = 0) {
  const check = [...c.checkIns].reverse().find((x) => x.date === today);
  const capacity =
    c.settings.useCheckIns && check?.availableMinutes !== undefined
      ? check.availableMinutes
      : c.settings.dailyMinutes;
  let remaining = Math.max(0, capacity - legacyMinutes);
  const all = c.nodes
    .filter(
      (n) =>
        n.metric !== "children" &&
        !nodeComplete(c, n.id) &&
        !isUnavailable(c, n.id, today) &&
        n.weekdays.includes(weekday(today)) &&
        !c.settings.dismissedNodeIds.includes(n.id) &&
        n.dependencies.every((id) => nodeComplete(c, id)),
    )
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"),
    );
  const steps = all.map((n) => {
    const minutes = Math.min(n.minutes, remaining);
    remaining -= minutes;
    const work = liveActivities(c).filter(
      (a) =>
        a.date >= addDays(today, -27) &&
        a.contributions.some((x) => x.nodeId === n.id && x.mode === "delta"),
    );
    const rates = work
      .filter((a) => (a.minutes ?? 0) > 0)
      .map(
        (a) =>
          a.contributions.find((x) => x.nodeId === n.id)!.value / a.minutes!,
      )
      .sort((a, b) => a - b);
    const rate =
      c.settings.personalize && rates.length >= 3
        ? rates[Math.floor(rates.length / 2)]!
        : null;
    const left = Math.abs(n.target - nodeValue(c, n.id));
    const parent = c.nodes.find((p) => p.id === n.parentId);
    const remainingChildren =
      parent?.metric === "children"
        ? Math.max(1, parent.target - nodeValue(c, parent.id))
        : 1;
    const inherited =
      parent?.deadline && parent.metric === "children"
        ? addDays(
            today,
            Math.max(
              0,
              Math.floor(
                daysBetween(today, parent.deadline) / remainingChildren,
              ),
            ),
          )
        : undefined;
    const deadline = n.deadline ?? inherited;
    let days = 0;
    if (deadline)
      for (
        let d = today;
        d <= deadline && daysBetween(today, d) < 3660;
        d = addDays(d, 1)
      )
        if (n.weekdays.includes(weekday(d)) && !isUnavailable(c, n.id, d))
          days++;
    const proposed =
      n.metric === "position" || n.metric === "cumulative"
        ? Math.min(
            left,
            Math.max(
              1,
              Math.ceil(
                days ? left / days : rate ? rate * minutes : Math.min(left, 1),
              ),
            ),
          )
        : null;
    return {
      node: n,
      minutes,
      quantity: proposed,
      smallerMinutes: Math.min(5, minutes),
      rate,
      reason: deadline
        ? `${left} ${n.unit} remain across ${days} available days. ${inherited && !n.deadline ? "Suggested pace from your parent roadmap" : n.deadlineKind === "fixed" ? "Fixed deadline" : "Flexible target"}: ${deadline}.`
        : `Build toward ${n.title}; no deadline required.`,
      conflict:
        minutes < n.minutes ||
        (!!rate && proposed !== null && proposed > rate * minutes * 1.25),
    };
  });
  return {
    capacity,
    legacyMinutes,
    steps,
    unallocated: remaining,
    conflict: legacyMinutes + all.reduce((s, n) => s + n.minutes, 0) > capacity,
  };
}
export function companionInsights(c: Companion, today: string) {
  const activities = liveActivities(c).filter(
    (a) => a.date <= today && a.date >= addDays(today, -6),
  );
  return {
    minutes: activities.reduce((s, a) => s + (a.minutes ?? 0), 0),
    activities: activities.length,
    outcomes: c.nodes
      .filter((n) => n.kind !== "journey")
      .map((n) => ({
        node: n,
        value: nodeValue(c, n.id),
        complete: nodeComplete(c, n.id),
        forecast: completionForecast(c, n, today),
      })),
    habits: c.habits.map((h) => ({
      habit: h,
      ...habitPeriod(c, h, today),
      streak: habitStreak(c, h, today),
    })),
    observation:
      "Recorded activity describes what you logged; unlogged days do not prove inactivity.",
  };
}
export function completionForecast(
  c: Companion,
  n: RoadmapNode,
  today: string,
): string | null {
  if (!["position", "cumulative"].includes(n.metric) || nodeComplete(c, n.id))
    return null;
  const logs = liveActivities(c).filter(
    (a) =>
      a.date >= addDays(today, -27) &&
      a.date <= today &&
      a.contributions.some(
        (x) => x.nodeId === n.id && x.mode === "delta" && x.value > 0,
      ),
  );
  const dates = [...new Set(logs.map((a) => a.date))].sort();
  if (dates.length < 3 || daysBetween(dates[0]!, today) < 6) return null;
  const amount = logs.reduce(
    (sum, a) =>
      sum +
      a.contributions
        .filter((x) => x.nodeId === n.id && x.mode === "delta")
        .reduce((s, x) => s + x.value, 0),
    0,
  );
  const rate = amount / (daysBetween(dates[0]!, today) + 1);
  const days = Math.ceil(Math.max(0, n.target - nodeValue(c, n.id)) / rate);
  return rate > 0 && days <= 3650 ? addDays(today, days) : null;
}
export function coachingMessage(c: Companion): string {
  const style = c.settings.personalize ? c.settings.coaching : "minimal";
  return style === "gentle"
    ? "Choose something manageable. Your completed work stays with you."
    : style === "direct"
      ? "Choose one useful action, then record what happened."
      : "Choose your next step.";
}
