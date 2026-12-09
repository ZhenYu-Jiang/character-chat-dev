import { withDataTransaction } from "./data-store";
import { preserveHistoryVersion } from "./history-versions";
import { assertHistory, messageTail } from "./message-history";
import type { GroupMessage, Message } from "./types";
import { restoreStoryState } from "./story-parser";
import { needsStoryDecision } from "./story-history";
import { seedStoryState } from "./story-state";

// A page may still be generating after another tab deletes its conversation.
export async function saveGroupMessage(message: GroupMessage, options: { editedInput?: GroupMessage; replaceId?: string; expectedHistory?: string } = {}) {
  await withDataTransaction("rw", async (db) => {
    const conversation = await db.groupConversations.get(message.groupConversationId);
    if (!conversation) throw new Error("群聊已被删除，请返回群聊列表");
    const stored = await db.groupMessages.where("groupConversationId").equals(conversation.id).sortBy("timestamp");
    assertHistory(stored, options.expectedHistory);
    if (conversation.mode === "story" && message.role === "narrator" && needsStoryDecision(stored.at(-1))) throw new Error("请先修复、重试或跳过上一轮正文");
    if (options.replaceId) {
      const old = stored.find(row => row.id === options.replaceId);
      if (!old || old.role !== "assistant" || message.role !== "assistant") throw new Error("原回复已变化，请刷新后重试");
      if (message.storyReview?.status === "failed" || (message.storyWarning && message.inputMode !== "query")) throw new Error("本次回复未确认，原回复和后续记录已保留");
    }
    if (message.role === "assistant" && message.speakerRoleId !== "all" && !conversation.memberRoleIds.includes(message.speakerRoleId)) throw new Error("该角色已从群聊移除，请刷新页面");
    if (message.role === "assistant" && (message.inputMode === "query" || message.storyReview?.status === "failed")) {
      const prior = (options.replaceId ? stored.slice(0, stored.findIndex(row => row.id === options.replaceId)) : stored).filter(m => m.id !== message.id);
      const roles = await db.roles.where("id").anyOf(conversation.memberRoleIds).toArray();
      message = { ...message, storyState: restoreStoryState(prior, seedStoryState(await db.worlds.get(conversation.worldId), roles)), storyMemories: [], storyWarning: message.storyReview?.status === "failed" ? message.storyWarning || "连续性校对未完成，未更新状态和记忆，请重试本轮。" : "本轮为询问／假设，剧情状态、设定和记忆均未更新。" };
    }
    if (message.inputMode === "settings") message = { ...message, storyMemories: [] };
    if (options.replaceId) {
      await preserveHistoryVersion("group", conversation.id, stored, "重新生成前", db);
      if (options.editedInput) {
        const prior = stored[stored.findIndex(m => m.id === options.replaceId) - 1];
        if (!prior || !["narrator", "user"].includes(prior.role) || prior.id !== options.editedInput.id) throw new Error("原指令已变化，请刷新");
        await db.groupMessages.update(prior.id, { content: options.editedInput.content });
      }
      await db.groupMessages.bulkDelete(messageTail(stored, options.replaceId).map(row => row.id));
    }
    await db.groupMessages.put(message);
    await db.groupConversations.update(conversation.id, { updatedAt: new Date() });
  });
}

export async function saveUserMessage(message: Message) {
  await withDataTransaction("rw", async (db) => {
    const conversation = await db.conversations.get(message.conversationId);
    if (!conversation) throw new Error("会话已被删除，请返回对话列表");
    if (conversation.unconfirmedStoryReplyId) {
      // Deletion or version restore may have removed the previously flagged tail.
      const stored = await db.messages.where("conversationId").equals(message.conversationId).sortBy("timestamp");
      if (needsStoryDecision(stored.at(-1))) throw new Error("请先修复、重试或跳过上一轮正文");
    }
    await db.messages.put(message);
  });
}

export async function skipStoryReply(kind: "single" | "group", conversationId: string, replyId: string, expected: string) {
  await withDataTransaction("rw", async db => {
    const messages = kind === "group"
      ? await db.groupMessages.where("groupConversationId").equals(conversationId).sortBy("timestamp")
      : await db.messages.where("conversationId").equals(conversationId).sortBy("timestamp");
    assertHistory(messages, expected);
    const last = messages.at(-1);
    if (last?.id !== replyId || !needsStoryDecision(last)) throw new Error("本轮已变化，请刷新后重试");
    if (kind === "group") await db.groupMessages.update(replyId, { storySkipped: true });
    else await db.messages.update(replyId, { storySkipped: true });
  });
}
