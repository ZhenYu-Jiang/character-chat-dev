"use client";

import { useEffect, useMemo, useState } from "react";
import { noteLabels, validMemoryNotebook } from "@/lib/memory-layers";
import { parseStoryResponse } from "@/lib/story-parser";
import { storyStateChanges } from "@/lib/story-diff";
import type { ContinuityNote, GroupMessage, MemoryNotebook, Message } from "@/lib/types";

type Row = Message | GroupMessage;
const field = "min-w-0 rounded-lg border bg-white p-2 dark:border-gray-700 dark:bg-gray-800";

function timeline(messages: Row[]) {
  let prior: Row["storyState"];
  return messages.flatMap(message => {
    if (message.role !== "assistant" || message.inputMode === "query" || message.storySkipped ||
      message.storyWarning || message.truncated || !message.storyState) return [];
    const story = parseStoryResponse(message.content);
    const changes = storyStateChanges(prior, message.storyState).filter(change => / · (人物关系|随身物品)：/.test(change));
    prior = message.storyState;
    return [{ id: message.id, scene: [prior.scene.time, prior.scene.location].filter(Boolean).join(" · "),
      events: story.delta?.memories?.map(m => m.content).join("\n") || story.delta?.recentEvents?.join("\n"),
      changes, text: story.narrative }];
  });
}

export default function ContinuityEditor({ messages, value, disabled, onSave }: {
  messages: Row[]; value: MemoryNotebook; disabled?: boolean; onSave: (next: MemoryNotebook) => Promise<void>;
}) {
  const [notes, setNotes] = useState(value.notes ?? []);
  const [query, setQuery] = useState("");
  const entries = useMemo(() => timeline(messages), [messages]);
  useEffect(() => { setNotes(value.notes ?? []); }, [value.notes]);
  const next = { ...value, notes };
  const valid = validMemoryNotebook(next);
  const update = (index: number, patch: Partial<ContinuityNote>) =>
    setNotes(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <>
    <details className="my-3 rounded-lg border p-3 dark:border-gray-700">
      <summary className="cursor-pointer font-medium">秘密、伏笔与事实更正 · {notes.filter(note => note.status === "active").length} 条有效</summary>
      <p className="my-2 text-xs leading-5 text-gray-500">每轮引用有效记录。秘密留空知情人时仅叙述者可知。计划完成后标记办结，过时的记录标记失效。原始对话可随时核对。</p>
      {notes.map((note, index) => <div key={index} className="mb-3 grid gap-2 border-b pb-3 dark:border-gray-700">
        <div className="flex flex-wrap gap-2">
          <select className={field} aria-label="记录类别" disabled={disabled} value={note.kind}
            onChange={e => update(index, { kind: e.target.value as ContinuityNote["kind"] })}>
            {Object.entries(noteLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <select className={field} aria-label="记录状态" disabled={disabled} value={note.status}
            onChange={e => update(index, { status: e.target.value as ContinuityNote["status"] })}>
            <option value="active">有效</option><option value="done">已办结</option><option value="retired">已失效</option>
          </select>
          <button className="ml-auto text-red-500" disabled={disabled} onClick={() => setNotes(notes.filter((_, i) => i !== index))}>移除</button>
        </div>
        <textarea className={field} disabled={disabled} aria-label="记录内容" value={note.text} rows={2}
          placeholder={note.kind === "item" ? "物品、持有人、存放位置和最后确认时间" : "写明事实，或约定和触发条件"} onChange={e => update(index, { text: e.target.value })} />
        <input className={field} disabled={disabled} aria-label="知情人" placeholder="知情角色全名，用顿号分隔" value={note.knownBy} onChange={e => update(index, { knownBy: e.target.value })} />
      </div>)}
      <div className="flex gap-4 text-blue-600 dark:text-blue-400">
        <button disabled={disabled} onClick={() => setNotes([...notes, { kind: "plan", text: "", status: "active", knownBy: "" }])}>添加记录</button>
        <button className="disabled:opacity-40" disabled={disabled || !valid || JSON.stringify(notes) === JSON.stringify(value.notes ?? [])} onClick={() => onSave(next)}>保存记录</button>
      </div>
      {!valid && <p className="mt-2 text-xs text-amber-600">请填写完整内容，并将有效记录连同知情人和标签控制在 3000 字内。</p>}
    </details>
    {entries.length > 0 && <details className="my-3 rounded-lg border p-3 dark:border-gray-700">
      <summary className="cursor-pointer font-medium">剧情时间轴 · {entries.length} 条</summary>
      <input className={field + " my-2 w-full"} placeholder="搜索时间、地点、关系、物品或正文" value={query} onChange={e => setQuery(e.target.value)} />
      {entries.map((entry, i) => <details key={entry.id} className="border-t py-2 dark:border-gray-700"
        hidden={!!query && ![entry.scene, entry.events, ...entry.changes, entry.text].join("\n").includes(query.trim())}>
        <summary className="cursor-pointer">{i + 1} · {entry.scene || "场景未注明"}<span className="block whitespace-pre-wrap text-xs leading-6">{entry.events}</span></summary>
        {entry.changes.map((change, index) => <p className="text-xs text-blue-600 dark:text-blue-400" key={index}>{change}</p>)}
        <p className="mt-2 whitespace-pre-wrap leading-7">{entry.text}</p>
      </details>)}
    </details>}
  </>;
}
