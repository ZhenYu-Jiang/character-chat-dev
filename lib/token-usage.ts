import { estimateContextTokens } from "./context-budget";

export interface TokenUsage {
  input: number;
  output: number;
  total: number;
  estimated: boolean;
}
interface Report { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }

export function usageFor(report: Report | undefined, input: number, output: string): TokenUsage {
  if (report && [report.prompt_tokens, report.completion_tokens].every(n => Number.isSafeInteger(n) && n! >= 0)) {
    const sum = report.prompt_tokens! + report.completion_tokens!;
    return { input: report.prompt_tokens!, output: report.completion_tokens!,
      total: Number.isSafeInteger(report.total_tokens) && report.total_tokens! >= sum ? report.total_tokens! : sum, estimated: false };
  }
  const tokens = estimateContextTokens(output);
  return { input, output: tokens, total: input + tokens, estimated: true };
}

export function trackTurn(trace: { usage?: TokenUsage }) {
  return (next: TokenUsage) => {
    const prior = trace.usage;
    trace.usage = prior ? { input: prior.input + next.input, output: prior.output + next.output,
      total: prior.total + next.total, estimated: prior.estimated || next.estimated } : next;
  };
}

// A new controller is created for each run. Include auxiliary calls and every speaker.
const budgets = new WeakMap<AbortSignal, number>();
export function limitAutoRun(signal: AbortSignal, limit?: number) {
  if (limit && limit > 0) budgets.set(signal, limit);
}
export function checkBudget(signal: AbortSignal | undefined, input: number, maxOutput: number) {
  const left = signal && budgets.get(signal);
  if (left !== undefined && input + maxOutput > left) {
    throw new Error("剩余额度不足以预留下一次请求的输入和最大输出，已暂停自动对话。");
  }
}
export function countUsage(signal: AbortSignal | undefined, usage: TokenUsage) {
  if (signal && budgets.has(signal)) budgets.set(signal, budgets.get(signal)! - usage.total);
}
