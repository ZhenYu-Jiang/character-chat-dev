import { createId } from "./ids";
import { db, withDataTransaction } from "./data-store";
import { preserveHistoryVersion } from "./history-versions";
import { assertHistory, removeSingleTail } from "./message-history";
import type { Conversation, Message, RoleMemory } from "./types";
import { needsStoryDecision } from "./story-history";
import { parseStoryResponse, restoreStoryState } from "./story-parser";
import { seedStoryState, type StoryMemory } from "./story-state";
import { buildMemoryContext, type MemorySource } from "./story-memory";
import { emptyStoryGuide } from "./story-guide";

export async function conversationMemories(conversationId: string, excludeMessageId?: string, storage = db): Promise<RoleMemory[]> {
  const memories = await storage.roleMemories.where("conversationId").equals(conversationId).sortBy("createdAt");
  memories.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
    (a.sourceMessageId === b.sourceMessageId ? (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0)
      : (a.sourceMessageId ?? a.id).localeCompare(b.sourceMessageId ?? b.id)) || a.id.localeCompare(b.id));
  if (!excludeMessageId) return memories;
  const previous = await storage.messages.get(excludeMessageId);
  const legacyText = previous ? parseStoryResponse(previous.content).notepad.longTerm.slice(0, 1000) : "";
  return memories.filter((m) => m.sourceMessageId !== excludeMessageId && !(legacyText && !m.sourceMessageId && m.content === legacyText));
}

export function memoryContext(memories: MemorySource[], query: string): string {
  return buildMemoryContext(memories, query).text;
}

/** Reply, snapshot and memories commit together. A failed regeneration leaves the old turn intact. */
export async function saveStoryReply(conversation: Conversation, message: Message, memories: StoryMemory[], replaceId?: string, expectedHistory?: string, editedInput?: Message) {
  await withDataTransaction("rw", async (db) => {
    if (!(await db.conversations.get(conversation.id))) throw new Error("会话已被删除");
    const storedMessages = await db.messages.where("conversationId").equals(conversation.id).sortBy("timestamp");
    assertHistory(storedMessages, expectedHistory);
    if (replaceId && message.inputMode !== "query" && message.storyWarning) throw new Error("本次状态未确认，原回复和后续记录已保留");
    if (message.conversationId !== conversation.id || message.role !== "assistant") throw new Error("回复不属于当前会话");
    if (replaceId && message.storyReview?.status === "failed") throw new Error("本次校对未完成，原回复已保留");
    if (message.inputMode === "query" || message.storyReview?.status === "failed") {
      const prior = (replaceId ? storedMessages.slice(0, storedMessages.findIndex(m => m.id === replaceId)) : storedMessages).filter(m => m.id !== message.id);
      const role = await db.roles.get(conversation.roleId);
      message = { ...message, storyState: restoreStoryState(prior, seedStoryState(await db.worlds.get(conversation.worldId), role ? [role] : [])), storyWarning: message.storyReview?.status === "failed" ? message.storyWarning || "连续性校对未完成，未更新状态和记忆，请重试本轮。" : "本轮为询问／假设，剧情状态、设定和记忆均未更新。" };
    }
    if (message.inputMode === "query" || message.inputMode === "settings" || message.storyReview?.status === "failed") memories = [];
    if (replaceId) {
      const old = await db.messages.get(replaceId);
      if (!old || old.conversationId !== conversation.id || old.role !== "assistant") throw new Error("原回复已发生变化，请刷新后重试");
      await preserveHistoryVersion("single", conversation.id, storedMessages, "重新生成前", db);
      if (editedInput) {
        const prior = storedMessages[storedMessages.findIndex(m => m.id === replaceId) - 1];
        if (prior?.role !== "user" || prior.id !== editedInput.id) throw new Error("原指令已变化，请刷新");
        await db.messages.update(prior.id, { content: editedInput.content });
        await db.summaryRecords.where("conversationId").equals(conversation.id).filter(s => s.originalMessageIds.includes(prior.id)).delete();
      }
      await removeSingleTail(conversation.id, replaceId, db);
    }
    await db.messages.put(message);
    // Distinct turns may repeat a real event. Preserve each occurrence and only
    // deduplicate within this reply; archive compaction keeps its source numbers.
    const existing = new Set((await conversationMemories(conversation.id, undefined, db)).filter((memory) => memory.sourceMessageId === message.id).map((memory) => memory.content.trim()));
    for (let sourceOrder = 0; sourceOrder < memories.length; sourceOrder++) {
      const memory = memories[sourceOrder];
      if (existing.has(memory.content.trim())) continue;
      existing.add(memory.content.trim());
      await db.roleMemories.add({ id: createId(), roleId: conversation.roleId, worldId: conversation.worldId,
        conversationId: conversation.id, sourceMessageId: message.id, sourceOrder, type: memory.kind, content: memory.content,
        importance: 3, createdAt: message.timestamp });
    }
    await db.conversations.update(conversation.id, { updatedAt: new Date(), unconfirmedStoryReplyId: needsStoryDecision(message) ? message.id : undefined });
  });
}

export async function branchStoryConversation(conversation: Conversation, messages: Message[]): Promise<string> {
  const id = createId();
  const ids = new Map(messages.map((m) => [m.id, createId()]));
  await withDataTransaction("rw", async (db) => {
    const stored = await db.conversations.get(conversation.id);
    if (!stored) throw new Error("会话已被删除");
    const storyGuide = stored.storyGuide ?? (await db.worlds.get(stored.worldId))?.storyGuide ?? emptyStoryGuide;
    await db.conversations.add({ ...stored, memoryNotebook: stored.memoryNotebook ? { ...stored.memoryNotebook, archives: [] } : undefined, historyVersions: [], composerDraft: { text: "", ending: "" }, storyGuide, id, branchOf: conversation.id, title: `分支: ${stored.title}`, createdAt: new Date(), updatedAt: new Date() });
    await db.messages.bulkAdd(messages.map((m) => ({ ...m, id: ids.get(m.id)!, conversationId: id })));
    const memories = await conversationMemories(conversation.id, undefined, db);
    await db.roleMemories.bulkAdd(memories.filter((m) => !m.sourceMessageId || ids.has(m.sourceMessageId)).map((m) => ({
      ...m, id: createId(), conversationId: id, sourceMessageId: m.sourceMessageId ? ids.get(m.sourceMessageId) : undefined,
    })));
    const summaries = await db.summaryRecords.where("conversationId").equals(conversation.id).toArray();
    await db.summaryRecords.bulkAdd(summaries.filter((s) => s.originalMessageIds.every((mid) => ids.has(mid))).map((s) => ({
      ...s, id: createId(), conversationId: id, originalMessageIds: s.originalMessageIds.map((mid) => ids.get(mid)!),
    })));
  });
  return id;
}
