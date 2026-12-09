import { parseStoryResponse } from "./story-parser";
import { mergeStoryState, storyMemoryDelta, type StoryInputMode, type StoryState } from "./story-state";
import { storyInventoryConflicts } from "./story-consistency";

export function resolveStoryReply(content: string, previous: StoryState, mode: StoryInputMode, extraFields: string[] = []) {
  const parsed = parseStoryResponse(content);
  const candidate = mergeStoryState(previous, parsed.delta, mode, extraFields);
  // Explicit setting corrections may redefine uniqueness; historical opening
  // inventory must not make that correction impossible in future story turns.
  const consistencyIssues = mode === "story" ? storyInventoryConflicts(previous, candidate) : [];
  const stateWarning = consistencyIssues.length
    ? `状态冲突：${consistencyIssues.join("；")}。已保留上一轮状态。`
    : parsed.warning ?? (!parsed.delta ? "本轮未返回状态信息，已保留上一轮状态。" : undefined);
  return {
    parsed,
    consistencyIssues,
    state: consistencyIssues.length ? structuredClone(previous) : candidate,
    memories: consistencyIssues.length ? [] : storyMemoryDelta(parsed.delta, mode),
    warning: mode === "query" ? "本轮为询问／假设，剧情状态、设定和记忆均未更新。"
      : stateWarning ? `${stateWarning}正文仅供查看，未计入后续剧情。请重试本轮指令。` : undefined,
  };
}
