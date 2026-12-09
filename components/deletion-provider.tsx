"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { DeletionChangedError, executeDeletion, previewDeletion, type DeletionPreview, type DeletionRequest } from "@/lib/deletion";

type OpenDeletion = (request: DeletionRequest, onDeleted?: () => void | Promise<void>) => void;
const DeletionContext = createContext<OpenDeletion | null>(null);
export function useDeletion() {
  const open = useContext(DeletionContext);
  if (!open) throw new Error("删除功能尚未初始化");
  return open;
}

export default function DeletionProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<{ request: DeletionRequest; onDeleted?: () => void | Promise<void> } | null>(null);
  return (
    <DeletionContext.Provider value={(request, onDeleted) => setPending({ request, onDeleted })}>
      {children}
      {pending && <DeletionDialog key={`${pending.request.kind}:${pending.request.id}`} {...pending} onClose={() => setPending(null)} />}
    </DeletionContext.Provider>
  );
}

function DeletionDialog({ request, onDeleted, onClose }: { request: DeletionRequest; onDeleted?: () => void | Promise<void>; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const workingRef = useRef(false);
  const [deleteNovels, setDeleteNovels] = useState(false);
  const [preview, setPreview] = useState<DeletionPreview | null>(null);
  const [result, setResult] = useState<DeletionPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const audit = request.kind === "orphans";

  useEffect(() => { dialogRef.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    previewDeletion({ ...request, deleteNovels }).then((data) => {
      if (active) setPreview(data);
    }).catch((err: unknown) => {
      if (active) { setPreview(null); setError(`读取删除范围失败：${err instanceof Error ? err.message : "请重试"}`); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, deleteNovels, refresh]);

  async function confirmDeletion() {
    if (!preview || loading || workingRef.current) return;
    workingRef.current = true; setWorking(true); setError("");
    let completed: DeletionPreview;
    try {
      completed = await executeDeletion({ ...request, deleteNovels }, preview.signature);
      setResult(completed);
    } catch (err) {
      setError(err instanceof DeletionChangedError ? err.message : `删除未完成，本次更改已回滚：${err instanceof Error ? err.message : "请重试"}`);
      if (err instanceof DeletionChangedError) setRefresh((value) => value + 1);
      workingRef.current = false; setWorking(false);
      return;
    }
    try { await onDeleted?.(); }
    catch { setError("删除已完成，但页面刷新失败，请关闭此窗口后刷新页面。"); }
    finally { workingRef.current = false; setWorking(false); }
  }

  const shown = result || preview;
  const hasWork = !!preview && (preview.total > 0 || preview.repairs > 0);
  return (
    <dialog ref={dialogRef} aria-labelledby="deletion-title" aria-describedby="deletion-description"
      onCancel={(event) => { event.preventDefault(); if (!workingRef.current) onClose(); }}
      className="w-[calc(100%_-_2rem)] max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-xl backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
      <h2 id="deletion-title" className="text-lg font-semibold break-words">
        {result ? "删除完成" : audit ? "残留数据检查" : `删除「${request.label}」`}
      </h2>
      <p id="deletion-description" className="mt-2 text-sm text-gray-500 dark:text-gray-400">
        {result ? `已删除 ${result.total} 条记录，更新 ${result.repairs} 条关联记录。本次范围核验通过，无待删除记录残留。`
          : audit ? "检查当前账号的数据。请核对结果，确认清理前不会修改任何数据。"
          : "请核对删除范围。确认后将删除当前资料；已有本地备份与导出文件仍会保留。需要时可先到数据管理手动备份。"}
      </p>
      {loading && <p role="status" className="mt-4 text-sm">正在检查关联数据…</p>}
      {!result && request.kind === "world" && !!preview?.linkedNovels && (
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={deleteNovels} disabled={working}
            onChange={(event) => { setLoading(true); setError(""); setDeleteNovels(event.target.checked); }} />
          同时删除关联小说及全部章节（{preview.linkedNovels} 部小说）
        </label>
      )}
      {shown && (
        <>
          <h3 className="mt-4 text-sm font-medium">{result ? "已删除的数据" : "将删除的数据"}</h3>
          {shown.counts.length ? (
            <dl className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-800">
              {shown.counts.map((row) => <div key={row.table} className="flex justify-between gap-4 py-1"><dt>{row.label}</dt><dd className="shrink-0 tabular-nums">{row.count} 条</dd></div>)}
            </dl>
          ) : <p className="mt-2 text-sm text-gray-500">{audit ? "未发现需要删除的孤立记录。" : "没有需要删除的记录，可能已在其他页面删除。"}</p>}
          {!!shown.repairs && <p className="mt-2 text-sm">{result ? "已解除" : "同时解除"} {shown.repairs} 条记录的失效关联。</p>}
          <div className="mt-4 space-y-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            {shown.notes.map((note) => <p key={note}>{note}</p>)}
          </div>
          {audit && !hasWork && !result && <p role="status" className="mt-3 text-sm text-green-700 dark:text-green-400">检查完成：未发现孤立记录或失效关联。</p>}
        </>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button autoFocus disabled={working} onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-gray-600">
          {result ? "完成" : "取消"}
        </button>
        {!result && !loading && !preview && <button onClick={() => { setError(""); setRefresh((value) => value + 1); }} className="px-4 py-2 text-sm">重新检查</button>}
        {!result && <button disabled={loading || working || !hasWork} onClick={confirmDeletion}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50">
          {working ? "正在删除并核验…" : audit ? "清理这些残留" : "确认删除"}
        </button>}
      </div>
    </dialog>
  );
}
