import type { Message } from "./types";

/** Reuse the saved user message; keep the old reply until replacement succeeds. */
export function regenerationContext(messages: Message[], replyId?: string): { user: Message; history: Message[]; replaceId?: string } | null {
  if (replyId) {
    const replyIndex = messages.findIndex(message => message.id === replyId && message.role === "assistant");
    if (replyIndex < 0) return null;
    const prior = regenerationContext(messages.slice(0, replyIndex + 1));
    return prior?.replaceId === replyId ? prior : null;
  }
  const index = messages.map((message) => message.role).lastIndexOf("user");
  if (index < 0) return null;
  const last = messages[messages.length - 1];
  return {
    user: messages[index],
    history: messages.slice(0, index),
    replaceId: last.role === "assistant" ? last.id : undefined,
  };
}
