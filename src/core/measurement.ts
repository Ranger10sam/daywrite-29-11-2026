import type { Journey } from "./types";

type Measure = Pick<Journey, "measurement" | "targetValue" | "currentValue">;

export function usesWholeUnits(goal: Measure) {
  return (
    ["quantity", "modules", "frequency", "completion"].includes(
      goal.measurement,
    ) &&
    Number.isInteger(goal.targetValue) &&
    Number.isInteger(goal.currentValue)
  );
}

export function measurableMilestones(
  goal: Measure & Pick<Journey, "milestones">,
) {
  return usesWholeUnits(goal)
    ? goal.milestones.filter((milestone) =>
        Number.isInteger(milestone.targetValue),
      )
    : goal.milestones;
}

export function formatNumber(value: number) {
  if (value !== 0 && Math.abs(value) < 0.01)
    return value < 0 ? ">−0.01" : "<0.01";
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(
    value,
  );
}

export function sessionTarget(goal: Measure & { unit: string }, value: number) {
  if (value <= 0 || (usesWholeUnits(goal) && value < 1))
    return "Work toward your goal";
  return `${formatNumber(usesWholeUnits(goal) ? Math.floor(value) : value)} ${goal.unit}`;
}
