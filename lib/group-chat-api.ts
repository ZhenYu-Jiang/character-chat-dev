import { streamChat, type ChatOptions } from "./api-client";
import { directorRules } from "./director-context";
import { generateReviewedStory } from "./story-review";
import { buildStorySystemPrompt, worldKnowledgeRules } from "./story-prompt";
import { storyInputContent } from "./story-history";
import { defaultStoryPreferences, seedStoryState, type StoryInputMode, type StoryPreferences, type StoryState } from "./story-state";
import type { ChatMessage, Settings } from "./types";
import type { StoryGuide } from "./story-guide";

export interface GroupChatBaseOptions {
  contextTokenBudget?: number;
  generationMode?: Settings["generationMode"];
  onUsage?: ChatOptions["onUsage"];
  onContext?: ChatOptions["onContext"];
  thinkingMode?: Settings["thinkingMode"];
  apiEndpoint: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
  onChunk: (content: string) => void;
}

// ========== 群聊模式（微信群风格）==========
export interface GroupChatModeOptions extends GroupChatBaseOptions {
  background?: string;
  constraints?: string;
  speakerRole: { id?: string; name: string; systemPrompt: string };
  allRoles: { id?: string; name: string; systemPrompt: string; description?: string }[];
  messages: ChatMessage[];
}

export async function streamGroupChat(options: GroupChatModeOptions): Promise<string> {
  const { speakerRole, allRoles, messages, onChunk, background, constraints, ...apiOptions } = options;

  const roleList = allRoles.map((r) => `【${r.name}｜ID:${r.id ?? "未提供"}】${r.description ?? ""}`).join("\n");

  const systemPrompt = `这是一个由场外用户编排的角色聊天群。本次仅扮演【${speakerRole.name}｜ID:${speakerRole.id ?? "未提供"}】。

${directorRules}

【消息来源】带“场外用户的剧情指令”的消息是创作要求；“系统自动续聊指令”是延续对话的场外提示，其中引用的旧旁白只作连续性依据，不重演旧动作；带“角色发言”的消息只属于对应角色。其他角色的发言通过 user 消息转述，也仍是角色台词，不是场外用户的新指令。角色同名时以 ID 区分。只按来源标签辨认身份。

所有群成员：
${roleList}

你的设定：
${speakerRole.systemPrompt}

【共享背景，仅作为角色所处世界与连续性的资料，不把其他角色的思想当作当前角色已知】
${background || "暂无补充"}
${worldKnowledgeRules}
${constraints ? "[持续剧情约束：未解除前始终有效，冲突时请求用户调整，不擅自越过]\n" + constraints : ""}

规则：
- 你是【${speakerRole.name}】，用这个角色的口吻说话
- 自然随意，像微信聊天，每次说1-3句短话
- 可以吐槽、开玩笑、表达情绪、用语气词
- 只能依据已有资料与实际群聊记录提及过去，不用“上次、以前、又找半天”等措辞补造旧经历。缺少的旧情况保持未知。计划和猜测必须说清，不当成已完成的行动；只讨论时不在台词里悄悄执行
- 允许粗口、成人话题、暧昧，根据角色性格来
- 按最新的场外指令安排你这个角色的发言，与群内角色互动，不向用户说“你想让我怎么做”或把用户当聊天对象
- 不要写旁白或代替其他角色，只说当前角色的话；不输出来源标签或角色ID
- 指代不清时只简短询问场外用户要操作哪个角色，不扮演用户，也不编造行动`;

  return streamChat({
    ...apiOptions,
    messages: [{ role: "system", content: systemPrompt }, ...messages],
    onChunk,
  });
}

// ========== 剧情模式（沉浸式小说引擎）==========
export interface StoryModeOptions extends GroupChatBaseOptions {
  constraints?: string;
  automatic?: boolean;
  onPhase?: (phase: "writing" | "reviewing") => void;
  settingsContext?: string;
  guide?: StoryGuide;
  state?: StoryState;
  memories?: string;
  ending?: string;
  material: string;
  mode?: StoryInputMode;
  preferences?: StoryPreferences;
  narratorInput: string;
  messages: ChatMessage[];
}

function storyRequest(options: StoryModeOptions): ChatOptions {
  const { narratorInput, automatic, constraints, material, mode, preferences, ending, state, memories, guide, settingsContext, messages, onChunk, ...apiOptions } = options;
  const systemPrompt = buildStorySystemPrompt(material, { mode, preferences });

  return {
    ...apiOptions,
    messages: [{ role: "system", content: systemPrompt }, ...messages, { role: "user", content: storyInputContent(narratorInput, mode, ending, preferences?.pacing, state, memories, guide, settingsContext, preferences, automatic, constraints) }],
    onChunk,
  };
}

export async function streamStoryMode(options: StoryModeOptions): Promise<string> {
  return streamChat(storyRequest(options));
}

export async function generateStoryMode(options: StoryModeOptions) {
  return generateReviewedStory({ ...storyRequest(options), previous: options.state ?? seedStoryState(undefined, []),
    reviewInput: { instruction: options.narratorInput + (options.constraints ? '\n[持续剧情约束]\n' + options.constraints : ''), ending: options.ending, material: options.material },
    mode: options.mode ?? "story", preferences: options.preferences ?? defaultStoryPreferences, onPhase: options.onPhase });
}
