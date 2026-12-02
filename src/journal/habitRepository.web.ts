import { draftStorage } from "../services/drafts";
import { HabitRecordSchema, type Habit, type HabitRecord } from "./habits";

const key = (owner: string) => `journal-habits:${owner}`;
let writes: Promise<unknown> = Promise.resolve();

export async function readHabitRecords(owner: string): Promise<HabitRecord[]> {
  return HabitRecordSchema.array()
    .parse(JSON.parse((await draftStorage.getItem(key(owner))) ?? "[]"))
    .filter((item) => item.ownerId === owner);
}

function update(owner: string, id: string, record?: HabitRecord) {
  const next = writes.then(async () => {
    const remaining = (await readHabitRecords(owner)).filter(
      (item) => item.id !== id,
    );
    if (record) remaining.push(record);
    await draftStorage.setItem(key(owner), JSON.stringify(remaining));
  });
  writes = next.catch(() => {});
  return next;
}

export function writeHabitRecord(record: HabitRecord) {
  return update(record.ownerId, record.id, HabitRecordSchema.parse(record));
}

export function removeHabitRecord(owner: string, id: string) {
  return update(owner, id);
}
export function preserveHabitDefinitions(habits: Habit[]) {
  if (!habits.length) return Promise.resolve();
  const owner = habits[0]!.ownerId;
  const next = writes.then(async () => {
    const current = await readHabitRecords(owner);
    const ids = new Set(current.map((record) => record.id));
    await draftStorage.setItem(
      key(owner),
      JSON.stringify([
        ...current,
        ...habits.filter(
          (habit) => habit.ownerId === owner && !ids.has(habit.id),
        ),
      ]),
    );
  });
  writes = next.catch(() => {});
  return next;
}
export async function clearHabitRecords(owner: string) {
  await writes;
  await draftStorage.removeItem(key(owner));
}
