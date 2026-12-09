import { db } from "./data-store";
import { streamChat } from "./api-client";
import { v4 as uuid } from "uuid";
import type { Message, RoleMemory, Settings } from "./types";
import { isUnconfirmedStoryReply } from "./story-history";

export async function generateMemories(
  roleId: string,
  worldId: string,
  conversationId: string,
  messages: Message[],
  settings: Pick<Settings, "apiEndpoint" | "apiKey" | "model" | "thinkingMode">
): Promise<RoleMemory[]> {
  messages = messages.filter((message) => message.inputMode !== "query" && message.inputMode !== "settings" && !isUnconfirmedStoryReply(message));
  if (messages.length < 4) return [];

  const recentMessages = messages.slice(-6);
  const conversationText = recentMessages
    .filter((m) => m.role !== "system")
    .map((m) => `${m.role === "user" ? "用户" : "角色"}: ${m.content.slice(0, 200)}`)
    .join("\n");

  try {
    let result = "";
    await streamChat({
      ...settings,
      temperature: 0.3,
      maxTokens: 256,
      messages: [
        {
          role: "system",
          content: `分析以下对话片段，用一句话总结最重要的值得记住的事。直接输出这句话，不要编号，不要多余文字，不超过50字。`,
        },
        {
          role: "user",
          content: conversationText,
        },
      ],
      onChunk: (c) => (result = c),
    });

    const summary = result.trim().replace(/^\d+[\.\、]\s*/, "").replace(/^[-•]\s*/, "");
    if (!summary || summary.length < 3) return [];

    const memory: RoleMemory = {
      id: uuid(),
      roleId,
      worldId,
      type: "event",
      content: summary,
      importance: 3,
      conversationId,
      createdAt: new Date(),
    };

    await db.roleMemories.put(memory);
    return [memory];
  } catch {
    return [];
  }
}

export async function getMemoriesForContext(
  roleId: string,
  limit: number = 15
): Promise<string> {
  const memories = await db.roleMemories.where("roleId").equals(roleId).toArray();
  if (memories.length === 0) return "";

  // 按时间正序排列（旧→新），让 AI 看到记忆的时间线
  memories.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  // 只取最近的记忆
  const recent = memories.slice(-limit);

  return recent.map((m) => m.content).join("；");
}

export async function deleteMemory(id: string) {
  await db.roleMemories.delete(id);
}

export async function deleteAllMemories(roleId: string) {
  await db.roleMemories.where("roleId").equals(roleId).delete();
}

export async function getMemories(roleId: string): Promise<RoleMemory[]> {
  const memories = await db.roleMemories.where("roleId").equals(roleId).toArray();
  memories.sort(
    (a, b) =>
      b.importance - a.importance ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return memories;
}
