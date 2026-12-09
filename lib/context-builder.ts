import type { ChatMessage } from "./types";

export function buildContextMessages(
  systemPrompt: string,
  scenarioContext: string | null,
  lorebookContext: string | null,
  summaryText: string | null,
  history: ChatMessage[],
  limit: number
): ChatMessage[] {
  const messages: ChatMessage[] = [];

  let fullSystem = systemPrompt;

  if (scenarioContext) {
    fullSystem += `\n\n[场景背景]\n${scenarioContext}`;
  }

  if (lorebookContext) {
    fullSystem += `\n\n[世界知识]\n${lorebookContext}`;
  }

  if (summaryText) {
    fullSystem += `\n\n[对话摘要]\n${summaryText}`;
  }

  messages.push({ role: "system", content: fullSystem });

  const recentHistory = history.slice(-Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 20));
  messages.push(...recentHistory);

  return messages;
}
