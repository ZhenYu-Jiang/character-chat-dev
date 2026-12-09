"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { historySignature } from "@/lib/message-history";
import { storyExcerpts, saveStoryExcerpt } from "@/lib/story-excerpts";
import type { GroupMessage, Message } from "@/lib/types";

export default function StoryExcerpts({ messages, disabled, onCut }: {
  messages: Array<Message | GroupMessage>; disabled?: boolean; onCut: () => Promise<void>;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState<ReturnType<typeof storyExcerpts>>([]);
  const [end, setEnd] = useState(0);
  const [start, setStart] = useState(0);
  const [position, setPosition] = useState(0);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"novel" | "cut">("novel");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const snapshot = useRef("");
  const selected = range[end];
  const kept = selected?.text.slice(0, position).trimEnd() ?? "";
  function open(kind: typeof mode) {
    const entries = storyExcerpts(messages);
    snapshot.current = historySignature(messages);
    setRange(entries);
    setMode(kind);
    setStart(0);
    setEnd(Math.max(0, entries.length - 1));
    setPosition(0);
    setError("");
    dialog.current?.showModal();
  }
  async function save() {
    if (busy || disabled || !selected || !messages.length) return;
    setBusy(true);
    setError("");
    try {
      const novel = await saveStoryExcerpt(messages[0], snapshot.current, mode === "novel"
        ? { kind: "novel", start: range[start].id, end: selected.id, title }
        : { kind: "cut", end: selected.id, position });
      dialog.current?.close();
      if (novel) router.push("/novel/" + novel);
      else await onCut();
    } catch (err) { setError(err instanceof Error ? err.message : "操作失败，请重试"); }
    finally { setBusy(false); }
  }
  if (!messages.length) return null;
  const selectClass = "mt-1 block w-full rounded border bg-transparent p-2 dark:bg-gray-800";
  return <>
    <button disabled={disabled} className="ml-3 text-blue-600 dark:text-blue-400" onClick={() => open("cut")}>截断正文</button>
    <button disabled={disabled} className="ml-3 text-blue-600 dark:text-blue-400" onClick={() => open("novel")}>转为小说</button>
    <dialog ref={dialog} aria-label="整理剧情" onCancel={e => { if (busy) e.preventDefault(); }}
      className="max-h-[90dvh] w-[min(92vw,42rem)] space-y-3 overflow-auto rounded-xl p-5 text-sm backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100">
      <h2 className="font-semibold">{mode === "novel" ? "从已确认的正文创建小说" : "选择停笔位置"}</h2>
      {!selected ? <p>还没有已确认的剧情正文。</p> : <>
        {mode === "novel" && <>
          <input aria-label="新小说书名" placeholder="新小说书名" className={selectClass} value={title} onChange={e => setTitle(e.target.value)} />
          <label className="block">开始于<select className={selectClass} value={start} onChange={e => setStart(Number(e.target.value))}>
            {range.map((item, i) => <option key={item.id} value={i} disabled={i > end}>{i+1} · {item.text.slice(0, 30)}</option>)}
          </select></label>
        </>}
        <label className="block">{mode === "novel" ? "结束于" : "选取回复"}<select className={selectClass} value={end}
          onChange={e => { setEnd(Number(e.target.value)); setPosition(0); }}>
          {range.map((item, i) => <option key={item.id} value={i} disabled={mode === "novel" ? i < start : !item.canCut}>{i+1} · {item.text.slice(0, 30)}</option>)}
        </select></label>
        {mode === "novel" ? <p>每条正文单独成章，共 {end-start+1} 章。沿用世界观和角色关联，原剧情独立保留。此操作在本机完成。</p> : <>
          <p>点击或选择文字，保留到光标或选区末尾。余下正文及后续 {selected.following} 条消息会存入旧版本。截断后需手动修复状态才能接续。</p>
          <textarea key={selected.id} aria-label="点选正文停笔处" readOnly value={selected.text} className={selectClass + " h-[36dvh] leading-7"}
            onSelect={e => setPosition(e.currentTarget.selectionEnd)} onClick={e => setPosition(e.currentTarget.selectionEnd)} />
          <p>保留 {kept.length} 字 · {kept.slice(-55)}</p>
        </>}
      </>}
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <div className="flex justify-end gap-4">
        <button disabled={busy} onClick={() => dialog.current?.close()}>取消</button>
        <button disabled={busy || disabled || !selected || (mode === "novel" ? !title.trim() : !selected.canCut || !kept || kept === selected.text)}
          className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40" onClick={save}>{mode === "novel" ? "创建小说" : "确认截断"}</button>
      </div>
    </dialog>
  </>;
}
