import { db } from "./data-store";
import { latestConfirmedReply } from "./story-history";
import type { GroupMessage, Message, LorebookEntry } from "./types";

export async function matchLorebookEntries(
  worldId: string,
  userText: string,
  assistantText: string = ""
): Promise<LorebookEntry[]> {
  const allEntries = await db.lorebookEntries
    .where("worldId")
    .equals(worldId)
    .toArray();

  const enabledEntries = allEntries.filter((e) => e.enabled);
  const combinedText = `${userText} ${assistantText}`.toLowerCase();

  const matched: LorebookEntry[] = [];

  for (const entry of enabledEntries) {
    if (entry.constant) {
      matched.push(entry);
      continue;
    }

    const hit = entry.keywords.some((kw) => {
      const keyword = kw.trim().toLowerCase();
      if (!keyword) return false;
      return combinedText.includes(keyword);
    });

    if (hit) {
      matched.push(entry);
    }
  }

  matched.sort((a, b) => b.priority - a.priority);
  return matched;
}

export function buildLorebookContext(entries: LorebookEntry[]): string {
  if (entries.length === 0) return "";
  return entries.map((e) => `[${e.name}]: ${e.content}`).join("\n\n");
}

/** All conversation modes use the latest accepted reply, even after a new input
 * was appended. Hypotheses and failed drafts must not activate story knowledge.
 * Callers pass only the history preceding the reply being generated/replaced. */
export async function matchConversationLorebook(
  worldId: string,
  userText: string,
  history: readonly Pick<Message | GroupMessage, "role" | "content" | "inputMode" | "storyWarning" | "truncated">[]
): Promise<LorebookEntry[]> {
  return matchLorebookEntries(worldId, userText, latestConfirmedReply(history)?.content ?? "");
}
