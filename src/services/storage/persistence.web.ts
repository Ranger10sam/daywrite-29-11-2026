import { PersistedDataSchema } from "../../core/schema";
import { emptyData } from "../../core/engine";
import type { DaywriteData } from "../../core/types";

export async function loadData(ownerId?: string): Promise<DaywriteData> {
  const fresh = emptyData();
  const guest = localStorage.getItem("daywrite-guest-owner") ?? fresh.ownerId;
  if (!ownerId) localStorage.setItem("daywrite-guest-owner", guest);
  const resolvedOwner = ownerId ?? guest;
  const saved = localStorage.getItem(`daywrite-v1:${resolvedOwner}`);
  if (!saved) return { ...fresh, ownerId: resolvedOwner };
  const raw = PersistedDataSchema.parse(JSON.parse(saved));
  if (raw.ownerId !== resolvedOwner)
    throw new Error(
      "Local data validation failed. Stored data has been preserved.",
    );
  return raw;
}
export async function saveData(data: DaywriteData): Promise<void> {
  localStorage.setItem(`daywrite-v1:${data.ownerId}`, JSON.stringify(data));
}
export async function deleteData(ownerId: string): Promise<void> {
  localStorage.removeItem(`daywrite-v1:${ownerId}`);
  localStorage.removeItem(`daywrite.draft.${ownerId}`);
  localStorage.removeItem(`companion-capture:${ownerId}`);
  const keys = Array.from({ length: localStorage.length }, (_, i) =>
    localStorage.key(i),
  );
  for (const key of keys)
    if (key?.startsWith(`journey-edit:${ownerId}:`))
      localStorage.removeItem(key);
}
