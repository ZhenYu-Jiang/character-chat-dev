import { db, withDataTransaction } from "./data-store";
import { emptyStoryGuide, validStoryGuide, type StoryGuide } from "./story-guide";

/** Copy world defaults once. Later world edits must not change an existing branch. */
export async function loadConversationGuide(table: "conversations" | "groupConversations", id: string): Promise<StoryGuide> {
  return withDataTransaction("rw", async (db) => {
    const conversation = await db[table].get(id);
    if (!conversation) throw new Error("会话已被删除");
    if (conversation.storyGuide !== undefined) return conversation.storyGuide;
    const world = await db.worlds.get(conversation.worldId);
    const guide = structuredClone(world?.storyGuide ?? emptyStoryGuide);
    await db[table].update(id, { storyGuide: guide });
    return guide;
  });
}

export async function saveConversationGuide(table: "conversations" | "groupConversations", id: string, guide: StoryGuide) {
  if (!validStoryGuide(guide)) throw new Error("资料格式不完整");
  if (!await db[table].update(id, { storyGuide: guide, updatedAt: new Date() })) throw new Error("会话已被删除");
}
