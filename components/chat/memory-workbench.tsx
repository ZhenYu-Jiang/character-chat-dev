"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildMemoryArchive, type MemorySource } from "@/lib/story-memory";
import { archiveText, updateArchiveText, restoreArchiveText } from "@/lib/memory-layers";
import StoryExcerpts from "./story-excerpts";
import ContinuityEditor from "./continuity-editor";
import type { GroupMessage, Message, MemoryNotebook } from "@/lib/types";

export default function MemoryWorkbench({ onCut, messages, memories, value, onSave, disabled }: {
  onCut?: () => Promise<void>;
  messages: Array<Message | GroupMessage>;
  memories: MemorySource[]; value: MemoryNotebook; onSave: (value: MemoryNotebook) => Promise<void>; disabled?: boolean;
}) {
  const archive = useMemo(() => buildMemoryArchive(memories), [memories]);
  const [open, setOpen] = useState(false); const [draft, setDraft] = useState(value.pinned);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { setDraft(value.pinned); }, [value.pinned]);
  useEffect(() => { setEdits({}); }, [value.archives]);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  async function save(next: MemoryNotebook) {
    setBusy(true); setError("");
    const valid = new Set(archive.batches.map(batch => batch.fingerprint));
    try { await onSave({ ...next, archives: next.archives.filter(edit => valid.has(edit.fingerprint)) }); }
    catch (err) { setError(err instanceof Error ? err.message : "记忆保存失败"); }
    finally { setBusy(false); }
  }
  return <div className="shrink-0 border-b border-gray-200 px-4 py-1.5 text-xs dark:border-gray-800">
    <button disabled={disabled} onClick={() => { setOpen(true); setError(""); }} className="text-blue-600 disabled:opacity-40 dark:text-blue-400">剧情记忆 · {archive.totalCount} 轮{value.pinned ? " · 已固定关键事实" : ""}</button>
    {onCut && <StoryExcerpts messages={messages} disabled={disabled} onCut={onCut} />}
    {open && <dialog ref={dialog} aria-label="剧情记忆管理" onCancel={event => { event.preventDefault(); if (!busy) setOpen(false); }}
      className="max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-4xl overflow-y-auto rounded-xl bg-white p-5 text-sm text-gray-900 backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
      <div className="flex items-center justify-between"><h2 className="font-semibold">关键事实、事件摘记与原始记录</h2><button disabled={busy} onClick={() => setOpen(false)}>关闭</button></div>
      <p className="my-3 text-xs text-gray-500">每十轮自动抽取原句整理为一段摘记，保留否定、约定与结果。原始记录不删除；修改摘要不会改写原对话或人物状态。</p>
      <label>固定关键事实<textarea aria-label="固定关键事实" value={draft} onChange={e => setDraft(e.target.value)} maxLength={4000} rows={3} disabled={busy || disabled}
        placeholder="例如：顾宁尚不知道信件内容；两人约定雨停后再讨论出发。" className="mt-1 w-full rounded border border-gray-300 bg-white p-2 dark:border-gray-600 dark:bg-gray-800" /></label>
      <button disabled={busy || disabled || draft === value.pinned} onClick={() => save({ ...value, pinned: draft.trim() })} className="my-2 text-blue-600 disabled:opacity-40 dark:text-blue-400">保存关键事实</button>
      <ContinuityEditor messages={messages} value={value} disabled={busy || disabled} onSave={save} />
      {archive.batches.map(batch => {
        const current = archiveText(batch, value); const edited = edits[batch.fingerprint] ?? current;
        const prior = value.archives.find(edit => edit.fingerprint === batch.fingerprint);
        return <details key={batch.fingerprint} className="mt-3 rounded-lg border p-3 dark:border-gray-700">
          <summary className="cursor-pointer">归档 {batch.number} · 第{batch.originals[0].number}—{batch.originals.at(-1)!.number}轮 · 摘记{current.length}字 / 原文{batch.originals.reduce((n, s) => n + s.content.length, 0)}字</summary>
          <textarea aria-label={"归档" + batch.number + "摘要"} value={edited} onChange={e => setEdits(old => ({ ...old, [batch.fingerprint]: e.target.value }))} maxLength={4000} rows={5}
            disabled={busy || disabled} className="mt-2 w-full rounded border border-gray-300 bg-white p-2 dark:border-gray-600 dark:bg-gray-800" />
          <div className="my-2 flex flex-wrap gap-4">
            <button disabled={busy || disabled || edited === current || !edited.trim()} onClick={() => save(updateArchiveText(value, batch, edited.trim()))} className="text-blue-600 disabled:opacity-40 dark:text-blue-400">保存这段摘要</button>
            <button disabled={busy || disabled || !prior?.previous.length} onClick={() => save(restoreArchiveText(value, batch))} className="text-blue-600 disabled:opacity-40 dark:text-blue-400">恢复上次摘要</button>
          </div>
          <details><summary className="cursor-pointer text-gray-500">核对这十轮原始记忆</summary><div className="mt-2 space-y-2">{batch.originals.map(entry => <p key={entry.number} className="whitespace-pre-wrap">第{entry.number}轮：{entry.content}</p>)}</div></details>
        </details>;
      })}
      {!archive.batches.length && <p className="my-2 text-gray-500">累计十轮记忆后自动归档。当前记录保留在每轮的记事本中。</p>}
      {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
    </dialog>}
  </div>;
}
