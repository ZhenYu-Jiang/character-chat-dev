import { withDataTransaction } from "./data-store";
import type { Settings } from "./types";

/** Merge only the edited fields so theme changes and API saves cannot overwrite each other. */
export async function saveSettings(patch: Partial<Omit<Settings, "id">>): Promise<Settings> {
  return withDataTransaction("rw", async (db) => {
    const current = await db.settings.get("main");
    if (!current) throw new Error("设置尚未加载，请刷新页面后重试");
    const updated = { ...current, ...patch, id: "main" };
    await db.settings.put(updated);
    return updated;
  });
}
