import type { ContextTrace } from "@/lib/types";
export default function ContextDetails({ trace }: { trace?: ContextTrace }) {
  if (!trace) return null;
  return <details className="mt-2 text-left text-xs text-gray-500 dark:text-gray-400">
    <summary className="cursor-pointer text-blue-600 dark:text-blue-400">本轮参考了什么</summary>
    <div className="mt-2 space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <p>记忆载入 {trace.memoryIncluded}/{trace.memoryTotal} 轮；世界书：{trace.loreNames.join("、") || "无匹配条目"}。</p>
      {trace.usage && <p>本轮生成、修复与核对用量{trace.usage.estimated ? "（含估算）" : ""} · 输入 {trace.usage.input} / 输出 {trace.usage.output} / 合计 {trace.usage.total} tokens</p>}
      {trace.request && <p>输入约 {trace.request.estimatedTokens} tokens / 预算 {trace.request.budget}；因预算另省略 {trace.request.omittedMessages} 条旧消息。这里是本地估算，不是 API 计费数。</p>}
      {trace.constraints && <p className="whitespace-pre-wrap">持续约束：{trace.constraints}</p>}
      <details><summary className="cursor-pointer">查看实际发送的记忆</summary><p className="mt-1 whitespace-pre-wrap">{trace.memoryText || "本轮没有已归档记忆。"}</p></details>
    </div>
  </details>;
}
