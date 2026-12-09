import { db } from "./data-store";
const defaultDatabase = db;
import type { Message, RoleMemory } from "./types";
import { parseStoryResponse } from "./story-parser";

export function historySignature(messages: Array<{ id: string; timestamp: Date }>): string {
  return JSON.stringify([...messages].sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp) || a.id.localeCompare(b.id)));
}
export function assertHistory(messages: Array<{ id: string; timestamp: Date }>, expected?: string) {
  if (expected !== undefined && historySignature(messages) !== expected) throw new Error("对话已在其他页面变化，原记录未替换，请刷新后重试");
}
export function messageTail<T extends { id: string }>(messages: T[], id: string): T[] {
  const index = messages.findIndex(message => message.id === id);
  if (index < 0) throw new Error("该消息已被删除，请刷新页面");
  return messages.slice(index);
}
export function removedMemoryPredicate(removed: Message[]) {
  const ids = new Set(removed.map(message => message.id));
  const cutoff = Math.min(...removed.map(message => +new Date(message.timestamp)));
  const legacy = new Set(removed.map(message => parseStoryResponse(message.content).notepad.longTerm.slice(0, 1000)).filter(Boolean));
  return (memory: RoleMemory) => memory.sourceMessageId ? ids.has(memory.sourceMessageId)
    : +new Date(memory.createdAt) >= cutoff || legacy.has(memory.content);
}
/** Caller owns a transaction spanning all four tables. */
export async function removeSingleTail(conversationId: string, fromId: string, storage = defaultDatabase) {
  const db = storage;
  const removed = messageTail(await db.messages.where("conversationId").equals(conversationId).sortBy("timestamp"), fromId);
  const ids = removed.map(message => message.id);
  await db.roleMemories.where("conversationId").equals(conversationId).filter(removedMemoryPredicate(removed)).delete();
  await db.summaryRecords.where("conversationId").equals(conversationId).filter(summary => summary.originalMessageIds.some(id => ids.includes(id))).delete();
  await db.messages.bulkDelete(ids);
}
