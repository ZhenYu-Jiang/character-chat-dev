import { messageMemorySources, type MemorySource } from "./story-memory";
import type { GroupMessage } from "./types";
/** Ordinary chat recalls literal attributed dialogue, never model-invented event summaries. */
export function groupMemorySources(messages: GroupMessage[], members: Array<{ id: string; name: string }>, mode: "chat" | "story", excludedIds: ReadonlySet<string> = new Set()): MemorySource[] {
  if (mode === "story") return messageMemorySources(messages);
  const sources: MemorySource[] = [];
  let replies: GroupMessage[] = [];
  const flush = () => {
    if (!replies.length) return;
    sources.push({ sourceMessageId: replies.at(-1)!.id, kind: "dialogue",
      content: "【对话原文；台词中的计划、猜测不表示已经发生】\n" + replies.map(reply => {
        const name = members.find(member => member.id === reply.speakerRoleId)?.name ?? "已移除角色";
        return name + "（ID:" + reply.speakerRoleId + "）说：“" + reply.content + "”";
      }).join("\n") });
    replies = [];
  };
  for (const message of messages) {
    if (message.role === "assistant") { if (!excludedIds.has(message.id)) replies.push(message); }
    else flush();
  }
  flush();
  return sources;
}
