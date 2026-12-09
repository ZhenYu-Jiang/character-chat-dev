"use client";

import { explicitStoryBoundaries } from "@/lib/story-turn";
import type { StoryInputMode } from "@/lib/story-state";

interface Props { input: string; mode: StoryInputMode; ending: string; onChange: (value: string) => void; disabled?: boolean }
export default function StoryBoundary({ input, mode, ending, onChange, disabled }: Props) {
  if (mode !== "story") return null;
  const boundaries = explicitStoryBoundaries(input);
  return <details className="mb-2 mx-auto max-w-4xl rounded-lg border border-gray-200 dark:border-gray-700 p-2 text-xs text-gray-600 dark:text-gray-300">
    <summary className="cursor-pointer">本轮边界{ending.trim() ? " · 已补充结束条件" : "（可选）"}</summary>
    <div className="mt-2 space-y-2">
      <p>原话中的明确限制会一起发送；下面可补充这轮结束时必须保持的状态。</p>
      {boundaries.length > 0 ? <ul className="list-disc pl-4">{boundaries.map((line, i) => <li key={i}>{line}</li>)}</ul> : <p className="text-gray-500">尚未提取到明确的停止或禁止条件，原话会完整保留。</p>}
      <label className="block">本轮结束条件
        <textarea aria-label="本轮结束条件" value={ending} onChange={(event) => onChange(event.target.value)} disabled={disabled} rows={2} maxLength={2000} placeholder="例如：门已解锁但仍关闭；人留在门外；钥匙放回右口袋。" className="mt-1 w-full rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 p-2 text-gray-900 dark:text-gray-100" />
      </label>
      <p className="text-gray-500">仅用于这一次发送；重新生成会沿用当时的条件。</p>
    </div>
  </details>;
}
