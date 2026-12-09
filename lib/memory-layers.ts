import { buildMemoryArchive, buildMemoryContext, MEMORY_CONTEXT_BUDGET, type MemoryBatch, type MemorySource } from "./story-memory";
import type { ContinuityNote, MemoryNotebook } from "./types";
export const emptyMemoryNotebook: MemoryNotebook = { pinned: "", archives: [] };

export const noteLabels = { secret: "秘密", plan: "待办与伏笔", correction: "事实更正", item: "物品去向", relationship: "人物关系" };

function notesContext(notes: ContinuityNote[], speaker?: string) {
  const visible = notes.filter(note => note.status === "active" && (!speaker || (!note.knownBy.trim() && note.kind !== "secret") ||
    note.knownBy.split(/[、，,]/).some(name => name.trim() === speaker)));
  if (!visible.length) return "";
  const facts = visible.map(note => ({
    类别: noteLabels[note.kind], 内容: note.text,
    知情范围: note.knownBy.trim() || (note.kind === "secret" ? "仅叙述者" : "依据实际见闻判断"),
  }));
  return "[作者维护的有效记录。事实更正优先于冲突的历史记忆。秘密只允许知情者使用，计划仍待完成，不自行触发。]\n" +
    JSON.stringify(facts) + "\n\n";
}

export function validMemoryNotebook(value: unknown): value is MemoryNotebook {
  if (!value || typeof value !== "object") return false;
  const v = value as MemoryNotebook;
  if (v.notes !== undefined && (!Array.isArray(v.notes) || !v.notes.every(note =>
    note && Object.hasOwn(noteLabels, note.kind) && typeof note.text === "string" && !!note.text.trim() &&
    typeof note.knownBy === "string" && ["active", "done", "retired"].includes(note.status)) ||
    notesContext(v.notes).length > 3000)) return false;
  return typeof v.pinned === "string" && v.pinned.length <= 4000 && Array.isArray(v.archives) && v.archives.every(edit =>
    edit && typeof edit.fingerprint === "string" && typeof edit.summary === "string" && edit.summary.length <= 4000 &&
    Array.isArray(edit.sourceIds) && edit.sourceIds.every(id => typeof id === "string") &&
    Array.isArray(edit.previous) && edit.previous.every(text => typeof text === "string"));
}
export function archiveText(batch: MemoryBatch, notebook?: MemoryNotebook): string {
  return notebook?.archives.find(edit => edit.fingerprint === batch.fingerprint)?.summary ?? batch.digest;
}
export function updateArchiveText(notebook: MemoryNotebook, batch: MemoryBatch, summary: string): MemoryNotebook {
  const old = notebook.archives.find(edit => edit.fingerprint === batch.fingerprint);
  const previous = [...(old?.previous ?? []), old?.summary ?? batch.digest];
  return { ...notebook, archives: [...notebook.archives.filter(edit => edit.fingerprint !== batch.fingerprint),
    { fingerprint: batch.fingerprint, sourceIds: batch.sourceIds, summary, previous }] };
}
export function restoreArchiveText(notebook: MemoryNotebook, batch: MemoryBatch): MemoryNotebook {
  const edit = notebook.archives.find(item => item.fingerprint === batch.fingerprint);
  if (!edit?.previous.length) return notebook;
  if (edit.previous.length === 1 && edit.previous[0] === batch.digest) return { ...notebook, archives: notebook.archives.filter(item => item !== edit) };
  return { ...notebook, archives: notebook.archives.map(item => item !== edit ? item : { ...item, summary: item.previous.at(-1)!, previous: item.previous.slice(0, -1) }) };
}

/** Fixed user facts, short source-based digests, then relevant verbatim turns.
 * Originals remain authoritative and are never overwritten by summary edits. */
export function buildMemoryLayers(sources: Array<MemorySource | string>, query: string, notebook = emptyMemoryNotebook, budget = MEMORY_CONTEXT_BUDGET, speaker?: string) {
  const limit = Number.isFinite(budget) ? Math.max(0, Math.floor(budget)) : MEMORY_CONTEXT_BUDGET;
  const archive = buildMemoryArchive(sources);
  const pinned = notesContext(notebook.notes ?? [], speaker) + (notebook.pinned.trim() ? "[用户固定的关键事实：长期参考，不能当成新行动；与当前状态冲突时请核对]\n" + notebook.pinned.trim() + "\n\n" : "");
  if (pinned.length > limit) throw new Error("固定关键事实超过记忆预算，请精简后发送");
  const digests: string[] = [];
  const digestHeader = "[事件归档摘记：可能省略细节，编号是记忆顺序；原始记忆与当前状态优先，不能把未提及当作没发生]\n";
  let remaining = Math.max(0, Math.min(2500, Math.floor((limit - pinned.length) / 3)) - digestHeader.length - 2);
  for (const batch of [...archive.batches].reverse()) {
    const summary = archiveText(batch, notebook);
    const text = `〔第${batch.originals[0].number}—${batch.originals.at(-1)!.number}轮归档摘记，节选〕${summary}`;
    if (text.length + 1 <= remaining) { digests.unshift(text); remaining -= text.length + 1; }
  }
  const digestText = digests.length ? digestHeader + digests.join("\n") + "\n\n" : "";
  const prefix = pinned + digestText;
  const original = buildMemoryContext(sources, query, Math.max(0, limit - prefix.length));
  return { ...original, text: prefix + original.text, contextCharacters: prefix.length + original.text.length, digestCount: digests.length };
}
