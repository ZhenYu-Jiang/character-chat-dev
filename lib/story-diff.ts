import { restoreStoryState } from "./story-parser";
import type { Message, GroupMessage } from "./types";
import { characterFields, type StoryState } from "./story-state";
export function storyStateChanges(before: StoryState | undefined, after: StoryState | undefined): string[] {
  if (!after) return [];
  const changes: string[] = [];
  for (const [key, label] of [["location", "地点"], ["time", "时间"], ["atmosphere", "环境"]] as const)
    if (after.scene[key] !== (before?.scene[key] ?? "")) changes.push(label + "：" + (before?.scene[key] || "未记录") + " → " + (after.scene[key] || "未记录"));
  for (const character of after.characters) {
    const prior = before?.characters.find(c => c.id === character.id);
    if (character.present !== prior?.present) changes.push(character.name + "：" + (character.present ? "在场" : "已离场"));
    for (const [key, label] of Object.entries(characterFields)) {
      const field = key as keyof typeof characterFields;
      if ((character.fields[field] ?? "") !== (prior?.fields[field] ?? ""))
        changes.push(character.name + " · " + label + "：" + (prior?.fields[field] || "未记录") + " → " + (character.fields[field] || "未记录"));
    }
  }
  return changes;
}

export function previousStoryStates(messages: Array<Message | GroupMessage>, seed: StoryState): Map<string, StoryState> {
  const previous = new Map<string, StoryState>(); let state = seed;
  for (const message of messages) { previous.set(message.id, state); state = restoreStoryState([message], state); }
  return previous;
}
