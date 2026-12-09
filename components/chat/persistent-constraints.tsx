"use client";
import { useEffect, useState } from "react";

export default function PersistentConstraints({ value, onSave, disabled }: {
  value: string; onSave: (value: string) => Promise<void>; disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setDraft(value); }, [value]);
  async function save(next: string) {
    setSaving(true); setError("");
    try { await onSave(next.trim()); setDraft(next.trim()); }
    catch (err) { setError(err instanceof Error ? err.message : "保存失败"); }
    finally { setSaving(false); }
  }
  return <details className="mx-auto mb-2 max-w-4xl rounded-lg border border-amber-200 p-2 text-xs text-gray-600 dark:border-amber-900 dark:text-gray-300">
    <summary className="cursor-pointer">持续剧情约束{value ? " · 生效中" : "（可选）"}</summary>
    {value && <p className="mt-2 whitespace-pre-wrap text-amber-700 dark:text-amber-400">当前生效：{value}</p>}
    <label className="mt-2 block">持续约束内容
      <textarea aria-label="持续约束内容" rows={2} maxLength={4000} value={draft} disabled={disabled || saving}
        onChange={event => setDraft(event.target.value)} placeholder="例如：始终留在屋内；顾宁还不知道信件的内容。"
        className="mt-1 w-full rounded border border-gray-300 bg-white p-2 dark:border-gray-600 dark:bg-gray-800" />
    </label>
    <p className="mt-1">保存后每轮都会发送，包括自动续聊；主动修改或解除前一直有效。与新旁白冲突时需要先调整这里。</p>
    <div className="mt-2 flex gap-3">
      <button type="button" disabled={disabled || saving || draft.trim() === value} onClick={() => save(draft)} className="text-blue-600 disabled:opacity-40 dark:text-blue-400">保存持续约束</button>
      {value && <button type="button" disabled={disabled || saving} onClick={() => save("")} className="text-red-600 disabled:opacity-40 dark:text-red-400">解除持续约束</button>}
    </div>
    {error && <p role="alert" className="mt-1 text-red-600">{error}</p>}
  </details>;
}
