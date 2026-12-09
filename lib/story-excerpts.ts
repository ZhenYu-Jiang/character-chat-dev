import { withDataTransaction } from "./data-store";
import { preserveHistoryVersion } from "./history-versions";
import { createId } from "./ids";
import { assertHistory, messageTail, removeSingleTail } from "./message-history";
import { chapterPassages, selectChapterSummary } from "./novel-continuity";
import { parseStoryResponse } from "./story-parser";
import { isUnconfirmedStoryReply } from "./story-history";
import type { GroupMessage, Message, NovelChapter } from "./types";

type Row = Message | GroupMessage;
export function storyExcerpts(messages: Row[]) {
  return messages.flatMap((message, index) => {
    if (message.role !== "assistant" || message.storySkipped || message.storyWarning || message.truncated ||
      (message.inputMode && message.inputMode !== "story") || isUnconfirmedStoryReply(message)) return [];
    const text = parseStoryResponse(message.content).narrative.trim().replace(/\r\n/g, "\n");
    const prior = messages[index - 1];
    const canCut = prior?.role === "user" || prior?.role === "narrator";
    return text ? [{ id: message.id, text, canCut, following: messages.length - index - 1 }] : [];
  });
}

type Operation = { kind: "cut"; end: string; position: number } | { kind: "novel"; start: string; end: string; title: string };
export async function saveStoryExcerpt(source: Row, expected: string, operation: Operation) {
  return withDataTransaction("rw", async db => {
    const group = "groupConversationId" in source;
    const id = group ? source.groupConversationId : source.conversationId;
    const parent = group ? await db.groupConversations.get(id) : await db.conversations.get(id);
    if (!parent || ("mode" in parent && parent.mode !== "story")) throw new Error("剧情已变化，请重新打开");
    const rows = group ? await db.groupMessages.where("groupConversationId").equals(id).sortBy("timestamp")
      : await db.messages.where("conversationId").equals(id).sortBy("timestamp");
    assertHistory(rows, expected);
    const passages = storyExcerpts(rows);
    const end = passages.findIndex(p => p.id === operation.end);
    if (end < 0) throw new Error("未找到选中的剧情");
    const now = new Date();
    if (operation.kind === "novel") {
      const start = passages.findIndex(p => p.id === operation.start);
      if (start < 0 || start > end || !operation.title.trim()) throw new Error("请检查章节范围和书名");
      const novelId = createId();
      const chapters: NovelChapter[] = passages.slice(start, end + 1).map(({ text }, index) => ({
        id: createId(), novelId, chapterNumber: index + 1, title: "第 " + (index + 1) + " 章", content: text,
        summary: selectChapterSummary(chapterPassages(text)), wordCount: text.length, createdAt: now, updatedAt: now,
      }));
      await db.novels.add({ id: novelId, title: operation.title.trim(), worldId: parent.worldId,
        roleIds: "memberRoleIds" in parent ? parent.memberRoleIds : [parent.roleId],
        setting: "", characters: "", outline: "", targetChapters: chapters.length + 20,
        targetWordsPerChapter: 3000, createdAt: now, updatedAt: now });
      await db.novelChapters.bulkAdd(chapters);
      return novelId;
    }
    const selection = passages[end];
    const content = selection.text.slice(0, operation.position).trimEnd();
    if (!selection.canCut || !content || content === selection.text || !Number.isInteger(operation.position) ||
      operation.position < 1 || /[\uD800-\uDBFF]$/.test(content)) throw new Error("请在正文中选择有效停笔位置");
    await preserveHistoryVersion(group ? "group" : "single", id, rows, "截断正文前", db);
    const reply = rows.find(m => m.id === selection.id)!;
    const draft = { id: reply.id, content, role: "assistant" as const, inputMode: "story" as const, timestamp: reply.timestamp,
      storyWarning: "正文已截断，请仅修复状态后继续，或恢复旧版本。" };
    if (group) {
      await db.groupMessages.bulkDelete(messageTail<Row>(rows, reply.id).map(m => m.id));
      await db.groupMessages.add({ ...draft, groupConversationId: id, speakerRoleId: "all" });
      await db.groupConversations.update(id, { updatedAt: now });
    } else {
      await removeSingleTail(id, reply.id, db);
      await db.messages.add({ ...draft, conversationId: id });
      await db.conversations.update(id, { updatedAt: now, unconfirmedStoryReplyId: reply.id });
    }
    return null;
  });
}
