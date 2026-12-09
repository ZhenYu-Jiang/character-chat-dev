import type { ChatMessage } from "./types";
export const DEFAULT_CONTEXT_BUDGET = 24000;
export interface ContextBudgetInfo { estimatedTokens: number; budget: number; omittedMessages: number }
/** Conservative local estimate, not a provider tokenizer or billing count. */
export function estimateContextTokens(text: string): number {
  const ascii = (text.match(/[\x00-\x7F]/g) ?? []).length;
  return Math.ceil(ascii / 3 + text.length - ascii);
}
export function fitContextBudget(messages: ChatMessage[], requested = DEFAULT_CONTEXT_BUDGET): { messages: ChatMessage[]; info: ContextBudgetInfo } {
  const budget = Number.isFinite(requested) ? Math.max(1, Math.floor(requested)) : DEFAULT_CONTEXT_BUDGET;
  const costs = messages.map(message => estimateContextTokens(message.content) + 8);
  const protectedIds = new Set(messages.flatMap((message, i) => message.role === "system" ? [i] : []));
  if (messages.length) protectedIds.add(messages.length - 1);
  // Group chat can end with other characters' lines encoded as user messages.
  let lastDirection = -1;
  for (let i = 0; i < messages.length; i++) if (messages[i].role === "user" &&
    /场外用户的剧情指令|系统自动续聊指令/.test(messages[i].content)) lastDirection = i;
  if (lastDirection >= 0) protectedIds.add(lastDirection);
  let used = Array.from(protectedIds).reduce((sum, i) => sum + costs[i], 0);
  if (used > budget) throw new Error("当前设定与本轮输入已超过上下文预算，请精简资料或在设置中提高输入预算；本轮指令没有被截断发送。");
  for (let i = messages.length - 1; i >= 0; i--) {
    if (protectedIds.has(i)) continue;
    if (used + costs[i] > budget) break;
    protectedIds.add(i); used += costs[i];
  }
  return { messages: messages.filter((_, i) => protectedIds.has(i)),
    info: { estimatedTokens: used, budget, omittedMessages: messages.length - protectedIds.size } };
}
