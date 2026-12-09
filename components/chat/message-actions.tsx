"use client";
import { useEffect, useRef, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";

export default function MessageActions({ favorite, edit, onRegenerate, onDelete, onBranch, laterCount = 0, disabled }: {
  favorite?: React.ReactNode;
  edit?: { text: string; submit: (text: string) => void };
  onBranch?: () => void; onRegenerate?: () => void; onDelete: () => void; laterCount?: number; disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const editor = useRef<HTMLDialogElement>(null);
  useEffect(() => setEditing(false), [edit?.text]);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  return <div className="mt-2 flex flex-wrap gap-2 text-xs">
    {favorite}
    {edit && <>
      <button type="button" disabled={disabled} className="rounded-md border px-2 py-1.5 text-blue-600 dark:text-blue-400"
        onClick={() => { if (!editing) setDraft(edit.text); setEditing(true); editor.current?.showModal(); }}>编辑指令</button>
      <dialog ref={editor} aria-label="编辑指令" className="w-[min(92vw,42rem)] rounded-xl p-5 text-left text-sm backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
        <h2 className="font-semibold">编辑指令并重新生成</h2>
        <textarea aria-label="修改原始指令" className="my-3 h-[38dvh] w-full resize-y rounded-lg border bg-transparent p-3 leading-7" value={draft} onChange={e => setDraft(e.target.value)} />
        <p>沿用原来的模式和结束条件。成功后会把原指令和后续 {laterCount} 条消息保留为旧版本，从这里继续。</p>
        <div className="mt-4 flex justify-end gap-4">
          <button type="button" onClick={() => { setEditing(false); editor.current?.close(); }}>取消</button>
          <button type="button" disabled={disabled || !draft.trim() || draft.trim() === edit.text.trim()} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40"
            onClick={() => { editor.current?.close(); edit.submit(draft.trim()); }}>重新生成</button>
        </div>
      </dialog>
    </>}
    {onRegenerate && <button type="button" aria-label="重新生成此回复" disabled={disabled} onClick={() => laterCount ? setConfirming(true) : onRegenerate()}
      className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1.5 text-blue-600 dark:border-gray-600 dark:text-blue-400 disabled:opacity-40"><RefreshCw size={13} />重新生成</button>}
    {onBranch && <button type="button" disabled={disabled} onClick={onBranch} className="rounded-md border border-gray-300 px-2 py-1.5 text-blue-600 disabled:opacity-40 dark:border-gray-600 dark:text-blue-400">从这里创建分支</button>}
    <button type="button" aria-label="删除此消息" disabled={disabled} onClick={onDelete}
      className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1.5 text-red-600 dark:border-gray-600 dark:text-red-400 disabled:opacity-40"><Trash2 size={13} />删除</button>
    {confirming && <RegenerateConfirmation count={laterCount} disabled={disabled} onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); onRegenerate?.(); }} />}
  </div>;
}
function RegenerateConfirmation({ count, disabled, onCancel, onConfirm }: { count: number; disabled?: boolean; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-label="重新生成历史回复" onCancel={event => { event.preventDefault(); onCancel(); }}
    className="w-[calc(100%_-_2rem)] max-w-lg max-h-[85dvh] overflow-y-auto rounded-xl bg-white p-5 text-left text-sm text-gray-900 shadow-xl backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
    <h2 className="font-semibold">从这里重新生成</h2>
    <p className="mt-3">将沿用这一轮的原始指令重新生成回复。成功后会替换这条回复，并删除后面的 {count} 条消息及相关记忆、摘要，回到这里继续剧情。原内容会保留为可恢复的旧版本，已有独立分支保留。</p>
    <p className="mt-2">生成失败或停止时，原回复和后续记录都会保留。</p>
    <div className="mt-4 flex justify-end gap-3"><button type="button" autoFocus onClick={onCancel}>取消</button><button type="button" disabled={disabled} onClick={onConfirm} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40">确认重新生成</button></div>
  </dialog>;
}
