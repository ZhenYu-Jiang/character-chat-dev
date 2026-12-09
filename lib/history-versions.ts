import { createId } from "./ids";
import { db, withDataTransaction } from "./data-store";
const defaultDatabase = db;
import { assertHistory } from "./message-history";
import type { GroupMessage, Message, HistoryVersion, GroupConversation } from "./types";
export type HistoryKind = "single" | "group";
const parentTable = (kind: HistoryKind, storage = defaultDatabase) => kind === "single" ? storage.conversations : storage.groupConversations;

/** Called inside the same transaction as replacement: failed requests never create a version. */
export async function captureHistoryVersion(kind: HistoryKind, id: string, messages: Array<Message | GroupMessage>, label: string, storage = defaultDatabase): Promise<HistoryVersion> {
  const db = storage;
  const parent = await parentTable(kind, db).get(id);
  if (!parent) throw new Error("会话已被删除");
  return { id: createId(), createdAt: new Date().toISOString(), label, messages: structuredClone(messages),
    memoryNotebook: parent.memoryNotebook,
    storyGuide: parent.storyGuide, storyPreferences: parent.storyPreferences, storyConstraints: parent.storyConstraints,
    ...(kind === "single" ? { memories: await db.roleMemories.where("conversationId").equals(id).toArray(),
      summaries: await db.summaryRecords.where("conversationId").equals(id).toArray() } : {}) };
}
export async function preserveHistoryVersion(kind: HistoryKind, id: string, messages: Array<Message | GroupMessage>, label = "重新生成前", storage = defaultDatabase) {
  const db = storage;
  const snapshot = await captureHistoryVersion(kind, id, messages, label, db);
  const parent = await parentTable(kind, db).get(id);
  await parentTable(kind, db).update(id, { historyVersions: [...(parent?.historyVersions ?? []), snapshot] });
}

export async function restoreHistoryVersion(kind: HistoryKind, id: string, versionId: string, expectedHistory: string) {
  await withDataTransaction("rw", async (db) => {
    const parent = await parentTable(kind, db).get(id);
    if (!parent) throw new Error("会话已被删除");
    const selected = parent.historyVersions?.find(version => version.id === versionId);
    if (!selected) throw new Error("这个旧版本已经不存在，请刷新后重试");
    const stored = kind === "single" ? await db.messages.where("conversationId").equals(id).sortBy("timestamp")
      : await db.groupMessages.where("groupConversationId").equals(id).sortBy("timestamp");
    assertHistory(stored, expectedHistory);
    const current = await captureHistoryVersion(kind, id, stored, "恢复旧版前", db);
    if (kind === "single") {
      if (selected.messages.some(m => !("conversationId" in m) || m.conversationId !== id) ||
        selected.memories?.some(m => m.conversationId !== id) || selected.summaries?.some(s => s.conversationId !== id)) throw new Error("旧版本不属于当前会话");
      await db.messages.where("conversationId").equals(id).delete();
      await db.roleMemories.where("conversationId").equals(id).delete();
      await db.summaryRecords.where("conversationId").equals(id).delete();
      await db.messages.bulkAdd(selected.messages as Message[]);
      if (selected.memories?.length) await db.roleMemories.bulkAdd(selected.memories);
      if (selected.summaries?.length) await db.summaryRecords.bulkAdd(selected.summaries);
    } else {
      if (selected.messages.some(m => !("groupConversationId" in m) || m.groupConversationId !== id)) throw new Error("旧版本不属于当前群聊");
      await db.groupMessages.where("groupConversationId").equals(id).delete();
      await db.groupMessages.bulkAdd(selected.messages as GroupMessage[]);
    }
    await parentTable(kind, db).update(id, { historyVersions: [...(parent.historyVersions ?? []).filter(v => v.id !== versionId), current],
      memoryNotebook: selected.memoryNotebook,
      storyGuide: selected.storyGuide, storyPreferences: selected.storyPreferences, storyConstraints: selected.storyConstraints, updatedAt: new Date() });
  });
}
export async function removeHistoryVersion(kind: HistoryKind, id: string, versionId: string) {
  await withDataTransaction("rw", async (db) => {
    const table = parentTable(kind, db);
    const parent = await table.get(id);
    if (!parent) throw new Error("会话已被删除");
    await table.update(id, { historyVersions: (parent.historyVersions ?? []).filter(v => v.id !== versionId) });
  });
}

export async function branchGroupConversation(id: string, throughId: string, expectedHistory: string): Promise<string> {
  const branchId = createId();
  await withDataTransaction("rw", async (db) => {
    const parent = await db.groupConversations.get(id);
    if (!parent) throw new Error("群聊已被删除");
    const history = await db.groupMessages.where("groupConversationId").equals(id).sortBy("timestamp");
    assertHistory(history, expectedHistory);
    const end = history.findIndex(m => m.id === throughId);
    if (end < 0) throw new Error("分支起点已被删除");
    const branch: GroupConversation = { ...parent, id: branchId, branchOf: id, title: "分支: " + parent.title,
      memoryNotebook: parent.memoryNotebook ? { ...parent.memoryNotebook, archives: [] } : undefined,
      historyVersions: [], composerDraft: { text: "", ending: "" }, createdAt: new Date(), updatedAt: new Date() };
    await db.groupConversations.add(branch);
    await db.groupMessages.bulkAdd(history.slice(0, end + 1).map(message => ({ ...message, id: createId(), groupConversationId: branchId })));
  });
  return branchId;
}
