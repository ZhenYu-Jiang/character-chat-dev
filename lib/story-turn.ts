import { storyModeLabels, type StoryInputMode, type StoryPacing } from "./story-state";

/** Quote explicit boundaries without guessing actions or adding facts to the user's request. */
export function explicitStoryBoundaries(input: string): string[] {
  return input.split(/(?<=[。！？!?；;])|\n+/).map((part) => part.trim()).filter((part) =>
    part && /只到|仅到|写到|停在|停留|就停|先停|停下|到此|到这里|为止|不要|不得|禁止|不许|不能|保持|不进入|不拆|不推进|不新增|不移动|不交|不开始|不执行|不联系|不打开|不翻|不离开|只回答|只分析|仅把|仅修改|只把|只做|只谈|只讨论|只商量|只安排|只规划|仅讨论|仅商量|(?:^|[，,\s])别/.test(part));
}

export function buildStoryTurn(input: string, mode: StoryInputMode, ending = "", pacing: StoryPacing = "guided") {
  return {
    本轮类型: storyModeLabels[mode],
    用户原话: input,
    原话中的明确边界: explicitStoryBoundaries(input),
    补充结束条件: mode === "story" ? ending.trim() : "",
    推进范围: mode === "query" ? "只分析，不产生剧情事实，不改变时间、状态、资料或记忆。"
      : mode === "settings" ? "只落实明确指定的资料或状态更正，不发生剧情事件。"
      : pacing === "free" ? "允许合理续写一个连贯片段；原话中的边界与补充结束条件仍须遵守。"
      : "仅完成原话明确要求的行动。到最后一个指定动作即停止，未要求改变的状态保持不变。若原话只有继续等开放指令，可自然推进一个小节，避免重大转折。",
  };
}
