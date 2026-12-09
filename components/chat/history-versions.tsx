"use client";
import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/data-store";
import { parseStoryResponse } from "@/lib/story-parser";
import { historySignature } from "@/lib/message-history";
import { restoreHistoryVersion, removeHistoryVersion, type HistoryKind } from "@/lib/history-versions";
import type { GroupMessage, Message, HistoryVersion } from "@/lib/types";

export default function HistoryVersions({ kind, id, messages, disabled, onRestored }: {
  kind: HistoryKind; id: string; messages: Array<Message | GroupMessage>; disabled?: boolean; onRestored: () => Promise<void>;
}) {
  const [versions, setVersions] = useState<HistoryVersion[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    (kind === "single" ? db.conversations : db.groupConversations).get(id).then(parent => { if (active) setVersions(parent?.historyVersions ?? []); });
    return () => { active = false; };
  }, [kind, id, messages]);
  useEffect(() => { if (selected) dialog.current?.showModal(); }, [selected]);
  const version = versions.find(v => v.id === selected);
  const [showAll, setShowAll] = useState(false);
  let common = 0;
  while (version && common < messages.length && messages[common].id === version.messages[common]?.id &&
    messages[common].content === version.messages[common].content) common++;
  const content = (rows: Array<Message | GroupMessage>) => rows.slice(showAll ? 0 : common)
    .filter(m => m.role !== "system").map(m => m.role === "assistant" ? parseStoryResponse(m.content).narrative : "【指令】" + m.content).join("\n\n");
  async function restore() {
    if (!version || disabled || busy) return;
    setBusy(true); setError("");
    try { await restoreHistoryVersion(kind, id, version.id, historySignature(messages)); setSelected(null); await onRestored(); }
    catch (err) { setError(err instanceof Error ? err.message : "恢复失败"); } finally { setBusy(false); }
  }
  async function remove() {
    if (!version || busy || disabled) return;
    setBusy(true);
    try { await removeHistoryVersion(kind, id, version.id); setVersions(old => old.filter(v => v.id !== version.id)); setSelected(null); }
    catch (err) { setError(err instanceof Error ? err.message : "删除失败"); } finally { setBusy(false); }
  }
  if (!versions.length) return null;
  return <div className="shrink-0 border-b border-gray-200 px-4 py-2 text-xs dark:border-gray-800">
    <button type="button" disabled={disabled} onClick={() => { setSelected(versions.at(-1)!.id); setError(""); setConfirmRemove(false); }} className="text-blue-600 disabled:opacity-40 dark:text-blue-400">查看旧版本（{versions.length}）</button>
    {selected && <dialog ref={dialog} aria-label="对话旧版本" onCancel={event => { event.preventDefault(); if (!busy) setSelected(null); }}
      className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl overflow-y-auto rounded-xl bg-white p-5 text-sm text-gray-900 backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">对比与恢复旧版本</h2><button disabled={busy} onClick={() => setSelected(null)}>关闭</button></div>
      <select aria-label="选择旧版本" value={selected} disabled={busy} onChange={e => { setSelected(e.target.value); setConfirmRemove(false); }} className="my-3 w-full rounded border bg-white p-2 dark:bg-gray-800">
        {versions.map(v => <option key={v.id} value={v.id}>{new Date(v.createdAt).toLocaleString("zh-CN")} · {v.label} · {v.messages.length} 条消息</option>)}
      </select>
      <p>恢复会连同人物状态、记忆和后续消息一起回到该版本；当前内容也会保留为旧版本。</p>
      {common > 0 && <label className="mt-3 flex gap-2"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} />显示前面相同的 {common} 条消息</label>}
      <div className="my-4 grid gap-3 md:grid-cols-2">
        <section><h3 className="mb-2 font-medium">当前对话</h3><p className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded border p-3 dark:border-gray-700">{content(messages) || "暂无回复"}</p></section>
        <section><h3 className="mb-2 font-medium">选中的旧版本</h3><p className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded border p-3 dark:border-gray-700">{version ? content(version.messages) : ""}</p></section>
      </div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-4">
        <button disabled={busy || disabled} onClick={() => confirmRemove ? remove() : setConfirmRemove(true)} className="text-red-600">{confirmRemove ? "确认永久删除这个旧版本" : "删除这个旧版本"}</button>
        <button disabled={busy || disabled} onClick={restore} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40">恢复这个版本</button>
      </div>
    </dialog>}
  </div>;
}
