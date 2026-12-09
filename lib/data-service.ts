import { executeDeletion } from "./deletion";
import { withDataTransaction } from "./data-store";
import { backupTables } from "./backup";
import type { ExportData } from "./types";

export async function importBackups(backups: ExportData[], targetWorldId?: string) {
  await withDataTransaction("rw", async (db) => {
    if (targetWorldId && !await db.worlds.get(targetWorldId)) throw new Error("目标世界观已不存在");
    for (const backup of backups) {
      for (const name of backupTables) {
        const rows = backup[name];
        if (rows?.length) await db.table(name).bulkPut(rows);
      }
    }
  });
}

export async function exportBackup(worldId?: string): Promise<ExportData> {
  return withDataTransaction("r", async (db) => {
    if (!worldId) {
      const data = Object.fromEntries(await Promise.all(backupTables.map(async (name) => [name, await db.table(name).toArray()]))) as unknown as ExportData;
      return { ...data, version: "1.0", exportedAt: new Date().toISOString() };
    }
    const [world, roles, conversations, lorebookEntries, scenarios, groupConversations, roleMemories, novels] = await Promise.all([
      db.worlds.get(worldId),
      db.roles.where("worldId").equals(worldId).toArray(),
      db.conversations.where("worldId").equals(worldId).toArray(),
      db.lorebookEntries.where("worldId").equals(worldId).toArray(),
      db.scenarios.where("worldId").equals(worldId).toArray(),
      db.groupConversations.where("worldId").equals(worldId).toArray(),
      db.roleMemories.where("worldId").equals(worldId).toArray(),
      db.novels.filter((novel) => novel.worldId === worldId).toArray(),
    ]);
    if (!world) throw new Error("世界观已不存在");
    const conversationIds = conversations.map((c) => c.id);
    const [messages, summaryRecords, groupMessages, ttsConfigs, novelChapters] = await Promise.all([
      db.messages.where("conversationId").anyOf(conversationIds).toArray(),
      db.summaryRecords.where("conversationId").anyOf(conversationIds).toArray(),
      db.groupMessages.where("groupConversationId").anyOf(groupConversations.map((g) => g.id)).toArray(),
      db.ttsConfigs.where("roleId").anyOf(roles.map((r) => r.id)).toArray(),
      db.novelChapters.where("novelId").anyOf(novels.map((n) => n.id)).toArray(),
    ]);
    const data: ExportData = { version: "1.0", exportedAt: new Date().toISOString(), worlds: [world], roles, conversations, lorebookEntries, scenarios, groupConversations, roleMemories, novels, messages, summaryRecords, groupMessages, ttsConfigs, novelChapters };
    return data;
  });
}

// All deletion entry points share the same transaction and verification rules.
export async function deleteConversation(id: string) {
  return executeDeletion({ kind: "conversation", id, label: "对话" });
}

export async function deleteRole(id: string) {
  return executeDeletion({ kind: "role", id, label: "角色" });
}

export async function deleteWorld(id: string, deleteNovels = false) {
  return executeDeletion({ kind: "world", id, label: "世界观", deleteNovels });
}
