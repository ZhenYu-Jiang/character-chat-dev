"use client";

import { useMemo } from "react";
import { buildMemoryArchive, type MemorySource } from "@/lib/story-memory";

export default function MemoryArchive({ memories }: { memories: Array<MemorySource | string> }) {
  const archive = useMemo(() => buildMemoryArchive(memories), [memories]);
  if (!archive.totalCount) return <p className="text-gray-400">暂无记录</p>;
  return <div className="space-y-3">
    <p className="text-xs text-gray-500 dark:text-gray-400">每轮一段关键记忆 · 每10轮抽取原句形成归档摘记 · 共{archive.totalCount}轮，已归档{archive.archivedCount}轮。旧记录按回复合并展示，原数据保留。</p>
    {archive.batches.map((batch) => <details key={batch.number} className="rounded-lg border border-gray-200 p-2 dark:border-gray-700">
      <summary className="cursor-pointer">记忆归档 {batch.number} · 第{batch.originals[0].number}—{batch.originals[batch.originals.length - 1].number}轮</summary>
      <p className="mt-2 leading-relaxed whitespace-pre-wrap" aria-label="归档摘记">{batch.digest}</p>
      <details className="mt-2"><summary className="cursor-pointer text-blue-600 dark:text-blue-400">查看这10轮记忆原文</summary><div className="mt-2 space-y-3">{batch.originals.map((entry) => <p key={entry.number} className="whitespace-pre-wrap"><span className="text-gray-400">第{entry.number}轮：</span>{entry.content}</p>)}</div></details>
    </details>)}
    {!!archive.recent.length && <div>{!!archive.batches.length && <h5 className="mb-1 text-gray-500">新增记忆 · 满10轮后自动归档</h5>}<div className="space-y-3">{archive.recent.map((entry) => <p key={entry.sourceNumbers[0]} className="whitespace-pre-wrap leading-relaxed"><span className="text-gray-400">第{entry.sourceNumbers[0]}轮：</span>{entry.content}</p>)}</div></div>}
  </div>;
}
